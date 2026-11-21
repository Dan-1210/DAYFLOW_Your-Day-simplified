import { HolidayPreference, PublicHoliday } from '../types/dayflow';
import { getLocalDayBounds, getUserTimeZone } from './dateContextService';

export interface SupportedCountry {
  code: string;
  name: string;
  googleHolidayCalendarId: string;
  regions?: string[];
}

export const SUPPORTED_COUNTRIES: SupportedCountry[] = [
  { code: 'IN', name: 'India', googleHolidayCalendarId: 'en.indian#holiday@group.v.calendar.google.com', regions: ['All India', 'Tamil Nadu', 'Maharashtra', 'Karnataka', 'Delhi', 'Telangana', 'West Bengal'] },
  { code: 'US', name: 'United States', googleHolidayCalendarId: 'en.usa#holiday@group.v.calendar.google.com', regions: ['Federal', 'California', 'New York', 'Texas', 'Washington'] },
  { code: 'GB', name: 'United Kingdom', googleHolidayCalendarId: 'en.uk#holiday@group.v.calendar.google.com', regions: ['England & Wales', 'Scotland', 'Northern Ireland'] },
  { code: 'CA', name: 'Canada', googleHolidayCalendarId: 'en.canadian#holiday@group.v.calendar.google.com', regions: ['National', 'Ontario', 'British Columbia', 'Quebec', 'Alberta'] },
  { code: 'AU', name: 'Australia', googleHolidayCalendarId: 'en.australian#holiday@group.v.calendar.google.com', regions: ['National', 'New South Wales', 'Victoria', 'Queensland'] },
  { code: 'SG', name: 'Singapore', googleHolidayCalendarId: 'en.singapore#holiday@group.v.calendar.google.com' },
  { code: 'DE', name: 'Germany', googleHolidayCalendarId: 'en.german#holiday@group.v.calendar.google.com', regions: ['National', 'Bavaria', 'Berlin', 'North Rhine-Westphalia'] },
  { code: 'FR', name: 'France', googleHolidayCalendarId: 'en.french#holiday@group.v.calendar.google.com' },
  { code: 'JP', name: 'Japan', googleHolidayCalendarId: 'en.japanese#holiday@group.v.calendar.google.com' },
  { code: 'AE', name: 'United Arab Emirates', googleHolidayCalendarId: 'en.ae#holiday@group.v.calendar.google.com' },
  { code: 'NZ', name: 'New Zealand', googleHolidayCalendarId: 'en.new_zealand#holiday@group.v.calendar.google.com' }
];

// In-memory cache only (never persists personal data)
const nagerYearCache = new Map<string, any[]>();
const googleHolidayDateCache = new Map<string, PublicHoliday[]>();

/**
 * Infers default country from timezone or browser locale cleanly.
 */
