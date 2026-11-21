import {
  CalendarEvent,
  EmailItem,
  DriveFile,
  DailyTask,
  DailyBriefing,
  ScheduleConflict,
  CalendarProposal,
  TimeSlotSuggestion,
  PublicHoliday,
  HolidayPreference,
  ExtractedMeetingSuggestion
} from '../types/dayflow';
import { getIdToken } from './authService';
import { cleanEmailDisplayText, cleanEmailSnippet, decodeHtmlEntities } from '../utils/emailTextFormatter';
import { buildConditionAwareFallbackDraft } from '../utils/draftReplyHelper';

export interface BriefingRequestPayload {
  events: CalendarEvent[];
  emails: EmailItem[];
  driveFiles: DriveFile[];
  tasks: DailyTask[];
  conflicts?: ScheduleConflict[];
  dateStr?: string;
}

export interface AssistantContextPayload {
  events: CalendarEvent[];
  emails: EmailItem[];
  driveFiles: DriveFile[];
  tasks: DailyTask[];
  conflicts?: ScheduleConflict[];
  holidays?: PublicHoliday[];
  holidayPreference?: HolidayPreference;
  todayDateKey?: string;
  currentTimeStr?: string;
  timeZone?: string;
  targetDateKey?: string;
  targetDateLabel?: string;
  canWriteCalendar?: boolean;
  canReadDriveContent?: boolean;
  freeSlots?: TimeSlotSuggestion[];
  proposedCalendarAction?: CalendarProposal | null;
}

// Client-side honest fallback synthesis from real passed items
function generateClientFallbackBriefing(payload: BriefingRequestPayload): DailyBriefing {
  const events = payload.events || [];
  const emails = (payload.emails || []).filter(e => e.category !== 'spam_suspect');
  const driveFiles = payload.driveFiles || [];
  const tasks = payload.tasks || [];

  const unreadEmails = emails.filter(e => !e.isReplied);
  const urgentEmails = unreadEmails.filter(e => e.category === 'urgent_action_reply' || e.urgency === 'high');

  let overview = "Good day! Your workspace feeds are synchronized.";
  if (events.length === 0 && unreadEmails.length === 0) {
    overview = "Good day! You have a calm day ahead with a completely clear calendar and no urgent unread emails. An ideal opportunity for uninterrupted focus.";
  } else if (events.length > 0 && unreadEmails.length === 0) {
    overview = `Good day! You have ${events.length} scheduled meeting${events.length === 1 ? '' : 's'} on your calendar today and an empty inbox. Focus on your upcoming sessions.`;
  } else if (events.length === 0 && unreadEmails.length > 0) {
    overview = `Good day! You have zero meetings scheduled today, allowing dedicated bandwidth to address ${unreadEmails.length} unread conversation${unreadEmails.length === 1 ? '' : 's'} in your inbox.`;
  } else {
    overview = `Good day! Today includes ${events.length} scheduled session${events.length === 1 ? '' : 's'} and ${unreadEmails.length} unread email thread${unreadEmails.length === 1 ? '' : 's'} needing your review.`;
  }

  const topPriorities: string[] = [];
  if (urgentEmails.length > 0) {
    topPriorities.push(`Review urgent message from ${urgentEmails[0].senderName}: "${urgentEmails[0].subject}"`);
  } else if (unreadEmails.length > 0) {
    topPriorities.push(`Respond to ${unreadEmails[0].senderName} regarding "${unreadEmails[0].subject}"`);
  }
  if (events.length > 0) {
    topPriorities.push(`Attend next scheduled event: "${events[0].title}" at ${events[0].startTime}`);
  }
  if (driveFiles.length > 0) {
    topPriorities.push(`Review recently updated Drive file: "${driveFiles[0].name}"`);
  }
  if (tasks.length > 0 && tasks.some(t => !t.completed)) {
    const nextTask = tasks.find(t => !t.completed);
    if (nextTask) topPriorities.push(`Action item: ${nextTask.title}`);
  }
  if (topPriorities.length === 0) {
    topPriorities.push("All workspace queues clear — enjoy your open focus day");
    topPriorities.push("Plan goals for upcoming milestones");
    topPriorities.push("Review ongoing documents on Google Drive");
  }

  const scheduleInsights = events.length > 0
    ? `You have ${events.length} event${events.length === 1 ? '' : 's'} scheduled between ${events[0].startTime} and ${events[events.length - 1].endTime}.`
    : "No meetings scheduled on your calendar today. Uninterrupted focus time.";

  const urgentEmailAction = urgentEmails.length > 0
    ? `Action needed: "${urgentEmails[0].subject}" from ${urgentEmails[0].senderName}.`
    : (unreadEmails.length > 0
      ? `Unread: "${unreadEmails[0].subject}" from ${unreadEmails[0].senderName}.`
      : "Inbox zero — no urgent messages requiring immediate attention.");

  const focusAdvice = events.length >= 3
    ? "Meeting-dense schedule: reserve 15-minute buffers between calls to consolidate notes."
    : "Protect your morning focus blocks for high-value strategic execution.";

  return {
    overview,
    topPriorities: topPriorities.slice(0, 3),
    scheduleInsights,
    urgentEmailAction,
    focusAdvice,
    generatedAt: "Synchronized with your Google Account"
  };
}

