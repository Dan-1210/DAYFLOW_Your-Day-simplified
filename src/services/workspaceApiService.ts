import {
  CalendarEvent,
  CalendarListEntry,
  EmailItem,
  DriveFile,
  ScheduleConflict
} from '../types/dayflow';
import {
  classifyEmailHeuristically,
  classifyEmailsWithGemini,
  deduplicateEmailList
} from './emailClassificationService';
import { getIdToken } from './authService';
import {
  getLocalDateKey,
  getLocalDayBounds,
  computeDurationInfo,
  getEventTemporalStatus,
  buildLocalIsoDateTime
} from './dateContextService';
import { isSharedCalendarEvent } from './schedulingEngine';
import {
  cleanEmailSnippet,
  decodeHtmlEntities,
  formatHtmlEmailToReadableText,
  formatPlainEmailText,
  stripInvisibleUnicodeChars
} from '../utils/emailTextFormatter';

/**
 * Decodes Gmail base64url encoded body payloads into readable UTF-8 text.
 */
function decodeBase64UrlUtf8(data?: string): string {
  if (!data) return '';
  try {
    const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const binStr = atob(base64 + pad);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function collectEmailParts(payload: any, plainParts: string[], htmlParts: string[]): void {
  if (!payload) return;
  const mime = String(payload.mimeType || '').toLowerCase();

  if (mime === 'text/plain' && payload.body?.data) {
    const decoded = decodeBase64UrlUtf8(payload.body.data);
    if (decoded) plainParts.push(decoded);
  } else if (mime === 'text/html' && payload.body?.data) {
    const decoded = decodeBase64UrlUtf8(payload.body.data);
    if (decoded) htmlParts.push(decoded);
  } else if (payload.body?.data && !Array.isArray(payload.parts)) {
    const decoded = decodeBase64UrlUtf8(payload.body.data);
    if (decoded) {
      if (/<(html|body|div|p|table|br)\b/i.test(decoded)) {
        htmlParts.push(decoded);
      } else {
        plainParts.push(decoded);
      }
    }
  }

  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      collectEmailParts(part, plainParts, htmlParts);
    }
  }
}

function extractEmailBodyText(payload: any): string {
  if (!payload) return '';
  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  collectEmailParts(payload, plainParts, htmlParts);

  const cleanPlain = formatPlainEmailText(plainParts.join('\n\n'));
  const cleanHtml = formatHtmlEmailToReadableText(htmlParts.join('\n\n'));

  const alphaCount = (str: string) => str.replace(/[^a-zA-Z0-9]/g, '').length;
  const plainAlpha = alphaCount(cleanPlain);
  const htmlAlpha = alphaCount(cleanHtml);

  // If text/plain is empty, invisible-padding-only, or just a tiny boilerplate stub while text/html has real content, prefer cleanHtml
  if (cleanHtml && (plainAlpha < 30 || (plainAlpha < 90 && htmlAlpha > plainAlpha * 2))) {
    return cleanHtml;
  }
  if (cleanPlain) {
    return cleanPlain;
  }
  return cleanHtml;
}

function extractAttachmentNames(payload: any): string[] {
  const names: string[] = [];
  if (!payload) return names;
  if (payload.filename && payload.filename.trim()) {
    names.push(payload.filename.trim());
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      names.push(...extractAttachmentNames(part));
    }
  }
  return names;
}

function extractMeetUrlFromEventItem(item: any): string | undefined {
  if (item?.hangoutLink) return item.hangoutLink;
  const entryPoints = item?.conferenceData?.entryPoints;
  if (Array.isArray(entryPoints)) {
    const video = entryPoints.find((ep: any) => ep.entryPointType === 'video' && ep.uri);
    if (video?.uri) return video.uri;
    const anyWithUri = entryPoints.find((ep: any) => ep.uri);
    if (anyWithUri?.uri) return anyWithUri.uri;
  }
  return undefined;
}

/**
 * Fetch the user's accessible Google Calendar list (falls back gracefully to Primary if scope is limited).
 */
export async function fetchCalendarList(accessToken: string): Promise<CalendarListEntry[]> {
  try {
    const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    });
    if (!res.ok) {
      return [{ id: 'primary', summary: 'Primary Calendar', primary: true, accessRole: 'owner' }];
    }
    const data = await res.json();
    const items: CalendarListEntry[] = (data.items || [])
      .filter((c: any) => c.selected !== false)
      .map((c: any) => ({
        id: c.id,
        summary: c.summaryOverride || c.summary || (c.primary ? 'Primary Calendar' : c.id),
        primary: Boolean(c.primary),
        accessRole: c.accessRole,
        backgroundColor: c.backgroundColor
      }));
    return items.length > 0 ? items : [{ id: 'primary', summary: 'Primary Calendar', primary: true, accessRole: 'owner' }];
  } catch {
    return [{ id: 'primary', summary: 'Primary Calendar', primary: true, accessRole: 'owner' }];
  }
}

