import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Mail, 
  Calendar, 
  HardDrive, 
  Sparkles, 
  Check, 
  Clock, 
  LogOut, 
  User as UserIcon, 
  Link2, 
  Unlink, 
  Copy, 
  CheckCircle2, 
  Bell, 
  ChevronDown, 
  ChevronUp, 
  ArrowRight,
  ShieldAlert,
  KeyRound,
  Globe
} from 'lucide-react';
import { AuthUser, ServiceConnectionState, WorkspaceVerificationState, ActiveTab, HolidayPreference } from '../../types/dayflow';
import { SUPPORTED_COUNTRIES } from '../../services/holidayService';

interface SettingsViewProps {
  isDemoMode: boolean;
  onToggleDemoMode: (val: boolean) => void;
  user: AuthUser | null;
  hasAccessToken: boolean;
  serviceConnections: ServiceConnectionState;
  workspaceVerification?: WorkspaceVerificationState;
  onConnectService: (service: 'gmail' | 'calendar' | 'drive') => Promise<void>;
  onDisconnectService: (service: 'gmail' | 'calendar' | 'drive') => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onResetDemoData: () => void;
  authError?: string | null;
  onClearAuthError?: () => void;
  isSigningIn?: boolean;
  isAdmin?: boolean;
  onNavigateTab?: (tab: ActiveTab) => void;
  holidayPreference?: HolidayPreference;
  onUpdateHolidayPreference?: (pref: HolidayPreference) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  isDemoMode,
  onToggleDemoMode,
  user,
  hasAccessToken,
  serviceConnections,
  workspaceVerification,
  onConnectService,
  onDisconnectService,
  onSignIn,
  onSignOut,
  onResetDemoData,
  authError,
  onClearAuthError,
  isSigningIn = false,
  isAdmin = false,
  onNavigateTab,
  holidayPreference,
  onUpdateHolidayPreference
}) => {
  // Per-user preference isolation
  const storageKey = user ? `dayflow_prefs_${user.uid}` : 'dayflow_prefs_demo';

  const [briefingTime, setBriefingTime] = useState('08:00');
  const [briefingTone, setBriefingTone] = useState<'executive' | 'concise' | 'detailed'>('executive');
  const [audioSpeed, setAudioSpeed] = useState('1.0');
  const [dailyDigestEnabled, setDailyDigestEnabled] = useState(true);
  const [connectingService, setConnectingService] = useState<string | null>(null);
  const [pendingDisconnectService, setPendingDisconnectService] = useState<'gmail' | 'calendar' | 'drive' | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [showAccountDiagnostics, setShowAccountDiagnostics] = useState(false);

  // Load isolated user preferences when user or storageKey changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.briefingTime) setBriefingTime(parsed.briefingTime);
        if (parsed.briefingTone) setBriefingTone(parsed.briefingTone);
        if (parsed.audioSpeed) setAudioSpeed(parsed.audioSpeed);
        if (typeof parsed.dailyDigestEnabled === 'boolean') setDailyDigestEnabled(parsed.dailyDigestEnabled);
      } else {
        // Defaults
        setBriefingTime('08:00');
        setBriefingTone('executive');
        setAudioSpeed('1.0');
        setDailyDigestEnabled(true);
      }
    } catch {
      // Ignore parse errors
    }
  }, [storageKey]);

  // Save isolated user preferences
  const updatePreference = (key: string, val: any) => {
    try {
      const saved = localStorage.getItem(storageKey);
      const current = saved ? JSON.parse(saved) : {};
      current[key] = val;
      localStorage.setItem(storageKey, JSON.stringify(current));
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleService = async (service: 'gmail' | 'calendar' | 'drive') => {
    if (serviceConnections[service]) {
      setPendingDisconnectService(service);
    } else {
      setConnectingService(service);
      try {
        await onConnectService(service);
      } finally {
        setConnectingService(null);
      }
    }
  };

  const confirmDisconnect = (service: 'gmail' | 'calendar' | 'drive') => {
    setPendingDisconnectService(null);
    onDisconnectService(service);
  };

  const handleCopyUid = () => {
    if (user?.uid) {
      navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    }
  };

  const userDisplayName = user?.displayName || user?.email?.split('@')[0] || (isDemoMode ? 'Alex Chen' : 'Authenticated User');
  const userInitials = (user?.displayName || user?.email || 'U').substring(0, 2).toUpperCase();

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* View Header */}
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Account Settings
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Manage your personal Google account, connected workspace services, and AI briefing parameters.
        </p>
      </div>

      {/* Admin Quick Banner (Visible ONLY to verified Administrators) */}
      {isAdmin && onNavigateTab && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-50 via-indigo-50/50 to-white border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900">Administrator Privileges Active</span>
                <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                  Authorized Admin
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                You have authorized access to system governance, multi-user deployment audits, and Google Cloud Console guides.
              </p>
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('admin')}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-xs transition cursor-pointer"
          >
            <span>Open Admin Console</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Profile & Authentication Card */}
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Personal Profile & Security
            </h2>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
            <Check className="w-3 h-3" /> Google Verified
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={userDisplayName}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-indigo-100 shadow-xs"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white font-bold text-lg flex items-center justify-center shadow-xs">
                {userInitials}
              </div>
            )}

            <div className="space-y-0.5">
              <h3 className="text-base font-bold text-slate-900">
                {userDisplayName}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {user?.email || 'No email associated'}
              </p>
              <div className="pt-1 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {workspaceVerification?.accountMatches
                    ? 'Same-Account Workspace Match Verified'
                    : 'Authenticated Session'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              onClick={onSignIn}
              disabled={isSigningIn}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition cursor-pointer"
            >
              Switch Account
            </button>
            <button
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Collapsible Account Diagnostics */}
        {user?.uid && (
          <div className="pt-3 border-t border-slate-100">
            <button
              onClick={() => setShowAccountDiagnostics(!showAccountDiagnostics)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 font-medium cursor-pointer"
            >
              <span>Account Diagnostics & Identifier</span>
              {showAccountDiagnostics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showAccountDiagnostics && (
              <div className="mt-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <span className="font-bold text-slate-800 block text-[11px]">Firebase User Identifier (UID)</span>
                  <span className="font-mono text-[11px] text-slate-600 select-all block">
                    {user.uid}
                  </span>
                </div>

                <button
                  onClick={handleCopyUid}
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition cursor-pointer"
                >
                  {copiedUid ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700 font-bold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Copy UID</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Mandatory Google Workspace Connected Feeds */}
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Mandatory Google Workspace Connections
            </h2>
            <p className="text-xs text-slate-500">
              Gmail, Google Calendar, and Google Drive are all required for DAYFLOW. Disconnecting a service will require reconnection before returning to your workspace.
            </p>
          </div>
          {workspaceVerification?.lastVerifiedAt && (
            <span className="text-[11px] font-medium text-slate-500 shrink-0">
              Verified {new Date(workspaceVerification.lastVerifiedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>

        <div className="space-y-4">
          {/* Gmail */}
          <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Gmail</h3>
                    <span className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${
                      serviceConnections.gmail 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : 'bg-rose-100 text-rose-700'
                    }`}>
                      {serviceConnections.gmail ? 'Connected & Verified' : 'Disconnected (Required)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Reads email subjects, snippets, and unreplied flags for daily triage and smart executive drafting.
                  </p>
                  <span className="text-[10px] font-mono text-slate-400 block pt-0.5">
                    Scope: https://www.googleapis.com/auth/gmail.readonly
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleToggleService('gmail')}
                disabled={connectingService === 'gmail'}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer ${
                  serviceConnections.gmail
                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                }`}
              >
                {connectingService === 'gmail' ? (
                  <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                ) : serviceConnections.gmail ? (
                  <>
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Reconnect Gmail</span>
                  </>
                )}
              </button>
            </div>

            {pendingDisconnectService === 'gmail' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Gmail is mandatory for DAYFLOW.</strong> Disconnecting Gmail pauses Dashboard access until you reconnect all required services.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => confirmDisconnect('gmail')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Confirm Disconnect
                  </button>
                  <button
                    onClick={() => setPendingDisconnectService(null)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Google Calendar */}
          <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 border border-blue-200">
                  <Calendar className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Google Calendar</h3>
                    <span className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${
                      serviceConnections.calendar 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : 'bg-rose-100 text-rose-700'
                    }`}>
                      {serviceConnections.calendar ? 'Connected & Verified' : 'Disconnected (Required)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Queries your daily agenda, detects overlaps, finds free focus slots, and schedules Google Meet sessions.
                  </p>
                  <span className="text-[10px] font-mono text-slate-400 block pt-0.5">
                    Scopes: calendar.events.readonly, calendar.events, calendar.readonly
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleToggleService('calendar')}
                disabled={connectingService === 'calendar'}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer ${
                  serviceConnections.calendar
                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                }`}
              >
                {connectingService === 'calendar' ? (
                  <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                ) : serviceConnections.calendar ? (
                  <>
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Reconnect Calendar</span>
                  </>
                )}
              </button>
            </div>

            {pendingDisconnectService === 'calendar' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Google Calendar is mandatory for DAYFLOW.</strong> Disconnecting Calendar pauses Dashboard access until you reconnect all required services.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => confirmDisconnect('calendar')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Confirm Disconnect
                  </button>
                  <button
                    onClick={() => setPendingDisconnectService(null)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Google Drive */}
          <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 border border-amber-200">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Google Drive</h3>
                    <span className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${
                      serviceConnections.drive 
                        ? 'bg-emerald-100 text-emerald-800' 
                        : 'bg-rose-100 text-rose-700'
                    }`}>
                      {serviceConnections.drive ? 'Connected & Verified' : 'Disconnected (Required)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Reads recently updated Google Docs, Sheets, and Slides for ownership tracking and content analysis.
                  </p>
                  <span className="text-[10px] font-mono text-slate-400 block pt-0.5">
                    Scope: https://www.googleapis.com/auth/drive.readonly
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleToggleService('drive')}
                disabled={connectingService === 'drive'}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer ${
                  serviceConnections.drive
                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs'
                }`}
              >
                {connectingService === 'drive' ? (
                  <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                ) : serviceConnections.drive ? (
                  <>
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Reconnect Drive</span>
                  </>
                )}
              </button>
            </div>

            {pendingDisconnectService === 'drive' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Google Drive is mandatory for DAYFLOW.</strong> Disconnecting Drive pauses Dashboard access until you reconnect all required services.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => confirmDisconnect('drive')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Confirm Disconnect
                  </button>
                  <button
                    onClick={() => setPendingDisconnectService(null)}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Personal AI Preferences & Behaviour */}
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-6">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            AI Briefing & Assistant Preferences
          </h2>
          <p className="text-xs text-slate-500">
            Customize how DAYFLOW synthesizes your agenda and communicates recommendations.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div className="space-y-2">
            <label className="font-semibold text-slate-700 block">
              Morning Delivery Time
            </label>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <input
                type="time"
                value={briefingTime}
                onChange={(e) => {
                  setBriefingTime(e.target.value);
                  updatePreference('briefingTime', e.target.value);
                }}
                className="p-2.5 rounded-xl border border-slate-300 font-mono text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="font-semibold text-slate-700 block">
              Briefing Synthesis Style
            </label>
            <select
              value={briefingTone}
              onChange={(e) => {
                const val = e.target.value as any;
                setBriefingTone(val);
                updatePreference('briefingTone', val);
              }}
              className="w-full p-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="executive">Executive (High-level & Tactical)</option>
              <option value="concise">Ultra-Concise Bullet Points</option>
              <option value="detailed">Detailed with Full Meeting Context</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="font-semibold text-slate-700 block">
              Voice Narration Speed
            </label>
            <select
              value={audioSpeed}
              onChange={(e) => {
                const val = e.target.value;
                setAudioSpeed(val);
                updatePreference('audioSpeed', val);
              }}
              className="w-full p-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              <option value="0.9">0.9x (Deliberate)</option>
              <option value="1.0">1.0x (Standard)</option>
              <option value="1.2">1.2x (Brisk Executive)</option>
            </select>
          </div>
        </div>

        {/* Notifications & Daily Digest */}
        <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-900 block">Morning Workspace Digest</span>
              <span className="text-[11px] text-slate-500">Automatically prepare executive summary upon opening DAYFLOW.</span>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={dailyDigestEnabled}
              onChange={(e) => {
                setDailyDigestEnabled(e.target.checked);
                updatePreference('dailyDigestEnabled', e.target.checked);
              }}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
          </label>
        </div>

        {/* Public Holiday Awareness Region Preference */}
        {holidayPreference && onUpdateHolidayPreference && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-indigo-600" />
              <span className="text-xs font-bold text-slate-900">Calendar Holiday Region &amp; Country</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 block">Country</label>
                <select
                  value={holidayPreference.countryCode}
                  onChange={(e) => {
                    const selected = SUPPORTED_COUNTRIES.find(c => c.code === e.target.value);
                    if (selected) {
                      onUpdateHolidayPreference({
                        countryCode: selected.code,
                        countryName: selected.name,
                        region: selected.regions?.[0]
                      });
                    }
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
                >
                  {SUPPORTED_COUNTRIES.map(c => (
                    <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-slate-700 block">State / Region (Optional)</label>
                {(() => {
                  const activeCountry = SUPPORTED_COUNTRIES.find(c => c.code === holidayPreference.countryCode);
                  if (activeCountry?.regions && activeCountry.regions.length > 0) {
                    return (
                      <select
                        value={holidayPreference.region || activeCountry.regions[0]}
                        onChange={(e) =>
                          onUpdateHolidayPreference({
                            countryCode: holidayPreference.countryCode,
                            countryName: holidayPreference.countryName,
                            region: e.target.value
                          })
                        }
                        className="w-full p-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
                      >
                        {activeCountry.regions.map(r => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    );
                  }
                  return (
                    <input
                      type="text"
                      value={holidayPreference.region || ''}
                      onChange={(e) =>
                        onUpdateHolidayPreference({
                          countryCode: holidayPreference.countryCode,
                          countryName: holidayPreference.countryName,
                          region: e.target.value
                        })
                      }
                      placeholder="National / Default"
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
                    />
                  );
                })()}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Privacy & Data Protection Guarantee */}
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
          <ShieldCheck className="w-5 h-5 text-indigo-600" />
          <h3 className="text-base font-bold text-slate-900">
            Privacy & Security Commitments
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="font-bold text-slate-900 block">Zero Persistent Storage</span>
            <p className="text-slate-600 leading-relaxed text-[11px]">
              DAYFLOW does not store your emails, calendar events, or documents in any persistent server database.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="font-bold text-slate-900 block">In-Memory Tokens</span>
            <p className="text-slate-600 leading-relaxed text-[11px]">
              Google access tokens are held exclusively in volatile memory and evaporate completely upon sign-out.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
            <span className="font-bold text-slate-900 block">Read-Only Safety</span>
            <p className="text-slate-600 leading-relaxed text-[11px]">
              DAYFLOW only requests read permissions. We never modify, alter, or delete any item in your Google account.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