export function inferDefaultHolidayPreference(timeZone?: string): HolidayPreference {
  const tz = (timeZone || getUserTimeZone() || '').toLowerCase();

  if (tz.includes('kolkata') || tz.includes('calcutta') || tz.includes('india')) {
    return { countryCode: 'IN', countryName: 'India', region: 'All India' };
  }
  if (tz.includes('singapore')) {
    return { countryCode: 'SG', countryName: 'Singapore' };
  }
  if (tz.includes('london') || tz.includes('belfast')) {
    return { countryCode: 'GB', countryName: 'United Kingdom', region: 'England & Wales' };
  }
  if (tz.includes('toronto') || tz.includes('vancouver') || tz.includes('montreal')) {
    return { countryCode: 'CA', countryName: 'Canada', region: 'National' };
  }
  if (tz.includes('sydney') || tz.includes('melbourne') || tz.includes('brisbane') || tz.includes('perth')) {
    return { countryCode: 'AU', countryName: 'Australia', region: 'National' };
  }
  if (tz.includes('berlin') || tz.includes('munich')) {
    return { countryCode: 'DE', countryName: 'Germany', region: 'National' };
  }
  if (tz.includes('paris')) {
    return { countryCode: 'FR', countryName: 'France' };
  }
  if (tz.includes('tokyo')) {
    return { countryCode: 'JP', countryName: 'Japan' };
  }
  if (tz.includes('dubai')) {
    return { countryCode: 'AE', countryName: 'United Arab Emirates' };
  }
  if (tz.includes('auckland')) {
    return { countryCode: 'NZ', countryName: 'New Zealand' };
  }
  if (tz.includes('america/') || tz.includes('us/')) {
    return { countryCode: 'US', countryName: 'United States', region: 'Federal' };
  }

  // Fallback to browser language region subtag if available
  if (typeof navigator !== 'undefined' && navigator.language) {
    const parts = navigator.language.split('-');
    if (parts.length >= 2) {
      const code = parts[1].toUpperCase();
      const matched = SUPPORTED_COUNTRIES.find(c => c.code === code);
      if (matched) {
        return {
          countryCode: matched.code,
          countryName: matched.name,
          region: matched.regions?.[0]
        };
      }
    }
  }

  return { countryCode: 'US', countryName: 'United States', region: 'Federal' };
}

export function getUserHolidayPreference(uid?: string | null, timeZone?: string): HolidayPreference {
  const storageKey = uid ? `dayflow_prefs_${uid}` : 'dayflow_prefs_demo';
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.holidayCountryCode) {
          const found = SUPPORTED_COUNTRIES.find(c => c.code === parsed.holidayCountryCode);
          return {
            countryCode: parsed.holidayCountryCode,
            countryName: found?.name || parsed.holidayCountryName || parsed.holidayCountryCode,
            region: parsed.holidayRegion || found?.regions?.[0]
          };
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  return inferDefaultHolidayPreference(timeZone);
}

export function saveUserHolidayPreference(uid: string | undefined | null, pref: HolidayPreference): void {
  const storageKey = uid ? `dayflow_prefs_${uid}` : 'dayflow_prefs_demo';
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed.holidayCountryCode = pref.countryCode;
      parsed.holidayCountryName = pref.countryName;
      parsed.holidayRegion = pref.region || '';
      localStorage.setItem(storageKey, JSON.stringify(parsed));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Fetches verified holidays from Google's official Public Holiday Calendar for the selected country
 * when an OAuth token is available.
 */
async function fetchGoogleHolidayCalendarForDate(
  dateKey: string,
  country: SupportedCountry,
  accessToken: string,
  timeZone?: string
): Promise<PublicHoliday[]> {
  const cacheKey = `${country.code}:${dateKey}`;
  if (googleHolidayDateCache.has(cacheKey)) {
    return googleHolidayDateCache.get(cacheKey)!;
  }

  const bounds = getLocalDayBounds(dateKey);
  const params = new URLSearchParams({
    timeMin: bounds.timeMinISO,
    timeMax: bounds.timeMaxISO,
    singleEvents: 'true',
    maxResults: '25'
  });
  if (timeZone) params.set('timeZone', timeZone);

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(country.googleHolidayCalendarId)}/events?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (!res.ok) {
    throw new Error(`Google Holiday Calendar unavailable (${res.status})`);
  }

  const data = await res.json();
  const holidays: PublicHoliday[] = [];

  for (const item of data.items || []) {
    if (item.status === 'cancelled') continue;
    const startDate = item.start?.date || (item.start?.dateTime ? item.start.dateTime.slice(0, 10) : '');
    const endDate = item.end?.date || startDate;
    if (item.start?.date && (dateKey < startDate || dateKey >= endDate)) {
      continue;
    }
    if (item.summary) {
      holidays.push({
        id: `ghol-${country.code}-${item.id || dateKey}`,
        name: item.summary,
        dateKey,
        countryCode: country.code,
        countryName: country.name,
        source: 'google_calendar',
        isNational: !String(item.description || '').toLowerCase().includes('observance')
      });
    }
  }

  googleHolidayDateCache.set(cacheKey, holidays);
  return holidays;
}