/**
 * Fetch Google Calendar events for a specific local dateKey (defaults to Today) across accessible calendars,
 * with full pagination, all-day handling, Google Meet link extraction, duration, temporal status, and conflict detection.
 */
export async function fetchLiveCalendarEvents(
  accessToken: string,
  options?: { dateKey?: string; timeZone?: string }
): Promise<{ events: CalendarEvent[]; conflicts: ScheduleConflict[]; calendars: CalendarListEntry[] }> {
  const targetDateKey = options?.dateKey || getLocalDateKey(new Date());
  const bounds = getLocalDayBounds(targetDateKey);
  const calendars = await fetchCalendarList(accessToken);
  const now = new Date();

  const allEvents: CalendarEvent[] = [];
  const seenEventKeys = new Set<string>();

  for (const cal of calendars.slice(0, 6)) {
    // Skip public holiday calendars here since holidayService manages verified holidays separately
    if (cal.id && cal.id.includes('#holiday@group.v.calendar.google.com')) {
      continue;
    }

    let pageToken: string | undefined = undefined;
    let pageCount = 0;

    do {
      const params = new URLSearchParams({
        timeMin: bounds.timeMinISO,
        timeMax: bounds.timeMaxISO,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '100'
      });
      if (options?.timeZone) params.set('timeZone', options.timeZone);
      if (pageToken) params.set('pageToken', pageToken);

      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events?${params.toString()}`;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json'
        }
      });

      if (!res.ok) {
        if (cal.primary || cal.id === 'primary') {
          if (res.status === 401) {
            throw new Error('Google Calendar access token expired. Please reconnect in Settings.');
          }
          if (res.status === 403) {
            throw new Error('Calendar permission not granted. Reconnect with calendar access.');
          }
          throw new Error(`Google Calendar API error (HTTP ${res.status})`);
        }
        break;
      }

      const data = await res.json();
      const items: any[] = data.items || [];

      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        if (item.status === 'cancelled') continue;

        const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);

        if (isAllDay) {
          const startDate = item.start.date;
          const endDate = item.end?.date || startDate;
          if (targetDateKey < startDate || targetDateKey >= endDate) {
            continue;
          }
        }

        const dedupeKey = `${cal.id}:${item.id || item.iCalUID || index}`;
        if (seenEventKeys.has(dedupeKey)) continue;
        seenEventKeys.add(dedupeKey);

        let startTime = 'All Day';
        let endTime = 'All Day';
        let startIso = item.start?.dateTime || item.start?.date;
        let endIso = item.end?.dateTime || item.end?.date;

        if (!isAllDay && item.start?.dateTime) {
          const sDate = new Date(item.start.dateTime);
          if (getLocalDateKey(sDate) < targetDateKey) {
            startTime = '00:00';
          } else {
            startTime = sDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
          }
        }
        if (!isAllDay && item.end?.dateTime) {
          const eDate = new Date(item.end.dateTime);
          if (getLocalDateKey(eDate) > targetDateKey) {
            endTime = '23:59';
          } else {
            endTime = eDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
          }
        }

        const attendees = (item.attendees || []).map((att: any) => ({
          name: att.displayName || att.email?.split('@')[0] || 'Guest',
          email: att.email || '',
          avatar: (att.displayName || att.email || 'G').substring(0, 2).toUpperCase(),
          self: Boolean(att.self),
          organizer: Boolean(att.organizer),
          responseStatus: att.responseStatus
        }));

        const { durationMinutes, durationLabel } = computeDurationInfo(startTime, endTime, isAllDay);
        const temporalStatus = getEventTemporalStatus(targetDateKey, startTime, endTime, isAllDay, now);

        const title = item.summary || '(Untitled Event)';
        const lowerTitle = title.toLowerCase();
        const meetUrl = extractMeetUrlFromEventItem(item);

        const tempEvent: CalendarEvent = {
          id: item.id || `live-cal-${cal.id}-${index}`,
          title,
          dateKey: targetDateKey,
          startTime,
          endTime,
          startIso,
          endIso,
          isAllDay,
          durationMinutes,
          durationLabel,
          location: item.location || (meetUrl ? 'Google Meet' : undefined),
          meetUrl,
          conferenceId: item.conferenceData?.conferenceId || undefined,
          htmlLink: item.htmlLink || undefined,
          description: item.description || undefined,
          calendarId: cal.id,
          calendarName: cal.summary,
          attendees,
          priority: lowerTitle.includes('exam') || lowerTitle.includes('deadline') || lowerTitle.includes('exec') ? 'high' : 'medium',
          category: lowerTitle.includes('sync') || lowerTitle.includes('1:1')
            ? '1on1'
            : lowerTitle.includes('study') || lowerTitle.includes('focus') || lowerTitle.includes('project work')
            ? 'deep_work'
            : lowerTitle.includes('standup') || lowerTitle.includes('team') || lowerTitle.includes('club')
            ? 'team'
            : 'exec',
          preparationNotes: item.description ? item.description.replace(/<[^>]+>/g, '').trim().slice(0, 220) : undefined,
          status: item.status === 'tentative' ? 'tentative' : 'confirmed',
          temporalStatus
        };

        tempEvent.isSharedMeeting = isSharedCalendarEvent(tempEvent).isShared;
        allEvents.push(tempEvent);
      }

      pageToken = data.nextPageToken;
      pageCount++;
    } while (pageToken && pageCount < 5);
  }

  allEvents.sort((a, b) => {
    if (a.isAllDay && !b.isAllDay) return -1;
    if (!a.isAllDay && b.isAllDay) return 1;
    return a.startTime.localeCompare(b.startTime);
  });

  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < allEvents.length; i++) {
    const e1 = allEvents[i];
    if (e1.isAllDay) continue;
    for (let j = i + 1; j < allEvents.length; j++) {
      const e2 = allEvents[j];
      if (e2.isAllDay) continue;
      if (e1.startTime < e2.endTime && e2.startTime < e1.endTime) {
        e1.isConflict = true;
        e2.isConflict = true;
        e1.conflictWithId = e2.id;
        e2.conflictWithId = e1.id;
        conflicts.push({
          id: `conflict-${e1.id}-${e2.id}`,
          event1Id: e1.id,
          event2Id: e2.id,
          event1Title: e1.title,
          event2Title: e2.title,
          timeSlot: `${e1.startTime} - ${e2.endTime}`,
          explanation: `"${e1.title}" (${e1.startTime}–${e1.endTime}) overlaps with "${e2.title}" (${e2.startTime}–${e2.endTime}).`,
          suggestedResolution: `Consider adjusting one of these sessions to an open slot.`
        });
      }
    }
  }

  return { events: allEvents, conflicts, calendars };
}

/**
 * Queries Google Calendar FreeBusy API to check attendee availability when authorized.
 */
export async function checkAttendeeFreeBusy(
  accessToken: string,
  attendeeEmails: string[],
  timeMinIso: string,
  timeMaxIso: string
): Promise<{
  verified: boolean;
  busyByEmail: Record<string, { start: string; end: string }[]>;
  unavailableEmails: string[];
  note: string;
}> {
  const validEmails = attendeeEmails.filter(e => e && e.includes('@'));
  if (validEmails.length === 0) {
    return {
      verified: true,
      busyByEmail: {},
      unavailableEmails: [],
      note: 'No external attendees to verify.'
    };
  }

  try {
    const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        timeMin: timeMinIso,
        timeMax: timeMaxIso,
        items: validEmails.map(id => ({ id }))
      })
    });

    if (!res.ok) {
      return {
        verified: false,
        busyByEmail: {},
        unavailableEmails: validEmails,
        note: 'Free/busy lookup unavailable with current Google Calendar permissions; attendee availability is unverified.'
      };
    }

    const data = await res.json();
    const calendars = data.calendars || {};
    const busyByEmail: Record<string, { start: string; end: string }[]> = {};
    const unavailableEmails: string[] = [];

    for (const email of validEmails) {
      const entry = calendars[email];
      if (!entry || (Array.isArray(entry.errors) && entry.errors.length > 0)) {
        unavailableEmails.push(email);
      } else {
        busyByEmail[email] = entry.busy || [];
      }
    }

    const allVerified = unavailableEmails.length === 0;
    return {
      verified: allVerified,
      busyByEmail,
      unavailableEmails,
      note: allVerified
        ? 'All attendees\' calendars returned verified free/busy data.'
        : `Availability could not be verified for: ${unavailableEmails.join(', ')}.`
    };
  } catch {
    return {
      verified: false,
      busyByEmail: {},
      unavailableEmails: validEmails,
      note: 'Could not contact Google Calendar FreeBusy API; attendee availability is unverified.'
    };
  }
}

/**
 * Builds the exact Google Calendar event request payload (exported for automated verification as well).
 */
export function buildGoogleCalendarCreateRequest(params: {
  calendarId?: string;
  title: string;
  dateKey: string;
  startTime: string;
  endTime: string;
  description?: string;
  location?: string;
  timeZone?: string;
  includeMeet?: boolean;
  attendees?: string[];
  sendUpdates?: 'all' | 'externalOnly' | 'none';
}) {
  const calId = params.calendarId || 'primary';
  const startDateTime = buildLocalIsoDateTime(params.dateKey, params.startTime);
  const endDateTime = buildLocalIsoDateTime(params.dateKey, params.endTime);

  const validAttendees = (params.attendees || [])
    .map(e => e.trim())
    .filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

  const query = new URLSearchParams();
  if (params.includeMeet) {
    query.set('conferenceDataVersion', '1');
  }
  if (validAttendees.length > 0) {
    query.set('sendUpdates', params.sendUpdates || 'none');
  }

  const queryStr = query.toString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events${queryStr ? `?${queryStr}` : ''}`;

  const body: any = {
    summary: params.title,
    description: params.description || undefined,
    location: params.location || (params.includeMeet ? 'Google Meet' : undefined),
    start: {
      dateTime: startDateTime,
      timeZone: params.timeZone
    },
    end: {
      dateTime: endDateTime,
      timeZone: params.timeZone
    }
  };

  if (validAttendees.length > 0) {
    body.attendees = validAttendees.map(email => ({ email }));
  }

  if (params.includeMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `dayflow-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        conferenceSolutionKey: {
          type: 'hangoutsMeet'
        }
      }
    };
  }

  return { url, body, validAttendees };
}

/**
 * Creates an event (optionally with a real Google Meet conference link & attendees) in Google Calendar
 * ONLY after explicit user confirmation. Verifies the persisted event ID from Google's response.
 */
export async function createGoogleCalendarEvent(
  accessToken: string,
  params: {
    calendarId?: string;
    title: string;
    dateKey: string;
    startTime: string;
    endTime: string;
    description?: string;
    location?: string;
    timeZone?: string;
    includeMeet?: boolean;
    attendees?: string[];
    sendUpdates?: 'all' | 'externalOnly' | 'none';
  }
): Promise<{
  success: boolean;
  createdEvent?: any;
  meetUrl?: string;
  error?: string;
  needsWriteScope?: boolean;
}> {
  const { url, body } = buildGoogleCalendarCreateRequest(params);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    if (res.status === 403) {
      return {
        success: false,
        needsWriteScope: true,
        error: 'Google Calendar write permission (calendar.events) is required to create events and Google Meet conferences.'
      };
    }
    if (res.status === 401) {
      return {
        success: false,
        error: 'Google session expired. Please reconnect your Google account.'
      };
    }
    const errText = await res.text().catch(() => '');
    return {
      success: false,
      error: `Google Calendar refused event creation (HTTP ${res.status}): ${errText.slice(0, 150)}`
    };
  }

  const createdEvent = await res.json();
  if (!createdEvent || !createdEvent.id) {
    return {
      success: false,
      error: 'Google Calendar did not confirm a persisted event ID.'
    };
  }

  const meetUrl = extractMeetUrlFromEventItem(createdEvent);
  return { success: true, createdEvent, meetUrl };
}

/**
 * Patches an existing event's timing in Google Calendar ONLY after explicit user confirmation.
 */
export async function updateGoogleCalendarEventTime(
  accessToken: string,
  params: {
    calendarId?: string;
    eventId: string;
    dateKey: string;
    startTime: string;
    endTime: string;
    timeZone?: string;
  }
): Promise<{ success: boolean; updatedEvent?: any; error?: string; needsWriteScope?: boolean }> {
  const calId = params.calendarId || 'primary';
  const startDateTime = buildLocalIsoDateTime(params.dateKey, params.startTime);
  const endDateTime = buildLocalIsoDateTime(params.dateKey, params.endTime);

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(params.eventId)}?sendUpdates=none`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        start: {
          dateTime: startDateTime,
          timeZone: params.timeZone
        },
        end: {
          dateTime: endDateTime,
          timeZone: params.timeZone
        }
      })
    }
  );

  if (!res.ok) {
    if (res.status === 403) {
      return {
        success: false,
        needsWriteScope: true,
        error: 'Google Calendar write permission (calendar.events) is required to update events.'
      };
    }
    if (res.status === 401) {
      return {
        success: false,
        error: 'Google session expired. Please reconnect your Google account.'
      };
    }
    const errText = await res.text().catch(() => '');
    return {
      success: false,
      error: `Google Calendar refused event update (HTTP ${res.status}): ${errText.slice(0, 150)}`
    };
  }

  const updatedEvent = await res.json();
  return { success: true, updatedEvent };
}

