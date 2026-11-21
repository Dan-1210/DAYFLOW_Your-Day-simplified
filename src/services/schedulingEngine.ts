import { CalendarEvent, CalendarProposal, TimeSlotSuggestion } from '../types/dayflow';
import {
  timeToMinutes,
  minutesToTime,
  formatTime12h,
  getLocalDateKey,
  computeDurationInfo
} from './dateContextService';

export interface SlotSearchOptions {
  dateKey: string;
  durationMinutes: number;
  afterTime?: string;      // e.g. "14:00"
  beforeTime?: string;     // e.g. "21:00"
  preferredWindow?: 'morning' | 'afternoon' | 'evening' | 'any';
  workStart?: string;      // default "08:00"
  workEnd?: string;        // default "21:30"
  bufferMinutes?: number;  // default 10 min break between events
  excludeEventIds?: string[];
  now?: Date;
}

/**
 * Checks whether a proposed [startTime, endTime] overlaps any existing timed event on the given date.
 */
export function detectOverlapsForProposedTime(
  existingEvents: CalendarEvent[],
  dateKey: string,
  startTime: string,
  endTime: string,
  excludeEventIds: string[] = []
): CalendarEvent[] {
  const propStart = timeToMinutes(startTime);
  const propEnd = timeToMinutes(endTime);
  if (propStart < 0 || propEnd <= propStart) return [];

  return existingEvents.filter((evt) => {
    if (excludeEventIds.includes(evt.id)) return false;
    if (evt.isAllDay) return false;
    if (evt.dateKey && evt.dateKey !== dateKey) return false;
    const evtStart = timeToMinutes(evt.startTime);
    const evtEnd = timeToMinutes(evt.endTime);
    if (evtStart < 0 || evtEnd <= evtStart) return false;
    return propStart < evtEnd && evtStart < propEnd;
  });
}

/**
 * Deterministically finds genuine free time slots in the user's calendar.
 * Never fabricates availability or ignores existing timed commitments.
 */
