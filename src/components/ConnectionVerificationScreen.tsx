import React from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  Calendar,
  HardDrive,
  UserCheck,
  RefreshCw,
  LogOut,
  ArrowRight,
  ShieldAlert,
  Sun,
  Clock
} from 'lucide-react';
import {
  AuthUser,
  ServiceVerificationDetail,
  WorkspaceVerificationState
} from '../types/dayflow';

interface ConnectionVerificationScreenProps {
  user: AuthUser;
  verification: WorkspaceVerificationState;
  hasAccessToken: boolean;
  isAuthorizing: boolean;
  isLoadingData?: boolean;
  authError?: string | null;
  onRetryAuthorization: () => void;
  onReverifyCurrentSession: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
  onProceedToDashboard: () => void;
}

export const ConnectionVerificationScreen: React.FC<ConnectionVerificationScreenProps> = ({
  user,
  verification,
  hasAccessToken,
  isAuthorizing,
  isLoadingData = false,
  authError,
  onRetryAuthorization,
  onReverifyCurrentSession,
  onSwitchAccount,
  onSignOut,
  onProceedToDashboard
}) => {
  const isVerifying = verification.overallStatus === 'verifying' || isAuthorizing;
  const allVerified = verification.overallStatus === 'verified' && verification.allConnected;
  const hasFailures =
    verification.overallStatus === 'failed' ||
    verification.gmail.status === 'error' ||
    verification.calendar.status === 'error' ||
    verification.drive.status === 'error' ||
    verification.identity.status === 'error';

  const rows: {
    id: 'identity' | 'gmail' | 'calendar' | 'drive';
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    detail: ServiceVerificationDetail;
  }[] = [
    {
      id: 'identity',
      label: 'Google account authenticated',
      subtitle: verification.verifiedGoogleEmail
        ? `Signed in as ${verification.verifiedGoogleEmail}`
        : `Signed in as ${user.email || 'Google Account'}`,
      icon: <UserCheck className="w-4 h-4 text-indigo-600" />,
      detail: verification.identity
    },
    {
      id: 'gmail',
      label: 'Gmail connected',
      subtitle: 'Read-only priority inbox triage & drafting context (gmail.readonly)',
      icon: <Mail className="w-4 h-4 text-rose-600" />,
      detail: verification.gmail
    },
    {
      id: 'calendar',
      label: 'Google Calendar connected',
      subtitle: 'Daily schedule sync, conflict detection & Meet creation (calendar.events)',
      icon: <Calendar className="w-4 h-4 text-indigo-600" />,
      detail: verification.calendar
    },
    {
      id: 'drive',
      label: 'Google Drive connected',
      subtitle: 'File ownership, recent documents & content synthesis (drive.readonly)',
      icon: <HardDrive className="w-4 h-4 text-amber-600" />,
      detail: verification.drive
    }
  ];

  const renderStatusBadge = (detail: ServiceVerificationDetail) => {
    if (detail.status === 'checking' || (isAuthorizing && !detail.connected)) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Checking</span>
        </span>
      );
    }
    if (detail.connected && detail.status === 'connected') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Connected</span>
        </span>
      );
    }
    if (detail.status === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
          <span>Not Connected</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
        <Clock className="w-3.5 h-3.5 text-slate-500" />
        <span>Pending</span>
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col justify-between font-sans selection:bg-indigo-100 selection:text-indigo-900 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -mt-32 w-[650px] h-[420px] bg-gradient-to-tr from-indigo-200/30 via-indigo-100/20 to-amber-100/25 rounded-full blur-3xl pointer-events-none" />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-amber-400 p-[1.5px] shadow-sm">
            <div className="w-full h-full bg-white rounded-[10px] flex items-center justify-center">
              <div className="w-5.5 h-5.5 rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-800 flex items-center justify-center text-white">
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              </div>
            </div>
          </div>
          <div>
            <span className="text-lg font-extrabold tracking-tight text-slate-900 block leading-none">
              DAYFLOW
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Your day, simplified
            </span>
          </div>
        </div>

        <button
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </header>

      {/* Main Verification Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-8">
        <div className="w-full max-w-2xl rounded-3xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/5 p-6 sm:p-8 space-y-6">
          {/* Authenticated Account Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center gap-3 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Google Account'}
                  className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                  {(user.displayName || user.email || 'U').substring(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {user.displayName || 'Authenticated Google User'}
                </p>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
              </div>
            </div>

            <button
              onClick={onSwitchAccount}
              disabled={isVerifying}
              className="self-start sm:self-auto px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition cursor-pointer disabled:opacity-50 shrink-0"
            >
              Switch Google Account
            </button>
          </div>

          {/* Title & Explanation */}
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {allVerified
                ? 'Google Workspace Ready'
                : isVerifying
                ? 'Verifying Google Workspace Connections...'
                : 'Mandatory Workspace Verification'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {allVerified
                ? 'All three mandatory Google Workspace integrations have been verified for your account.'
                : 'DAYFLOW requires verified connections to Gmail, Google Calendar, and Google Drive under the same Google account before opening your workspace.'}
            </p>
          </div>

          {/* Real-time 4-Row Connection Checklist */}
          <div className="space-y-3">
            {rows.map((row) => (
              <div
                key={row.id}
                className={`p-4 rounded-2xl border transition ${
                  row.detail.status === 'error'
                    ? 'bg-rose-50/60 border-rose-200'
                    : row.detail.connected
                    ? 'bg-emerald-50/40 border-emerald-200/80'
                    : 'bg-slate-50/70 border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                      {row.icon}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900">{row.label}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">{row.subtitle}</p>
                    </div>
                  </div>
                  <div className="shrink-0">{renderStatusBadge(row.detail)}</div>
                </div>

                {row.detail.status === 'error' && row.detail.error && (
                  <div className="mt-2.5 ml-12 p-2.5 rounded-xl bg-white border border-rose-200 text-xs text-rose-800 leading-relaxed flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{row.detail.error}</span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Auth Error Callout (if popup or Google OAuth failed) */}
          {authError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold block">Google Authorization Notice</span>
                <p className="text-rose-800 leading-relaxed">{authError}</p>
              </div>
            </div>
          )}

          {/* Policy / Permission Help Note if missing scopes or blocked */}
          {hasFailures && !isVerifying && (
            <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 space-y-1">
              <span className="font-bold block">Why access may be blocked or incomplete:</span>
              <ul className="list-disc list-inside text-[11px] text-amber-900 space-y-0.5">
                <li>
                  Ensure every permission checkbox (Gmail, Google Calendar, and Google Drive) is checked on Google&apos;s consent screen.
                </li>
                <li>
                  If using a school or company Google Workspace account, your organization administrator must allow third-party access to Gmail, Calendar, and Drive.
                </li>
                <li>
                  If Google OAuth is in Testing status, external accounts must be approved or added as test users in Google Cloud Console.
                </li>
              </ul>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {allVerified ? (
              <button
                onClick={onProceedToDashboard}
                className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition cursor-pointer"
              >
                {isLoadingData ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading Gmail, Calendar & Drive...</span>
                  </>
                ) : (
                  <>
                    <span>Enter DAYFLOW Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  onClick={onRetryAuthorization}
                  disabled={isVerifying}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-slate-900 hover:bg-indigo-600 text-white font-bold text-xs sm:text-sm shadow-md transition cursor-pointer disabled:opacity-60"
                >
                  {isAuthorizing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Authorizing with Google...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      <span>
                        {hasAccessToken
                          ? 'Retry Google Authorization'
                          : 'Authorize & Verify Workspace'}
                      </span>
                    </>
                  )}
                </button>

                {hasAccessToken && !isVerifying && (
                  <button
                    onClick={onReverifyCurrentSession}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs sm:text-sm transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                    <span>Re-run Checks</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      <footer className="relative z-10 w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 text-center text-xs text-slate-400">
        DAYFLOW — Your Day, Simplified.
      </footer>
    </div>
  );
};