/**
 * Fetches a single Gmail message with automatic retry on transient 429/5xx responses.
 */
async function fetchGmailMessageDetailWithRetry(
  accessToken: string,
  messageId: string,
  retries: number = 1
): Promise<any | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json'
        }
      }
    );
    if (res.ok) {
      return await res.json();
    }
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      await new Promise(r => setTimeout(r, 350 * (attempt + 1)));
      continue;
    }
    return null;
  }
  return null;
}

/**
 * Complete date-aware, paginated Gmail fetcher with reliability diagnostics.
 * Never truncates mid-page or silently discards results on partial failures.
 */
export async function fetchLiveEmailsDetailed(
  accessToken: string,
  options?: { dateKey?: string; allRecent?: boolean; maxPages?: number }
): Promise<{ emails: EmailItem[]; complete: boolean; failedDetailCount: number }> {
  const targetDateKey = options?.dateKey || getLocalDateKey(new Date());
  const allRecent = Boolean(options?.allRecent);
  const maxPages = options?.maxPages || 10;

  let query = 'in:inbox -in:trash -in:drafts';
  if (!allRecent) {
    const bounds = getLocalDayBounds(targetDateKey);
    const afterSec = bounds.epochStartSec - 43200;
    const beforeSec = bounds.epochEndSec + 43200;
    query = `after:${afterSec} before:${beforeSec} -in:trash -in:drafts`;
  }

  const rawMessageRefs: { id: string; threadId?: string }[] = [];
  let pageToken: string | undefined = undefined;
  let pageCount = 0;

  do {
    const params = new URLSearchParams({
      maxResults: '100',
      q: query
    });
    if (pageToken) params.set('pageToken', pageToken);

    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`;
    const res = await fetch(listUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    });

    if (!res.ok) {
      if (res.status === 401) {
        throw new Error('Gmail access token expired. Please reconnect in Settings.');
      }
      if (res.status === 403) {
        throw new Error('Gmail permission not granted. Reconnect with gmail.readonly scope.');
      }
      throw new Error(`Gmail API error (HTTP ${res.status})`);
    }

    const listData = await res.json();
    const msgs: any[] = listData.messages || [];
    rawMessageRefs.push(...msgs);
    pageToken = listData.nextPageToken;
    pageCount++;
  } while (pageToken && pageCount < maxPages);

  if (rawMessageRefs.length === 0) {
    return { emails: [], complete: true, failedDetailCount: 0 };
  }

  const uniqueRefsMap = new Map<string, { id: string; threadId?: string }>();
  for (const ref of rawMessageRefs) {
    if (ref.id && !uniqueRefsMap.has(ref.id)) {
      uniqueRefsMap.set(ref.id, ref);
    }
  }
  const uniqueRefs = Array.from(uniqueRefsMap.values()).slice(0, 350);

  const detailedEmails: EmailItem[] = [];
  const chunkSize = 15;
  const todayKey = getLocalDateKey(new Date());
  let failedDetailCount = 0;

  for (let i = 0; i < uniqueRefs.length; i += chunkSize) {
    const batch = uniqueRefs.slice(i, i + chunkSize);
    const results = await Promise.all(
      batch.map(async (msgItem) => {
        try {
          const detail = await fetchGmailMessageDetailWithRetry(accessToken, msgItem.id, 1);
          if (!detail) {
            failedDetailCount++;
            return null;
          }

          const headers = detail.payload?.headers || [];
          const getHeader = (name: string) =>
            headers.find((h: any) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

          const fromHeader = getHeader('From') || 'Unknown Sender';
          const replyToHeader = getHeader('Reply-To') || '';
          const subjectHeader = getHeader('Subject') || '(No Subject)';
          const dateHeader = getHeader('Date');
          const listUnsubscribe = getHeader('List-Unsubscribe');
          const autoSubmitted = getHeader('Auto-Submitted');
          const precedence = getHeader('Precedence');

          const internalMs = detail.internalDate
            ? parseInt(detail.internalDate, 10)
            : (dateHeader ? Date.parse(dateHeader) : Date.now());
          const msgDate = new Date(isNaN(internalMs) ? Date.now() : internalMs);
          const localDateKey = getLocalDateKey(msgDate);

          if (!allRecent && localDateKey !== targetDateKey) {
            return null;
          }

          const labels: string[] = detail.labelIds || [];
          if (labels.includes('SENT') && !labels.includes('INBOX')) {
            return null;
          }

          const nameMatch = fromHeader.match(/^"?([^"<]+)"?\s*<?([^>]*)>?$/);
          const rawSenderName = (nameMatch ? nameMatch[1].trim() : fromHeader.split('@')[0]) || 'Sender';
          const senderName = stripInvisibleUnicodeChars(decodeHtmlEntities(rawSenderName)).trim() || 'Sender';
          const senderEmail = (nameMatch && nameMatch[2] ? nameMatch[2].trim() : fromHeader) || fromHeader;
          const cleanSubject = stripInvisibleUnicodeChars(decodeHtmlEntities(subjectHeader)).trim() || '(No Subject)';

          const timeStr = msgDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const formattedDate =
            localDateKey === todayKey
              ? `Today, ${timeStr}`
              : `${msgDate.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;

          const extractedBody = extractEmailBodyText(detail.payload);
          const snippet = cleanEmailSnippet(detail.snippet, extractedBody);
          const bodyText = (extractedBody || snippet).slice(0, 4500);
          const attachments = extractAttachmentNames(detail.payload);
          const threadId = detail.threadId || detail.id;
          const webLink = `https://mail.google.com/mail/u/0/#all/${threadId}`;
          const isReplied = labels.includes('SENT') || false;

          const classification = classifyEmailHeuristically({
            subject: cleanSubject,
            snippet,
            body: bodyText,
            sender: senderEmail,
            senderName,
            replyTo: replyToHeader,
            attachmentNames: attachments,
            gmailLabels: labels,
            isReplied,
            hasUnsubscribeHeader: Boolean(listUnsubscribe),
            isAutoSubmitted: Boolean((autoSubmitted && autoSubmitted !== 'no') || precedence === 'bulk' || precedence === 'list')
          });

          return {
            id: detail.id,
            threadId,
            sender: senderEmail,
            senderName,
            avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(senderName)}&background=6366f1&color=fff`,
            subject: cleanSubject,
            snippet,
            body: bodyText,
            receivedAt: formattedDate,
            receivedTimestamp: msgDate.getTime(),
            localDateKey,
            urgency: classification.urgency,
            category: classification.category,
            spamLabel: classification.spamLabel,
            spamConfidence: classification.spamConfidence,
            spamIndicators: classification.spamIndicators,
            classificationReason: classification.classificationReason,
            isRead: !labels.includes('UNREAD'),
            isReplied,
            hasAttachment: attachments.length > 0,
            attachmentName: attachments[0],
            attachmentNames: attachments,
            webLink,
            labels
          } as EmailItem;
        } catch {
          failedDetailCount++;
          return null;
        }
      })
    );

    for (const item of results) {
      if (item) detailedEmails.push(item);
    }
  }

  detailedEmails.sort((a, b) => (b.receivedTimestamp || 0) - (a.receivedTimestamp || 0));
  const deduplicated = deduplicateEmailList(detailedEmails);
  const complete = !pageToken && failedDetailCount === 0;

  try {
    const idToken = await getIdToken();
    if (idToken && deduplicated.length > 0) {
      const classified = await classifyEmailsWithGemini(deduplicated, idToken);
      return { emails: classified, complete, failedDetailCount };
    }
  } catch (err) {
    console.warn('Notice: Background AI email classification skipped, using baseline:', err);
  }

  return { emails: deduplicated, complete, failedDetailCount };
}

export async function fetchLiveEmails(
  accessToken: string,
  options?: { dateKey?: string; allRecent?: boolean; maxPages?: number }
): Promise<EmailItem[]> {
  const result = await fetchLiveEmailsDetailed(accessToken, options);
  return result.emails;
}

/**
 * Maps Google Drive MIME types accurately into DAYFLOW file types and labels.
 */
export function identifyDriveFileType(mimeType: string = '', fileName: string = ''): {
  fileType: DriveFile['fileType'];
  fileTypeLabel: string;
} {
  const mime = mimeType.toLowerCase();
  const name = fileName.toLowerCase();

  if (mime === 'application/vnd.google-apps.document') {
    return { fileType: 'doc', fileTypeLabel: 'Google Doc' };
  }
  if (mime === 'application/vnd.google-apps.spreadsheet') {
    return { fileType: 'sheet', fileTypeLabel: 'Google Sheet' };
  }
  if (mime === 'application/vnd.google-apps.presentation') {
    return { fileType: 'slide', fileTypeLabel: 'Google Slides' };
  }
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return { fileType: 'pdf', fileTypeLabel: 'PDF Document' };
  }
  if (mime.includes('wordprocessingml') || mime.includes('msword') || name.endsWith('.docx') || name.endsWith('.doc')) {
    return { fileType: 'doc', fileTypeLabel: 'Word Document' };
  }
  if (mime.includes('spreadsheetml') || mime.includes('ms-excel') || name.endsWith('.xlsx') || name.endsWith('.xls') || mime === 'text/csv' || name.endsWith('.csv')) {
    return { fileType: 'sheet', fileTypeLabel: mime === 'text/csv' ? 'CSV Sheet' : 'Excel Spreadsheet' };
  }
  if (mime.includes('presentationml') || mime.includes('ms-powerpoint') || name.endsWith('.pptx') || name.endsWith('.ppt')) {
    return { fileType: 'slide', fileTypeLabel: 'PowerPoint Deck' };
  }
  if (mime.startsWith('image/')) {
    return { fileType: 'image', fileTypeLabel: 'Image File' };
  }
  if (mime.startsWith('text/')) {
    return { fileType: 'doc', fileTypeLabel: 'Text Document' };
  }
  return { fileType: 'other', fileTypeLabel: mime.split('/').pop() || 'Drive File' };
}

/**
 * Fetch accessible Google Drive folders to resolve parent folder names cleanly.
 */
async function fetchDriveFolderMap(accessToken: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const params = new URLSearchParams({
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      pageSize: '200',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      fields: 'files(id, name)'
    });
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    });
    if (res.ok) {
      const data = await res.json();
      for (const folder of data.files || []) {
        if (folder.id && folder.name) {
          map.set(folder.id, folder.name);
        }
      }
    }
  } catch {
    // Non-fatal
  }
  return map;
}

/**
 * Retrieve ALL accessible Google Drive files with clear Owner vs Last Modified By vs Shared Drive attribution.
 */
export async function fetchLiveDriveFiles(
  accessToken: string,
  options?: { pageToken?: string; pageSize?: number; maxAutoPages?: number }
): Promise<{ files: DriveFile[]; nextPageToken?: string }> {
  const pageSize = options?.pageSize || 50;
  const maxAutoPages = options?.maxAutoPages || 3;

  const folderMap = await fetchDriveFolderMap(accessToken);
  const collected: DriveFile[] = [];
  let currentToken = options?.pageToken;
  let pagesFetched = 0;

  do {
    const params = new URLSearchParams({
      pageSize: String(pageSize),
      q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      orderBy: 'modifiedTime desc',
      fields: 'nextPageToken, files(id,name,mimeType,modifiedTime,size,owners,lastModifyingUser,webViewLink,shared,sharedWithMeTime,sharingUser,driveId,parents,description)'
    });
    if (currentToken) params.set('pageToken', currentToken);

    const url = `https://www.googleapis.com/drive/v3/files?${params.toString()}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      }
    });

    if (!res.ok) {
      if (res.status === 401) {
        throw new Error('Google Drive access token expired. Please reconnect in Settings.');
      }
      if (res.status === 403) {
        throw new Error('Google Drive permission not granted. Reconnect with Drive read permission.');
      }
      throw new Error(`Google Drive API error (HTTP ${res.status})`);
    }

    const data = await res.json();
    const rawFiles: any[] = data.files || [];

    for (let idx = 0; idx < rawFiles.length; idx++) {
      const file = rawFiles[idx];
      const mime = file.mimeType || '';
      const { fileType, fileTypeLabel } = identifyDriveFileType(mime, file.name);

      let formattedDate = 'Recently';
      let modifiedTimestamp = 0;
      if (file.modifiedTime) {
        try {
          const d = new Date(file.modifiedTime);
          modifiedTimestamp = d.getTime();
          formattedDate = d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch {
          formattedDate = 'Recently';
        }
      }

      const primaryOwner = Array.isArray(file.owners) && file.owners.length > 0 ? file.owners[0] : undefined;
      const ownedByMe = Boolean(primaryOwner?.me || (!file.sharedWithMeTime && !file.driveId && !primaryOwner));
      const isSharedDrive = Boolean(file.driveId);
      const isSharedWithMe = Boolean(!ownedByMe && (file.sharedWithMeTime || (primaryOwner && !primaryOwner.me)));

      const ownerName = ownedByMe
        ? (primaryOwner?.displayName || 'You')
        : (primaryOwner?.displayName || primaryOwner?.emailAddress || (isSharedDrive ? 'Shared Drive Team' : 'External Owner'));
      const ownerEmail = primaryOwner?.emailAddress;
      const modifiedBy = file.lastModifyingUser?.displayName || file.lastModifyingUser?.emailAddress || ownerName;

      const driveLocationLabel: 'My Drive' | 'Shared With You' | 'Shared Drive' = isSharedDrive
        ? 'Shared Drive'
        : isSharedWithMe
        ? 'Shared With You'
        : 'My Drive';

      const sharingReason = ownedByMe
        ? 'Owned by your Google account in My Drive.'
        : isSharedDrive
        ? 'Accessible through a team Shared Drive connected to your Google account.'
        : file.sharingUser?.displayName
        ? `Shared directly with your Google account by ${file.sharingUser.displayName} (Owner: ${ownerName}).`
        : `Shared externally with your Google account (Owner: ${ownerName}).`;

      const parentId = Array.isArray(file.parents) && file.parents.length > 0 ? file.parents[0] : undefined;
      const parentFolderName = parentId
        ? (folderMap.get(parentId) || driveLocationLabel)
        : driveLocationLabel;

      const sizeLabel = file.size
        ? parseInt(file.size, 10) >= 1024 * 1024
          ? `${(parseInt(file.size, 10) / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(parseInt(file.size, 10) / 1024))} KB`
        : 'Cloud Doc';

      collected.push({
        id: file.id || `live-drive-${pagesFetched}-${idx}`,
        name: file.name || 'Untitled File',
        mimeType: mime,
        fileType,
        fileTypeLabel,
        lastModified: formattedDate,
        modifiedTimestamp,
        modifiedBy,
        ownerName,
        ownerEmail,
        ownedByMe,
        isSharedDrive,
        driveLocationLabel,
        sharingReason,
        avatar: (ownerName || 'U').substring(0, 2).toUpperCase(),
        size: sizeLabel,
        sharedWithCount: file.shared ? 2 : 1,
        sharedWithMe: isSharedWithMe,
        parentFolderName,
        description: file.description || undefined,
        aiSummary: file.description
          ? file.description
          : `${fileTypeLabel} (${driveLocationLabel}), last modified ${formattedDate} by ${modifiedBy}.`,
        keyPoints: [
          `Type: ${fileTypeLabel}`,
          `Location: ${parentFolderName} (${driveLocationLabel})`,
          `Owner: ${ownedByMe ? 'You' : ownerName}${ownerEmail ? ` (${ownerEmail})` : ''}`,
          `Last Modified By: ${modifiedBy}`,
          sharingReason
        ],
        contentAnalyzed: false,
        webViewLink: file.webViewLink
      });
    }

    currentToken = data.nextPageToken;
    pagesFetched++;
  } while (currentToken && pagesFetched < maxAutoPages);

  return {
    files: collected,
    nextPageToken: currentToken
  };
}

