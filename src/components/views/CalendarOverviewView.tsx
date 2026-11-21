import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  Video,
  Clock,
  Users,
  MapPin,
  AlertCircle,
  Sparkles,
  Plus,
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ExternalLink,
  ShieldAlert,
  Lock,
  CalendarClock,
  ArrowRight,
  X,
  User as UserIcon,
  Flag,
  Copy
} from 'lucide-react';
import {
  CalendarEvent,
  CalendarListEntry,
  CalendarProposal,
  HolidayPreference,
  PublicHoliday,
  ScheduleConflict,
  TimeSlotSuggestion
} from '../../types/dayflow';
import {
  formatDateDisplay,
  shiftDateKey,
  timeToMinutes,
  minutesToTime,
  formatTime12h
} from '../../services/dateContextService';
import {
  detectOverlapsForProposedTime,
  findAvailableTimeSlots,
  buildRescheduleProposal
} from '../../services/schedulingEngine';
import { SUPPORTED_COUNTRIES } from '../../services/holidayService';

interface CalendarOverviewViewProps {
  events: CalendarEvent[];
  conflicts: ScheduleConflict[];
  calendars?: CalendarListEntry[];
  holidays?: PublicHoliday[];
  holidaySource?: string | null;
  holidayPreference?: HolidayPreference;
  selectedDateKey: string;
  todayDateKey: string;
  timeZone: string;
  hasWriteAccess?: boolean;
  isDemoMode?: boolean;
  isRefreshing?: boolean;
  onChangeDate: (dateKey: string) => void;
  onChangeHolidayPreference?: (pref: HolidayPreference) => void;
  onRefreshCalendar: () => void;
  onResolveConflict: (conflictId: string, resolutionAction: 'reschedule_design' | 'delegate') => void;
  onRequestCalendarWriteScope?: () => Promise<boolean>;
  onFetchEventsForDate?: (dateKey: string) => Promise<CalendarEvent[]>;
  onCheckFreeBusy?: (attendeeEmails: string[], dateKey: string) => Promise<{ verified: boolean; note: string }>;
  onCreateEventConfirmed: (payload: {
    calendarId: string;
    title: string;
    dateKey: string;
    startTime: string;
    endTime: string;
    description?: string;
    location?: string;
    includeMeet?: boolean;
    attendees?: string[];
    sendUpdates?: 'all' | 'externalOnly' | 'none';
  }) => Promise<{ success: boolean; meetUrl?: string; error?: string; needsWriteScope?: boolean }>;
  onUpdateEventConfirmed: (payload: {
    calendarId: string;
    eventId: string;
    dateKey: string;
    startTime: string;
    endTime: string;
  }) => Promise<{ success: boolean; error?: string; needsWriteScope?: boolean }>;
}