export function findAvailableTimeSlots(
  existingEvents: CalendarEvent[],
  options: SlotSearchOptions
): TimeSlotSuggestion[] {
  const {
    dateKey,
    durationMinutes = 60,
    afterTime,
    beforeTime,
    preferredWindow = 'any',
    workStart = '08:00',
    workEnd = '21:30',
    bufferMinutes = 10,
    excludeEventIds = [],
    now = new Date()
  } = options;

  let windowStart = timeToMinutes(workStart);
  let windowEnd = timeToMinutes(workEnd);

  if (preferredWindow === 'morning') {
    windowStart = Math.max(windowStart, 8 * 60);
    windowEnd = Math.min(windowEnd, 12 * 60);
  } else if (preferredWindow === 'afternoon') {
    windowStart = Math.max(windowStart, 12 * 60);
    windowEnd = Math.min(windowEnd, 17 * 60);
  } else if (preferredWindow === 'evening') {
    windowStart = Math.max(windowStart, 17 * 60);
    windowEnd = Math.min(windowEnd, 22 * 60);
  }

  if (afterTime) {
    const a = timeToMinutes(afterTime);
    if (a >= 0) windowStart = Math.max(windowStart, a);
  }
  if (beforeTime) {
    const b = timeToMinutes(beforeTime);
    if (b >= 0) windowEnd = Math.min(windowEnd, b);
  }

  // If searching for today, do not suggest slots in the past
  const todayKey = getLocalDateKey(now);
  if (dateKey === todayKey) {
    const currentMins = now.getHours() * 60 + now.getMinutes();
    // Round up to next 15-minute increment
    const nextQuarter = Math.ceil((currentMins + 5) / 15) * 15;
    windowStart = Math.max(windowStart, nextQuarter);
  }

  if (windowEnd - windowStart < durationMinutes) {
    return [];
  }

  // Collect busy intervals on dateKey
  const busyIntervals: { start: number; end: number; title: string }[] = [];
  for (const evt of existingEvents) {
    if (excludeEventIds.includes(evt.id)) continue;
    if (evt.isAllDay) continue;
    if (evt.dateKey && evt.dateKey !== dateKey) continue;
    const s = timeToMinutes(evt.startTime);
    const e = timeToMinutes(evt.endTime);
    if (s >= 0 && e > s) {
      busyIntervals.push({
        start: Math.max(0, s - bufferMinutes),
        end: Math.min(24 * 60, e + bufferMinutes),
        title: evt.title
      });
    }
  }

  // Sort & merge overlapping busy intervals
  busyIntervals.sort((a, b) => a.start - b.start);
  const mergedBusy: { start: number; end: number }[] = [];
  for (const interval of busyIntervals) {
    if (mergedBusy.length === 0 || interval.start > mergedBusy[mergedBusy.length - 1].end) {
      mergedBusy.push({ start: interval.start, end: interval.end });
    } else {
      mergedBusy[mergedBusy.length - 1].end = Math.max(mergedBusy[mergedBusy.length - 1].end, interval.end);
    }
  }

  // Compute free gaps inside [windowStart, windowEnd]
  const freeGaps: { start: number; end: number }[] = [];
  let cursor = windowStart;

  for (const busy of mergedBusy) {
    if (busy.end <= cursor) continue;
    if (busy.start >= windowEnd) break;
    if (busy.start > cursor) {
      freeGaps.push({ start: cursor, end: Math.min(busy.start, windowEnd) });
    }
    cursor = Math.max(cursor, busy.end);
  }

  if (cursor < windowEnd) {
    freeGaps.push({ start: cursor, end: windowEnd });
  }

  // Generate clean candidate slots aligned to 15/30 min boundaries
  const suggestions: TimeSlotSuggestion[] = [];
  for (const gap of freeGaps) {
    const gapLen = gap.end - gap.start;
    if (gapLen < durationMinutes) continue;

    // Align start to nearest 15 mins
    const alignedStart = Math.ceil(gap.start / 15) * 15;
    if (alignedStart + durationMinutes <= gap.end) {
      const slotStartStr = minutesToTime(alignedStart);
      const slotEndStr = minutesToTime(alignedStart + durationMinutes);
      suggestions.push({
        dateKey,
        startTime: slotStartStr,
        endTime: slotEndStr,
        durationMinutes,
        score: gapLen >= durationMinutes + 30 ? 95 : 85,
        reason: gapLen >= durationMinutes + 60
          ? `Open ${Math.floor(gapLen / 60)}h+ window with buffer before your next commitment.`
          : `Clean ${durationMinutes}-minute gap between scheduled events with ${bufferMinutes}m break buffer.`
      });
    }

    // If gap is very large (e.g., > 3 hours), also offer a mid-gap option
    if (gapLen >= durationMinutes * 3 && suggestions.length < 4) {
      const midStart = Math.floor((gap.start + gap.end - durationMinutes) / 2 / 30) * 30;
      if (midStart > alignedStart + 60 && midStart + durationMinutes <= gap.end) {
        suggestions.push({
          dateKey,
          startTime: minutesToTime(midStart),
          endTime: minutesToTime(midStart + durationMinutes),
          durationMinutes,
          score: 88,
          reason: `Well-spaced alternative slot inside an open ${Math.round(gapLen / 60)}-hour block.`
        });
      }
    }
  }

  return suggestions.slice(0, 5);
}

/**
 * Classifies whether an event involves other people (shared meeting)
 * vs an individual/personal task or study block.
 */
export function isSharedCalendarEvent(event: CalendarEvent): {
  isShared: boolean;
  otherAttendees: CalendarEvent['attendees'];
} {
  const otherAttendees = (event.attendees || []).filter((a) => {
    if (a.self) return false;
    if (a.email && a.email.includes('calendar@dayflow.app')) return false;
    return Boolean(a.email || a.name);
  });

  // Also check organizer heuristic if attendees list is empty
  return {
    isShared: otherAttendees.length > 0,
    otherAttendees
  };
}

/**
 * Parses user-supplied scheduling conditions (e.g., "after 2 PM", "in the evening", "morning", "don't disturb my college meeting")
 */