export async function fetchDailyBriefing(payload: BriefingRequestPayload): Promise<{ data: DailyBriefing; isFallback: boolean; error?: string }> {
  try {
    const idToken = await getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const compactPayload = {
      dateStr: payload.dateStr,
      events: (payload.events || []).slice(0, 30).map(e => ({
        id: e.id,
        title: e.title,
        dateKey: e.dateKey,
        startTime: e.startTime,
        endTime: e.endTime,
        isAllDay: e.isAllDay,
        location: e.location,
        isSharedMeeting: e.isSharedMeeting,
        temporalStatus: e.temporalStatus,
        priority: e.priority
      })),
      emails: (payload.emails || []).filter(m => m.category !== 'spam_suspect').slice(0, 30).map(m => ({
        id: m.id,
        senderName: m.senderName,
        sender: m.sender,
        subject: m.subject,
        snippet: (m.snippet || '').slice(0, 300),
        urgency: m.urgency,
        category: m.category,
        isReplied: m.isReplied,
        receivedAt: m.receivedAt
      })),
      driveFiles: (payload.driveFiles || []).slice(0, 20).map(f => ({
        id: f.id,
        name: f.name,
        fileType: f.fileType,
        fileTypeLabel: f.fileTypeLabel,
        lastModified: f.lastModified,
        modifiedBy: f.modifiedBy,
        ownerName: f.ownerName,
        parentFolderName: f.parentFolderName
      })),
      tasks: (payload.tasks || []).slice(0, 25),
      conflicts: (payload.conflicts || []).slice(0, 15)
    };

    const baseUrl = typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000';
    const res = await fetch(`${baseUrl}/api/briefing`, {
      method: 'POST',
      headers,
      body: JSON.stringify(compactPayload),
    });

    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }

    const json = await res.json();
    return {
      data: json.data || generateClientFallbackBriefing(payload),
      isFallback: json.isFallback || false,
      error: json.notice || json.errorNotice
    };
  } catch (error: any) {
    console.warn('Using client-side dynamic briefing fallback:', error);
    return {
      data: generateClientFallbackBriefing(payload),
      isFallback: true,
      error: error?.message
    };
  }
}