export const CalendarOverviewView: React.FC<CalendarOverviewViewProps> = ({
  events,
  conflicts,
  calendars = [{ id: 'primary', summary: 'Primary Calendar', primary: true, accessRole: 'owner' }],
  holidays = [],
  holidaySource = null,
  holidayPreference,
  selectedDateKey,
  todayDateKey,
  timeZone,
  hasWriteAccess = false,
  isDemoMode = false,
  isRefreshing = false,
  onChangeDate,
  onChangeHolidayPreference,
  onRefreshCalendar,
  onResolveConflict,
  onRequestCalendarWriteScope,
  onFetchEventsForDate,
  onCheckFreeBusy,
  onCreateEventConfirmed,
  onUpdateEventConfirmed
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'ongoing' | 'completed' | 'all_day'>('all');

  // Add Event Modal & 2-Step Preview State (with Google Meet & Attendees)
  const [showAddEventModal, setShowAddEventModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDateKey, setNewDateKey] = useState(selectedDateKey);
  const [newStart, setNewStart] = useState('18:00');
  const [newEnd, setNewEnd] = useState('19:00');
  const [newLocation, setNewLocation] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCalendarId, setNewCalendarId] = useState('primary');
  const [newIncludeMeet, setNewIncludeMeet] = useState(false);
  const [newAttendeesText, setNewAttendeesText] = useState('');
  const [newSendInvites, setNewSendInvites] = useState(false);
  const [isCheckingConflicts, setIsCheckingConflicts] = useState(false);
  const [addPreviewOverlaps, setAddPreviewOverlaps] = useState<CalendarEvent[]>([]);
  const [addAlternativeSlots, setAddAlternativeSlots] = useState<TimeSlotSuggestion[]>([]);
  const [showAddPreviewStep, setShowAddPreviewStep] = useState(false);
  const [addSaveError, setAddSaveError] = useState<string | null>(null);
  const [addNeedsWriteScope, setAddNeedsWriteScope] = useState(false);
  const [isSavingEvent, setIsSavingEvent] = useState(false);

  // Confirmed Created Meet Link Banner
  const [recentCreatedEventBanner, setRecentCreatedEventBanner] = useState<{
    title: string;
    dateKey: string;
    meetUrl?: string;
  } | null>(null);
  const [copiedMeetLink, setCopiedMeetLink] = useState(false);

  // Free Slot Finder & Reschedule Planner Drawer
  const [showSlotFinder, setShowSlotFinder] = useState(false);
  const [slotDuration, setSlotDuration] = useState<number>(60);
  const [slotWindow, setSlotWindow] = useState<'any' | 'morning' | 'afternoon' | 'evening'>('any');
  const [slotAfterTime, setSlotAfterTime] = useState<string>('');
  const [targetRescheduleEvent, setTargetRescheduleEvent] = useState<CalendarEvent | null>(null);

  // Change Preview & Confirmation Modal (Reschedule)
  const [activeProposal, setActiveProposal] = useState<CalendarProposal | null>(null);
  const [isCheckingFreeBusy, setIsCheckingFreeBusy] = useState(false);
  const [isApplyingProposal, setIsApplyingProposal] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [proposalNeedsWriteScope, setProposalNeedsWriteScope] = useState(false);
  const [isGrantingWrite, setIsGrantingWrite] = useState(false);

  const yesterdayKey = shiftDateKey(todayDateKey, -1);
  const tomorrowKey = shiftDateKey(todayDateKey, 1);

  const statusCounts = useMemo(() => {
    return {
      all: events.length,
      all_day: events.filter((e) => e.temporalStatus === 'all_day' || e.isAllDay).length,
      ongoing: events.filter((e) => e.temporalStatus === 'ongoing').length,
      upcoming: events.filter((e) => e.temporalStatus === 'upcoming').length,
      completed: events.filter((e) => e.temporalStatus === 'completed').length
    };
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (statusFilter === 'all') return events;
    return events.filter((e) => e.temporalStatus === statusFilter);
  }, [events, statusFilter]);

  const writableCalendars = useMemo(() => {
    const filtered = calendars.filter(
      (c) => !c.accessRole || c.accessRole === 'owner' || c.accessRole === 'writer'
    );
    return filtered.length > 0 ? filtered : [{ id: 'primary', summary: 'Primary Calendar', primary: true }];
  }, [calendars]);

  const computedFreeSlots = useMemo(() => {
    return findAvailableTimeSlots(events, {
      dateKey: selectedDateKey,
      durationMinutes: targetRescheduleEvent?.durationMinutes || slotDuration,
      preferredWindow: slotWindow,
      afterTime: slotAfterTime || undefined,
      excludeEventIds: targetRescheduleEvent ? [targetRescheduleEvent.id] : []
    });
  }, [events, selectedDateKey, slotDuration, slotWindow, slotAfterTime, targetRescheduleEvent]);

  const parsedAttendees = useMemo(() => {
    return newAttendeesText
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  }, [newAttendeesText]);

  const applyDurationToNewEvent = (mins: number) => {
    const s = timeToMinutes(newStart);
    if (s >= 0) {
      setNewEnd(minutesToTime(s + mins));
    }
  };

  const openAddModalWithDefaults = (prefillStart?: string, prefillEnd?: string, withMeet = false) => {
    setNewDateKey(selectedDateKey);
    if (prefillStart && prefillEnd) {
      setNewStart(prefillStart);
      setNewEnd(prefillEnd);
    }
    setNewIncludeMeet(withMeet);
    setNewAttendeesText('');
    setNewSendInvites(false);
    setShowAddPreviewStep(false);
    setAddPreviewOverlaps([]);
    setAddSaveError(null);
    setAddNeedsWriteScope(false);
    setShowAddEventModal(true);
  };

  const handlePreviewNewEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setIsCheckingConflicts(true);
    setAddSaveError(null);
    setAddNeedsWriteScope(false);

    try {
      let targetDayEvents = events;
      if (newDateKey !== selectedDateKey && onFetchEventsForDate) {
        targetDayEvents = await onFetchEventsForDate(newDateKey);
      }

      const overlaps = detectOverlapsForProposedTime(targetDayEvents, newDateKey, newStart, newEnd);
      setAddPreviewOverlaps(overlaps);

      if (overlaps.length > 0) {
        const sM = timeToMinutes(newStart);
        const eM = timeToMinutes(newEnd);
        const dur = sM >= 0 && eM > sM ? eM - sM : 60;
        setAddAlternativeSlots(
          findAvailableTimeSlots(targetDayEvents, {
            dateKey: newDateKey,
            durationMinutes: dur
          })
        );
      } else {
        setAddAlternativeSlots([]);
      }

      setShowAddPreviewStep(true);
    } finally {
      setIsCheckingConflicts(false);
    }
  };

  const handleConfirmCreateEvent = async () => {
    setIsSavingEvent(true);
    setAddSaveError(null);
    setAddNeedsWriteScope(false);
    try {
      const savedTitle = newTitle.trim();
      const savedDate = newDateKey;
      const res = await onCreateEventConfirmed({
        calendarId: newCalendarId,
        title: savedTitle,
        dateKey: savedDate,
        startTime: newStart,
        endTime: newEnd,
        description: newDescription.trim() || undefined,
        location: newLocation.trim() || (newIncludeMeet ? 'Google Meet' : undefined),
        includeMeet: newIncludeMeet,
        attendees: parsedAttendees,
        sendUpdates: newSendInvites && parsedAttendees.length > 0 ? 'all' : 'none'
      });

      if (res.success) {
        setRecentCreatedEventBanner({
          title: savedTitle,
          dateKey: savedDate,
          meetUrl: res.meetUrl
        });
        setNewTitle('');
        setNewLocation('');
        setNewDescription('');
        setNewAttendeesText('');
        setNewIncludeMeet(false);
        setNewSendInvites(false);
        setShowAddPreviewStep(false);
        setShowAddEventModal(false);
      } else {
        if (res.needsWriteScope) setAddNeedsWriteScope(true);
        setAddSaveError(res.error || 'Could not create event.');
      }
    } finally {
      setIsSavingEvent(false);
    }
  };

  const handleSelectSlotForReschedule = async (evt: CalendarEvent, slot: TimeSlotSuggestion) => {
    setIsCheckingFreeBusy(true);
    setProposalError(null);
    setProposalNeedsWriteScope(false);

    let verified = false;
    let availNote: string | undefined;

    const otherEmails = (evt.attendees || []).filter((a) => !a.self && a.email).map((a) => a.email);
    if (otherEmails.length > 0 && onCheckFreeBusy && !isDemoMode) {
      const fb = await onCheckFreeBusy(otherEmails, slot.dateKey);
      verified = fb.verified;
      availNote = fb.note;
    }

    const proposal = buildRescheduleProposal({
      event: evt,
      targetDateKey: slot.dateKey,
      proposedStartTime: slot.startTime,
      proposedEndTime: slot.endTime,
      eventsOnTargetDate: events,
      reason: slot.reason,
      attendeeAvailabilityVerified: verified,
      availabilityNote: availNote
    });

    setActiveProposal(proposal);
    setIsCheckingFreeBusy(false);
  };

  const handleConfirmRescheduleProposal = async () => {
    if (!activeProposal || !activeProposal.eventId) return;
    setIsApplyingProposal(true);
    setProposalError(null);
    setProposalNeedsWriteScope(false);

    try {
      const res = await onUpdateEventConfirmed({
        calendarId: activeProposal.calendarId || 'primary',
        eventId: activeProposal.eventId,
        dateKey: activeProposal.proposedDateKey,
        startTime: activeProposal.proposedStartTime,
        endTime: activeProposal.proposedEndTime
      });

      if (res.success) {
        setActiveProposal(null);
        setTargetRescheduleEvent(null);
      } else {
        if (res.needsWriteScope) setProposalNeedsWriteScope(true);
        setProposalError(res.error || 'Failed to update Google Calendar event.');
      }
    } finally {
      setIsApplyingProposal(false);
    }
  };

  const handleGrantWritePermission = async () => {
    if (!onRequestCalendarWriteScope) return;
    setIsGrantingWrite(true);
    try {
      const granted = await onRequestCalendarWriteScope();
      if (granted) {
        setAddNeedsWriteScope(false);
        setProposalNeedsWriteScope(false);
        setAddSaveError(null);
        setProposalError(null);
      }
    } finally {
      setIsGrantingWrite(false);
    }
  };

  const getTemporalBadge = (evt: CalendarEvent) => {
    switch (evt.temporalStatus) {
      case 'all_day':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
            All-Day
          </span>
        );
      case 'ongoing':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 animate-pulse">
            Ongoing Now
          </span>
        );
      case 'completed':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
            Completed
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
            Upcoming
          </span>
        );
    }
  };

  const activeCountryConfig = SUPPORTED_COUNTRIES.find(
    (c) => c.code === holidayPreference?.countryCode
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* View Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Calendar &amp; Daily Planner
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-2 shrink-0">
          <button
            onClick={onRefreshCalendar}
            disabled={isRefreshing}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-600' : 'text-slate-500'}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => {
              setTargetRescheduleEvent(null);
              setShowSlotFinder(!showSlotFinder);
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
              showSlotFinder
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white hover:bg-slate-50 text-indigo-700 border-indigo-200'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Find Free Slots</span>
          </button>
          <button
            onClick={() => openAddModalWithDefaults(undefined, undefined, true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <Video className="w-3.5 h-3.5" />
            <span>New Meet</span>
          </button>
          <button
            onClick={() => openAddModalWithDefaults(undefined, undefined, false)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Event</span>
          </button>
        </div>
      </div>

      {/* Confirmed Event & Google Meet Creation Banner */}
      {recentCreatedEventBanner && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-950">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>
                Saved &ldquo;{recentCreatedEventBanner.title}&rdquo; for {formatDateDisplay(recentCreatedEventBanner.dateKey)}
              </span>
            </div>
            {recentCreatedEventBanner.meetUrl && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-emerald-200">
                  {recentCreatedEventBanner.meetUrl}
                </span>
                {isDemoMode && (
                  <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                    Demo Preview Only
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {recentCreatedEventBanner.meetUrl && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(recentCreatedEventBanner.meetUrl!);
                    setCopiedMeetLink(true);
                    setTimeout(() => setCopiedMeetLink(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-200 font-bold text-emerald-800 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedMeetLink ? 'Copied Link!' : 'Copy Meet Link'}</span>
                </button>
                {!isDemoMode && (
                  <a
                    href={recentCreatedEventBanner.meetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    <Video className="w-3 h-3" />
                    <span>Join Meet</span>
                  </a>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setRecentCreatedEventBanner(null)}
              className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Date Navigation Bar */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-xl">
            <CalendarIcon className="w-3.5 h-3.5 text-indigo-600" />
            <span>{formatDateDisplay(selectedDateKey)}</span>
          </div>

          <div className="flex items-center gap-1 text-xs">
            <button
              onClick={() => onChangeDate(shiftDateKey(selectedDateKey, -1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => onChangeDate(yesterdayKey)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold border transition cursor-pointer ${
                selectedDateKey === yesterdayKey
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Yesterday
            </button>
            <button
              onClick={() => onChangeDate(todayDateKey)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold border transition cursor-pointer ${
                selectedDateKey === todayDateKey
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Today
            </button>
            <button
              onClick={() => onChangeDate(tomorrowKey)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold border transition cursor-pointer ${
                selectedDateKey === tomorrowKey
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Tomorrow
            </button>
            <button
              onClick={() => onChangeDate(shiftDateKey(selectedDateKey, 1))}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={selectedDateKey}
              onChange={(e) => {
                if (e.target.value) onChangeDate(e.target.value);
              }}
              className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Read-Only Scope Notice if write permission not yet granted */}
        {!isDemoMode && !hasWriteAccess && onRequestCalendarWriteScope && (
          <div className="flex items-center gap-2 text-xs bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl">
            <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="text-amber-900">Read-only mode active.</span>
            <button
              onClick={handleGrantWritePermission}
              disabled={isGrantingWrite}
              className="font-bold text-indigo-700 hover:underline cursor-pointer"
            >
              {isGrantingWrite ? 'Opening Consent...' : 'Enable Calendar Editing'}
            </button>
          </div>
        )}
      </div>

      {/* Verified Public Holiday Awareness Strip */}
      <div
        className={`rounded-2xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
          holidays.length > 0
            ? 'bg-amber-50/70 border-amber-200 text-amber-950'
            : 'bg-white border-slate-200/90 text-slate-600'
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5">
          <span
            className={`p-1.5 rounded-lg shrink-0 ${
              holidays.length > 0 ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-500'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
          </span>

          {holidays.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-amber-950">Public Holiday:</span>
              {holidays.map((h) => (
                <span
                  key={h.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-amber-300 font-bold text-amber-900"
                >
                  <span>{h.name}</span>
                  {h.localName && <span className="font-normal text-amber-700">({h.localName})</span>}
                  <span className="text-[10px] font-semibold text-amber-700">
                    • {h.isNational === false ? 'Observance / Regional' : 'Public Holiday'}
                  </span>
                </span>
              ))}
              {holidaySource && (
                <span className="text-[11px] text-amber-800">Source: {holidaySource}</span>
              )}
            </div>
          ) : (
            <div>
              <span className="font-semibold text-slate-800">
                No verified public holiday on {formatDateDisplay(selectedDateKey)}
              </span>
              {holidayPreference && (
                <span className="text-slate-500 ml-1">
                  ({holidayPreference.countryName}
                  {holidayPreference.region ? ` • ${holidayPreference.region}` : ''})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Inline Country & Region Switcher */}
        {holidayPreference && onChangeHolidayPreference && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Holiday country"
              value={holidayPreference.countryCode}
              onChange={(e) => {
                const chosen = SUPPORTED_COUNTRIES.find((c) => c.code === e.target.value);
                if (chosen) {
                  onChangeHolidayPreference({
                    countryCode: chosen.code,
                    countryName: chosen.name,
                    region: chosen.regions?.[0]
                  });
                }
              }}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-semibold"
            >
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>

            {activeCountryConfig?.regions && activeCountryConfig.regions.length > 0 && (
              <select
                aria-label="Holiday region"
                value={holidayPreference.region || activeCountryConfig.regions[0]}
                onChange={(e) =>
                  onChangeHolidayPreference({
                    ...holidayPreference,
                    region: e.target.value
                  })
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
              >
                {activeCountryConfig.regions.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Interactive Free-Slot & Reschedule Finder Panel */}
      {(showSlotFinder || targetRescheduleEvent) && (
        <div className="rounded-3xl bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 border border-indigo-200 p-5 space-y-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  {targetRescheduleEvent
                    ? `Find Alternative Timing for "${targetRescheduleEvent.title}"`
                    : `Verified Open Time Slots for ${formatDateDisplay(selectedDateKey)}`}
                </h3>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {targetRescheduleEvent?.isSharedMeeting
                  ? 'Note: This is a shared meeting with other participants. Candidate slots reflect your own calendar and will require attendee confirmation.'
                  : 'Calculated directly from your retrieved calendar commitments with 10-minute transition buffers.'}
              </p>
            </div>
            <button
              onClick={() => {
                setShowSlotFinder(false);
                setTargetRescheduleEvent(null);
              }}
              className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {!targetRescheduleEvent && (
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-slate-600">Duration:</span>
                {[30, 45, 60, 90, 120].map((mins) => (
                  <button
                    key={mins}
                    onClick={() => setSlotDuration(mins)}
                    className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer ${
                      slotDuration === mins
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">Window:</span>
              {(['any', 'morning', 'afternoon', 'evening'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setSlotWindow(w)}
                  className={`px-2.5 py-1 rounded-lg font-bold capitalize border transition cursor-pointer ${
                    slotWindow === w
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {w === 'any' ? 'Anytime' : w}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-600">After:</span>
              <input
                type="time"
                value={slotAfterTime}
                onChange={(e) => setSlotAfterTime(e.target.value)}
                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-700"
              />
            </div>
          </div>

          {computedFreeSlots.length === 0 ? (
            <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-600">
              No free slots match those constraints on {formatDateDisplay(selectedDateKey)}. Try changing the window or choosing Tomorrow.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {computedFreeSlots.map((slot, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-indigo-700 font-mono">
                        {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        {slot.durationMinutes} min open
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{slot.reason}</p>
                  </div>

                  {targetRescheduleEvent ? (
                    <button
                      onClick={() => handleSelectSlotForReschedule(targetRescheduleEvent, slot)}
                      disabled={isCheckingFreeBusy}
                      className="w-full py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer disabled:opacity-50"
                    >
                      {isCheckingFreeBusy ? 'Checking Availability...' : 'Preview Reschedule to This Slot'}
                    </button>
                  ) : (
                    <button
                      onClick={() => openAddModalWithDefaults(slot.startTime, slot.endTime, false)}
                      className="w-full py-1.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition cursor-pointer"
                    >
                      Schedule Activity Here
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Conflict Alert Banner if any */}
      {conflicts.length > 0 && (
        <div className="p-5 rounded-3xl bg-rose-50 border border-rose-200/90 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-rose-600 text-white">
                <AlertCircle className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-rose-950">
                {conflicts.length} Schedule Overlap{conflicts.length === 1 ? '' : 's'} Detected ({conflicts[0].timeSlot})
              </h3>
            </div>
            <span className="text-xs font-semibold text-rose-800">Requires Review</span>
          </div>

          <p className="text-xs sm:text-sm text-rose-900 leading-relaxed">
            {conflicts[0].explanation}
          </p>

          {isDemoMode && (
            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={() => onResolveConflict(conflicts[0].id, 'reschedule_design')}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition cursor-pointer"
              >
                Move Design Review to 3:15 PM
              </button>
              <button
                onClick={() => onResolveConflict(conflicts[0].id, 'delegate')}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition cursor-pointer"
              >
                Delegate Design Review
              </button>
            </div>
          )}
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto text-xs pb-1">
        {[
          { id: 'all', label: `All Events (${statusCounts.all})`, activeClass: 'bg-slate-900 text-white' },
          { id: 'ongoing', label: `Ongoing Now (${statusCounts.ongoing})`, activeClass: 'bg-emerald-600 text-white' },
          { id: 'upcoming', label: `Upcoming (${statusCounts.upcoming})`, activeClass: 'bg-indigo-600 text-white' },
          { id: 'all_day', label: `All-Day (${statusCounts.all_day})`, activeClass: 'bg-amber-600 text-white' },
          { id: 'completed', label: `Completed (${statusCounts.completed})`, activeClass: 'bg-slate-700 text-white' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setStatusFilter(tab.id as any)}
            className={`px-3.5 py-2 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
              statusFilter === tab.id
                ? tab.activeClass
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Chronological Timeline List */}
      <div className="space-y-4">
        {isRefreshing && events.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-indigo-600 animate-spin mx-auto" />
            <p className="text-xs text-slate-500">Loading schedule for {formatDateDisplay(selectedDateKey)}...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-3">
            <CalendarIcon className="w-10 h-10 text-slate-300 mx-auto" />
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                No {statusFilter === 'all' ? '' : `${statusFilter.replace('_', ' ')} `}Events for{' '}
                {formatDateDisplay(selectedDateKey)}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                This date currently has no matching commitments on your Google Calendar. Use &ldquo;Add Event&rdquo; or &ldquo;New Meet&rdquo; to schedule a session.
              </p>
            </div>
          </div>
        ) : (
          filteredEvents.map((evt) => (
            <div
              key={evt.id}
              className={`rounded-3xl border p-5 sm:p-6 transition-all ${
                evt.isConflict
                  ? 'bg-rose-50/70 border-rose-300 shadow-sm'
                  : evt.temporalStatus === 'ongoing'
                  ? 'bg-emerald-50/30 border-emerald-300 shadow-sm'
                  : evt.temporalStatus === 'completed'
                  ? 'bg-slate-50/70 border-slate-200/80 opacity-85'
                  : 'bg-white border-slate-200/90 shadow-2xs hover:shadow-sm'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold px-3 py-1 rounded-xl bg-slate-900 text-white font-mono">
                      {evt.isAllDay ? 'All Day' : `${formatTime12h(evt.startTime)} – ${formatTime12h(evt.endTime)}`}
                    </span>
                    {evt.durationLabel && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        {evt.durationLabel}
                      </span>
                    )}
                    {getTemporalBadge(evt)}
                    {evt.calendarName && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                        {evt.calendarName}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        evt.isSharedMeeting
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {evt.isSharedMeeting ? 'Shared Meeting' : 'Personal Activity'}
                    </span>
                    {evt.isConflict && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white">
                        Conflict Active
                      </span>
                    )}
                  </div>

                  <h3 className="text-base sm:text-lg font-bold text-slate-900">{evt.title}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    {evt.location && (
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {evt.location}
                      </span>
                    )}
                    {evt.attendees.length > 0 ? (
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        {evt.attendees.map((a) => a.name).join(', ')}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                        Only you
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 self-start md:self-center shrink-0">
                  {!evt.isAllDay && (
                    <button
                      onClick={() => {
                        setTargetRescheduleEvent(evt);
                        setShowSlotFinder(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition cursor-pointer"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Find Alternative</span>
                    </button>
                  )}

                  {evt.meetUrl && (
                    <a
                      href={evt.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Join Meet</span>
                    </a>
                  )}

                  {evt.htmlLink && (
                    <a
                      href={evt.htmlLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Calendar</span>
                    </a>
                  )}
                </div>
              </div>

              {evt.preparationNotes && (
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50/70 p-3 rounded-2xl border border-slate-200/60">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900">Event Notes: </span>
                    <span className="text-slate-700">{evt.preparationNotes}</span>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Add Event / Google Meet Modal with Overlap Check + Explicit Preview Confirmation */}
      {showAddEventModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="text-sm font-bold text-slate-900">
                {showAddPreviewStep ? 'Confirm New Google Calendar Event' : 'Add Activity to Google Calendar'}
              </h4>
              <button
                type="button"
                onClick={() => setShowAddEventModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!showAddPreviewStep ? (
              <form onSubmit={handlePreviewNewEvent} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Event Title</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Study Session: Machine Learning"
                    className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Date</label>
                    <input
                      type="date"
                      required
                      value={newDateKey}
                      onChange={(e) => setNewDateKey(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Start Time</label>
                    <input
                      type="time"
                      required
                      value={newStart}
                      onChange={(e) => setNewStart(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">End Time</label>
                    <input
                      type="time"
                      required
                      value={newEnd}
                      onChange={(e) => setNewEnd(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500 font-medium mr-1">Quick Duration:</span>
                  {[30, 45, 60, 90, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => applyDurationToNewEvent(m)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 font-semibold cursor-pointer"
                    >
                      {m >= 60 ? `${m / 60}h` : `${m}m`}
                    </button>
                  ))}
                </div>

                {/* Include Google Meet Link Toggle */}
                <label className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer text-xs">
                  <div className="flex items-center gap-2">
                    <Video className="w-4 h-4 text-emerald-700" />
                    <div>
                      <span className="font-bold text-emerald-950 block">Include Google Meet video link</span>
                      <span className="text-[11px] text-emerald-800">
                        Automatically creates a real Google Meet room on confirmation.
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={newIncludeMeet}
                    onChange={(e) => setNewIncludeMeet(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Location (Optional)</label>
                    <input
                      type="text"
                      value={newLocation}
                      onChange={(e) => setNewLocation(e.target.value)}
                      placeholder={newIncludeMeet ? 'Google Meet' : 'e.g. Library / Desk'}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Target Calendar</label>
                    <select
                      value={newCalendarId}
                      onChange={(e) => setNewCalendarId(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                    >
                      {writableCalendars.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.summary}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Participants (Optional, comma-separated emails)
                  </label>
                  <input
                    type="text"
                    value={newAttendeesText}
                    onChange={(e) => setNewAttendeesText(e.target.value)}
                    placeholder="e.g. teammate@example.com, mentor@example.edu"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {parsedAttendees.length > 0 && (
                  <label className="flex items-start gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSendInvites}
                      onChange={(e) => setNewSendInvites(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="text-slate-700">
                      Send Google Calendar email invitations to {parsedAttendees.length} participant
                      {parsedAttendees.length === 1 ? '' : 's'} upon confirmation (default off).
                    </span>
                  </label>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Description (Optional)</label>
                  <textarea
                    rows={2}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Notes or agenda for this activity..."
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddEventModal(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCheckingConflicts}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <span>{isCheckingConflicts ? 'Checking Calendar...' : 'Check Conflicts & Preview'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                {/* Preview Card */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 text-sm">{newTitle}</div>
                    {newIncludeMeet && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                        <Video className="w-3 h-3" /> Google Meet Included
                      </span>
                    )}
                  </div>
                  <div className="text-slate-600">
                    <strong>When:</strong> {formatDateDisplay(newDateKey)} • {formatTime12h(newStart)} –{' '}
                    {formatTime12h(newEnd)}
                  </div>
                  {(newLocation || newIncludeMeet) && (
                    <div className="text-slate-600">
                      <strong>Location:</strong> {newLocation || 'Google Meet'}
                    </div>
                  )}
                  {parsedAttendees.length > 0 && (
                    <div className="text-slate-600">
                      <strong>Participants ({parsedAttendees.length}):</strong> {parsedAttendees.join(', ')} •{' '}
                      <em>{newSendInvites ? 'Will send email invites' : 'No automatic email invites'}</em>
                    </div>
                  )}
                  {newDescription && (
                    <div className="text-slate-600">
                      <strong>Description:</strong> {newDescription}
                    </div>
                  )}
                </div>

                {/* Overlap Warning */}
                {addPreviewOverlaps.length > 0 ? (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-rose-900">
                      <AlertCircle className="w-4 h-4 text-rose-600" />
                      <span>
                        Overlap Warning ({addPreviewOverlaps.length} existing event
                        {addPreviewOverlaps.length > 1 ? 's' : ''})
                      </span>
                    </div>
                    <p className="text-rose-800">
                      This proposed timing overlaps with <strong>{addPreviewOverlaps[0].title}</strong> (
                      {formatTime12h(addPreviewOverlaps[0].startTime)} –{' '}
                      {formatTime12h(addPreviewOverlaps[0].endTime)}).
                    </p>
                    {addAlternativeSlots.length > 0 && (
                      <div className="pt-1 space-y-1.5">
                        <span className="font-semibold text-rose-900 block">
                          Open conflict-free alternatives on this date:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {addAlternativeSlots.slice(0, 3).map((s, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setNewStart(s.startTime);
                                setNewEnd(s.endTime);
                                setAddPreviewOverlaps([]);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:bg-emerald-50 hover:border-emerald-300 text-slate-800 font-semibold cursor-pointer"
                            >
                              Use {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Zero overlaps detected on your calendar for this timing.</span>
                  </div>
                )}

                {/* OAuth Write Scope Prompt if needed */}
                {addNeedsWriteScope && (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                    <div className="flex items-start gap-2 font-bold text-amber-950">
                      <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>Google Calendar Write Permission Required</span>
                    </div>
                    <p className="text-amber-900 leading-relaxed">
                      Your current session uses read-only permission (<code className="bg-amber-100 px-1 rounded">calendar.events.readonly</code>). To save new events to Google Calendar, grant <code className="bg-amber-100 px-1 rounded">https://www.googleapis.com/auth/calendar.events</code> via Google OAuth.
                    </p>
                    {onRequestCalendarWriteScope && (
                      <button
                        type="button"
                        onClick={handleGrantWritePermission}
                        disabled={isGrantingWrite}
                        className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                      >
                        {isGrantingWrite ? 'Opening Google Consent...' : 'Authorize Calendar Editing'}
                      </button>
                    )}
                  </div>
                )}

                {addSaveError && !addNeedsWriteScope && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {addSaveError}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddPreviewStep(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    &larr; Adjust Timing
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCreateEvent}
                    disabled={isSavingEvent}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {isSavingEvent
                      ? 'Saving to Calendar...'
                      : newIncludeMeet
                      ? 'Confirm & Create Google Meet'
                      : 'Confirm & Save to Google Calendar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Change Preview & Explicit Confirmation Modal (Rescheduling Existing Events) */}
      {activeProposal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="text-sm font-bold text-slate-900">Review Proposed Calendar Change</h4>
              <button
                onClick={() => setActiveProposal(null)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="font-bold text-slate-900 text-sm">{activeProposal.title}</div>
              <div>
                <strong>Original:</strong> {activeProposal.originalDateKey} •{' '}
                {formatTime12h(activeProposal.originalStartTime || '')} –{' '}
                {formatTime12h(activeProposal.originalEndTime || '')}
              </div>
              <div className="text-indigo-700 font-semibold">
                <strong>Proposed:</strong> {activeProposal.proposedDateKey} •{' '}
                {formatTime12h(activeProposal.proposedStartTime)} –{' '}
                {formatTime12h(activeProposal.proposedEndTime)}
              </div>
              <div>
                <strong>Reason:</strong> {activeProposal.reason}
              </div>
            </div>

            {activeProposal.isSharedMeeting ? (
              <div
                className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                  activeProposal.attendeeAvailabilityVerified
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Shared Meeting ({activeProposal.affectedAttendees.length} other participant
                    {activeProposal.affectedAttendees.length === 1 ? '' : 's'})
                  </span>
                </div>
                <p>
                  <strong>Affected Attendees:</strong>{' '}
                  {activeProposal.affectedAttendees.map((a) => a.name).join(', ')}
                </p>
                <p className="font-semibold">{activeProposal.availabilityNote}</p>
                <p className="text-[11px] opacity-90">
                  DAYFLOW will not automatically notify attendees or send invitations. Review carefully before confirming.
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Personal activity — no external participants will be affected.</span>
              </div>
            )}

            {proposalNeedsWriteScope && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                <span className="font-bold text-amber-950 block">Google Calendar Write Permission Required</span>
                <p className="text-amber-900">
                  Grant <code className="bg-amber-100 px-1 rounded">https://www.googleapis.com/auth/calendar.events</code> to apply changes directly to Google Calendar.
                </p>
                {onRequestCalendarWriteScope && (
                  <button
                    onClick={handleGrantWritePermission}
                    disabled={isGrantingWrite}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    {isGrantingWrite ? 'Opening Google Consent...' : 'Authorize Calendar Editing'}
                  </button>
                )}
              </div>
            )}

            {proposalError && !proposalNeedsWriteScope && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {proposalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setActiveProposal(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Pick Another / Cancel
              </button>
              <button
                onClick={handleConfirmRescheduleProposal}
                disabled={isApplyingProposal}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer disabled:opacity-50"
              >
                {isApplyingProposal ? 'Updating Google Calendar...' : 'Confirm & Update Google Calendar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
