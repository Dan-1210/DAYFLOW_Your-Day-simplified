import React from 'react';
import {
  Sparkles,
  Calendar,
  Mail,
  HardDrive,
  AlertCircle,
  RefreshCw,
  Sun
} from 'lucide-react';

interface LandingPageProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  authError?: string | null;
  onClearError?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  isSigningIn,
  authError,
  onClearError
}) => {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col justify-between font-sans selection:bg-indigo-100 selection:text-indigo-900 relative overflow-hidden">
      {/* Ambient background glows */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -mt-32 w-[650px] h-[450px] bg-gradient-to-tr from-indigo-200/30 via-indigo-100/20 to-amber-100/25 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 -mb-32 w-[450px] h-[350px] bg-amber-100/20 rounded-full blur-3xl pointer-events-none" />

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-amber-400 p-[1.5px] shadow-sm">
            <div className="w-full h-full bg-white rounded-[10px] flex items-center justify-center">
              <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-800 flex items-center justify-center text-white shadow-inner">
                <Sun className="w-4 h-4 text-amber-300" />
              </div>
            </div>
          </div>
          <span className="text-xl font-extrabold tracking-tight text-slate-900">
            DAYFLOW
          </span>
        </div>

        <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/80 backdrop-blur-sm border border-slate-200/80 text-slate-600 shadow-2xs">
          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
          <span>Google Workspace Intelligence</span>
        </div>
      </header>

      {/* Main Centered Onboarding Section */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="w-full max-w-3xl mx-auto text-center space-y-8">
          {/* Heading & Copy */}
          <div className="space-y-4">
            <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900 leading-tight">
              Welcome to DAYFLOW
            </h1>
            <p className="text-xl sm:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 via-indigo-700 to-amber-600 tracking-tight">
              Your day, simplified.
            </p>
            <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed font-normal">
              Connect your Google Workspace to bring your emails, calendar, and files together in one intelligent workspace.
            </p>
          </div>

          {/* Authentication Error Banner with Retry */}
          {authError && (
            <div className="max-w-lg mx-auto p-4 rounded-2xl bg-rose-50 border border-rose-200 text-left text-xs text-rose-900 shadow-sm space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <span className="font-bold block">Google Sign-In Issue</span>
                  <span className="text-rose-800 leading-relaxed block">{authError}</span>
                </div>
              </div>
              <div className="pl-6 flex items-center gap-3 pt-1">
                <button
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs transition cursor-pointer"
                >
                  Try Again
                </button>
                {onClearError && (
                  <button
                    onClick={onClearError}
                    className="text-xs text-rose-600 hover:underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Primary CTA: Continue with Google */}
          <div className="pt-1 flex flex-col items-center justify-center gap-4">
            <button
              onClick={onSignIn}
              disabled={isSigningIn}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3.5 px-8 py-4 rounded-2xl bg-slate-900 hover:bg-indigo-600 active:scale-98 text-white font-bold text-sm sm:text-base shadow-xl shadow-slate-900/10 hover:shadow-indigo-500/20 transition-all duration-200 cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
            >
              {isSigningIn ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin text-white" />
                  <span>Connecting your Google account...</span>
                </>
              ) : (
                <>
                  <div className="w-6 h-6 bg-white rounded-full flex items-center justify-center p-1 shadow-xs">
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-full h-full">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                  </div>
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            <p className="text-xs text-slate-500 max-w-md leading-relaxed">
              Sign in with your personal Gmail or Google Workspace account and authorize Gmail, Google Calendar, and Google Drive in one step.
            </p>
          </div>

          {/* 3 Mandatory Google Workspace Integrations */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 max-w-3xl mx-auto text-left">
            <div className="p-5 rounded-2xl bg-white/90 backdrop-blur-sm border border-slate-200/90 shadow-2xs space-y-2">
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100">
                <Mail className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-slate-900">Gmail Integration</h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Triages priority messages, highlights threads needing reply, and powers context-aware draft replies.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-white/90 backdrop-blur-sm border border-slate-200/90 shadow-2xs space-y-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
                <Calendar className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-slate-900">Google Calendar Integration</h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Synchronizes your daily events, finds open focus slots, and schedules confirmed Google Meet sessions.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-white/90 backdrop-blur-sm border border-slate-200/90 shadow-2xs space-y-2">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
                <HardDrive className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-bold text-slate-900">Google Drive Integration</h3>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Tracks recently updated Docs, Sheets, and Slides with real ownership and content analysis.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-center text-xs text-slate-400 border-t border-slate-200/60">
        <p className="text-[11px] text-slate-400">
          DAYFLOW — Your Day, Simplified.
        </p>
      </footer>
    </div>
  );
};