export async function askDayflowAssistant(
  message: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  context: AssistantContextPayload
): Promise<{ reply: string; proposedCalendarAction?: CalendarProposal | null; isFallback: boolean }> {
  try {
    const idToken = await getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const compactContext: AssistantContextPayload = {
      ...context,
      events: (context.events || []).slice(0, 40).map(e => ({
        id: e.id,
        title: e.title,
        dateKey: e.dateKey,
        startTime: e.startTime,
        endTime: e.endTime,
        isAllDay: e.isAllDay,
        durationMinutes: e.durationMinutes,
        durationLabel: e.durationLabel,
        temporalStatus: e.temporalStatus,
        location: e.location,
        calendarId: e.calendarId,
        calendarName: e.calendarName,
        isSharedMeeting: e.isSharedMeeting,
        attendees: (e.attendees || []).slice(0, 10),
        htmlLink: e.htmlLink,
        meetUrl: e.meetUrl,
        priority: e.priority,
        category: e.category,
        status: e.status
      })),
      emails: (context.emails || []).slice(0, 30).map(m => ({
        id: m.id,
        senderName: m.senderName,
        sender: m.sender,
        avatar: '',
        subject: m.subject,
        snippet: (m.snippet || '').slice(0, 320),
        body: (m.body || m.snippet || '').slice(0, 500),
        receivedAt: m.receivedAt,
        localDateKey: m.localDateKey,
        urgency: m.urgency,
        category: m.category,
        spamLabel: m.spamLabel,
        spamConfidence: m.spamConfidence,
        isRead: m.isRead,
        isReplied: m.isReplied,
        classificationReason: m.classificationReason,
        webLink: m.webLink
      })),
      driveFiles: (context.driveFiles || []).slice(0, 35).map(f => ({
        id: f.id,
        name: f.name,
        fileType: f.fileType,
        fileTypeLabel: f.fileTypeLabel,
        lastModified: f.lastModified,
        modifiedBy: f.modifiedBy,
        ownerName: f.ownerName,
        ownedByMe: f.ownedByMe,
        driveLocationLabel: f.driveLocationLabel,
        sharingReason: f.sharingReason,
        avatar: '',
        size: f.size,
        sharedWithCount: f.sharedWithCount,
        sharedWithMe: f.sharedWithMe,
        parentFolderName: f.parentFolderName,
        contentAnalyzed: f.contentAnalyzed,
        aiSummary: (f.aiSummary || '').slice(0, 400),
        keyPoints: (f.keyPoints || []).slice(0, 5),
        extractedTextPreview: f.extractedTextPreview ? f.extractedTextPreview.slice(0, 1500) : undefined,
        webViewLink: f.webViewLink
      })),
      tasks: (context.tasks || []).slice(0, 25),
      conflicts: (context.conflicts || []).slice(0, 15),
      holidays: (context.holidays || []).slice(0, 15),
      holidayPreference: context.holidayPreference
    };

    const baseUrl = typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000';
    const res = await fetch(`${baseUrl}/api/assistant/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message,
        history: (history || []).slice(-8),
        context: compactContext
      }),
    });

    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }

    const json = await res.json();
    return {
      reply: json.reply,
      proposedCalendarAction: json.proposedCalendarAction || context.proposedCalendarAction || null,
      isFallback: json.isFallback || false
    };
  } catch {
    const q = (message || '').toLowerCase();
    const events = context.events || [];
    const emails = context.emails || [];
    const driveFiles = context.driveFiles || [];
    const freeSlots = context.freeSlots || [];
    const holidays = context.holidays || [];
    const dateLabel = context.targetDateLabel || 'today';

    if (context.proposedCalendarAction) {
      const p = context.proposedCalendarAction;
      return {
        reply: `Prepared ${p.includeMeet ? 'Google Meet ' : ''}schedule preview for **${p.title}** on **${p.proposedDateKey}** (${p.proposedStartTime} – ${p.proposedEndTime}). Review the confirmation card below before applying any changes.`,
        proposedCalendarAction: p,
        isFallback: true
      };
    }

    if (q.includes('holiday')) {
      if (holidays.length === 0) {
        return {
          reply: `No verified public holidays were found for **${dateLabel}** in ${context.holidayPreference?.countryName || 'your configured region'}.`,
          isFallback: true
        };
      }
      return {
        reply: `Verified public holiday on **${dateLabel}** (${holidays[0].countryName}):\n\n${holidays.map(h => `• **${h.name}** (${h.source === 'google_calendar' ? 'Google Holiday Calendar' : 'Official Holiday Registry'})`).join('\n')}`,
        isFallback: true
      };
    }

    if (q.includes('free') || q.includes('slot') || q.includes('when can i')) {
      if (freeSlots.length === 0) {
        return {
          reply: `No matching open slots found on **${dateLabel}**.`,
          isFallback: true
        };
      }
      const list = freeSlots.map((s, idx) => `${idx + 1}. **${s.startTime} – ${s.endTime}** (${s.durationMinutes} min) — ${s.reason}`).join('\n');
      return {
        reply: `Available slots on **${dateLabel}**:\n\n${list}`,
        isFallback: true
      };
    }

    if (q.includes('meeting') || q.includes('calendar') || q.includes('schedule') || q.includes('event')) {
      if (events.length === 0) {
        return {
          reply: `You have **no upcoming meetings or events** scheduled on **${dateLabel}**. Your day is clear for focused work.`,
          isFallback: true
        };
      }
      const eventList = events.map(e => `• **${e.startTime} – ${e.endTime}**: ${e.title}`).join('\n');
      return {
        reply: `Your schedule for **${dateLabel}** (${events.length} event${events.length === 1 ? '' : 's'}):\n\n${eventList}`,
        isFallback: true
      };
    }

    if (q.includes('email') || q.includes('inbox') || q.includes('attention') || q.includes('message') || q.includes('spam') || q.includes('scam')) {
      if (q.includes('spam') || q.includes('scam') || q.includes('phishing')) {
        const suspects = emails.filter(e => e.category === 'spam_suspect');
        if (suspects.length === 0) {
          return {
            reply: `No suspected spam or phishing emails were flagged for **${dateLabel}**.`,
            isFallback: true
          };
        }
        return {
          reply: `Flagged Spam & Scam Suspects (${suspects.length}) — **verify manually before taking action**:\n\n${suspects.map(s => `• **${s.senderName}** (${s.spamLabel || 'Suspicious'}): ${s.subject}`).join('\n')}`,
          isFallback: true
        };
      }
      const legitimate = emails.filter(e => e.category !== 'spam_suspect');
      const unread = legitimate.filter(e => !e.isReplied);
      if (unread.length === 0) {
        return {
          reply: `**Inbox Zero!** You have no unread or pending legitimate emails for **${dateLabel}**.`,
          isFallback: true
        };
      }
      const mailList = unread.slice(0, 5).map(m => `• **${m.senderName || m.sender}**: ${m.subject}`).join('\n');
      return {
        reply: `Priority emails for **${dateLabel}** (${unread.length} unread):\n\n${mailList}`,
        isFallback: true
      };
    }

    if (q.includes('drive') || q.includes('file') || q.includes('document')) {
      if (driveFiles.length === 0) {
        return {
          reply: "No recently modified files found in your connected Google Drive.",
          isFallback: true
        };
      }
      const fileList = driveFiles.slice(0, 5).map(f => `• **${f.name}** (Owner: ${f.ownerName || f.modifiedBy}, ${f.driveLocationLabel || 'Drive'})`).join('\n');
      return {
        reply: `Accessible Google Drive files:\n\n${fileList}`,
        isFallback: true
      };
    }

    return {
      reply: `Workspace overview for **${dateLabel}**:\n\n• **Calendar:** ${events.length} scheduled event${events.length === 1 ? '' : 's'}\n• **Inbox (All Priority):** ${emails.filter(e => e.category !== 'spam_suspect').length} legitimate email${emails.filter(e => e.category !== 'spam_suspect').length === 1 ? '' : 's'}\n• **Drive:** ${driveFiles.length} accessible file${driveFiles.length === 1 ? '' : 's'}`,
      isFallback: true
    };
  }
}

export async function analyzeDriveFileWithGemini(params: {
  fileName: string;
  fileTypeLabel?: string;
  contentText: string;
}): Promise<{ summary: string; keyPoints: string[]; isFallback: boolean }> {
  const idToken = await getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }

  const baseUrl = typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000';
  const res = await fetch(`${baseUrl}/api/drive/analyze`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fileName: params.fileName,
      fileTypeLabel: params.fileTypeLabel,
      contentText: (params.contentText || '').slice(0, 12000)
    })
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Failed to analyze file (HTTP ${res.status})`);
  }

  const data = await res.json();
  return {
    summary: data.summary,
    keyPoints: data.keyPoints || [],
    isFallback: Boolean(data.isFallback)
  };
}

