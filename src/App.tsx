import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { DailyGreeting } from './components/DailyGreeting';
import { ConflictAlertBanner } from './components/ConflictAlertBanner';
import { BriefingCard } from './components/BriefingCard';
import { CalendarWidget } from './components/CalendarWidget';
import { InboxWidget } from './components/InboxWidget';
import { DriveActivityWidget } from './components/DriveActivityWidget';
import { TasksWidget } from './components/TasksWidget';

// Dedicated Views
import { DailyBriefingView } from './components/views/DailyBriefingView';
import { InboxInsightsView } from './components/views/InboxInsightsView';
import { CalendarOverviewView } from './components/views/CalendarOverviewView';
import { DriveActivityView } from './components/views/DriveActivityView';
import { AIAssistantView } from './components/views/AIAssistantView';
import { SettingsView } from './components/views/SettingsView';
import { AdminConsoleView } from './components/views/AdminConsoleView';
import { LandingPage } from './components/LandingPage';
import { ConnectionVerificationScreen } from './components/ConnectionVerificationScreen';

// Auth & Live APIs
import { 
  initAuth, 
  googleSignIn, 
  logout, 
  getAccessToken,
  getIdToken,
  invalidateCachedAccessToken,
  requestAdditionalWorkspaceScopes,
  verifyGrantedScopesFromGoogle,
  canWriteCalendar,
  canReadDriveContent,
  WORKSPACE_SCOPES,
  ALL_SCOPES 
} from './services/authService';
import {
  createInitialVerificationState,
  verifyAllWorkspaceConnections,
  isWorkspaceAuthFailureError
} from './services/connectionVerificationService';
import {
  fetchLiveCalendarEvents,
  fetchLiveEmailsDetailed,
  fetchLiveDriveFiles,
  fetchDriveFileContent,
  checkAttendeeFreeBusy,
  createGoogleCalendarEvent,
  updateGoogleCalendarEventTime
} from './services/workspaceApiService';
import { mergeRefreshedEmails } from './services/emailClassificationService';
import {
  fetchVerifiedHolidaysForDate,
  getUserHolidayPreference,
  saveUserHolidayPreference
} from './services/holidayService';
import {
  getLocalDateKey,
  getUserTimeZone,
  getLocalDayBounds,
  computeDurationInfo,
  getEventTemporalStatus
} from './services/dateContextService';

