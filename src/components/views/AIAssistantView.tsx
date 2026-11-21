import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Send,
  CheckCircle2,
  Calendar,
  Mail,
  HardDrive,
  Zap,
  Trash2,
  Copy,
  Check,
  ShieldAlert,
  Lock,
  ExternalLink,
  Video,
  Flag
} from 'lucide-react';
import {
  CalendarEvent,
  EmailItem,
  DriveFile,
  DailyTask,
  ScheduleConflict,
  CalendarProposal,
  DailySyncContext,
  PublicHoliday,
  HolidayPreference
} from '../../types/dayflow';
import { askDayflowAssistant } from '../../services/geminiService';
import {
  resolveDateFromText,
  formatDateDisplay,
  formatTime12h,
  minutesToTime
} from '../../services/dateContextService';
import {
  findAvailableTimeSlots,
  parseSchedulingConditions,
  buildRescheduleProposal,
  detectOverlapsForProposedTime,
  evaluateEventSwap,
  isSharedCalendarEvent
} from '../../services/schedulingEngine';

interface AIAssistantViewProps {
  userUid?: string | null;
  events: CalendarEvent[];
  emails: EmailItem[];
  driveFiles: DriveFile[];
  tasks: DailyTask[];
  conflicts?: ScheduleConflict[];
  holidays?: PublicHoliday[];
  holidayPreference?: HolidayPreference;
  dailyContext: DailySyncContext;
  canWriteCalendar?: boolean;
  canReadDriveContent?: boolean;
  isDemoMode?: boolean;
  onFetchCalendarForDate?: (dateKey: string) => Promise<{ events: CalendarEvent[]; conflicts: ScheduleConflict[] }>;
  onFetchEmailsForDate?: (dateKey: string) => Promise<EmailItem[]>;
  onAnalyzeDriveFile?: (file: DriveFile) => Promise<{ success: boolean; updatedFile?: DriveFile; requiresContentScope?: boolean; error?: string }>;
  onCheckFreeBusy?: (attendeeEmails: string[], dateKey: string) => Promise<{ verified: boolean; note: string }>;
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
  onUpdateEventConfirmed?: (payload: {
    calendarId: string;
    eventId: string;
    dateKey: string;
    startTime: string;
    endTime: string;
  }) => Promise<{ success: boolean; error?: string; needsWriteScope?: boolean }>;
  onRequestCalendarWriteScope?: () => Promise<boolean>;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  proposal?: CalendarProposal | null;
  proposalStatus?: 'pending' | 'applied' | 'cancelled';
  proposalResultMessage?: string;
  createdMeetUrl?: string;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+|#)\)|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    if (match[2] && match[3]) {
      parts.push(
        <a
          key={`lnk-${keyCounter++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-semibold text-indigo-600 hover:underline mx-0.5"
        >
          <span>{match[2]}</span>
          <ExternalLink className="w-3 h-3 inline" />
        </a>
      );
    } else if (match[4]) {
      parts.push(<strong key={`b-${keyCounter++}`} className="font-bold text-slate-900">{match[4]}</strong>);
    } else if (match[5]) {
      parts.push(<em key={`i-${keyCounter++}`} className="italic text-slate-700">{match[5]}</em>);
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

const MarkdownContent: React.FC<{ content: string; isUser?: boolean }> = ({ content, isUser }) => {
  if (isUser) {
    return <div className="whitespace-pre-line font-sans">{content}</div>;
  }

  const lines = content.split(/\r?\n/);
  return (
    <div className="space-y-1.5 font-sans">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        if (trimmed.startsWith('### ') || trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
          const cleanHeading = trimmed.replace(/^#{1,3}\s+/, '');
          return (
            <div key={idx} className="font-bold text-slate-900 text-sm pt-1">
              {renderInlineMarkdown(cleanHeading)}
            </div>
          );
        }

        if (/^[•\-*]\s+/.test(trimmed)) {
          const itemText = trimmed.replace(/^[•\-*]\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-indigo-500 font-bold mt-0.5">&bull;</span>
              <div className="flex-1">{renderInlineMarkdown(itemText)}</div>
            </div>
          );
        }

        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-indigo-600 font-bold shrink-0">{numMatch[1]}.</span>
              <div className="flex-1">{renderInlineMarkdown(numMatch[2])}</div>
            </div>
          );
        }

        return <div key={idx}>{renderInlineMarkdown(trimmed)}</div>;
      })}
    </div>
  );
};

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({
  userUid,
  events,
  emails,
  driveFiles,
  tasks,
  conflicts = [],
  holidays = [],
  holidayPreference,
  dailyContext,
  canWriteCalendar = false,
  canReadDriveContent = false,
  isDemoMode = false,
  onFetchCalendarForDate,
  onFetchEmailsForDate,
  onAnalyzeDriveFile,
  onCheckFreeBusy,
  onCreateEventConfirmed,
  onUpdateEventConfirmed,
  onRequestCalendarWriteScope
}) => {
  const buildWelcomeMessage = (): ChatMessage => ({
    id: `msg-initial-${Date.now()}`,
    role: 'assistant',
    content: `Hello! I'm connected to your live Google Workspace context for **${formatDateDisplay(dailyContext.todayDateKey)}** (${dailyContext.timeZone}). Ask me about your emails, calendar dates, public holidays, Drive files, free slots, or Google Meet scheduling.`,
    timestamp: 'Just now'
  });