/**
 * Generates an independent fallback draft clearly differentiated by style and honoring user instructions if server is unreachable.
 */
export function buildStyleDistinctFallbackDraft(
  email: Pick<EmailItem, 'senderName' | 'subject' | 'snippet' | 'body'>,
  tone: 'professional' | 'direct' | 'warm',
  userNote: string = ''
): string {
  return buildConditionAwareFallbackDraft(email, tone, userNote);
}

export async function generateDraftReply(
  email: EmailItem,
  tone: 'professional' | 'direct' | 'warm' = 'professional',
  userNote: string = ''
): Promise<{ draft: string; isFallback: boolean }> {
  const cleanedSubject = decodeHtmlEntities(email.subject);
  const cleanedBody = cleanEmailDisplayText(email.body, email.snippet);
  const cleanedSnippet = cleanEmailSnippet(email.snippet, cleanedBody);

  try {
    const idToken = await getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const baseUrl = typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000';
    const res = await fetch(`${baseUrl}/api/draft-reply`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: {
          id: email.id,
          sender: email.sender,
          senderName: decodeHtmlEntities(email.senderName),
          subject: cleanedSubject,
          snippet: cleanedSnippet.slice(0, 400),
          body: cleanedBody.slice(0, 2200)
        },
        tone,
        userNote: (userNote || '').slice(0, 600)
      }),
    });

    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }

    const json = await res.json();
    return { draft: json.draft, isFallback: json.isFallback || false };
  } catch {
    return {
      draft: buildStyleDistinctFallbackDraft(
        { ...email, subject: cleanedSubject, snippet: cleanedSnippet, body: cleanedBody },
        tone,
        userNote
      ),
      isFallback: true
    };
  }
}