// Demonstration Mock Data & Types
import { 
  INITIAL_BRIEFING, 
  INITIAL_EVENTS, 
  INITIAL_CONFLICTS, 
  INITIAL_EMAILS, 
  INITIAL_DRIVE_FILES, 
  INITIAL_TASKS
} from './data/mockData';
import { 
  ActiveTab, 
  CalendarEvent, 
  CalendarListEntry,
  EmailItem, 
  DriveFile, 
  DailyTask, 
  ScheduleConflict, 
  DailyBriefing,
  DailySyncContext,
  AuthUser,
  ServiceConnectionState,
  WorkspaceVerificationState,
  HolidayPreference,
  PublicHoliday
} from './types/dayflow';
import { fetchDailyBriefing, analyzeDriveFileWithGemini } from './services/geminiService';
import { RefreshCw } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  // Live Account Mode is the DEFAULT application experience
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  
  // Real User Authentication & Admin RBAC State
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasToken, setHasToken] = useState<boolean>(false);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [hasCalendarWrite, setHasCalendarWrite] = useState<boolean>(false);
  const [hasDriveContentRead, setHasDriveContentRead] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const activeSessionIdRef = React.useRef<number>(Date.now());

  // Shared Daily Date & Timezone Context
  const userTimeZone = React.useMemo(() => getUserTimeZone(), []);
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey(new Date()));
  const [selectedInboxDate, setSelectedInboxDate] = useState<string>(() => getLocalDateKey(new Date()));
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => getLocalDateKey(new Date()));
  const [allRecentInbox, setAllRecentInbox] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  const activeUserUidRef = React.useRef<string | null>(null);

  // Honest initial service connection state (verified before entering Dashboard)
  const initialServiceConnections: ServiceConnectionState = {
    gmail: false,
    calendar: false,
    drive: false
  };
  const [serviceConnections, setServiceConnections] = useState<ServiceConnectionState>(initialServiceConnections);
  const serviceConnectionsRef = React.useRef<ServiceConnectionState>(initialServiceConnections);
  const [workspaceVerification, setWorkspaceVerification] = useState<WorkspaceVerificationState>(() =>
    createInitialVerificationState(null)
  );
  const [hasEnteredDashboard, setHasEnteredDashboard] = useState<boolean>(false);

  // App Data State (switched between Demo and Live)
  const [demoBriefing, setDemoBriefing] = useState<DailyBriefing>(INITIAL_BRIEFING);
  const [demoEvents, setDemoEvents] = useState<CalendarEvent[]>(INITIAL_EVENTS);
  const [demoConflicts, setDemoConflicts] = useState<ScheduleConflict[]>(INITIAL_CONFLICTS);
  const [demoEmails, setDemoEmails] = useState<EmailItem[]>(INITIAL_EMAILS);
  const [demoDriveFiles, setDemoDriveFiles] = useState<DriveFile[]>(INITIAL_DRIVE_FILES);
  const [demoTasks, setDemoTasks] = useState<DailyTask[]>(INITIAL_TASKS);

  // Live Google Data State
  const [liveBriefing, setLiveBriefing] = useState<DailyBriefing | null>(null);
  const [liveEvents, setLiveEvents] = useState<CalendarEvent[]>([]);
  const [liveCalendars, setLiveCalendars] = useState<CalendarListEntry[]>([]);
  const [liveConflicts, setLiveConflicts] = useState<ScheduleConflict[]>([]);
  const [liveEmails, setLiveEmails] = useState<EmailItem[]>([]);
  const liveEmailsRef = React.useRef<EmailItem[]>([]);
  const [inboxSyncError, setInboxSyncError] = useState<string | null>(null);
  const inboxScopeRef = React.useRef<{ dateKey: string; allRecent: boolean }>({
    dateKey: getLocalDateKey(new Date()),
    allRecent: false
  });
  const [liveDriveFiles, setLiveDriveFiles] = useState<DriveFile[]>([]);
  const [driveNextPageToken, setDriveNextPageToken] = useState<string | undefined>(undefined);
  const [isLoadingMoreDrive, setIsLoadingMoreDrive] = useState<boolean>(false);
  const [liveTasks, setLiveTasks] = useState<DailyTask[]>([]);
  const [isLoadingLiveData, setIsLoadingLiveData] = useState<boolean>(false);

  const updateServiceConnections = useCallback(
    (updater: ServiceConnectionState | ((prev: ServiceConnectionState) => ServiceConnectionState)) => {
      const next =
        typeof updater === 'function' ? updater(serviceConnectionsRef.current) : updater;
      serviceConnectionsRef.current = next;
      setServiceConnections(next);
      return next;
    },
    []
  );

  const updateLiveEmailsSynced = useCallback(
    (updater: EmailItem[] | ((prev: EmailItem[]) => EmailItem[])) => {
      const next = typeof updater === 'function' ? updater(liveEmailsRef.current) : updater;
      liveEmailsRef.current = next;
      setLiveEmails(next);
      return next;
    },
    []
  );

  // Verified Holiday Awareness State
  const [holidayPreference, setHolidayPreference] = useState<HolidayPreference>(() =>
    getUserHolidayPreference(null, userTimeZone)
  );
  const [liveHolidays, setLiveHolidays] = useState<PublicHoliday[]>([]);
  const [holidaySource, setHolidaySource] = useState<string | null>(null);

  // Loading States & Toasts
  const [isGeneratingBriefing, setIsGeneratingBriefing] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const dailyContext: DailySyncContext = React.useMemo(() => ({
    todayDateKey,
    currentTimeStr: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
    timeZone: userTimeZone,
    selectedInboxDate,
    selectedCalendarDate,
    lastSyncTime
  }), [todayDateKey, userTimeZone, selectedInboxDate, selectedCalendarDate, lastSyncTime]);

  const syncPermissionFlags = useCallback(() => {
    setHasCalendarWrite(canWriteCalendar());
    setHasDriveContentRead(canReadDriveContent());
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    const idToken = await getIdToken();
    if (!idToken) {
      setIsAdmin(false);
      return;
    }
    try {
      const res = await fetch('/api/admin/status', {
        headers: { Authorization: `Bearer ${idToken}` }
      });
      if (!res.ok) {
        setIsAdmin(false);
        return;
      }
      const data = await res.json();
      setIsAdmin(Boolean(data.isAdmin));
    } catch {
      setIsAdmin(false);
    }
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Active data getters depending on mode
  const currentEvents = isDemoMode ? demoEvents : (serviceConnections.calendar ? liveEvents : []);
  const currentConflicts = isDemoMode ? demoConflicts : (serviceConnections.calendar ? liveConflicts : []);
  const currentEmails = isDemoMode ? demoEmails : (serviceConnections.gmail ? liveEmails : []);
  const currentDriveFiles = isDemoMode ? demoDriveFiles : (serviceConnections.drive ? liveDriveFiles : []);
  const currentTasks = isDemoMode ? demoTasks : liveTasks;
  const currentLegitimateEmails = currentEmails.filter(e => e.category !== 'spam_suspect');
  const currentBriefing = isDemoMode 
    ? demoBriefing 
    : (liveBriefing || {
        overview: user 
          ? `Good day, ${user.displayName ? user.displayName.split(' ')[0] : 'there'}! Synchronized with your Google Workspace account (${user.email || 'User'}).` 
          : "Welcome to DAYFLOW. Connect your Google Workspace accounts to receive your morning briefing.",
        topPriorities: [
          currentConflicts.length > 0 ? `Resolve calendar clash: ${currentConflicts[0].event1Title}` : (currentEvents.length > 0 ? `Next session: ${currentEvents[0].title} at ${currentEvents[0].startTime}` : "No scheduled meetings for today"),
          currentLegitimateEmails.length > 0 ? `Triage priority thread: ${currentLegitimateEmails[0].subject}` : "Inbox zero — no urgent unanswered emails",
          currentDriveFiles.length > 0 ? `Inspect updated file: ${currentDriveFiles[0].name}` : "Check shared Google Drive updates"
        ],
        scheduleInsights: currentEvents.length > 0 
          ? `${currentEvents.length} meeting${currentEvents.length === 1 ? '' : 's'} scheduled on your calendar today.` 
          : "No meetings scheduled on your calendar for today. Uninterrupted focus time.",
        urgentEmailAction: currentLegitimateEmails.length > 0 
          ? `Unread message from ${currentLegitimateEmails[0].senderName}: "${currentLegitimateEmails[0].subject}"` 
          : "Inbox is in clean order.",
        focusAdvice: "Dedicate your morning hours to analytical deep work before reviewing incoming communications.",
        generatedAt: "Synchronized with your Google Account"
      });

  // Load user-specific holiday preference whenever user changes
  useEffect(() => {
    setHolidayPreference(getUserHolidayPreference(isDemoMode ? null : user?.uid, userTimeZone));
  }, [user?.uid, isDemoMode, userTimeZone]);

  // Fetch verified public holidays for the selected Calendar date
  useEffect(() => {
    let cancelled = false;
    const token = !isDemoMode && user?.uid ? getAccessToken(user.uid) : null;
    fetchVerifiedHolidaysForDate({
      dateKey: selectedCalendarDate,
      countryCode: holidayPreference.countryCode,
      region: holidayPreference.region,
      accessToken: token,
      timeZone: userTimeZone
    }).then((res) => {
      if (!cancelled) {
        setLiveHolidays(res.holidays);
        setHolidaySource(res.verifiedSource);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedCalendarDate, holidayPreference, user?.uid, isDemoMode, userTimeZone, hasToken]);

  const handleUpdateHolidayPreference = (pref: HolidayPreference) => {
    setHolidayPreference(pref);
    saveUserHolidayPreference(isDemoMode ? null : user?.uid, pref);
    showToast(`Holiday region set to ${pref.countryName}${pref.region ? ` (${pref.region})` : ''}`);
  };

  // Handles runtime OAuth expiration / revocation / missing scope errors honestly
  const handleRuntimeWorkspaceAuthFailure = useCallback(
    (reason: string, affectedService?: 'gmail' | 'calendar' | 'drive') => {
      invalidateCachedAccessToken();
      setHasToken(false);
      setHasCalendarWrite(false);
      setHasDriveContentRead(false);
      setHasEnteredDashboard(false);
      updateServiceConnections({
        gmail: false,
        calendar: false,
        drive: false
      });
      setWorkspaceVerification((prev) => ({
        ...prev,
        overallStatus: 'failed',
        allConnected: false,
        failureSummary: reason,
        gmail:
          affectedService === 'gmail' || !affectedService
            ? { ...prev.gmail, status: 'error', connected: false, error: reason, errorCode: 'TOKEN_EXPIRED' }
            : prev.gmail,
        calendar:
          affectedService === 'calendar' || !affectedService
            ? { ...prev.calendar, status: 'error', connected: false, error: reason, errorCode: 'TOKEN_EXPIRED' }
            : prev.calendar,
        drive:
          affectedService === 'drive' || !affectedService
            ? { ...prev.drive, status: 'error', connected: false, error: reason, errorCode: 'TOKEN_EXPIRED' }
            : prev.drive
      }));
      setAuthError(reason);
      showToast('Google Workspace authorization expired — please reconnect');
    },
    [updateServiceConnections]
  );

  // Verifies Google identity match + Gmail + Calendar + Drive before Dashboard entry
  const runWorkspaceVerification = useCallback(
    async (
      token: string | null,
      firebaseEmail: string | null,
      sessionId?: number
    ): Promise<WorkspaceVerificationState> => {
      const currentSession = sessionId ?? activeSessionIdRef.current;
      const result = await verifyAllWorkspaceConnections({
        accessToken: token,
        expectedEmail: firebaseEmail,
        onProgress: (partial) => {
          if (activeSessionIdRef.current === currentSession) {
            setWorkspaceVerification(partial);
          }
        }
      });

      if (activeSessionIdRef.current !== currentSession) {
        return result;
      }

      setWorkspaceVerification(result);
      updateServiceConnections({
        gmail: result.gmail.connected,
        calendar: result.calendar.connected,
        drive: result.drive.connected
      });
      syncPermissionFlags();

      if (!result.allConnected) {
        setHasEnteredDashboard(false);
      }
      return result;
    },
    [syncPermissionFlags, updateServiceConnections]
  );

  // Initialize Firebase Auth Listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (firebaseUser, token) => {
        activeUserUidRef.current = firebaseUser.uid;
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL
        });
        if (token) {
          setHasToken(true);
          verifyGrantedScopesFromGoogle(token).then(syncPermissionFlags);
        } else {
          setHasToken(false);
          setHasCalendarWrite(false);
          setHasDriveContentRead(false);
          setHasEnteredDashboard(false);
          updateServiceConnections({ gmail: false, calendar: false, drive: false });
          verifyAllWorkspaceConnections({
            accessToken: null,
            expectedEmail: firebaseUser.email
          }).then((res) => setWorkspaceVerification(res));
        }
        refreshAdminStatus();
      },
      () => {
        activeUserUidRef.current = null;
        setUser(null);
        setHasToken(false);
        setIsAdmin(false);
        setHasCalendarWrite(false);
        setHasDriveContentRead(false);
        setHasEnteredDashboard(false);
        updateServiceConnections({ gmail: false, calendar: false, drive: false });
        setWorkspaceVerification(createInitialVerificationState(null));
        setLiveCalendars([]);
        setDriveNextPageToken(undefined);
        setLastSyncTime(null);
        setInboxSyncError(null);
      }
    );
    return () => unsubscribe();
  }, [refreshAdminStatus, syncPermissionFlags, updateServiceConnections]);

  // Fetch real Google data when access token is present with strict UID & session guard
  const loadLiveWorkspaceData = useCallback(async (
    token: string,
    targetUid?: string,
    sessionId?: number,
    overrides?: {
      inboxDateKey?: string;
      calendarDateKey?: string;
      allRecent?: boolean;
      connections?: ServiceConnectionState;
    }
  ) => {
    const activeUid = targetUid || activeUserUidRef.current || undefined;
    const currentSession = sessionId || activeSessionIdRef.current;
    const calDateKey = overrides?.calendarDateKey ?? selectedCalendarDate;
    const inboxDateKey = overrides?.inboxDateKey ?? selectedInboxDate;
    const useAllRecent = overrides?.allRecent ?? allRecentInbox;
    const activeConnections = overrides?.connections ?? serviceConnectionsRef.current;

    setIsLoadingLiveData(true);
    setAuthError(null);
    try {
      let fetchedEvents: CalendarEvent[] = [];
      let fetchedConflicts: ScheduleConflict[] = [];
      let fetchedEmails: EmailItem[] = [];
      let fetchedFiles: DriveFile[] = [];

      // 1. Google Calendar (date-aware across accessible calendars)
      if (activeConnections.calendar) {
        try {
          const calResult = await fetchLiveCalendarEvents(token, {
            dateKey: calDateKey,
            timeZone: userTimeZone
          });
          if (activeSessionIdRef.current !== currentSession) return;
          if (activeUid && activeUserUidRef.current && activeUserUidRef.current !== activeUid) return;
          fetchedEvents = calResult.events;
          fetchedConflicts = calResult.conflicts;
          setLiveEvents(fetchedEvents);
          setLiveConflicts(fetchedConflicts);
          setLiveCalendars(calResult.calendars || []);
        } catch (err: any) {
          console.warn("Calendar fetch notice:", err.message);
          const authFailure = isWorkspaceAuthFailureError(err);
          if (authFailure.isAuthError) {
            handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'calendar');
            return;
          }
        }
      }

      // 2. Gmail (date-aware, paginated, non-destructive refresh merge)
      if (activeConnections.gmail) {
        try {
          setInboxSyncError(null);
          const sameScope =
            inboxScopeRef.current.dateKey === inboxDateKey &&
            inboxScopeRef.current.allRecent === useAllRecent;
          const mailResult = await fetchLiveEmailsDetailed(token, {
            dateKey: inboxDateKey,
            allRecent: useAllRecent
          });
          if (activeSessionIdRef.current !== currentSession) return;
          if (activeUid && activeUserUidRef.current && activeUserUidRef.current !== activeUid) return;

          inboxScopeRef.current = { dateKey: inboxDateKey, allRecent: useAllRecent };
          const mergedEmails = mergeRefreshedEmails({
            existingEmails: liveEmailsRef.current,
            incomingEmails: mailResult.emails,
            sameScope,
            targetDateKey: inboxDateKey,
            allRecent: useAllRecent
          });
          liveEmailsRef.current = mergedEmails;
          setLiveEmails(mergedEmails);
          fetchedEmails = mergedEmails;

          if (!mailResult.complete) {
            setInboxSyncError(
              mailResult.failedDetailCount > 0
                ? `Partial Gmail sync (${mailResult.failedDetailCount} message detail fetch${mailResult.failedDetailCount === 1 ? '' : 'es'} failed). Existing emails were preserved.`
                : 'Gmail pagination limit reached; existing emails were preserved.'
            );
          }
        } catch (err: any) {
          console.warn("Gmail fetch notice:", err.message);
          const authFailure = isWorkspaceAuthFailureError(err);
          if (authFailure.isAuthError) {
            handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'gmail');
            return;
          }
          setInboxSyncError(
            `${err?.message || 'Could not sync Gmail.'} Previously retrieved emails have been preserved.`
          );
          fetchedEmails = liveEmailsRef.current;
        }
      }

      // 3. Google Drive (paginated, all Workspace MIME types, folder names resolved)
      if (activeConnections.drive) {
        try {
          const driveResult = await fetchLiveDriveFiles(token, { pageSize: 50, maxAutoPages: 3 });
          if (activeSessionIdRef.current !== currentSession) return;
          if (activeUid && activeUserUidRef.current && activeUserUidRef.current !== activeUid) return;
          fetchedFiles = driveResult.files;
          setLiveDriveFiles(fetchedFiles);
          setDriveNextPageToken(driveResult.nextPageToken);
        } catch (err: any) {
          console.warn("Drive fetch notice:", err.message);
          const authFailure = isWorkspaceAuthFailureError(err);
          if (authFailure.isAuthError) {
            handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'drive');
            return;
          }
        }
      }

      // Final cross-account & session check
      if (activeSessionIdRef.current !== currentSession) return;
      if (activeUid && activeUserUidRef.current && activeUserUidRef.current !== activeUid) return;

      syncPermissionFlags();
      setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

      // Derive action tasks from real legitimate items (never from spam_suspect)
      const derivedTasks: DailyTask[] = [];
      if (fetchedConflicts.length > 0) {
        derivedTasks.push({
          id: `live-task-conflict`,
          title: `Resolve calendar clash: ${fetchedConflicts[0].event1Title} vs ${fetchedConflicts[0].event2Title}`,
          source: 'calendar',
          priority: 'urgent',
          dueTime: fetchedConflicts[0].timeSlot,
          completed: false,
          category: 'Calendar'
        });
      }
      fetchedEmails
        .filter(e => e.category === 'urgent_action_reply' && !e.isReplied)
        .forEach((mail, idx) => {
          derivedTasks.push({
            id: `live-task-mail-${idx}`,
            title: `Reply to ${mail.senderName}: "${mail.subject}"`,
            source: 'email',
            sourceTitle: mail.sender,
            priority: mail.urgency === 'high' ? 'urgent' : 'high',
            dueTime: 'Today',
            completed: false,
            category: 'Inbox'
          });
        });
      if (derivedTasks.length === 0) {
        derivedTasks.push({
          id: `live-task-default`,
          title: `Review today's agenda and prepare focus talking points`,
          source: 'calendar',
          priority: 'medium',
          dueTime: '12:00 PM',
          completed: false,
          category: 'Agenda'
        });
      }
      setLiveTasks(derivedTasks);

      // Generate live briefing with Gemini AI
      try {
        const briefingRes = await fetchDailyBriefing({
          events: fetchedEvents,
          emails: fetchedEmails,
          driveFiles: fetchedFiles,
          tasks: derivedTasks,
          conflicts: fetchedConflicts,
          dateStr: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
        });
        if (activeSessionIdRef.current !== currentSession) return;
        if (activeUid && activeUserUidRef.current && activeUserUidRef.current !== activeUid) return;
        setLiveBriefing(briefingRes.data);
      } catch (err: any) {
        console.warn("Briefing fallback applied:", err.message);
      }

      showToast("Live Google Workspace data refreshed");
    } catch (error: any) {
      console.error("Error loading live workspace data:", error);
      if (activeSessionIdRef.current === currentSession) {
        setAuthError(error.message || "Failed to fetch live data from Google APIs.");
      }
    } finally {
      if (activeSessionIdRef.current === currentSession) {
        setIsLoadingLiveData(false);
      }
    }
  }, [selectedCalendarDate, selectedInboxDate, allRecentInbox, userTimeZone, syncPermissionFlags, handleRuntimeWorkspaceAuthFailure]);

  // Real-time local day-rollover detector: updates date context & refreshes when day changes
  useEffect(() => {
    const checkDayRollover = () => {
      const currentKey = getLocalDateKey(new Date());
      if (currentKey !== todayDateKey) {
        const prevToday = todayDateKey;
        setTodayDateKey(currentKey);
        if (selectedInboxDate === prevToday) setSelectedInboxDate(currentKey);
        if (selectedCalendarDate === prevToday) setSelectedCalendarDate(currentKey);
        if (!isDemoMode && user && hasToken) {
          const token = getAccessToken(user.uid);
          if (token) {
            loadLiveWorkspaceData(token, user.uid, activeSessionIdRef.current, {
              inboxDateKey: currentKey,
              calendarDateKey: currentKey
            });
          }
        }
      }
    };

    const intervalId = setInterval(checkDayRollover, 60000);
    const onFocus = () => checkDayRollover();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [todayDateKey, selectedInboxDate, selectedCalendarDate, isDemoMode, user, hasToken, loadLiveWorkspaceData]);

  // Unified Google Sign-In + Mandatory Verification Gate
  const handleSignIn = async (options?: { forceConsent?: boolean; selectAccount?: boolean }) => {
    if (isSigningIn || isSigningOut) return;
    setIsSigningIn(true);
    setAuthError(null);
    const newSessionId = Date.now();
    activeSessionIdRef.current = newSessionId;
    try {
      const result = options?.forceConsent
        ? await requestAdditionalWorkspaceScopes(ALL_SCOPES)
        : await googleSignIn(ALL_SCOPES, {
            prompt: options?.selectAccount ? 'select_account' : 'select_account',
            loginHint: !options?.selectAccount && user?.email ? user.email : undefined
          });

      if (!result) {
        setIsSigningIn(false);
        return;
      }
      if (activeSessionIdRef.current !== newSessionId) return;

      // If user switched to a different account, wipe previous live data immediately
      if (activeUserUidRef.current && activeUserUidRef.current !== result.user.uid) {
        setLiveEvents([]);
        setLiveCalendars([]);
        updateLiveEmailsSynced([]);
        setLiveDriveFiles([]);
        setLiveConflicts([]);
        setLiveTasks([]);
        setLiveBriefing(null);
        setLastSyncTime(null);
      }

      const freshToday = getLocalDateKey(new Date());
      setTodayDateKey(freshToday);
      setSelectedInboxDate(freshToday);
      setSelectedCalendarDate(freshToday);
      setAllRecentInbox(false);

      activeUserUidRef.current = result.user.uid;
      setUser({
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
        photoURL: result.user.photoURL
      });
      setHasToken(true);
      setIsDemoMode(false);
      setHasEnteredDashboard(false);
      await refreshAdminStatus();

      // Run mandatory real verification for Identity Match + Gmail + Calendar + Drive
      const verifiedState = await runWorkspaceVerification(
        result.accessToken,
        result.user.email,
        newSessionId
      );
      if (activeSessionIdRef.current !== newSessionId) return;

      if (verifiedState.allConnected) {
        const verifiedConnections: ServiceConnectionState = {
          gmail: verifiedState.gmail.connected,
          calendar: verifiedState.calendar.connected,
          drive: verifiedState.drive.connected
        };
        showToast(`Verified Gmail, Calendar & Drive for ${result.user.email}`);
        // Fetch live Workspace data with explicit verified connections BEFORE entering Dashboard
        await loadLiveWorkspaceData(result.accessToken, result.user.uid, newSessionId, {
          inboxDateKey: freshToday,
          calendarDateKey: freshToday,
          allRecent: false,
          connections: verifiedConnections
        });
        if (
          activeSessionIdRef.current === newSessionId &&
          serviceConnectionsRef.current.gmail &&
          serviceConnectionsRef.current.calendar &&
          serviceConnectionsRef.current.drive
        ) {
          setActiveTab('dashboard');
          setHasEnteredDashboard(true);
        }
      } else {
        setAuthError(verifiedState.failureSummary || 'One or more mandatory Google Workspace connections failed verification.');
        showToast('Additional Google Workspace permissions required');
      }
    } catch (err: any) {
      console.warn("Sign-in notice:", err);
      const msg = err?.message || "Sign in cancelled or popup blocked. Please retry.";
      setAuthError(msg);
      showToast("Sign in incomplete — please retry");
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleReverifyCurrentSession = async () => {
    if (!user) return;
    const token = getAccessToken(user.uid);
    const sessionId = activeSessionIdRef.current;
    const verifiedState = await runWorkspaceVerification(token, user.email, sessionId);
    if (verifiedState.allConnected && token) {
      const verifiedConnections: ServiceConnectionState = {
        gmail: verifiedState.gmail.connected,
        calendar: verifiedState.calendar.connected,
        drive: verifiedState.drive.connected
      };
      await loadLiveWorkspaceData(token, user.uid, sessionId, {
        connections: verifiedConnections
      });
      if (
        activeSessionIdRef.current === sessionId &&
        serviceConnectionsRef.current.gmail &&
        serviceConnectionsRef.current.calendar &&
        serviceConnectionsRef.current.drive
      ) {
        setActiveTab('dashboard');
        setHasEnteredDashboard(true);
      }
    }
  };

  // Handle Sign-Out - completely purges session, cancels pending tasks, and returns to landing page
  const handleSignOut = async () => {
    setIsSigningOut(true);
    activeSessionIdRef.current = Date.now();
    try {
      await logout();
      activeUserUidRef.current = null;
      setUser(null);
      setHasToken(false);
      setIsAdmin(false);
      setHasCalendarWrite(false);
      setHasDriveContentRead(false);
      setHasEnteredDashboard(false);
      updateServiceConnections({ gmail: false, calendar: false, drive: false });
      setWorkspaceVerification(createInitialVerificationState(null));
      setLiveEvents([]);
      setLiveCalendars([]);
      updateLiveEmailsSynced([]);
      setLiveDriveFiles([]);
      setDriveNextPageToken(undefined);
      setLiveConflicts([]);
      setLiveTasks([]);
      setLiveBriefing(null);
      setLastSyncTime(null);
      setIsDemoMode(false);
      setActiveTab('dashboard');
      setAuthError(null);
      showToast("Successfully signed out. Session data cleared.");
    } catch (err: any) {
      console.error("Sign out notice:", err);
    } finally {
      setIsSigningOut(false);
    }
  };

  // Reconnect/Verify individual or all mandatory Workspace services from Settings
  const handleConnectService = async (service: 'gmail' | 'calendar' | 'drive') => {
    const token = getAccessToken(user?.uid);
    if (!token || !user) {
      await handleSignIn({ forceConsent: true });
      return;
    }
    const verified = await runWorkspaceVerification(token, user.email, activeSessionIdRef.current);
    if (!verified.allConnected) {
      await handleSignIn({ forceConsent: true });
      return;
    }
    showToast(`${service.toUpperCase()} verified and connected`);
    await loadLiveWorkspaceData(token, user.uid, activeSessionIdRef.current, {
      connections: {
        gmail: verified.gmail.connected,
        calendar: verified.calendar.connected,
        drive: verified.drive.connected
      }
    });
  };

  // Disconnect mandatory service -> gate access back until reconnected
  const handleDisconnectService = (service: 'gmail' | 'calendar' | 'drive') => {
    updateServiceConnections(prev => ({ ...prev, [service]: false }));
    setHasEnteredDashboard(false);
    const disconnectReason = `${service === 'gmail' ? 'Gmail' : service === 'calendar' ? 'Google Calendar' : 'Google Drive'} was disconnected in Settings. All three Google Workspace connections are mandatory for DAYFLOW access.`;
    setWorkspaceVerification((prev) => ({
      ...prev,
      overallStatus: 'failed',
      allConnected: false,
      failureSummary: disconnectReason,
      [service]: {
        ...prev[service],
        status: 'error',
        connected: false,
        errorCode: 'UNVERIFIED',
        error: disconnectReason,
        checkedAt: new Date().toISOString()
      }
    }));
    if (service === 'calendar') {
      setLiveEvents([]);
      setLiveConflicts([]);
    } else if (service === 'gmail') {
      updateLiveEmailsSynced([]);
    } else if (service === 'drive') {
      setLiveDriveFiles([]);
    }
    showToast(`${service.toUpperCase()} disconnected — reconnection required`);
  };

  // Trigger Gemini AI Briefing generation
  const handleRefreshBriefing = async () => {
    setIsGeneratingBriefing(true);
    try {
      const result = await fetchDailyBriefing({
        events: currentEvents,
        emails: currentEmails,
        driveFiles: currentDriveFiles,
        tasks: currentTasks,
        dateStr: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      });
      if (isDemoMode) {
        setDemoBriefing({
          ...result.data,
          generatedAt: 'Just updated via Gemini 4 Hydrogen'
        });
      } else {
        setLiveBriefing({
          ...result.data,
          generatedAt: 'Live summary via Gemini 4 Hydrogen'
        });
      }
      showToast('Daily briefing regenerated with Gemini AI');
    } catch (e: any) {
      console.error(e);
      showToast('Updated with local intelligent synthesis');
    } finally {
      setIsGeneratingBriefing(false);
    }
  };

  // Global Sync Refresh
  const handleRefreshAll = async () => {
    setIsRefreshing(true);
    if (!isDemoMode && hasToken) {
      const token = getAccessToken(user?.uid);
      if (token) {
        await loadLiveWorkspaceData(token, user?.uid);
      }
    } else {
      setTimeout(() => {
        showToast('Demo workspace feeds synchronized');
      }, 500);
    }
    setIsRefreshing(false);
  };

  // Date-Aware Inbox Handlers (non-destructive merge on same scope, clean switch on scope change)
  const handleInboxDateChange = async (dateKey: string) => {
    const sameScope = inboxScopeRef.current.dateKey === dateKey && !inboxScopeRef.current.allRecent;
    setSelectedInboxDate(dateKey);
    setAllRecentInbox(false);
    if (!isDemoMode && serviceConnectionsRef.current.gmail) {
      const token = getAccessToken(user?.uid);
      if (token) {
        const sessionAtStart = activeSessionIdRef.current;
        setIsLoadingLiveData(true);
        setInboxSyncError(null);
        try {
          const mailResult = await fetchLiveEmailsDetailed(token, { dateKey, allRecent: false });
          if (activeSessionIdRef.current === sessionAtStart) {
            inboxScopeRef.current = { dateKey, allRecent: false };
            updateLiveEmailsSynced(prev =>
              mergeRefreshedEmails({
                existingEmails: prev,
                incomingEmails: mailResult.emails,
                sameScope,
                targetDateKey: dateKey,
                allRecent: false
              })
            );
            setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            if (!mailResult.complete && mailResult.failedDetailCount > 0) {
              setInboxSyncError(
                `Partial Gmail sync (${mailResult.failedDetailCount} message detail fetch failed).`
              );
            }
          }
        } catch (err: any) {
          const authFailure = isWorkspaceAuthFailureError(err);
          if (authFailure.isAuthError) {
            handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'gmail');
            return;
          }
          setInboxSyncError(
            `${err?.message || 'Could not load emails for selected date'}. Existing emails preserved.`
          );
          showToast(err?.message || 'Could not load emails for selected date');
        } finally {
          if (activeSessionIdRef.current === sessionAtStart) {
            setIsLoadingLiveData(false);
          }
        }
      }
    }
  };

  const handleToggleAllRecentInbox = async (val: boolean) => {
    const sameScope = inboxScopeRef.current.dateKey === selectedInboxDate && inboxScopeRef.current.allRecent === val;
    setAllRecentInbox(val);
    if (!isDemoMode && serviceConnectionsRef.current.gmail) {
      const token = getAccessToken(user?.uid);
      if (token) {
        const sessionAtStart = activeSessionIdRef.current;
        setIsLoadingLiveData(true);
        setInboxSyncError(null);
        try {
          const mailResult = await fetchLiveEmailsDetailed(token, { dateKey: selectedInboxDate, allRecent: val });
          if (activeSessionIdRef.current === sessionAtStart) {
            inboxScopeRef.current = { dateKey: selectedInboxDate, allRecent: val };
            updateLiveEmailsSynced(prev =>
              mergeRefreshedEmails({
                existingEmails: prev,
                incomingEmails: mailResult.emails,
                sameScope,
                targetDateKey: selectedInboxDate,
                allRecent: val
              })
            );
            setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          }
        } catch (err: any) {
          const authFailure = isWorkspaceAuthFailureError(err);
          if (authFailure.isAuthError) {
            handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'gmail');
            return;
          }
          setInboxSyncError(
            `${err?.message || 'Could not toggle inbox timeframe'}. Existing emails preserved.`
          );
          showToast(err?.message || 'Could not toggle inbox timeframe');
        } finally {
          if (activeSessionIdRef.current === sessionAtStart) {
            setIsLoadingLiveData(false);
          }
        }
      }
    }
  };

  const handleFetchEmailsForDate = async (dateKey: string): Promise<EmailItem[]> => {
    if (isDemoMode) return demoEmails;
    const token = getAccessToken(user?.uid);
    if (!token) return [];
    const mailResult = await fetchLiveEmailsDetailed(token, { dateKey, allRecent: false });
    if (dateKey === selectedInboxDate && !allRecentInbox) {
      updateLiveEmailsSynced(prev =>
        mergeRefreshedEmails({
          existingEmails: prev,
          incomingEmails: mailResult.emails,
          sameScope: true,
          targetDateKey: dateKey,
          allRecent: false
        })
      );
    }
    return mailResult.emails;
  };

  // Date-Aware Calendar Handlers
  const handleCalendarDateChange = async (dateKey: string) => {
    setSelectedCalendarDate(dateKey);
    if (!isDemoMode && serviceConnectionsRef.current.calendar) {
      const token = getAccessToken(user?.uid);
      if (token) {
        const sessionAtStart = activeSessionIdRef.current;
        setIsLoadingLiveData(true);
        try {
          const calRes = await fetchLiveCalendarEvents(token, { dateKey, timeZone: userTimeZone });
          if (activeSessionIdRef.current === sessionAtStart) {
            setLiveEvents(calRes.events);
            setLiveConflicts(calRes.conflicts);
            setLiveCalendars(calRes.calendars || []);
            setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          }
        } catch (err: any) {
          const authFailure = isWorkspaceAuthFailureError(err);
          if (authFailure.isAuthError) {
            handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'calendar');
            return;
          }
          showToast(err?.message || 'Could not load calendar for selected date');
        } finally {
          if (activeSessionIdRef.current === sessionAtStart) {
            setIsLoadingLiveData(false);
          }
        }
      }
    }
  };

  const handleFetchCalendarForDate = async (dateKey: string): Promise<{ events: CalendarEvent[]; conflicts: ScheduleConflict[] }> => {
    if (isDemoMode) {
      const matching = demoEvents.filter(e => !e.dateKey || e.dateKey === dateKey || dateKey === todayDateKey);
      return { events: matching, conflicts: dateKey === todayDateKey ? demoConflicts : [] };
    }
    const token = getAccessToken(user?.uid);
    if (!token) return { events: [], conflicts: [] };
    const calRes = await fetchLiveCalendarEvents(token, { dateKey, timeZone: userTimeZone });
    if (dateKey === selectedCalendarDate) {
      setLiveEvents(calRes.events);
      setLiveConflicts(calRes.conflicts);
    }
    return { events: calRes.events, conflicts: calRes.conflicts };
  };

  const handleCheckFreeBusy = async (attendeeEmails: string[], dateKey: string): Promise<{ verified: boolean; note: string }> => {
    if (isDemoMode) {
      return {
        verified: false,
        note: 'Demonstration mode simulates attendee availability. Connect a live Google account to query Google Calendar FreeBusy.'
      };
    }
    const token = getAccessToken(user?.uid);
    if (!token) {
      return { verified: false, note: 'No active Google OAuth token available; attendee availability is unverified.' };
    }
    const bounds = getLocalDayBounds(dateKey);
    const fb = await checkAttendeeFreeBusy(token, attendeeEmails, bounds.timeMinISO, bounds.timeMaxISO);
    return { verified: fb.verified, note: fb.note };
  };

  // Incremental OAuth Scope Handlers
  const handleRequestCalendarWriteScope = async (): Promise<boolean> => {
    const res = await requestAdditionalWorkspaceScopes([
      WORKSPACE_SCOPES.CALENDAR_WRITE,
      WORKSPACE_SCOPES.CALENDAR_READONLY
    ]);
    if (!res) {
      showToast('Calendar write permission prompt closed');
      return false;
    }
    setHasToken(true);
    syncPermissionFlags();
    const granted = canWriteCalendar();
    showToast(granted ? 'Google Calendar scheduling permission granted' : 'Calendar write permission not granted');
    await loadLiveWorkspaceData(res.accessToken, res.user.uid);
    return granted;
  };

  const handleRequestDriveContentScope = async (): Promise<boolean> => {
    const res = await requestAdditionalWorkspaceScopes([WORKSPACE_SCOPES.DRIVE_READONLY]);
    if (!res) {
      showToast('Drive content permission prompt closed');
      return false;
    }
    setHasToken(true);
    syncPermissionFlags();
    const granted = canReadDriveContent();
    showToast(granted ? 'Google Drive content read permission granted' : 'Drive content permission not granted');
    return granted;
  };

  // Drive Pagination & Real Content Analysis
  const handleLoadMoreDriveFiles = async () => {
    if (isDemoMode || !driveNextPageToken || isLoadingMoreDrive) return;
    const token = getAccessToken(user?.uid);
    if (!token) return;
    setIsLoadingMoreDrive(true);
    try {
      const more = await fetchLiveDriveFiles(token, { pageToken: driveNextPageToken, pageSize: 50, maxAutoPages: 2 });
      setLiveDriveFiles(prev => {
        const seen = new Set(prev.map(f => f.id));
        const merged = [...prev];
        for (const f of more.files) {
          if (!seen.has(f.id)) {
            seen.add(f.id);
            merged.push(f);
          }
        }
        return merged;
      });
      setDriveNextPageToken(more.nextPageToken);
      showToast(`Loaded ${more.files.length} more Drive files`);
    } catch (err: any) {
      const authFailure = isWorkspaceAuthFailureError(err);
      if (authFailure.isAuthError) {
        handleRuntimeWorkspaceAuthFailure(authFailure.reason || err.message, 'drive');
        return;
      }
      showToast(err?.message || 'Could not load additional Drive files');
    } finally {
      setIsLoadingMoreDrive(false);
    }
  };

  const handleAnalyzeDriveFile = async (file: DriveFile): Promise<{
    success: boolean;
    updatedFile?: DriveFile;
    requiresContentScope?: boolean;
    error?: string;
  }> => {
    if (isDemoMode) {
      const updatedFile: DriveFile = { ...file, contentAnalyzed: true };
      setDemoDriveFiles(prev => prev.map(f => (f.id === file.id ? updatedFile : f)));
      return { success: true, updatedFile };
    }
    const token = getAccessToken(user?.uid);
    if (!token) {
      return { success: false, error: 'Google session expired. Please reconnect your Google account.' };
    }
    const contentRes = await fetchDriveFileContent(token, file.id, file.mimeType);
    if (!contentRes.success || !contentRes.content) {
      return {
        success: false,
        requiresContentScope: contentRes.requiresContentScope,
        error: contentRes.error || 'Could not read file contents.'
      };
    }

    const analysis = await analyzeDriveFileWithGemini({
      fileName: file.name,
      fileTypeLabel: file.fileTypeLabel,
      contentText: contentRes.content
    });

    const updatedFile: DriveFile = {
      ...file,
      aiSummary: analysis.summary,
      keyPoints: analysis.keyPoints,
      contentAnalyzed: true,
      extractedTextPreview: contentRes.content.slice(0, 600)
    };
    setLiveDriveFiles(prev => prev.map(f => (f.id === file.id ? updatedFile : f)));
    showToast(`Analyzed "${file.name}"`);
    return { success: true, updatedFile };
  };

  // Mark Email Replied
  const handleMarkReplied = (emailId: string) => {
    if (isDemoMode) {
      setDemoEmails(prev => prev.map(e => e.id === emailId ? { ...e, isReplied: true } : e));
      if (emailId === 'mail-1') {
        setDemoTasks(prev => prev.map(t => t.id === 'task-1' ? { ...t, completed: true } : t));
      }
    } else {
      updateLiveEmailsSynced(prev => prev.map(e => e.id === emailId ? { ...e, isReplied: true } : e));
    }
    showToast('Reply recorded and thread marked handled');
  };

  // Resolve Calendar Conflict live in state
  const handleResolveConflict = (conflictId: string, resolutionAction: 'reschedule_design' | 'delegate') => {
    if (isDemoMode) {
      if (resolutionAction === 'reschedule_design') {
        setDemoEvents(prev => prev.map(evt => {
          if (evt.id === 'evt-3') {
            return {
              ...evt,
              startTime: '15:15',
              endTime: '16:00',
              isConflict: false,
              conflictWithId: undefined,
              preparationNotes: 'Rescheduled to 3:15 PM slot to clear conflict with Executive Sync.'
            };
          }
          if (evt.id === 'evt-4') {
            return { ...evt, isConflict: false, conflictWithId: undefined };
          }
          return evt;
        }));
        setDemoConflicts([]);
        setDemoTasks(prev => prev.map(t => t.id === 'task-2' ? { ...t, completed: true } : t));
        showToast("Design Review successfully moved to 3:15 PM. Calendar conflict cleared!");
      } else {
        setDemoEvents(prev => prev.map(evt => {
          if (evt.id === 'evt-3') {
            return { ...evt, isConflict: false, preparationNotes: 'Delegated to Liam Vance. Alex excused.' };
          }
          if (evt.id === 'evt-4') {
            return { ...evt, isConflict: false };
          }
          return evt;
        }));
        setDemoConflicts([]);
        setDemoTasks(prev => prev.map(t => t.id === 'task-2' ? { ...t, completed: true } : t));
        showToast("Design Review delegated to Liam Vance. Schedule clash resolved!");
      }
    } else {
      setLiveConflicts(prev => prev.filter(c => c.id !== conflictId));
      showToast("Live conflict dismissed in DAYFLOW overview.");
    }
  };

  // Task Toggle
  const handleToggleTask = (taskId: string) => {
    if (isDemoMode) {
      setDemoTasks(prev => prev.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t));
    } else {
      setLiveTasks(prev => prev.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t));
    }
  };

  // Add Task
  const handleAddTask = (title: string, priority: DailyTask['priority'], dueTime: string) => {
    const newTask: DailyTask = {
      id: `task-${Date.now()}`,
      title,
      source: 'manual',
      priority,
      dueTime,
      completed: false,
      category: 'General'
    };
    if (isDemoMode) {
      setDemoTasks(prev => [newTask, ...prev]);
    } else {
      setLiveTasks(prev => [newTask, ...prev]);
    }
    showToast('Task added to today\'s agenda');
  };

  // Confirmed Calendar & Google Meet Event Creation (Demo + Live Google Calendar API)
  const handleCreateEventConfirmed = async (payload: {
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
  }): Promise<{ success: boolean; meetUrl?: string; error?: string; needsWriteScope?: boolean }> => {
    const { durationMinutes, durationLabel } = computeDurationInfo(payload.startTime, payload.endTime, false);
    const temporalStatus = getEventTemporalStatus(payload.dateKey, payload.startTime, payload.endTime, false);

    if (isDemoMode) {
      const demoMeetUrl = payload.includeMeet ? 'https://meet.google.com/demo-preview-only' : undefined;
      const attendeesList = [
        { name: user?.displayName || 'You', email: user?.email || 'you@company.io', self: true },
        ...(payload.attendees || []).map(email => ({ name: email.split('@')[0], email }))
      ];
      const newEvent: CalendarEvent = {
        id: `evt-${Date.now()}`,
        title: payload.title,
        dateKey: payload.dateKey,
        startTime: payload.startTime,
        endTime: payload.endTime,
        durationMinutes,
        durationLabel,
        location: payload.location || (payload.includeMeet ? 'Google Meet' : undefined),
        meetUrl: demoMeetUrl,
        attendees: attendeesList,
        isSharedMeeting: (payload.attendees?.length || 0) > 0,
        priority: 'medium',
        category: payload.includeMeet ? '1on1' : 'deep_work',
        preparationNotes: payload.description,
        status: 'confirmed',
        temporalStatus
      };
      setDemoEvents(prev => [...prev, newEvent].sort((a, b) => a.startTime.localeCompare(b.startTime)));
      showToast(`Saved "${payload.title}" to Demonstration schedule`);
      return { success: true, meetUrl: demoMeetUrl };
    }

    const token = getAccessToken(user?.uid);
    if (!token) {
      return { success: false, error: 'Google session expired. Please reconnect your Google account.' };
    }
    if (!canWriteCalendar()) {
      return {
        success: false,
        needsWriteScope: true,
        error: 'Google Calendar write permission (calendar.events) is required before saving events.'
      };
    }

    const res = await createGoogleCalendarEvent(token, {
      calendarId: payload.calendarId || 'primary',
      title: payload.title,
      dateKey: payload.dateKey,
      startTime: payload.startTime,
      endTime: payload.endTime,
      description: payload.description,
      location: payload.location,
      timeZone: userTimeZone,
      includeMeet: payload.includeMeet,
      attendees: payload.attendees,
      sendUpdates: payload.sendUpdates || 'none'
    });

    if (!res.success) {
      const authFailure = isWorkspaceAuthFailureError(res.error);
      if (authFailure.isAuthError && !res.needsWriteScope) {
        handleRuntimeWorkspaceAuthFailure(authFailure.reason || res.error || 'Google Calendar authorization expired.', 'calendar');
      }
      return { success: false, needsWriteScope: res.needsWriteScope, error: res.error };
    }

    // Re-sync live calendar immediately to confirm persistence & update view/conflicts
    const refreshed = await fetchLiveCalendarEvents(token, { dateKey: payload.dateKey, timeZone: userTimeZone });
    setSelectedCalendarDate(payload.dateKey);
    setLiveEvents(refreshed.events);
    setLiveConflicts(refreshed.conflicts);
    setLastSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    showToast(
      res.meetUrl
        ? `Created Google Meet "${payload.title}" on Google Calendar`
        : `Added "${payload.title}" to Google Calendar`
    );
    return { success: true, meetUrl: res.meetUrl };
  };

  // Confirmed Calendar Event Reschedule (Demo + Live Google Calendar API)
  const handleUpdateEventConfirmed = async (payload: {
    calendarId: string;
    eventId: string;
    dateKey: string;
    startTime: string;
    endTime: string;
  }): Promise<{ success: boolean; error?: string; needsWriteScope?: boolean }> => {
    const { durationMinutes, durationLabel } = computeDurationInfo(payload.startTime, payload.endTime, false);
    const temporalStatus = getEventTemporalStatus(payload.dateKey, payload.startTime, payload.endTime, false);

    if (isDemoMode) {
      setDemoEvents(prev =>
        prev
          .map(evt =>
            evt.id === payload.eventId
              ? {
                  ...evt,
                  dateKey: payload.dateKey,
                  startTime: payload.startTime,
                  endTime: payload.endTime,
                  durationMinutes,
                  durationLabel,
                  temporalStatus,
                  isConflict: false,
                  conflictWithId: undefined
                }
              : evt
          )
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
      );
      showToast('Demonstration event rescheduled');
      return { success: true };
    }

    const token = getAccessToken(user?.uid);
    if (!token) {
      return { success: false, error: 'Google session expired. Please reconnect your Google account.' };
    }
    if (!canWriteCalendar()) {
      return {
        success: false,
        needsWriteScope: true,
        error: 'Google Calendar write permission (calendar.events) is required before updating events.'
      };
    }

    const res = await updateGoogleCalendarEventTime(token, {
      calendarId: payload.calendarId || 'primary',
      eventId: payload.eventId,
      dateKey: payload.dateKey,
      startTime: payload.startTime,
      endTime: payload.endTime,
      timeZone: userTimeZone
    });

    if (!res.success) {
      return { success: false, needsWriteScope: res.needsWriteScope, error: res.error };
    }

    const refreshed = await fetchLiveCalendarEvents(token, { dateKey: payload.dateKey, timeZone: userTimeZone });
    if (payload.dateKey === selectedCalendarDate) {
      setLiveEvents(refreshed.events);
      setLiveConflicts(refreshed.conflicts);
    }
    showToast('Event rescheduled on Google Calendar');
    return { success: true };
  };

  // Reset demo data
  const handleResetDemoData = () => {
    setDemoBriefing(INITIAL_BRIEFING);
    setDemoEvents(INITIAL_EVENTS);
    setDemoConflicts(INITIAL_CONFLICTS);
    setDemoEmails(INITIAL_EMAILS);
    setDemoDriveFiles(INITIAL_DRIVE_FILES);
    setDemoTasks(INITIAL_TASKS);
    showToast('Demonstration data restored to initial state');
  };

  // Metrics - dynamically isolated and excluding spam_suspect so junk never inflates unread/urgent counts
  const unreadEmailCount = isDemoMode
    ? demoEmails.filter(e => e.category !== 'spam_suspect' && !e.isReplied).length
    : (user ? currentEmails.filter(e => e.category !== 'spam_suspect' && !e.isReplied).length : 0);
  const urgentEmailCount = isDemoMode
    ? demoEmails.filter(e => e.category === 'urgent_action_reply' && !e.isReplied).length
    : (user ? currentEmails.filter(e => e.category === 'urgent_action_reply' && !e.isReplied).length : 0);
  const deadlineCount = isDemoMode
    ? demoTasks.filter(t => !t.completed).length
    : (user ? currentTasks.filter(t => !t.completed).length : 0);
  const conflictCount = isDemoMode
    ? demoConflicts.length
    : (user ? currentConflicts.length : 0);
  const meetingHours = currentEvents.reduce((acc, evt) => {
    try {
      const [startH, startM] = evt.startTime.split(':').map(Number);
      const [endH, endM] = evt.endTime.split(':').map(Number);
      const duration = (endH * 60 + endM - (startH * 60 + startM)) / 60;
      return acc + (duration > 0 ? duration : 0.75);
    } catch {
      return acc + 0.75;
    }
  }, 0);

  // Controlled Signing Out Feedback Screen
  if (isSigningOut) {
    return (
      <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col items-center justify-center p-6 font-sans">
        <div className="p-8 rounded-3xl bg-white border border-slate-200/90 shadow-xl max-w-sm w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto border border-indigo-100">
            <RefreshCw className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Signing you out...</h2>
            <p className="text-xs text-slate-500 mt-1">Clearing credentials and personal session data safely.</p>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Visitor Landing Page
  if (!user && !isDemoMode) {
    return (
      <LandingPage
        onSignIn={() => handleSignIn()}
        isSigningIn={isSigningIn}
        authError={authError}
        onClearError={() => setAuthError(null)}
      />
    );
  }

  // Mandatory Google Workspace Verification Gate before Dashboard Entry
  const allMandatoryConnected =
    workspaceVerification.allConnected &&
    serviceConnections.gmail &&
    serviceConnections.calendar &&
    serviceConnections.drive;

  if (!isDemoMode && user && (!allMandatoryConnected || !hasEnteredDashboard)) {
    return (
      <ConnectionVerificationScreen
        user={user}
        verification={workspaceVerification}
        hasAccessToken={hasToken}
        isAuthorizing={isSigningIn}
        isLoadingData={isLoadingLiveData}
        authError={authError}
        onRetryAuthorization={() => handleSignIn({ forceConsent: true })}
        onReverifyCurrentSession={handleReverifyCurrentSession}
        onSwitchAccount={() => handleSignIn({ selectAccount: true })}
        onSignOut={handleSignOut}
        onProceedToDashboard={async () => {
          if (allMandatoryConnected) {
            const token = getAccessToken(user.uid);
            if (token && !lastSyncTime && !isLoadingLiveData) {
              await loadLiveWorkspaceData(token, user.uid, activeSessionIdRef.current, {
                connections: {
                  gmail: workspaceVerification.gmail.connected,
                  calendar: workspaceVerification.calendar.connected,
                  drive: workspaceVerification.drive.connected
                }
              });
            }
            setHasEnteredDashboard(true);
            setActiveTab('dashboard');
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col font-sans selection:bg-indigo-100 selection:text-indigo-900">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-bounce">
          <div className="bg-slate-900 text-white px-4 py-2.5 rounded-2xl shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Navbar (Unlocked for Authenticated User or Demo Mode) */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isDemoMode={isDemoMode}
        onRefreshAll={handleRefreshAll}
        isRefreshing={isRefreshing || isLoadingLiveData}
        unreadEmailCount={unreadEmailCount}
        conflictCount={conflictCount}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        isSigningIn={isSigningIn}
        isAdmin={isAdmin}
      />

      {/* Main Content Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Demonstration Mode Callout Banner when Demo is explicitly active */}
        {isDemoMode && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
              <div>
                <span className="font-bold text-amber-900">Demonstration Scenario Active: </span>
                <span className="text-amber-800">You are exploring pre-loaded executive sample data. Real Google feeds are detached.</span>
              </div>
            </div>
            <button
              onClick={() => {
                setIsDemoMode(false);
                if (user && hasToken) {
                  const token = getAccessToken();
                  if (token) loadLiveWorkspaceData(token, user.uid);
                }
              }}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-2xs transition cursor-pointer shrink-0"
            >
              Exit to Live Mode
            </button>
          </div>
        )}

            {/* Dashboard Tab */}
            {activeTab === 'dashboard' && (
              <div className="space-y-6">
                {/* Hero Personalized Greeting with real user identity & honest metrics */}
                <DailyGreeting
                  userName={user?.displayName ? user.displayName.split(' ')[0] : (isDemoMode ? 'Alex' : 'Guest')}
                  isDemoMode={isDemoMode}
                  onRefreshBriefing={handleRefreshBriefing}
                  isGeneratingBriefing={isGeneratingBriefing}
                  meetingCount={currentEvents.length}
                  meetingHours={Math.round(meetingHours * 10) / 10}
                  urgentEmailCount={urgentEmailCount}
                  deadlineCount={deadlineCount}
                  conflictCount={conflictCount}
                  onNavigateTab={setActiveTab}
                />

                {/* Schedule Conflict Alert Banner (strictly rendered ONLY if real conflicts exist) */}
                {conflictCount > 0 && (
                  <ConflictAlertBanner
                    conflicts={currentConflicts}
                    onResolveConflict={handleResolveConflict}
                  />
                )}

                {/* AI Daily Briefing Master Card */}
                <BriefingCard
                  briefing={currentBriefing}
                  isGenerating={isGeneratingBriefing || isLoadingLiveData}
                  onNavigateTab={setActiveTab}
                />

                {/* Two-Column Responsive Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left Column (lg: 7 cols) */}
                  <div className="lg:col-span-7 space-y-6">
                    <CalendarWidget
                      events={currentEvents}
                      onNavigateTab={setActiveTab}
                      onResolveConflictPrompt={() => setActiveTab('calendar')}
                      isConnected={serviceConnections.calendar}
                      onConnectService={() => handleConnectService('calendar')}
                    />
                    <InboxWidget
                      emails={currentEmails}
                      onMarkReplied={handleMarkReplied}
                      onNavigateTab={setActiveTab}
                      isConnected={serviceConnections.gmail}
                      onConnectService={() => handleConnectService('gmail')}
                    />
                  </div>

                  {/* Right Column (lg: 5 cols) */}
                  <div className="lg:col-span-5 space-y-6">
                    <TasksWidget
                      tasks={currentTasks}
                      onToggleTask={handleToggleTask}
                      onAddTask={handleAddTask}
                    />
                    <DriveActivityWidget
                      files={currentDriveFiles}
                      onNavigateTab={setActiveTab}
                      isConnected={serviceConnections.drive}
                      onConnectService={() => handleConnectService('drive')}
                    />
                  </div>
                </div>
              </div>
            )}

        {/* Dedicated Tab Views */}
        {activeTab === 'briefing' && (
          <DailyBriefingView
            briefing={currentBriefing}
            events={currentEvents}
            emails={currentEmails}
            tasks={currentTasks}
            onRefreshBriefing={handleRefreshBriefing}
            isGenerating={isGeneratingBriefing || isLoadingLiveData}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'inbox' && (
          <InboxInsightsView
            emails={currentEmails}
            events={currentEvents}
            canWriteCalendar={hasCalendarWrite}
            isDemoMode={isDemoMode}
            syncError={inboxSyncError}
            onMarkReplied={handleMarkReplied}
            onRefreshEmails={handleRefreshAll}
            isRefreshing={isLoadingLiveData}
            selectedDateKey={selectedInboxDate}
            todayDateKey={todayDateKey}
            timeZone={userTimeZone}
            allRecentMode={allRecentInbox}
            lastSyncTime={lastSyncTime}
            onChangeDate={handleInboxDateChange}
            onToggleAllRecent={handleToggleAllRecentInbox}
            onFetchCalendarForDate={handleFetchCalendarForDate}
            onRequestCalendarWriteScope={handleRequestCalendarWriteScope}
            onCreateEventConfirmed={handleCreateEventConfirmed}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarOverviewView
            events={currentEvents}
            conflicts={currentConflicts}
            calendars={liveCalendars}
            holidays={liveHolidays}
            holidaySource={holidaySource}
            holidayPreference={holidayPreference}
            selectedDateKey={selectedCalendarDate}
            todayDateKey={todayDateKey}
            timeZone={userTimeZone}
            hasWriteAccess={hasCalendarWrite}
            isDemoMode={isDemoMode}
            isRefreshing={isLoadingLiveData}
            onChangeDate={handleCalendarDateChange}
            onChangeHolidayPreference={handleUpdateHolidayPreference}
            onRefreshCalendar={() => handleCalendarDateChange(selectedCalendarDate)}
            onResolveConflict={handleResolveConflict}
            onRequestCalendarWriteScope={handleRequestCalendarWriteScope}
            onFetchEventsForDate={(dateKey) => handleFetchCalendarForDate(dateKey).then(r => r.events)}
            onCheckFreeBusy={handleCheckFreeBusy}
            onCreateEventConfirmed={handleCreateEventConfirmed}
            onUpdateEventConfirmed={handleUpdateEventConfirmed}
          />
        )}

        {activeTab === 'drive' && (
          <DriveActivityView
            files={currentDriveFiles}
            hasMoreFiles={Boolean(driveNextPageToken)}
            isLoadingMore={isLoadingMoreDrive}
            isRefreshing={isLoadingLiveData}
            hasContentScope={hasDriveContentRead}
            isDemoMode={isDemoMode}
            onRefreshDrive={handleRefreshAll}
            onLoadMoreFiles={handleLoadMoreDriveFiles}
            onAnalyzeFile={handleAnalyzeDriveFile}
            onRequestDriveContentScope={handleRequestDriveContentScope}
          />
        )}

        {activeTab === 'assistant' && (
          <AIAssistantView
            userUid={user?.uid}
            events={currentEvents}
            emails={currentEmails}
            driveFiles={currentDriveFiles}
            tasks={currentTasks}
            conflicts={currentConflicts}
            holidays={liveHolidays}
            holidayPreference={holidayPreference}
            dailyContext={dailyContext}
            canWriteCalendar={hasCalendarWrite}
            canReadDriveContent={hasDriveContentRead}
            isDemoMode={isDemoMode}
            onFetchCalendarForDate={handleFetchCalendarForDate}
            onFetchEmailsForDate={handleFetchEmailsForDate}
            onAnalyzeDriveFile={handleAnalyzeDriveFile}
            onCheckFreeBusy={handleCheckFreeBusy}
            onCreateEventConfirmed={handleCreateEventConfirmed}
            onUpdateEventConfirmed={handleUpdateEventConfirmed}
            onRequestCalendarWriteScope={handleRequestCalendarWriteScope}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            isDemoMode={isDemoMode}
            onToggleDemoMode={(val) => {
              setIsDemoMode(val);
              if (!val && hasToken) {
                const token = getAccessToken(user?.uid);
                if (token) loadLiveWorkspaceData(token, user?.uid);
              }
            }}
            user={user}
            hasAccessToken={hasToken}
            serviceConnections={serviceConnections}
            workspaceVerification={workspaceVerification}
            onConnectService={handleConnectService}
            onDisconnectService={handleDisconnectService}
            onSignIn={() => handleSignIn({ selectAccount: true })}
            onSignOut={handleSignOut}
            onResetDemoData={handleResetDemoData}
            authError={authError}
            onClearAuthError={() => setAuthError(null)}
            isSigningIn={isSigningIn}
            isAdmin={isAdmin}
            onNavigateTab={setActiveTab}
            holidayPreference={holidayPreference}
            onUpdateHolidayPreference={handleUpdateHolidayPreference}
          />
        )}

        {activeTab === 'admin' && (
          <AdminConsoleView
            user={user}
            isDemoMode={isDemoMode}
            onToggleDemoMode={(val) => {
              setIsDemoMode(val);
              if (!val && hasToken) {
                const token = getAccessToken(user?.uid);
                if (token) loadLiveWorkspaceData(token, user?.uid);
              }
            }}
            onResetDemoData={handleResetDemoData}
            onNavigateTab={setActiveTab}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200/80 bg-white py-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 tracking-tight">DAYFLOW</span>
            <span>—</span>
            <span>Your Day, Simplified</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