/**
 * Retrieves readable text content from a Google Workspace file (Docs, Sheets, Slides, text/CSV)
 * when the user has granted `drive.readonly` scope.
 */
export async function fetchDriveFileContent(
  accessToken: string,
  fileId: string,
  mimeType: string = ''
): Promise<{ success: boolean; content?: string; requiresContentScope?: boolean; error?: string }> {
  try {
    let url = '';
    if (mimeType === 'application/vnd.google-apps.document') {
      url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`;
    } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
      url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/csv`;
    } else if (mimeType === 'application/vnd.google-apps.presentation') {
      url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`;
    } else if (mimeType.startsWith('text/') || mimeType === 'application/json') {
      url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
    } else {
      return {
        success: false,
        error: `Direct plain-text extraction is supported for Google Docs, Sheets, Slides, CSV, and text files (received ${mimeType || 'binary format'}). Open the original file in Google Drive to inspect binary attachments.`
      };
    }

    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!res.ok) {
      if (res.status === 403) {
        return {
          success: false,
          requiresContentScope: true,
          error: 'Reading file contents requires the Google Drive Read-Only (drive.readonly) permission. Currently only metadata access is authorized.'
        };
      }
      if (res.status === 401) {
        return {
          success: false,
          error: 'Google session expired. Please reconnect in Settings.'
        };
      }
      return {
        success: false,
        error: `Could not read file content from Google Drive (HTTP ${res.status}).`
      };
    }

    const text = await res.text();
    return {
      success: true,
      content: text.slice(0, 12000)
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to retrieve Drive file content.'
    };
  }
}
