import React from 'react';
import { 
  Sparkles, 
  Calendar, 
  Mail, 
  HardDrive, 
  ShieldCheck, 
  Lock, 
  Zap, 
  Clock, 
  ArrowRight,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

interface WelcomeSignInHeroProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  authError?: string | null;
  onEnableDemoMode: () => void;
}

export const WelcomeSignInHero: React.FC<WelcomeSignInHeroProps> = ({
  onSignIn,
  isSigningIn,
  authError,
  onEnableDemoMode
}) => {
  return (
    <div className="space-y-8 max-w-5xl mx-auto py-4 sm:py-6 animate-fade-in">
      {/* Auth Error Banner if present */}
      {authError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Authentication Notice: </span>
              <span>{authError}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-indigo-50/30 to-amber-50/20 border border-slate-200/90 shadow-[0_4px_25px_rgb(0,0,0,0.03)] p-8 sm:p-12 text-center">
        {/* Ambient background glow */}
        <div className="absolute top-0 right-1/4 -mt-16 w-96 h-96 bg-indigo-200/25 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 -mb-16 w-80 h-80 bg-amber-200/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl mx-auto space-y-6">
          {/* Eyebrow badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold bg-white text-indigo-700 border border-indigo-200/80 shadow-2xs">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            <span>AI-Powered Executive Daily Briefing</span>
          </div>

          {/* Headline */}
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
            Your Day, <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 via-indigo-700 to-indigo-900">Simplified.</span>
          </h1>

          {/* Subheading */}
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Eliminate morning information overload. DAYFLOW unifies your Gmail, Google Calendar, and Google Drive into one intelligent, personalized dashboard synthesized by Gemini AI.
          </p>

          {/* Primary Call to Action */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <button
              onClick={onSignIn}
              disabled={isSigningIn}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white font-bold text-sm shadow-md shadow-indigo-200 transition cursor-pointer disabled:opacity-60"
            >
              {isSigningIn ? (
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <div className="w-5 h-5 bg-white rounded-full flex items-center justify-center p-0.5">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                  </svg>
                </div>
              )}
              <span>{isSigningIn ? 'Connecting to Google...' : 'Sign in with Google'}</span>
            </button>

            <button
              onClick={onEnableDemoMode}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm shadow-2xs transition cursor-pointer"
            >
              <span>Explore Demonstration Scenario</span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>

          <p className="text-[11px] text-slate-400">
            Read-only scopes requested. Tokens remain strictly in browser memory.
          </p>
        </div>
      </div>

      {/* Feature Value Proposition Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Calendar */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
            <Calendar className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Calendar Conflict Detection
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Identifies double-booked meetings, calculates real focus windows, and proposes 1-click rescheduling actions.
          </p>
        </div>

        {/* Card 2: Gmail */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100">
            <Mail className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Urgent Inbox Prioritization
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Scans unread threads for critical deadlines, budget approvals, and client sign-offs with instant draft generation.
          </p>
        </div>

        {/* Card 3: Drive */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100">
            <HardDrive className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            Drive Document TL;DR
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Synthesizes key changes in recently modified Docs, Sheets, and Slides so you arrive fully prepared for meetings.
          </p>
        </div>
      </div>

      {/* Architecture & Security Guarantees */}
      <div className="p-6 rounded-3xl bg-slate-900 text-white shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">
              Zero-Trust Architecture & Privacy Guarantees
            </h3>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
            Multi-User Verified
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="space-y-1">
            <span className="font-bold text-slate-200 block">In-Memory Tokens</span>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              Google OAuth tokens are never written to disk or database. They evaporate upon closing the tab.
            </p>
          </div>

          <div className="space-y-1">
            <span className="font-bold text-slate-200 block">UID Data Isolation</span>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              Every user receives an isolated Firebase UID. Responses and preferences are strictly partitioned.
            </p>
          </div>

          <div className="space-y-1">
            <span className="font-bold text-slate-200 block">Read-Only Scopes</span>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              DAYFLOW only requests read permissions. Your emails and events cannot be modified or deleted.
            </p>
          </div>

          <div className="space-y-1">
            <span className="font-bold text-slate-200 block">Stateless Backend</span>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              The server retains zero logs or database records of your personal emails, files, or calendar agenda.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
