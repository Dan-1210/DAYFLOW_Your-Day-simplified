import React, { useState } from 'react';
import { 
  Sparkles, 
  Volume2, 
  VolumeX, 
  Play, 
  Pause, 
  Flame, 
  Clock, 
  Compass, 
  Share2, 
  Copy, 
  Check, 
  Calendar, 
  Mail, 
  CheckCircle2,
  TrendingUp,
  ShieldAlert,
  ArrowRight
} from 'lucide-react';
import { DailyBriefing, CalendarEvent, EmailItem, DailyTask, ActiveTab } from '../../types/dayflow';

interface DailyBriefingViewProps {
  briefing: DailyBriefing;
  events: CalendarEvent[];
  emails: EmailItem[];
  tasks: DailyTask[];
  onRefreshBriefing: () => void;
  isGenerating: boolean;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const DailyBriefingView: React.FC<DailyBriefingViewProps> = ({
  briefing,
  events,
  emails,
  tasks,
  onRefreshBriefing,
  isGenerating,
  onNavigateTab
}) => {
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleToggleAudio = () => {
    if (!('speechSynthesis' in window)) {
      alert("Text-to-speech is not supported by your browser.");
      return;
    }

    if (isPlayingAudio) {
      window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
    } else {
      window.speechSynthesis.cancel();
      const textToSpeak = `${briefing.overview}. Here are your top priorities: ${briefing.topPriorities.join('. ')}. Urgent email note: ${briefing.urgentEmailAction}. Focus advice: ${briefing.focusAdvice}`;
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.onend = () => setIsPlayingAudio(false);
      utterance.onerror = () => setIsPlayingAudio(false);
      window.speechSynthesis.speak(utterance);
      setIsPlayingAudio(true);
    }
  };

  const handleCopy = () => {
    const text = `DAYFLOW Executive Briefing:\n\n${briefing.overview}\n\nTop Priorities:\n${briefing.topPriorities.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n\nSchedule Insights: ${briefing.scheduleInsights}\n\nUrgent Action: ${briefing.urgentEmailAction}\n\nFocus Strategy: ${briefing.focusAdvice}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-7 sm:p-10 shadow-xl">
        {/* Glow */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Gemini 3.8 Flash Deep Synthesis</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleToggleAudio}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow-sm ${
                  isPlayingAudio
                    ? 'bg-amber-400 text-slate-900 animate-pulse'
                    : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                }`}
              >
                {isPlayingAudio ? (
                  <>
                    <VolumeX className="w-4 h-4" />
                    <span>Pause Audio Briefing</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 text-amber-300" />
                    <span>Play Audio Briefing</span>
                  </>
                )}
              </button>

              <button
                onClick={handleCopy}
                className="p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/20 text-white border border-white/15 transition flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-300" />}
                <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
            Your Personal Morning Briefing
          </h1>

          <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-3xl">
            {briefing.overview}
          </p>

          {/* Quick Metrics Bar */}
          <div className="pt-4 flex flex-wrap items-center gap-3 border-t border-white/10 text-xs text-slate-300">
            <span className="flex items-center gap-1.5 bg-white/5 px-3 py-1.5 rounded-lg border border-white/10">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              {events.length} Scheduled Sessions
            </span>
            <span className="flex items-center gap-1.5 bg-white/5 px-3 py-1.5 rounded-lg border border-white/10">
              <Mail className="w-3.5 h-3.5 text-rose-400" />
              {emails.filter(e => !e.isReplied).length} Unanswered Emails
            </span>
            <span className="flex items-center gap-1.5 bg-white/5 px-3 py-1.5 rounded-lg border border-white/10">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              {tasks.filter(t => !t.completed).length} Priority Deadlines
            </span>
            <span className="text-slate-400 ml-auto italic">
              {briefing.generatedAt}
            </span>
          </div>
        </div>
      </div>

      {/* Grid: 3 Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Pillar 1: Top Priorities */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200/70">
              <Flame className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Critical Action Items</h3>
              <p className="text-[11px] text-slate-500">Ranked by deadline urgency</p>
            </div>
          </div>

          <div className="space-y-3">
            {briefing.topPriorities.map((item, idx) => (
              <div key={idx} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <span className="text-[10px] uppercase font-bold text-slate-500">
                    Priority {idx + 1}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-800 leading-snug pl-7">
                  {item}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Pillar 2: Schedule Rhythm */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-200/70">
              <Clock className="w-4 h-4 text-indigo-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Schedule Cadence</h3>
              <p className="text-[11px] text-slate-500">Meeting buffers & conflict risks</p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-100 space-y-2">
            <p className="text-xs text-slate-700 leading-relaxed font-medium">
              {briefing.scheduleInsights}
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <span className="text-slate-600">Meeting Schedule</span>
              <span className="font-bold text-slate-900">
                {events.length > 0 ? `${events[0].startTime} – ${events[events.length - 1].endTime}` : 'No meetings today'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 border border-emerald-100">
              <span className="text-emerald-800 font-medium">Deep Work Window</span>
              <span className="font-bold text-emerald-900">
                {events.length === 0 ? 'All-Day Open Focus' : 'Open Buffer Windows'}
              </span>
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('calendar')}
            className="w-full py-2.5 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition flex items-center justify-center gap-1.5"
          >
            <span>Open Calendar Timeline</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Pillar 3: Focus & Triage Strategy */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200/70">
              <Compass className="w-4 h-4 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Cognitive Strategy</h3>
              <p className="text-[11px] text-slate-500">Energy curve & communication</p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              Focus Recommendation
            </div>
            <p className="text-xs text-slate-700 leading-relaxed font-medium">
              {briefing.focusAdvice}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-100 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
              <Mail className="w-3.5 h-3.5 text-rose-600" />
              Key Email To Unblock
            </div>
            <p className="text-xs text-rose-950 leading-relaxed">
              {briefing.urgentEmailAction}
            </p>
          </div>

          <button
            onClick={() => onNavigateTab('inbox')}
            className="w-full py-2.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 transition flex items-center justify-center gap-1.5"
          >
            <span>Jump to Priority Inbox</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