/**
 * Fetches verified public holidays from the open Nager.Date public holiday API.
 * Strictly authoritative — returns empty array on unsupported regions or network errors rather than inventing holidays.
 */
async function fetchNagerHolidaysForYear(year: number, countryCode: string): Promise<any[]> {
  const cacheKey = `${year}:${countryCode}`;
  if (nagerYearCache.has(cacheKey)) {
    return nagerYearCache.get(cacheKey)!;
  }

  const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${encodeURIComponent(countryCode)}`);
  if (!res.ok) {
    // 204 or 404 means country isn't covered in Nager.Date; don't throw hard
    return [];
  }
  const data = await res.json();
  if (Array.isArray(data)) {
    nagerYearCache.set(cacheKey, data);
    return data;
  }
  return [];
}

/**
 * Retrieves verified holidays for a specific date and configured country/region.
 * Combines Google's official Holiday Calendar (when signed in) and Nager.Date public holiday registry.
 * Never fabricates holidays.
 */
export async function fetchVerifiedHolidaysForDate(params: {
  dateKey: string;
  countryCode: string;
  region?: string;
  accessToken?: string | null;
  timeZone?: string;
}): Promise<{
  holidays: PublicHoliday[];
  verifiedSource: string | null;
  error?: string;
}> {
  const { dateKey, countryCode, region, accessToken, timeZone } = params;
  const country = SUPPORTED_COUNTRIES.find(c => c.code === countryCode) || {
    code: countryCode,
    name: countryCode,
    googleHolidayCalendarId: `en.${countryCode.toLowerCase()}#holiday@group.v.calendar.google.com`
  };

  const results: PublicHoliday[] = [];
  const seenNames = new Set<string>();
  const sourcesUsed: string[] = [];

  // 1. Try Google Public Holiday Calendar if authenticated with OAuth token
  if (accessToken) {
    try {
      const gHolidays = await fetchGoogleHolidayCalendarForDate(dateKey, country, accessToken, timeZone);
      sourcesUsed.push('Google Holiday Calendar');
      for (const h of gHolidays) {
        const norm = h.name.trim().toLowerCase();
        if (!seenNames.has(norm)) {
          seenNames.add(norm);
          results.push({ ...h, region: region || undefined });
        }
      }
    } catch {
      // Fall through cleanly to Nager.Date API
    }
  }

  // 2. Query Nager.Date public holiday API for official national/regional holidays
  try {
    const year = parseInt(dateKey.slice(0, 4), 10);
    if (!isNaN(year)) {
      const nagerList = await fetchNagerHolidaysForYear(year, country.code);
      if (nagerList.length > 0) {
        sourcesUsed.push('Official Public Holiday Registry');
      }
      for (const item of nagerList) {
        if (item.date !== dateKey) continue;
        const norm = String(item.name || item.localName || '').trim().toLowerCase();
        if (!norm || seenNames.has(norm)) continue;
        seenNames.add(norm);
        results.push({
          id: `nager-${country.code}-${dateKey}-${norm.replace(/\s+/g, '-')}`,
          name: item.name || item.localName,
          localName: item.localName && item.localName !== item.name ? item.localName : undefined,
          dateKey,
          countryCode: country.code,
          countryName: country.name,
          region: Array.isArray(item.counties) && item.counties.length > 0
            ? item.counties.join(', ')
            : (region || undefined),
          source: 'nager_date',
          isNational: Boolean(item.global)
        });
      }
    }
  } catch (err: any) {
    if (sourcesUsed.length === 0) {
      return {
        holidays: [],
        verifiedSource: null,
        error: err?.message || 'Could not reach holiday registry.'
      };
    }
  }

  return {
    holidays: results,
    verifiedSource: sourcesUsed.length > 0 ? sourcesUsed.join(' + ') : null
  };
}