  const [messages, setMessages] = useState<ChatMessage[]>([buildWelcomeMessage()]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeContextDateKey, setActiveContextDateKey] = useState<string>(dailyContext.todayDateKey);
  const [lastReferencedEvents, setLastReferencedEvents] = useState<CalendarEvent[]>(events);
  const [applyingMsgId, setApplyingMsgId] = useState<string | null>(null);
  const [sendInvitesByMsgId, setSendInvitesByMsgId] = useState<Record<string, boolean>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const prevUidRef = useRef<string | null | undefined>(userUid);
  useEffect(() => {
    if (prevUidRef.current !== userUid) {
      prevUidRef.current = userUid;
      setMessages([buildWelcomeMessage()]);
      setActiveContextDateKey(dailyContext.todayDateKey);
      setLastReferencedEvents([]);
    }
  }, [userUid, dailyContext.todayDateKey]);

  const quickPrompts = [
    "What important emails did I receive today?",
    "Is today a public holiday?",
    "Schedule a 30-min Google Meet for a project sync today",
    "What meetings do I have tomorrow?",
    "What Drive files were shared with me?"
  ];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const resolveReferencedEvent = (query: string, candidateEvents: CalendarEvent[]): CalendarEvent | null => {
    const q = query.toLowerCase();
    if (candidateEvents.length === 0) return null;

    if (q.includes('first one') || q.includes('1st')) return candidateEvents[0] || null;
    if (q.includes('second one') || q.includes('2nd')) return candidateEvents[1] || null;
    if (q.includes('third one') || q.includes('3rd')) return candidateEvents[2] || null;
    if (q.includes('last one')) return candidateEvents[candidateEvents.length - 1] || null;

    for (const evt of candidateEvents) {
      const titleLower = evt.title.toLowerCase();
      if (q.includes(titleLower)) return evt;
      const words = titleLower.split(/\s+/).filter((w) => w.length > 3);
      if (words.some((w) => q.includes(w))) return evt;
    }

    return candidateEvents.length === 1 ? candidateEvents[0] : null;
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputMessage('');
    setIsLoading(true);

    try {
      const q = text.toLowerCase();

      const explicitDate =
        q.includes('today') || q.includes('tomorrow') || q.includes('yesterday') || /\b\d{4}-\d{2}-\d{2}\b/.test(q)
          ? resolveDateFromText(q)
          : activeContextDateKey;
      setActiveContextDateKey(explicitDate);

      let retrievedEvents = events;
      let retrievedConflicts = conflicts;
      if (explicitDate !== dailyContext.selectedCalendarDate && onFetchCalendarForDate && !isDemoMode) {
        try {
          const calData = await onFetchCalendarForDate(explicitDate);
          retrievedEvents = calData.events;
          retrievedConflicts = calData.conflicts;
        } catch {
          // Keep current events
        }
      }
      if (retrievedEvents.length > 0) {
        setLastReferencedEvents(retrievedEvents);
      }

      let retrievedEmails = emails;
      if (
        (q.includes('email') || q.includes('inbox') || q.includes('spam') || q.includes('scam') || q.includes('deadline') || q.includes('reply')) &&
        explicitDate !== dailyContext.selectedInboxDate &&
        onFetchEmailsForDate &&
        !isDemoMode
      ) {
        try {
          retrievedEmails = await onFetchEmailsForDate(explicitDate);
        } catch {
          // Keep existing emails
        }
      }

      let retrievedDriveFiles = driveFiles;
      if (
        (q.includes('summarize') || q.includes('explain') || q.includes('what does') || q.includes('contents')) &&
        (q.includes('file') || q.includes('doc') || q.includes('sheet') || q.includes('spreadsheet') || q.includes('slide') || q.includes('presentation')) &&
        onAnalyzeDriveFile &&
        !isDemoMode
      ) {
        const matchedFile =
          driveFiles.find((f) => {
            const nameWords = f.name.toLowerCase().split(/[\s._-]+/).filter((w) => w.length > 3);
            return nameWords.some((w) => q.includes(w));
          }) ||
          (q.includes('latest spreadsheet') || q.includes('latest sheet')
            ? driveFiles.find((f) => f.fileType === 'sheet')
            : undefined) ||
          (q.includes('presentation') || q.includes('slide')
            ? driveFiles.find((f) => f.fileType === 'slide')
            : undefined);

        if (matchedFile && !matchedFile.contentAnalyzed && canReadDriveContent) {
          try {
            const analysis = await onAnalyzeDriveFile(matchedFile);
            if (analysis.success && analysis.updatedFile) {
              retrievedDriveFiles = driveFiles.map((f) => (f.id === matchedFile.id ? analysis.updatedFile! : f));
            }
          } catch {
            // Keep metadata
          }
        }
      }

      const conditions = parseSchedulingConditions(text);
      const isMeetIntent =
        q.includes('google meet') || q.includes('meet link') || q.includes('video call') || /\bmeet\b/.test(q);
      const isCreateIntent =
        q.includes('add ') ||
        q.includes('schedule a ') ||
        q.includes('schedule my ') ||
        q.includes('book a ') ||
        q.includes('create a ') ||
        isMeetIntent;
      const isMoveOrRescheduleIntent =
        q.includes('move ') ||
        q.includes('reschedule') ||
        q.includes('alternative time') ||
        q.includes('alternative timing') ||
        q.includes('change this meeting') ||
        q.includes('change the ') ||
        q.includes('better time') ||
        q.includes('swap ');
      const isSlotQuery =
        (q.includes('free slot') ||
          q.includes('free one-hour') ||
          q.includes('free time') ||
          q.includes('when can i') ||
          q.includes('available slot')) &&
        !isMeetIntent &&
        !q.includes('schedule a ') &&
        !q.includes('book a ');

      // Parse participant email addresses if included in prompt
      const inviteeEmails = Array.from(
        new Set(
          (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map((e) => e.toLowerCase())
        )
      );

      let proposedCalendarAction: CalendarProposal | null = null;
      let freeSlots = findAvailableTimeSlots(retrievedEvents, {
        dateKey: explicitDate,
        durationMinutes: conditions.durationMinutes,
        preferredWindow: conditions.preferredWindow,
        afterTime: conditions.afterTime,
        beforeTime: conditions.beforeTime
      });

      if (q.includes('swap ') && retrievedEvents.length >= 2) {
        const personalCandidates = retrievedEvents.filter((e) => !e.isAllDay);
        if (personalCandidates.length >= 2) {
          const swapRes = evaluateEventSwap(personalCandidates[0], personalCandidates[1], retrievedEvents);
          if (swapRes.feasible && swapRes.proposal) {
            proposedCalendarAction = swapRes.proposal;
          }
        }
      } else if (isMoveOrRescheduleIntent && !isCreateIntent) {
        const eventPool = retrievedEvents.length > 0 ? retrievedEvents : lastReferencedEvents;
        const targetEvt = resolveReferencedEvent(text, eventPool);
        if (targetEvt) {
          const targetDur = targetEvt.durationMinutes || conditions.durationMinutes;
          freeSlots = findAvailableTimeSlots(retrievedEvents, {
            dateKey: explicitDate,
            durationMinutes: targetDur,
            preferredWindow: conditions.preferredWindow,
            afterTime: conditions.afterTime,
            beforeTime: conditions.beforeTime,
            excludeEventIds: [targetEvt.id]
          });

          if (freeSlots.length > 0) {
            const best = freeSlots[0];
            let verified = false;
            let availNote: string | undefined;
            const { isShared, otherAttendees } = isSharedCalendarEvent(targetEvt);

            if (isShared && onCheckFreeBusy && !isDemoMode) {
              const fb = await onCheckFreeBusy(
                otherAttendees.map((a) => a.email).filter(Boolean),
                explicitDate
              );
              verified = fb.verified;
              availNote = fb.note;
            }

            proposedCalendarAction = buildRescheduleProposal({
              event: targetEvt,
              targetDateKey: explicitDate,
              proposedStartTime: best.startTime,
              proposedEndTime: best.endTime,
              eventsOnTargetDate: retrievedEvents,
              reason: best.reason,
              attendeeAvailabilityVerified: verified,
              availabilityNote: availNote
            });
          }
        }
      } else if (isCreateIntent && !isSlotQuery) {
        let startHHMM = freeSlots[0]?.startTime;
        let endHHMM = freeSlots[0]?.endTime;
        const atTimeMatch = q.match(/at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
        if (atTimeMatch) {
          let h = parseInt(atTimeMatch[1], 10);
          const m = atTimeMatch[2] ? parseInt(atTimeMatch[2], 10) : 0;
          const ampm = (atTimeMatch[3] || '').toLowerCase();
          if (ampm === 'pm' && h < 12) h += 12;
          else if (ampm === 'am' && h === 12) h = 0;
          const sMins = h * 60 + m;
          startHHMM = minutesToTime(sMins);
          endHHMM = minutesToTime(sMins + conditions.durationMinutes);
        }

        if (startHHMM && endHHMM) {
          const cleanedTitle = text
            .replace(/^(please\s+)?(add|schedule|book|create)\s+(a|an|my)?\s*(30-min|45-min|60-min|\d+\s*-?\s*(?:min|minute|minutes|hour|hours))?\s*(google\s+meet|meeting|event|session)?\s*(for|with|about)?\s*/i, '')
            .replace(/\s+(with\s+[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}.*)$/i, '')
            .replace(/\s+(at|on|today|tomorrow|this\s+evening|this\s+afternoon).*$/i, '')
            .trim();
          const titleGuess =
            cleanedTitle.length >= 2
              ? cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1)
              : isMeetIntent
              ? 'Google Meet Discussion'
              : 'Focus Activity';
          const overlaps = detectOverlapsForProposedTime(retrievedEvents, explicitDate, startHHMM, endHHMM);

          proposedCalendarAction = {
            id: `create-${Date.now()}`,
            actionType: 'create',
            calendarId: 'primary',
            title: titleGuess,
            proposedDateKey: explicitDate,
            proposedStartTime: startHHMM,
            proposedEndTime: endHHMM,
            durationMinutes: conditions.durationMinutes,
            location: isMeetIntent ? 'Google Meet' : undefined,
            includeMeet: isMeetIntent,
            inviteeEmails,
            sendNotifications: false,
            reason:
              overlaps.length > 0
                ? `Requested ${formatTime12h(startHHMM)} time slot (conflicts with ${overlaps[0].title}).`
                : `Verified open ${conditions.durationMinutes}-minute window on ${formatDateDisplay(explicitDate)}.`,
            isSharedMeeting: inviteeEmails.length > 0,
            affectedAttendees: inviteeEmails.map((email) => ({ name: email.split('@')[0], email })),
            attendeeAvailabilityVerified: inviteeEmails.length === 0,
            availabilityNote:
              inviteeEmails.length > 0
                ? `Participants (${inviteeEmails.join(', ')}) will be added; no email invitations will be sent unless you check the opt-in box.`
                : isMeetIntent
                ? 'A Google Meet video link will be attached upon your confirmation.'
                : 'Personal activity — no external attendees affected.',
            conflictsDetected: overlaps
          };
        }
      }

      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content
      }));

