import { EventTemporalStatus } from '../types/dayflow';

/**
 * Returns the user's actual local IANA timezone (e.g., "America/Los_Angeles", "Asia/Kolkata").
 */
export function getUserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Formats a Date object into a local calendar key 'YYYY-MM-DD' without UTC shift bugs.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a 'YYYY-MM-DD' string into a local Date at midnight (00:00:00.000).
 */
export function parseLocalDateKey(dateKey: string): Date {
  const parts = (dateKey || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

/**
 * Shifts a 'YYYY-MM-DD' date key by deltaDays in local calendar math.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateKey(d);
}

/**
 * Returns exact local day start/end boundaries for Google Calendar & Gmail API queries.
 */
export function getLocalDayBounds(dateKey: string): {
  dateKey: string;
  start: Date;
  end: Date;
  timeMinISO: string;
  timeMaxISO: string;
  epochStartSec: number;
  epochEndSec: number;
} {
  const base = parseLocalDateKey(dateKey);
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0);
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59, 59, 999);
  return {
    dateKey: getLocalDateKey(start),
    start,
    end,
    timeMinISO: start.toISOString(),
    timeMaxISO: end.toISOString(),
    epochStartSec: Math.floor(start.getTime() / 1000),
    epochEndSec: Math.floor(end.getTime() / 1000)
  };
}

/**
 * Human-readable date label distinguishing Today / Yesterday / Tomorrow.
 */
export function formatDateDisplay(dateKey: string, now: Date = new Date()): string {
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const tomorrowKey = shiftDateKey(todayKey, 1);

  const d = parseLocalDateKey(dateKey);
  const formatted = d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  if (dateKey === todayKey) return `Today — ${formatted}`;
  if (dateKey === yesterdayKey) return `Yesterday — ${formatted}`;
  if (dateKey === tomorrowKey) return `Tomorrow — ${formatted}`;
  return formatted;
}

/**
 * Converts "HH:MM" (24h) to minutes since midnight.
 */
export function timeToMinutes(hhmm: string): number {
  const match = (hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return -1;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

/**
 * Converts minutes since midnight to "HH:MM" (24h).
 */
export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats "HH:MM" into friendly 12h display (e.g. "2:30 PM").
 */
export function formatTime12h(hhmm: string): string {
  if (!hhmm || hhmm.toLowerCase().includes('all')) return 'All Day';
  const mins = timeToMinutes(hhmm);
  if (mins < 0) return hhmm;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Computes duration in minutes and a readable label.
 */
export function computeDurationInfo(startTime: string, endTime: string, isAllDay?: boolean): {
  durationMinutes: number;
  durationLabel: string;
} {
  if (isAllDay) {
    return { durationMinutes: 1440, durationLabel: 'All day' };
  }
  const s = timeToMinutes(startTime);
  const e = timeToMinutes(endTime);
  if (s >= 0 && e > s) {
    const diff = e - s;
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    if (hrs > 0 && mins > 0) return { durationMinutes: diff, durationLabel: `${hrs} hr ${mins} min` };
    if (hrs > 0) return { durationMinutes: diff, durationLabel: `${hrs} hr${hrs > 1 ? 's' : ''}` };
    return { durationMinutes: diff, durationLabel: `${mins} min` };
  }
  return { durationMinutes: 60, durationLabel: '1 hr' };
}

/**
 * Determines whether an event on dateKey is all_day, upcoming, ongoing, or completed
 * relative to the current local date and time.
 */
export function getEventTemporalStatus(
  dateKey: string,
  startTime: string,
  endTime: string,
  isAllDay?: boolean,
  now: Date = new Date()
): EventTemporalStatus {
  if (isAllDay) return 'all_day';

  const todayKey = getLocalDateKey(now);
  if (dateKey < todayKey) return 'completed';
  if (dateKey > todayKey) return 'upcoming';

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const s = timeToMinutes(startTime);
  const e = timeToMinutes(endTime);

  if (s < 0 || e < 0) return 'upcoming';
  if (nowMins < s) return 'upcoming';
  if (nowMins >= s && nowMins < e) return 'ongoing';
  return 'completed';
}

/**
 * Constructs a local ISO-8601 timestamp with timezone offset (e.g., 2026-11-14T18:00:00-08:00)
 * suitable for Google Calendar event creation/updates.
 */
export function buildLocalIsoDateTime(dateKey: string, timeHHMM: string): string {
  const base = parseLocalDateKey(dateKey);
  const [h, m] = timeHHMM.split(':').map(Number);
  base.setHours(h || 0, m || 0, 0, 0);

  const offsetMin = -base.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = String(Math.floor(absMin / 60)).padStart(2, '0');
  const offM = String(absMin % 60).padStart(2, '0');

  const yyyy = base.getFullYear();
  const mm = String(base.getMonth() + 1).padStart(2, '0');
  const dd = String(base.getDate()).padStart(2, '0');
  const hh = String(base.getHours()).padStart(2, '0');
  const mi = String(base.getMinutes()).padStart(2, '0');

  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:00${sign}${offH}:${offM}`;
}

/**
 * Resolves natural language date references ("today", "tomorrow", "yesterday", "nov 15")
 * into a local YYYY-MM-DD dateKey.
 */
export function resolveDateFromText(text: string, referenceNow: Date = new Date()): string {
  const lower = (text || '').toLowerCase();
  const todayKey = getLocalDateKey(referenceNow);

  if (lower.includes('tomorrow')) return shiftDateKey(todayKey, 1);
  if (lower.includes('yesterday')) return shiftDateKey(todayKey, -1);
  if (lower.includes('next week')) return shiftDateKey(todayKey, 7);

  // Explicit ISO date YYYY-MM-DD
  const isoMatch = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  return todayKey;
}
