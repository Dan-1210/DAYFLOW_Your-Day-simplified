import React from 'react';
import { 
  Sun, 
  Sunset, 
  Calendar, 
  Mail, 
  AlertTriangle, 
  CheckSquare, 
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';
import { ActiveTab } from '../types/dayflow';

interface DailyGreetingProps {
  userName?: string;
  isDemoMode: boolean;
  onRefreshBriefing: () => void;
  isGeneratingBriefing: boolean;
  meetingCount: number;
  meetingHours: number;
  urgentEmailCount: number;
  deadlineCount: number;
  conflictCount: number;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const DailyGreeting: React.FC<DailyGreetingProps> = ({
  userName = "there",
  isDemoMode,
  onRefreshBriefing,
  isGeneratingBriefing,
  meetingCount,
  meetingHours,
  urgentEmailCount,
  deadlineCount,
  conflictCount,
  onNavigateTab
}) => {
  const now = new Date();
  const hour = now.getHours();
  
  let greetingTime = "Good morning";
  let GreetingIcon = Sun;
  let greetingColor = "text-amber-500";
  
  if (hour >= 12 && hour < 17) {
    greetingTime = "Good afternoon";
    GreetingIcon = Sun;
    greetingColor = "text-amber-600";
  } else if (hour >= 17) {
    greetingTime = "Good evening";
    GreetingIcon = Sunset;
    greetingColor = "text-indigo-400";
  }

  // Format date nicely: e.g. "Monday, Nov 9, 2026"
  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-slate-50/70 to-indigo-50/40 border border-slate-200/90 shadow-[0_4px_20px_rgb(0,0,0,0.02)] p-6 sm:p-8">
      {/* Decorative ambient gradient glow */}
      <div className="absolute top-0 right-0 -mt-10 -mr-10 w-72 h-72 bg-gradient-to-bl from-indigo-200/30 via-amber-100/20 to-transparent rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            <span className="flex items-center gap-1.5">
              <GreetingIcon className={`w-4 h-4 ${greetingColor}`} />
              {formattedDate}
            </span>
            <span>•</span>
            {isDemoMode ? (
              <span className="text-amber-600 font-bold">Demonstration Scenario</span>
            ) : (
              <span className="text-emerald-600 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Live Workspace Stream
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            {greetingTime}, {userName}.
          </h1>
          {isDemoMode && (
            <p className="mt-1 text-sm text-slate-600 max-w-xl">
              Exploring pre-loaded executive scenario. Switch to Live Sync in Settings to connect your actual Google accounts.
            </p>
          )}

          {/* Quick Stat Metrics Pills */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => onNavigateTab('calendar')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-white text-slate-700 border border-slate-200 shadow-2xs hover:border-indigo-300 hover:text-indigo-600 transition cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-indigo-500" />
              <span>
                <strong>{meetingCount}</strong> {meetingCount === 1 ? 'Meeting' : 'Meetings'} ({meetingHours}h)
              </span>
            </button>

            <button
              onClick={() => onNavigateTab('inbox')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-white text-slate-700 border border-slate-200 shadow-2xs hover:border-rose-300 hover:text-rose-600 transition cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-rose-500" />
              <span>
                <strong>{urgentEmailCount}</strong> Action {urgentEmailCount === 1 ? 'Email' : 'Emails'}
              </span>
            </button>

            <button
              onClick={() => onNavigateTab('dashboard')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-white text-slate-700 border border-slate-200 shadow-2xs hover:border-emerald-300 hover:text-emerald-600 transition cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
              <span>
                <strong>{deadlineCount}</strong> Action Items
              </span>
            </button>

            {conflictCount > 0 && (
              <button
                onClick={() => onNavigateTab('calendar')}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs hover:bg-rose-100 transition animate-pulse cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                <span>
                  <strong>{conflictCount}</strong> Schedule Conflict Alert
                </span>
                <ArrowRight className="w-3 h-3 text-rose-600" />
              </button>
            )}
          </div>
        </div>

        {/* Action Button: Regenerate Briefing */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            onClick={onRefreshBriefing}
            disabled={isGeneratingBriefing}
            className="inline-flex items-center justify-center gap-2.5 px-4.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 active:scale-98 transition disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className={`w-4 h-4 ${isGeneratingBriefing ? 'animate-spin text-amber-300' : 'text-amber-300'}`} />
            <span>{isGeneratingBriefing ? 'Synthesizing with Gemini...' : 'Regenerate Briefing'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