export function parseSchedulingConditions(query: string): {
  afterTime?: string;
  beforeTime?: string;
  preferredWindow: 'morning' | 'afternoon' | 'evening' | 'any';
  durationMinutes: number;
  protectedKeywords: string[];
} {
  const q = (query || '').toLowerCase();

  let preferredWindow: 'morning' | 'afternoon' | 'evening' | 'any' = 'any';
  if (q.includes('morning')) preferredWindow = 'morning';
  else if (q.includes('afternoon')) preferredWindow = 'afternoon';
  else if (q.includes('evening') || q.includes('tonight')) preferredWindow = 'evening';

  // Extract explicit "after X PM/AM" or "before X PM/AM"
  let afterTime: string | undefined;
  let beforeTime: string | undefined;

  const afterMatch = q.match(/after\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (afterMatch) {
    let h = parseInt(afterMatch[1], 10);
    const m = afterMatch[2] ? parseInt(afterMatch[2], 10) : 0;
    const ampm = (afterMatch[3] || '').toLowerCase();
    if (ampm === 'pm' && h < 12) h += 12;
    else if (ampm === 'am' && h === 12) h = 0;
    else if (!ampm && h >= 1 && h <= 7) h += 12;
    afterTime = minutesToTime(h * 60 + m);
  }

  const beforeMatch = q.match(/before\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (beforeMatch) {
    let h = parseInt(beforeMatch[1], 10);
    const m = beforeMatch[2] ? parseInt(beforeMatch[2], 10) : 0;
    const ampm = (beforeMatch[3] || '').toLowerCase();
    if (ampm === 'pm' && h < 12) h += 12;
    else if (ampm === 'am' && h === 12) h = 0;
    else if (!ampm && h >= 1 && h <= 7) h += 12;
    beforeTime = minutesToTime(h * 60 + m);
  }

  // Extract duration: "30 min", "30-minute", "1 hour", "one hour", "2 hours", "90 min"
  let durationMinutes = 60;
  const minMatch = q.match(/(\d+)\s*[-\s]?(?:min|minute|minutes)/i);
  const hrMatch = q.match(/(\d+(?:\.\d+)?)\s*[-\s]?(?:hr|hrs|hour|hours)/i);
  if (minMatch) {
    durationMinutes = Math.max(15, Math.min(240, parseInt(minMatch[1], 10)));
  } else if (hrMatch) {
    durationMinutes = Math.max(15, Math.min(360, Math.round(parseFloat(hrMatch[1]) * 60)));
  } else if (q.includes('half an hour') || q.includes('half hour')) {
    durationMinutes = 30;
  } else if (q.includes('one hour') || q.includes('one-hour')) {
    durationMinutes = 60;
  }

  // Protected keywords from "don't disturb X" / "keep X"
  const protectedKeywords: string[] = [];
  const protectMatch = q.match(/(?:don'?t\s+(?:disturb|touch|move|change)|keep|preserve)\s+(?:my\s+)?([a-z0-9\s]{3,40})/i);
  if (protectMatch && protectMatch[1]) {
    protectedKeywords.push(protectMatch[1].trim());
  }

  return {
    afterTime,
    beforeTime,
    preferredWindow,
    durationMinutes,
    protectedKeywords
  };
}

/**
 * Evaluates a proposal to reschedule an event to a new slot, checking overlaps and attendee impact.
 */
export function buildRescheduleProposal(params: {
  event: CalendarEvent;
  targetDateKey: string;
  proposedStartTime: string;
  proposedEndTime: string;
  eventsOnTargetDate: CalendarEvent[];
  reason: string;
  attendeeAvailabilityVerified?: boolean;
  availabilityNote?: string;
}): CalendarProposal {
  const {
    event,
    targetDateKey,
    proposedStartTime,
    proposedEndTime,
    eventsOnTargetDate,
    reason,
    attendeeAvailabilityVerified = false,
    availabilityNote
  } = params;

  const { isShared, otherAttendees } = isSharedCalendarEvent(event);
  const conflicts = detectOverlapsForProposedTime(
    eventsOnTargetDate,
    targetDateKey,
    proposedStartTime,
    proposedEndTime,
    [event.id]
  );

  const { durationMinutes } = computeDurationInfo(proposedStartTime, proposedEndTime, false);

  const defaultAvailNote = isShared
    ? (attendeeAvailabilityVerified
        ? 'Attendee free/busy calendars were checked and show open availability.'
        : 'Attendee availability has NOT been confirmed with other participants. Moving this shared meeting could affect attendees.')
    : 'Personal activity with no external attendees impacted.';

  return {
    id: `prop-${Date.now()}-${event.id}`,
    actionType: 'reschedule',
    eventId: event.id,
    calendarId: event.calendarId || 'primary',
    title: event.title,
    originalDateKey: event.dateKey || targetDateKey,
    originalStartTime: event.startTime,
    originalEndTime: event.endTime,
    proposedDateKey: targetDateKey,
    proposedStartTime,
    proposedEndTime,
    durationMinutes,
    location: event.location,
    description: event.description,
    reason,
    isSharedMeeting: isShared,
    affectedAttendees: otherAttendees,
    attendeeAvailabilityVerified: isShared ? attendeeAvailabilityVerified : true,
    availabilityNote: availabilityNote || defaultAvailNote,
    conflictsDetected: conflicts
  };
}

/**
 * Evaluates whether two events on the user's calendar can be cleanly swapped without creating new conflicts.
 */
export function evaluateEventSwap(
  eventA: CalendarEvent,
  eventB: CalendarEvent,
  eventsOnDate: CalendarEvent[]
): {
  feasible: boolean;
  proposal?: CalendarProposal;
  explanation: string;
} {
  const sharedA = isSharedCalendarEvent(eventA);
  const sharedB = isSharedCalendarEvent(eventB);

  const durA = computeDurationInfo(eventA.startTime, eventA.endTime, eventA.isAllDay).durationMinutes;
  const durB = computeDurationInfo(eventB.startTime, eventB.endTime, eventB.isAllDay).durationMinutes;

  const sA = timeToMinutes(eventA.startTime);
  const sB = timeToMinutes(eventB.startTime);
  if (sA < 0 || sB < 0) {
    return { feasible: false, explanation: 'Both events must have timed schedules to evaluate a swap.' };
  }

  const newAEnd = minutesToTime(sB + durA);
  const newBEnd = minutesToTime(sA + durB);

  const conflictsA = detectOverlapsForProposedTime(eventsOnDate, eventB.dateKey || '', eventB.startTime, newAEnd, [eventA.id, eventB.id]);
  const conflictsB = detectOverlapsForProposedTime(eventsOnDate, eventA.dateKey || '', eventA.startTime, newBEnd, [eventA.id, eventB.id]);

  // Also check if swapped slots overlap each other
  const aNewStartM = timeToMinutes(eventB.startTime);
  const aNewEndM = aNewStartM + durA;
  const bNewStartM = timeToMinutes(eventA.startTime);
  const bNewEndM = bNewStartM + durB;
  const selfOverlap = aNewStartM < bNewEndM && bNewStartM < aNewEndM;

  if (conflictsA.length > 0 || conflictsB.length > 0 || selfOverlap) {
    return {
      feasible: false,
      explanation: `Swapping "${eventA.title}" (${formatTime12h(eventA.startTime)}) and "${eventB.title}" (${formatTime12h(eventB.startTime)}) creates an overlap with neighboring events due to duration differences.`
    };
  }

  const allAffected = [...sharedA.otherAttendees, ...sharedB.otherAttendees];
  const isShared = sharedA.isShared || sharedB.isShared;

  return {
    feasible: true,
    explanation: `Verified swap: "${eventA.title}" can move to ${formatTime12h(eventB.startTime)}–${formatTime12h(newAEnd)}, and "${eventB.title}" can move to ${formatTime12h(eventA.startTime)}–${formatTime12h(newBEnd)} with zero overlaps.`,
    proposal: {
      id: `swap-${Date.now()}`,
      actionType: 'swap',
      eventId: eventA.id,
      calendarId: eventA.calendarId || 'primary',
      title: eventA.title,
      originalDateKey: eventA.dateKey,
      originalStartTime: eventA.startTime,
      originalEndTime: eventA.endTime,
      proposedDateKey: eventB.dateKey || eventA.dateKey || '',
      proposedStartTime: eventB.startTime,
      proposedEndTime: newAEnd,
      durationMinutes: durA,
      reason: `Swap "${eventA.title}" with "${eventB.title}".`,
      isSharedMeeting: isShared,
      affectedAttendees: allAffected,
      attendeeAvailabilityVerified: !isShared,
      availabilityNote: isShared
        ? 'One or more events include external participants whose availability has NOT been verified.'
        : 'Both events are personal blocks with no external attendees impacted.',
      conflictsDetected: [],
      swapTargetEventId: eventB.id,
      swapTargetTitle: eventB.title,
      swapTargetOriginalStart: eventB.startTime,
      swapTargetOriginalEnd: eventB.endTime,
      swapTargetProposedStart: eventA.startTime,
      swapTargetProposedEnd: newBEnd
    }
  };
}