export async function generateDistinctDraftReplies(
  email: EmailItem,
  userNote: string = ''
): Promise<{
  drafts: { professional: string; direct: string; warm: string };
  isFallback: boolean;
}> {
  const cleanedSubject = decodeHtmlEntities(email.subject);
  const cleanedBody = cleanEmailDisplayText(email.body, email.snippet);
  const cleanedSnippet = cleanEmailSnippet(email.snippet, cleanedBody);

  try {
    const idToken = await getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const baseUrl = typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000';
    const res = await fetch(`${baseUrl}/api/draft-reply/compare`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: {
          id: email.id,
          sender: email.sender,
          senderName: decodeHtmlEntities(email.senderName),
          subject: cleanedSubject,
          snippet: cleanedSnippet.slice(0, 400),
          body: cleanedBody.slice(0, 2200)
        },
        userNote: (userNote || '').slice(0, 600)
      }),
    });

    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json.drafts?.professional && json.drafts?.direct && json.drafts?.warm) {
      return { drafts: json.drafts, isFallback: Boolean(json.isFallback) };
    }
    throw new Error('Incomplete comparison drafts');
  } catch {
    const cleanEmailObj = { ...email, subject: cleanedSubject, snippet: cleanedSnippet, body: cleanedBody };
    return {
      drafts: {
        professional: buildStyleDistinctFallbackDraft(cleanEmailObj, 'professional', userNote),
        direct: buildStyleDistinctFallbackDraft(cleanEmailObj, 'direct', userNote),
        warm: buildStyleDistinctFallbackDraft(cleanEmailObj, 'warm', userNote)
      },
      isFallback: true
    };
  }
}

/**
 * Extracts meeting purpose, suggested date/time, and participants from an email via Gemini.
 */
export async function extractMeetingFromEmail(params: {
  email: EmailItem;
  todayDateKey: string;
  timeZone: string;
}): Promise<{ suggestion: ExtractedMeetingSuggestion; isFallback: boolean }> {
  const { email, todayDateKey, timeZone } = params;

  const buildLocalFallback = (): ExtractedMeetingSuggestion => {
    const validSenderEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.sender) ? email.sender : '';
    const cleanSubject = (email.subject || 'Follow-up Discussion').replace(/^(re|fwd|urgent):\s*/i, '').trim();
    return {
      title: `Meet: ${cleanSubject}`.slice(0, 80),
      purpose: (email.classificationReason || email.snippet || cleanSubject).slice(0, 220),
      suggestedDateKey: email.localDateKey || todayDateKey,
      durationMinutes: 30,
      participants: validSenderEmail ? [{ name: email.senderName, email: validSenderEmail }] : [],
      sourceEmailId: email.id
    };
  };

  try {
    const idToken = await getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }

    const baseUrl = typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000';
    const res = await fetch(`${baseUrl}/api/emails/extract-meeting`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: {
          id: email.id,
          sender: email.sender,
          senderName: email.senderName,
          subject: email.subject,
          snippet: (email.snippet || '').slice(0, 400),
          body: (email.body || email.snippet || '').slice(0, 1800),
          localDateKey: email.localDateKey
        },
        todayDateKey,
        timeZone
      })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.suggestion) {
      return { suggestion: data.suggestion, isFallback: Boolean(data.isFallback) };
    }
    return { suggestion: buildLocalFallback(), isFallback: true };
  } catch {
    return { suggestion: buildLocalFallback(), isFallback: true };
  }
}
