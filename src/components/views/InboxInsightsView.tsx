import React, { useState, useMemo, useEffect } from 'react';
import {
  Mail,
  Sparkles,
  Send,
  Check,
  Paperclip,
  Clock,
  ExternalLink,
  Search,
  AlertCircle,
  RefreshCw,
  X,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Layers,
  ShieldAlert,
  Video,
  Copy,
  Users,
  Lock,
  Columns3
} from 'lucide-react';
import {
  CalendarEvent,
  EmailItem,
  ExtractedMeetingSuggestion,
  TimeSlotSuggestion
} from '../../types/dayflow';
import {
  generateDraftReply,
  generateDistinctDraftReplies,
  extractMeetingFromEmail
} from '../../services/geminiService';
import {
  computeInboxViewDataset,
  InboxFilterTab
} from '../../services/emailClassificationService';
import {
  formatDateDisplay,
  formatTime12h,
  minutesToTime,
  shiftDateKey,
  timeToMinutes
} from '../../services/dateContextService';
import {
  detectOverlapsForProposedTime,
  findAvailableTimeSlots
} from '../../services/schedulingEngine';
import {
  cleanEmailDisplayText,
  cleanEmailSnippet,
  decodeHtmlEntities
} from '../../utils/emailTextFormatter';

interface InboxInsightsViewProps {
  emails: EmailItem[];
  events?: CalendarEvent[];
  canWriteCalendar?: boolean;
  isDemoMode?: boolean;
  syncError?: string | null;
  onMarkReplied: (id: string) => void;
  onRefreshEmails: () => void;
  isRefreshing?: boolean;
  selectedDateKey: string;
  todayDateKey: string;
  timeZone: string;
  allRecentMode: boolean;
  lastSyncTime: string | null;
  onChangeDate: (dateKey: string) => void;
  onToggleAllRecent: (allRecent: boolean) => void;
  onFetchCalendarForDate?: (dateKey: string) => Promise<{ events: CalendarEvent[]; conflicts: any[] }>;
  onRequestCalendarWriteScope?: () => Promise<boolean>;
  onCreateEventConfirmed?: (payload: {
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
}

export const InboxInsightsView: React.FC<InboxInsightsViewProps> = ({
  emails,
  events = [],
  canWriteCalendar = false,
  isDemoMode = false,
  syncError = null,
  onMarkReplied,
  onRefreshEmails,
  isRefreshing = false,
  selectedDateKey,
  todayDateKey,
  timeZone,
  allRecentMode,
  lastSyncTime,
  onChangeDate,
  onToggleAllRecent,
  onFetchCalendarForDate,
  onRequestCalendarWriteScope,
  onCreateEventConfirmed
}) => {
  const [filterCategory, setFilterCategory] = useState<InboxFilterTab>('all_priority');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftTone, setDraftTone] = useState<'professional' | 'direct' | 'warm'>('professional');
  const [customPrompt, setCustomPrompt] = useState('');
  const [draftText, setDraftText] = useState('');
  const [comparedDrafts, setComparedDrafts] = useState<{
    professional: string;
    direct: string;
    warm: string;
  } | null>(null);
  const [isDrafting, setIsDrafting] = useState(false);
  const [isComparingDrafts, setIsComparingDrafts] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [allowSpamDraftOverride, setAllowSpamDraftOverride] = useState(false);

  // Schedule Google Meet from Email modal state
  const [showMeetModal, setShowMeetModal] = useState(false);
  const [isExtractingMeet, setIsExtractingMeet] = useState(false);
  const [meetTitle, setMeetTitle] = useState('');
  const [meetPurpose, setMeetPurpose] = useState('');
  const [meetDateKey, setMeetDateKey] = useState(todayDateKey);
  const [meetStartTime, setMeetStartTime] = useState('10:00');
  const [meetEndTime, setMeetEndTime] = useState('10:30');
  const [meetDuration, setMeetDuration] = useState(30);
  const [meetParticipantsText, setMeetParticipantsText] = useState('');
  const [meetSendInvites, setMeetSendInvites] = useState(false);
  const [meetCandidateSlots, setMeetCandidateSlots] = useState<TimeSlotSuggestion[]>([]);
  const [meetOverlaps, setMeetOverlaps] = useState<CalendarEvent[]>([]);
  const [meetDateEvents, setMeetDateEvents] = useState<CalendarEvent[]>(events);
  const [isCheckingMeetSlots, setIsCheckingMeetSlots] = useState(false);
  const [isCreatingMeet, setIsCreatingMeet] = useState(false);
  const [meetNeedsWriteScope, setMeetNeedsWriteScope] = useState(false);
  const [meetError, setMeetError] = useState<string | null>(null);
  const [createdMeetUrl, setCreatedMeetUrl] = useState<string | null>(null);
  const [copiedMeetUrl, setCopiedMeetUrl] = useState(false);

  // 1 & 2. Authoritative 3-category dataset & counts (guaranteed parity)
  const { uniqueEmails, counts, categoryList: categoryEmails } = useMemo(() => {
    return computeInboxViewDataset(emails, filterCategory);
  }, [emails, filterCategory]);

  // 3. Search filtered list
  const displayedEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categoryEmails;
    return categoryEmails.filter(
      (e) =>
        e.subject.toLowerCase().includes(q) ||
        e.senderName.toLowerCase().includes(q) ||
        e.sender.toLowerCase().includes(q) ||
        e.snippet.toLowerCase().includes(q) ||
        (e.classificationReason && e.classificationReason.toLowerCase().includes(q)) ||
        (e.spamLabel && e.spamLabel.toLowerCase().includes(q))
    );
  }, [categoryEmails, searchQuery]);

  // 4. Selected Email state management
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);

  useEffect(() => {
    if (displayedEmails.length === 0) {
      setSelectedEmailId(null);
      return;
    }
    const existsInDisplayed = displayedEmails.some((e) => e.id === selectedEmailId);
    if (!existsInDisplayed) {
      setSelectedEmailId(displayedEmails[0].id);
      setComparedDrafts(null);
      setAllowSpamDraftOverride(false);
    }
  }, [filterCategory, displayedEmails, selectedEmailId]);

  const selectedEmail = useMemo(() => {
    if (!selectedEmailId) return null;
    return uniqueEmails.find((e) => e.id === selectedEmailId) || null;
  }, [selectedEmailId, uniqueEmails]);

  const handleSelectEmail = async (email: EmailItem) => {
    setSelectedEmailId(email.id);
    setSentSuccess(false);
    setComparedDrafts(null);
    setAllowSpamDraftOverride(false);

    if (email.category === 'spam_suspect') {
      setDraftText('');
      return;
    }
    if (!email.isReplied) {
      setIsDrafting(true);
      const { draft } = await generateDraftReply(email, draftTone);
      setDraftText(draft);
      setIsDrafting(false);
    } else {
      setDraftText('This email thread has already been resolved and replied to.');
    }
  };

  const handleGenerateCustomDraft = async (tone: 'professional' | 'direct' | 'warm') => {
    if (!selectedEmail) return;
    setDraftTone(tone);
    if (comparedDrafts && !customPrompt.trim()) {
      setDraftText(comparedDrafts[tone]);
      return;
    }
    setIsDrafting(true);
    const { draft } = await generateDraftReply(selectedEmail, tone, customPrompt);
    setDraftText(draft);
    if (comparedDrafts) {
      setComparedDrafts((prev) => (prev ? { ...prev, [tone]: draft } : prev));
    }
    setIsDrafting(false);
  };

  const handleCompareAllStyles = async () => {
    if (!selectedEmail) return;
    setIsComparingDrafts(true);
    try {
      const res = await generateDistinctDraftReplies(selectedEmail, customPrompt);
      setComparedDrafts(res.drafts);
      setDraftText(res.drafts[draftTone]);
    } finally {
      setIsComparingDrafts(false);
    }
  };

  const handleSendReply = () => {
    if (!selectedEmail) return;
    onMarkReplied(selectedEmail.id);
    setSentSuccess(true);
  };

  const evaluateMeetDateSlots = async (
    targetDate: string,
    durationMins: number,
    suggestedStart?: string
  ) => {
    setIsCheckingMeetSlots(true);
    try {
      let dayEvents = events;
      if (onFetchCalendarForDate && !isDemoMode) {
        const res = await onFetchCalendarForDate(targetDate);
        dayEvents = res.events || [];
      } else if (isDemoMode) {
        dayEvents = events.filter((e) => !e.dateKey || e.dateKey === targetDate);
      }
      setMeetDateEvents(dayEvents);

      const slots = findAvailableTimeSlots(dayEvents, {
        dateKey: targetDate,
        durationMinutes: durationMins
      });
      setMeetCandidateSlots(slots);

      let chosenStart = suggestedStart;
      if (!chosenStart && slots.length > 0) {
        chosenStart = slots[0].startTime;
      } else if (!chosenStart) {
        chosenStart = '10:00';
      }
      const startMins = timeToMinutes(chosenStart);
      const chosenEnd = minutesToTime((startMins >= 0 ? startMins : 600) + durationMins);

      setMeetStartTime(chosenStart);
      setMeetEndTime(chosenEnd);
      setMeetOverlaps(detectOverlapsForProposedTime(dayEvents, targetDate, chosenStart, chosenEnd));
    } finally {
      setIsCheckingMeetSlots(false);
    }
  };

  const handleOpenScheduleMeet = async () => {
    if (!selectedEmail) return;
    setShowMeetModal(true);
    setIsExtractingMeet(true);
    setMeetError(null);
    setMeetNeedsWriteScope(false);
    setCreatedMeetUrl(null);
    setMeetSendInvites(false);

    try {
      const { suggestion }: { suggestion: ExtractedMeetingSuggestion } = await extractMeetingFromEmail({
        email: selectedEmail,
        todayDateKey,
        timeZone
      });
      const targetDate = suggestion.suggestedDateKey >= todayDateKey ? suggestion.suggestedDateKey : todayDateKey;
      const dur = suggestion.durationMinutes || 30;

      setMeetTitle(suggestion.title);
      setMeetPurpose(suggestion.purpose);
      setMeetDateKey(targetDate);
      setMeetDuration(dur);
      setMeetParticipantsText(
        suggestion.participants
          .map((p) => p.email)
          .filter(Boolean)
          .join(', ')
      );
      setIsExtractingMeet(false);
      await evaluateMeetDateSlots(targetDate, dur, suggestion.suggestedStartTime);
    } catch {
      setIsExtractingMeet(false);
    }
  };

  const handleMeetTimeFieldChange = (newStart: string, newEnd: string, dateVal = meetDateKey) => {
    setMeetStartTime(newStart);
    setMeetEndTime(newEnd);
    setMeetOverlaps(detectOverlapsForProposedTime(meetDateEvents, dateVal, newStart, newEnd));
  };

  const handleConfirmCreateMeet = async () => {
    if (!onCreateEventConfirmed || !meetTitle.trim()) return;
    setIsCreatingMeet(true);
    setMeetError(null);
    setMeetNeedsWriteScope(false);
    try {
      const attendees = meetParticipantsText
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));

      const res = await onCreateEventConfirmed({
        calendarId: 'primary',
        title: meetTitle.trim(),
        dateKey: meetDateKey,
        startTime: meetStartTime,
        endTime: meetEndTime,
        description: meetPurpose
          ? `${meetPurpose}\n\nScheduled from Gmail thread: "${selectedEmail?.subject || ''}"`
          : undefined,
        location: 'Google Meet',
        includeMeet: true,
        attendees,
        sendUpdates: meetSendInvites && attendees.length > 0 ? 'all' : 'none'
      });

      if (res.success) {
        setCreatedMeetUrl(res.meetUrl || null);
      } else {
        if (res.needsWriteScope) setMeetNeedsWriteScope(true);
        setMeetError(res.error || 'Could not schedule Google Meet.');
      }
    } finally {
      setIsCreatingMeet(false);
    }
  };

  const yesterdayKey = shiftDateKey(todayDateKey, -1);
  const canGoNextDay = selectedDateKey < todayDateKey;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Inbox Insights
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Date-aware email triage across All Priority, Urgent Action / Needs Reply, and Spam &amp; Scam Suspects ({timeZone}
            {lastSyncTime ? ` • Synced ${lastSyncTime}` : ''}).
          </p>
        </div>

        <button
          onClick={onRefreshEmails}
          disabled={isRefreshing}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs transition disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
          <span>{isRefreshing ? 'Syncing Gmail...' : 'Sync Gmail'}</span>
        </button>
      </div>

      {/* Sync / Pagination Diagnostic Notice (never hides previously retrieved emails) */}
      {syncError && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{syncError}</span>
          </div>
          <button
            onClick={onRefreshEmails}
            className="font-bold text-amber-950 underline shrink-0 cursor-pointer"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* Date Navigation & Daily vs All-Recent Scope Bar */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-xl">
            <CalendarIcon className="w-3.5 h-3.5 text-indigo-600" />
            <span>{allRecentMode ? 'All Recent Inbox Activity' : formatDateDisplay(selectedDateKey)}</span>
          </div>

          {!allRecentMode && (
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
                onClick={() => canGoNextDay && onChangeDate(shiftDateKey(selectedDateKey, 1))}
                disabled={!canGoNextDay}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                title="Next day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={selectedDateKey}
                max={todayDateKey}
                onChange={(e) => {
                  if (e.target.value) onChangeDate(e.target.value);
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}
        </div>

        {/* Daily vs All-Recent Scope Toggle */}
        <div className="flex items-center gap-1.5 text-xs bg-slate-100 p-1 rounded-xl self-start lg:self-auto">
          <button
            onClick={() => onToggleAllRecent(false)}
            className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
              !allRecentMode ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Selected Day Only
          </button>
          <button
            onClick={() => onToggleAllRecent(true)}
            className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
              allRecentMode ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-indigo-600" />
            All Recent Inbox
          </button>
        </div>
      </div>

      {/* Filter Bar & Search: EXACTLY 3 Categories */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 text-xs">
          <button
            onClick={() => setFilterCategory('all_priority')}
            className={`px-3.5 py-2 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
              filterCategory === 'all_priority'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            All Priority ({counts.all_priority})
          </button>
          <button
            onClick={() => setFilterCategory('urgent_action_reply')}
            className={`px-3.5 py-2 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
              filterCategory === 'urgent_action_reply'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Urgent Action / Needs Reply ({counts.urgent_action_reply})
          </button>
          <button
            onClick={() => setFilterCategory('spam_suspect')}
            className={`px-3.5 py-2 rounded-xl font-bold transition whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
              filterCategory === 'spam_suspect'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Spam &amp; Scam Suspects ({counts.spam_suspect})</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search emails for this date..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Spam Safety Disclaimer Banner when viewing Spam & Scam Suspects */}
      {filterCategory === 'spam_suspect' && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-950">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Manual Verification Required: </span>
            <span>
              Messages listed here triggered phishing, impersonation, or spam signals and are excluded from All Priority.
              DAYFLOW never auto-deletes, archives, blocks, reports, or opens links—always inspect sender domains manually.
            </span>
          </div>
        </div>
      )}

      {/* Active Filter Context / Search Indicator */}
      {searchQuery && (
        <div className="text-xs text-slate-500 flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200/60">
          <span>
            Showing <strong className="text-slate-900">{displayedEmails.length}</strong> matching &ldquo;{searchQuery}&rdquo; out of {categoryEmails.length} in this category.
          </span>
          <button
            onClick={() => setSearchQuery('')}
            className="text-indigo-600 font-semibold hover:underline cursor-pointer"
          >
            Clear Search
          </button>
        </div>
      )}

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Email List */}
        <div className="lg:col-span-5 space-y-3 max-h-[760px] overflow-y-auto pr-1">
          {isRefreshing && uniqueEmails.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-indigo-600 animate-spin mx-auto" />
              <p className="text-xs text-slate-600 font-medium">
                Synchronizing Gmail activity for {allRecentMode ? 'recent inbox' : formatDateDisplay(selectedDateKey)}...
              </p>
            </div>
          ) : displayedEmails.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                {filterCategory === 'urgent_action_reply' ? (
                  <AlertCircle className="w-6 h-6 text-rose-500" />
                ) : filterCategory === 'spam_suspect' ? (
                  <ShieldAlert className="w-6 h-6 text-amber-500" />
                ) : (
                  <Mail className="w-6 h-6 text-slate-400" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800">
                  {filterCategory === 'urgent_action_reply'
                    ? 'No Urgent Actions or Pending Replies'
                    : filterCategory === 'spam_suspect'
                    ? 'No Spam or Scam Suspects'
                    : allRecentMode
                    ? 'No Legitimate Emails Found'
                    : `No Legitimate Emails on ${selectedDateKey}`}
                </h3>
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  {filterCategory === 'urgent_action_reply'
                    ? 'Zero critical deadlines, security alerts, or direct questions awaiting your response here.'
                    : filterCategory === 'spam_suspect'
                    ? 'No emails in this date window matched phishing, suspicious sender, or spam indicators.'
                    : 'No legitimate emails matched this local calendar date. Try Yesterday, another date, or All Recent Inbox.'}
                </p>
              </div>
            </div>
          ) : (
            displayedEmails.map((email) => {
              const isSelected = selectedEmail?.id === email.id;
              return (
                <div
                  key={email.id}
                  onClick={() => handleSelectEmail(email)}
                  className={`p-4 rounded-2xl border transition cursor-pointer text-left ${
                    isSelected
                      ? email.category === 'spam_suspect'
                        ? 'bg-amber-50/70 border-amber-300 shadow-xs ring-1 ring-amber-200'
                        : 'bg-indigo-50/60 border-indigo-300 shadow-xs ring-1 ring-indigo-200'
                      : 'bg-white hover:bg-slate-50 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={email.avatar}
                      alt={email.senderName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {email.senderName}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {email.receivedAt}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-sm font-semibold text-slate-800 truncate mt-0.5">
                        {decodeHtmlEntities(email.subject)}
                      </h4>

                      <p className="text-xs text-slate-500 line-clamp-2 mt-1 leading-relaxed break-words">
                        {cleanEmailSnippet(email.snippet, email.body)}
                      </p>

                      {email.classificationReason && (
                        <div className="mt-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 px-2 py-1 rounded-lg flex items-center gap-1.5 line-clamp-1">
                          <Sparkles className="w-3 h-3 text-indigo-500 shrink-0" />
                          <span className="truncate">{email.classificationReason}</span>
                        </div>
                      )}

                      <div className="mt-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {email.category === 'urgent_action_reply' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                              Urgent / Needs Reply
                            </span>
                          ) : email.category === 'spam_suspect' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                              {email.spamLabel || 'Possible Spam'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                              Priority / Update
                            </span>
                          )}

                          {email.threadMessageCount && email.threadMessageCount > 1 && (
                            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              {email.threadMessageCount} msgs
                            </span>
                          )}

                          {email.hasAttachment && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                              <Paperclip className="w-2.5 h-2.5" /> File
                            </span>
                          )}
                        </div>

                        {email.isReplied ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <Check className="w-3 h-3 text-emerald-600" /> Replied
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-indigo-600">
                            Review &rarr;
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Column: Full Thread, Meet Scheduling & Gemini Drafter */}
        <div className="lg:col-span-7">
          {selectedEmail ? (
            <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-6">
              {/* Thread Header */}
              <div className="space-y-3 pb-4 border-b border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedEmail.category === 'urgent_action_reply' ? (
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" /> Urgent Action / Needs Reply
                      </span>
                    ) : selectedEmail.category === 'spam_suspect' ? (
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" /> {selectedEmail.spamLabel || 'Possible Spam'}
                      </span>
                    ) : (
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> All Priority
                      </span>
                    )}

                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      Gmail Verified
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedEmail.category !== 'spam_suspect' && onCreateEventConfirmed && (
                      <button
                        onClick={handleOpenScheduleMeet}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Schedule a Google Meet</span>
                      </button>
                    )}

                    <a
                      href={
                        selectedEmail.webLink ||
                        `https://mail.google.com/mail/u/0/#all/${selectedEmail.threadId || selectedEmail.id}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                      <span>Open in Gmail</span>
                    </a>
                  </div>
                </div>

                <h2 className="text-lg font-bold text-slate-900 leading-snug break-words">
                  {decodeHtmlEntities(selectedEmail.subject)}
                </h2>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={selectedEmail.avatar}
                      alt={selectedEmail.senderName}
                      className="w-9 h-9 rounded-full object-cover border border-slate-200"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">
                        {selectedEmail.senderName}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        &lt;{selectedEmail.sender}&gt;
                      </span>
                    </div>
                  </div>

                  <span className="text-xs text-slate-400">
                    Received: {selectedEmail.receivedAt}
                  </span>
                </div>
              </div>

              {/* Spam Indicators Warning Panel (when flagged as spam_suspect) */}
              {selectedEmail.category === 'spam_suspect' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs text-amber-950">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold">
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                      <span>
                        {selectedEmail.spamLabel || 'Suspicious Message'} — Confidence:{' '}
                        <span className="uppercase">{selectedEmail.spamConfidence || 'medium'}</span>
                      </span>
                    </div>
                  </div>
                  {selectedEmail.spamIndicators && selectedEmail.spamIndicators.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-amber-900">
                      {selectedEmail.spamIndicators.map((ind, idx) => (
                        <li key={idx}>{ind}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-amber-800 leading-relaxed border-t border-amber-200/70 pt-2">
                    Security Caution: Verify the actual sender email address and never click unverified links, share passwords, or send OTPs. DAYFLOW never deletes or blocks messages automatically.
                  </p>
                </div>
              )}

              {/* Classification Rationale Banner */}
              {selectedEmail.classificationReason && selectedEmail.category !== 'spam_suspect' && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-100/80 flex items-start gap-2.5 text-xs text-indigo-950">
                  <Sparkles className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-bold block">AI Classification Rationale:</span>
                    <span className="text-slate-600 leading-relaxed mt-0.5 block">
                      {selectedEmail.classificationReason}
                    </span>
                  </div>
                </div>
              )}

              {/* Message Body */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/70 border border-slate-200/80 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words font-sans max-h-80 overflow-y-auto">
                {cleanEmailDisplayText(selectedEmail.body, selectedEmail.snippet)}
              </div>

              {/* Attachment Preview if any */}
              {selectedEmail.hasAttachment && (
                <div className="p-3 rounded-2xl bg-indigo-50/50 border border-indigo-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Paperclip className="w-4 h-4 text-indigo-600" />
                    <span className="font-semibold text-indigo-950">
                      Attachment: {selectedEmail.attachmentName || 'Document Attachment'}
                    </span>
                  </div>
                  {selectedEmail.driveLink ? (
                    <a
                      href={selectedEmail.driveLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 font-bold hover:underline cursor-pointer"
                    >
                      Preview in Drive
                    </a>
                  ) : (
                    <span className="text-slate-500 font-medium">Included in thread</span>
                  )}
                </div>
              )}

              {/* Gemini Smart Reply Assistant */}
              {selectedEmail.category === 'spam_suspect' && !allowSpamDraftOverride ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="text-slate-600">
                    <strong className="text-slate-800 block">Reply drafting paused for safety</strong>
                    <span>Only draft a reply if you have verified this sender is legitimate.</span>
                  </div>
                  <button
                    onClick={() => {
                      setAllowSpamDraftOverride(true);
                      handleGenerateCustomDraft(draftTone);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 cursor-pointer shrink-0"
                  >
                    Verified Legitimate — Draft Reply
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-indigo-200 bg-gradient-to-b from-indigo-50/40 to-white p-5 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      </div>
                      <span className="text-xs font-bold text-slate-900">
                        Gemini Draft Reply
                      </span>
                    </div>

                    {/* Tone Pills + Compare All 3 Styles */}
                    <div className="flex items-center gap-1.5 text-xs flex-wrap">
                      {(['professional', 'direct', 'warm'] as const).map((tone) => (
                        <button
                          key={tone}
                          onClick={() => handleGenerateCustomDraft(tone)}
                          disabled={isDrafting || isComparingDrafts}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition cursor-pointer ${
                            draftTone === tone
                              ? 'bg-indigo-600 text-white shadow-2xs'
                              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                          }`}
                        >
                          {tone}
                        </button>
                      ))}
                      <button
                        onClick={handleCompareAllStyles}
                        disabled={isDrafting || isComparingDrafts}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-white transition cursor-pointer disabled:opacity-50"
                        title="Generate 3 distinct reply styles side-by-side"
                      >
                        <Columns3 className="w-3 h-3" />
                        <span>{isComparingDrafts ? 'Comparing...' : 'Compare 3 Styles'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Optional Style Comparison Cards */}
                  {comparedDrafts && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(['professional', 'direct', 'warm'] as const).map((styleKey) => (
                        <button
                          key={styleKey}
                          type="button"
                          onClick={() => {
                            setDraftTone(styleKey);
                            setDraftText(comparedDrafts[styleKey]);
                          }}
                          className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                            draftTone === styleKey
                              ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-300'
                              : 'bg-white hover:bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                              {styleKey}
                            </span>
                            {draftTone === styleKey && (
                              <Check className="w-3 h-3 text-indigo-600" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 line-clamp-3 leading-relaxed">
                            {comparedDrafts[styleKey]}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Optional Custom User Instruction Prompt */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Add specific instructions (e.g. 'Make it long', 'Ask for Tuesday meeting instead')..."
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isDrafting && !isComparingDrafts) {
                          e.preventDefault();
                          handleGenerateCustomDraft(draftTone);
                        }
                      }}
                      className="flex-1 text-xs px-3 py-2 rounded-xl border border-slate-200 bg-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    <button
                      onClick={() => handleGenerateCustomDraft(draftTone)}
                      disabled={isDrafting || isComparingDrafts}
                      className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white transition disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      Regenerate
                    </button>
                  </div>

                  {/* Draft Content */}
                  {isDrafting || isComparingDrafts ? (
                    <div className="h-40 rounded-xl bg-white border border-slate-200 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Sparkles className="w-4 h-4 text-indigo-600 animate-spin" />
                      Crafting {draftTone} response with Gemini...
                    </div>
                  ) : (
                    <textarea
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      rows={7}
                      placeholder="Generated draft reply will appear here..."
                      className="w-full text-xs sm:text-sm p-3.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800 bg-white leading-relaxed resize-y"
                    />
                  )}

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(draftText);
                        setCopiedDraft(true);
                        setTimeout(() => setCopiedDraft(false), 2000);
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition cursor-pointer"
                    >
                      {copiedDraft ? 'Copied to Clipboard!' : 'Copy Reply'}
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleSendReply}
                        disabled={isDrafting || selectedEmail.isReplied}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition disabled:opacity-50 cursor-pointer"
                      >
                        {sentSuccess || selectedEmail.isReplied ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-300" />
                            <span>Marked Handled</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Mark Replied</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-96 rounded-3xl bg-white border border-slate-200 flex flex-col items-center justify-center text-slate-400 p-6 text-center space-y-2">
              <Mail className="w-10 h-10 opacity-40" />
              <h4 className="text-sm font-semibold text-slate-700">No Email Selected</h4>
              <p className="text-xs text-slate-400 max-w-sm">
                Select an email from the list to inspect its content, AI classification rationale, and draft a response.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Schedule a Google Meet from Email Modal */}
      {showMeetModal && selectedEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                  <Video className="w-4 h-4" />
                </span>
                <h4 className="text-sm font-bold text-slate-900">
                  Schedule a Google Meet from Email
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowMeetModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isExtractingMeet ? (
              <div className="py-10 text-center space-y-2 text-xs text-slate-500">
                <Sparkles className="w-5 h-5 text-indigo-600 animate-spin mx-auto" />
                <p>Analyzing email thread and checking your calendar availability...</p>
              </div>
            ) : createdMeetUrl || (isDemoMode && createdMeetUrl === null && meetError === null && !isCreatingMeet && false) ? null : null}

            {!isExtractingMeet && createdMeetUrl !== null ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs text-emerald-950">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Google Meet Scheduled &amp; Saved</span>
                  </div>
                  <p>
                    <strong>{meetTitle}</strong> • {formatDateDisplay(meetDateKey)} ({formatTime12h(meetStartTime)} – {formatTime12h(meetEndTime)})
                  </p>
                  {isDemoMode && (
                    <p className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-lg">
                      Demo Preview Only — sign in with Google to generate a real Google Meet link.
                    </p>
                  )}
                  <div className="p-2.5 rounded-xl bg-white border border-emerald-200 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-emerald-800 truncate">{createdMeetUrl}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(createdMeetUrl);
                          setCopiedMeetUrl(true);
                          setTimeout(() => setCopiedMeetUrl(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedMeetUrl ? 'Copied' : 'Copy'}</span>
                      </button>
                      {!isDemoMode && (
                        <a
                          href={createdMeetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Join Meet</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowMeetModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : !isExtractingMeet ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Meeting Title</label>
                  <input
                    type="text"
                    value={meetTitle}
                    onChange={(e) => setMeetTitle(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Date</label>
                    <input
                      type="date"
                      value={meetDateKey}
                      onChange={(e) => {
                        const d = e.target.value;
                        if (d) {
                          setMeetDateKey(d);
                          evaluateMeetDateSlots(d, meetDuration);
                        }
                      }}
                      className="w-full p-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Start</label>
                    <input
                      type="time"
                      value={meetStartTime}
                      onChange={(e) => handleMeetTimeFieldChange(e.target.value, meetEndTime)}
                      className="w-full p-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">End</label>
                    <input
                      type="time"
                      value={meetEndTime}
                      onChange={(e) => handleMeetTimeFieldChange(meetStartTime, e.target.value)}
                      className="w-full p-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                </div>

                {/* Candidate Free Slots */}
                <div className="space-y-1.5">
                  <span className="font-semibold text-slate-700 block">
                    {isCheckingMeetSlots
                      ? 'Checking open slots on your calendar...'
                      : `Verified Open Slots (${formatDateDisplay(meetDateKey)}):`}
                  </span>
                  {meetCandidateSlots.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {meetCandidateSlots.slice(0, 4).map((slot, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleMeetTimeFieldChange(slot.startTime, slot.endTime)}
                          className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition ${
                            meetStartTime === slot.startTime && meetEndTime === slot.endTime
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      No open windows automatically detected for this duration; adjust times manually or pick another date.
                    </p>
                  )}
                </div>

                {meetOverlaps.length > 0 && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      Overlaps with <strong>{meetOverlaps[0].title}</strong> ({formatTime12h(meetOverlaps[0].startTime)} – {formatTime12h(meetOverlaps[0].endTime)}).
                    </span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-slate-500" />
                    <span>Participants (comma-separated emails)</span>
                  </label>
                  <input
                    type="text"
                    value={meetParticipantsText}
                    onChange={(e) => setMeetParticipantsText(e.target.value)}
                    placeholder="colleague@example.com"
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>

                <label className="flex items-start gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={meetSendInvites}
                    onChange={(e) => setMeetSendInvites(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-slate-700 leading-relaxed">
                    <strong>Send email invitations via Google Calendar</strong> when I confirm (unchecked by default so no emails are sent automatically).
                  </span>
                </label>

                {!canWriteCalendar && !isDemoMode && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Calendar write permission (<code className="bg-amber-100 px-1 rounded">calendar.events</code>) is required to save this Meet event.
                    </span>
                  </div>
                )}

                {meetNeedsWriteScope && onRequestCalendarWriteScope && (
                  <button
                    type="button"
                    onClick={onRequestCalendarWriteScope}
                    className="w-full py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    Authorize Calendar &amp; Google Meet Creation
                  </button>
                )}

                {meetError && !meetNeedsWriteScope && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                    {meetError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowMeetModal(false)}
                    className="px-3.5 py-2 rounded-xl font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCreateMeet}
                    disabled={isCreatingMeet || !meetTitle.trim()}
                    className="px-4 py-2 rounded-xl font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>{isCreatingMeet ? 'Creating Google Meet...' : 'Confirm & Create Google Meet'}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