      const { reply, proposedCalendarAction: serverProposal } = await askDayflowAssistant(text, history, {
        events: retrievedEvents,
        emails: retrievedEmails,
        driveFiles: retrievedDriveFiles,
        tasks,
        conflicts: retrievedConflicts,
        holidays,
        holidayPreference,
        todayDateKey: dailyContext.todayDateKey,
        currentTimeStr: dailyContext.currentTimeStr,
        timeZone: dailyContext.timeZone,
        targetDateKey: explicitDate,
        targetDateLabel: formatDateDisplay(explicitDate),
        canWriteCalendar,
        canReadDriveContent,
        freeSlots,
        proposedCalendarAction
      });

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        proposal: serverProposal || proposedCalendarAction || null,
        proposalStatus: serverProposal || proposedCalendarAction ? 'pending' : undefined
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-err-${Date.now()}`,
          role: 'assistant',
          content: `I ran into a temporary connection issue retrieving that information. Please try again or refresh your Google Workspace sync.`,
          timestamp: 'Just now'
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmProposal = async (msgId: string, proposal: CalendarProposal) => {
    setApplyingMsgId(msgId);
    try {
      let result: { success: boolean; meetUrl?: string; error?: string; needsWriteScope?: boolean } = {
        success: false,
        error: 'Calendar handler unavailable.'
      };
      const sendInvites = Boolean(sendInvitesByMsgId[msgId]);

      if (proposal.actionType === 'create' && onCreateEventConfirmed) {
        result = await onCreateEventConfirmed({
          calendarId: proposal.calendarId || 'primary',
          title: proposal.title,
          dateKey: proposal.proposedDateKey,
          startTime: proposal.proposedStartTime,
          endTime: proposal.proposedEndTime,
          description: proposal.description,
          location: proposal.location,
          includeMeet: proposal.includeMeet,
          attendees: proposal.inviteeEmails,
          sendUpdates: sendInvites && (proposal.inviteeEmails?.length || 0) > 0 ? 'all' : 'none'
        });
      } else if (proposal.actionType === 'reschedule' && proposal.eventId && onUpdateEventConfirmed) {
        result = await onUpdateEventConfirmed({
          calendarId: proposal.calendarId || 'primary',
          eventId: proposal.eventId,
          dateKey: proposal.proposedDateKey,
          startTime: proposal.proposedStartTime,
          endTime: proposal.proposedEndTime
        });
      } else if (
        proposal.actionType === 'swap' &&
        proposal.eventId &&
        proposal.swapTargetEventId &&
        onUpdateEventConfirmed
      ) {
        const res1 = await onUpdateEventConfirmed({
          calendarId: proposal.calendarId || 'primary',
          eventId: proposal.eventId,
          dateKey: proposal.proposedDateKey,
          startTime: proposal.proposedStartTime,
          endTime: proposal.proposedEndTime
        });
        if (res1.success && proposal.swapTargetProposedStart && proposal.swapTargetProposedEnd) {
          result = await onUpdateEventConfirmed({
            calendarId: proposal.calendarId || 'primary',
            eventId: proposal.swapTargetEventId,
            dateKey: proposal.proposedDateKey,
            startTime: proposal.swapTargetProposedStart,
            endTime: proposal.swapTargetProposedEnd
          });
        } else {
          result = res1;
        }
      }

      if (result.success) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalStatus: 'applied',
                  createdMeetUrl: result.meetUrl,
                  proposalResultMessage: `Verified: "${proposal.title}" saved to Google Calendar for ${proposal.proposedDateKey} (${formatTime12h(proposal.proposedStartTime)} – ${formatTime12h(proposal.proposedEndTime)}).`
                }
              : m
          )
        );
      } else if (result.needsWriteScope) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, proposalResultMessage: 'NEED_WRITE_SCOPE' } : m))
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  proposalResultMessage: result.error || 'Could not update Google Calendar.'
                }
              : m
          )
        );
      }
    } finally {
      setApplyingMsgId(null);
    }
  };

  const handleCancelProposal = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, proposalStatus: 'cancelled' } : m))
    );
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = () => {
    setMessages([buildWelcomeMessage()]);
  };

  const legitimateEmailCount = emails.filter((e) => e.category !== 'spam_suspect').length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              DAYFLOW Assistant
            </h1>
          </div>
        </div>

        <button
          onClick={handleClearChat}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 transition cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Reset Conversation</span>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Chat Canvas */}
        <div className="lg:col-span-8 flex flex-col h-[670px] bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {messages.map((msg) => {
              const isAssistant = msg.role === 'assistant';
              return (
                <div key={msg.id} className="space-y-2">
                  <div className={`flex items-start gap-3 ${isAssistant ? '' : 'flex-row-reverse'}`}>
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                        isAssistant
                          ? 'bg-gradient-to-tr from-indigo-600 to-indigo-800 text-white'
                          : 'bg-slate-900 text-white font-bold text-xs'
                      }`}
                    >
                      {isAssistant ? <Sparkles className="w-4 h-4 text-amber-300" /> : 'YOU'}
                    </div>

                    <div
                      className={`max-w-[85%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed ${
                        isAssistant
                          ? 'bg-slate-50 border border-slate-200/80 text-slate-800'
                          : 'bg-indigo-600 text-white shadow-xs'
                      }`}
                    >
                      <MarkdownContent content={msg.content} isUser={!isAssistant} />

                      <div
                        className={`mt-2 flex items-center justify-between text-[10px] ${
                          isAssistant ? 'text-slate-400' : 'text-indigo-200'
                        }`}
                      >
                        <span>{msg.timestamp}</span>
                        {isAssistant && (
                          <button
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            className="hover:text-slate-700 transition flex items-center gap-1 ml-2 cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-600 font-bold">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Calendar & Google Meet Proposal Preview Card */}
                  {isAssistant && msg.proposal && msg.proposalStatus !== 'cancelled' && (
                    <div className="ml-11 max-w-[85%] rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs space-y-3 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            {msg.proposal.actionType === 'create'
                              ? msg.proposal.includeMeet
                                ? 'Google Meet Preview (Unconfirmed)'
                                : 'New Event Preview (Unconfirmed)'
                              : msg.proposal.actionType === 'swap'
                              ? 'Proposed Schedule Swap (Unconfirmed)'
                              : 'Proposed Reschedule Preview (Unconfirmed)'}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {msg.proposal.includeMeet && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              <Video className="w-3 h-3" /> Google Meet
                            </span>
                          )}
                          {msg.proposalStatus === 'applied' && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              Applied
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1 text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <div>
                          <strong>Event:</strong> {msg.proposal.title}
                        </div>
                        {msg.proposal.originalStartTime && (
                          <div>
                            <strong>Original:</strong> {msg.proposal.originalDateKey} •{' '}
                            {formatTime12h(msg.proposal.originalStartTime)} –{' '}
                            {formatTime12h(msg.proposal.originalEndTime || '')}
                          </div>
                        )}
                        <div className="text-indigo-700 font-semibold">
                          <strong>Proposed:</strong> {msg.proposal.proposedDateKey} •{' '}
                          {formatTime12h(msg.proposal.proposedStartTime)} –{' '}
                          {formatTime12h(msg.proposal.proposedEndTime)}
                        </div>
                        {msg.proposal.inviteeEmails && msg.proposal.inviteeEmails.length > 0 && (
                          <div>
                            <strong>Participants:</strong> {msg.proposal.inviteeEmails.join(', ')}
                          </div>
                        )}
                        {msg.proposal.swapTargetTitle && (
                          <div>
                            <strong>Swaps With:</strong> {msg.proposal.swapTargetTitle} &rarr;{' '}
                            {formatTime12h(msg.proposal.swapTargetProposedStart || '')} –{' '}
                            {formatTime12h(msg.proposal.swapTargetProposedEnd || '')}
                          </div>
                        )}
                        <div>
                          <strong>Reason:</strong> {msg.proposal.reason}
                        </div>
                      </div>

                      {msg.proposal.isSharedMeeting && (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <strong>Shared Meeting Notice:</strong> {msg.proposal.availabilityNote}
                          </div>
                        </div>
                      )}

                      {msg.proposalStatus === 'pending' &&
                        msg.proposal.inviteeEmails &&
                        msg.proposal.inviteeEmails.length > 0 && (
                          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(sendInvitesByMsgId[msg.id])}
                              onChange={(e) =>
                                setSendInvitesByMsgId((prev) => ({
                                  ...prev,
                                  [msg.id]: e.target.checked
                                }))
                              }
                              className="mt-0.5"
                            />
                            <span className="text-slate-700">
                              Send Google Calendar email invitations to participants upon confirmation (default off).
                            </span>
                          </label>
                        )}

                      {msg.proposal.conflictsDetected?.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                          <strong>Overlap Warning:</strong> Conflicts with {msg.proposal.conflictsDetected[0].title}.
                        </div>
                      )}

                      {msg.proposalResultMessage === 'NEED_WRITE_SCOPE' ? (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                          <p className="text-amber-900">
                            Write permission (<code className="bg-amber-100 px-1 rounded">calendar.events</code>) is needed to modify Google Calendar.
                          </p>
                          {onRequestCalendarWriteScope && (
                            <button
                              onClick={async () => {
                                const ok = await onRequestCalendarWriteScope();
                                if (ok) handleConfirmProposal(msg.id, msg.proposal!);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                            >
                              Authorize Calendar Editing &amp; Apply
                            </button>
                          )}
                        </div>
                      ) : msg.proposalResultMessage ? (
                        <div
                          className={`p-2.5 rounded-xl text-xs font-medium space-y-2 ${
                            msg.proposalStatus === 'applied'
                              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                              : 'bg-rose-50 border border-rose-200 text-rose-800'
                          }`}
                        >
                          <div>{msg.proposalResultMessage}</div>
                          {msg.createdMeetUrl && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-emerald-200">
                                {msg.createdMeetUrl}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(msg.createdMeetUrl!);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 font-bold text-emerald-800 cursor-pointer"
                              >
                                Copy Meet Link
                              </button>
                              {!isDemoMode && (
                                <a
                                  href={msg.createdMeetUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                                >
                                  <Video className="w-3 h-3" />
                                  <span>Open Meet</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      ) : null}

                      {msg.proposalStatus === 'pending' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            onClick={() => handleConfirmProposal(msg.id, msg.proposal!)}
                            disabled={applyingMsgId === msg.id}
                            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition cursor-pointer disabled:opacity-50"
                          >
                            {applyingMsgId === msg.id
                              ? 'Applying...'
                              : msg.proposal.includeMeet
                              ? 'Confirm & Create Google Meet'
                              : 'Confirm & Apply to Google Calendar'}
                          </button>
                          <button
                            onClick={() => handleSendMessage(`Suggest another time slot for ${msg.proposal?.title}`)}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold transition cursor-pointer"
                          >
                            Another Suggestion
                          </button>
                          <button
                            onClick={() => handleCancelProposal(msg.id)}
                            className="px-3 py-1.5 rounded-xl text-slate-500 hover:text-slate-700 font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-2xs">
                  <Sparkles className="w-4 h-4 text-amber-300 animate-spin" />
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                  <span>Retrieving live workspace context and evaluating options...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompt Pills */}
          <div className="px-5 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center gap-2 overflow-x-auto text-xs">
            <span className="text-slate-400 font-medium shrink-0 flex items-center gap-1 text-[11px]">
              <Zap className="w-3 h-3 text-amber-500" /> Ask:
            </span>
            {quickPrompts.map((prompt, i) => (
              <button
                key={i}
                onClick={() => handleSendMessage(prompt)}
                disabled={isLoading}
                className="shrink-0 px-3 py-1.5 rounded-full bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 border border-slate-200/90 text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-4 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder="Ask about emails, holidays, schedule a Google Meet, or Drive files..."
              className="flex-1 text-xs sm:text-sm px-4 py-3 rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
            />
            <button
              type="submit"
              disabled={isLoading || !inputMessage.trim()}
              className="p-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 transition shadow-xs cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Right Side: Live Daily Context & Permissions Inspector */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Shared Daily Context</h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Active target date:{' '}
              <strong className="text-slate-800">{formatDateDisplay(activeContextDateKey)}</strong> ({dailyContext.timeZone}).
            </p>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-700">
                  <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                  <span className="font-semibold">Calendar Events</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                  {events.length} Events{conflicts.length > 0 ? ` (${conflicts.length} Clash)` : ''}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-700">
                  <Flag className="w-3.5 h-3.5 text-amber-500" />
                  <span className="font-semibold">Public Holidays</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  {holidays.length > 0 ? holidays[0].name : 'None'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-700">
                  <Mail className="w-3.5 h-3.5 text-rose-500" />
                  <span className="font-semibold">All Priority Inbox</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                  {legitimateEmailCount} Emails
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-700">
                  <HardDrive className="w-3.5 h-3.5 text-amber-500" />
                  <span className="font-semibold">Google Drive</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                  {driveFiles.length} Files
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2 text-slate-700">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="font-semibold">Tracked Actions</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  {tasks.length} Tasks
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-500">
              <div className="flex items-center gap-1.5">
                {canWriteCalendar ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5 text-slate-400" />}
                <span>Calendar &amp; Meet: {canWriteCalendar ? 'Authorized (confirmation required)' : 'Preview only (read-only token)'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {canReadDriveContent ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5 text-slate-400" />}
                <span>Drive content reading: {canReadDriveContent ? 'Authorized' : 'Metadata only'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
