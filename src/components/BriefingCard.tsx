import React, { useState } from 'react';
import { 
  Sparkles, 
  Volume2, 
  VolumeX, 
  CheckCircle2, 
  Clock, 
  Compass, 
  Flame, 
  Copy, 
  Check, 
  ExternalLink,
  ChevronRight
} from 'lucide-react';
import { DailyBriefing, ActiveTab } from '../types/dayflow';

interface BriefingCardProps {
  briefing: DailyBriefing;
  isGenerating: boolean;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const BriefingCard: React.FC<BriefingCardProps> = ({
  briefing,
  isGenerating,
  onNavigateTab
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'priorities' | 'schedule' | 'focus'>('overview');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [copied, setCopied] = useState(false);

  // Toggle browser text-to-speech for morning briefing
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
    const text = `DAYFLOW Executive Briefing:\n\n${briefing.overview}\n\nTop Priorities:\n${briefing.topPriorities.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n\nSchedule Rhythm: ${briefing.scheduleInsights}\n\nFocus Advice: ${briefing.focusAdvice}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative rounded-3xl bg-white border border-slate-200/90 shadow-[0_8px_30px_rgb(0,0,0,0.03)] overflow-hidden transition-all duration-200">
      {/* Top Header with Gemini branding & Audio player trigger */}
      <div className="p-5 sm:p-6 pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-indigo-50/40 via-white to-amber-50/30">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                AI Daily Briefing
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                Gemini 3.8 Flash
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {briefing.generatedAt || 'Generated today based on unified workspace activity'}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {/* Audio voice toggle */}
          <button
            onClick={handleToggleAudio}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
              isPlayingAudio
                ? 'bg-indigo-600 text-white border-indigo-600 animate-pulse'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
            }`}
            title={isPlayingAudio ? "Stop reading" : "Read aloud with voice synthesis"}
          >
            {isPlayingAudio ? (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>Stop Audio</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Listen Briefing</span>
              </>
            )}
          </button>

          {/* Copy briefing */}
          <button
            onClick={handleCopy}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-medium bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition inline-flex items-center gap-1.5"
            title="Copy briefing to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline text-emerald-700 font-semibold">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Copy</span>
              </>
            )}
          </button>

          {/* View deep dive */}
          <button
            onClick={() => onNavigateTab('briefing')}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-medium text-indigo-600 hover:bg-indigo-50 transition inline-flex items-center gap-1"
          >
            <span className="hidden sm:inline">Full Briefing</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="px-5 sm:px-6 pt-3 pb-2 flex items-center gap-2 border-b border-slate-100 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveSubTab('overview')}
          className={`px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
            activeSubTab === 'overview'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Executive Summary
        </button>
        <button
          onClick={() => setActiveSubTab('priorities')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
            activeSubTab === 'priorities'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Flame className="w-3.5 h-3.5 text-amber-400" />
          Top Priorities ({briefing.topPriorities.length})
        </button>
        <button
          onClick={() => setActiveSubTab('schedule')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
            activeSubTab === 'schedule'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-indigo-400" />
          Schedule Rhythm
        </button>
        <button
          onClick={() => setActiveSubTab('focus')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition whitespace-nowrap ${
            activeSubTab === 'focus'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Compass className="w-3.5 h-3.5 text-emerald-400" />
          Focus Advice
        </button>
      </div>

      {/* Tab Content */}
      <div className="p-5 sm:p-6">
        {isGenerating ? (
          <div className="py-8 flex flex-col items-center justify-center text-center space-y-3">
            <div className="w-10 h-10 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-semibold text-slate-700">
              Gemini 3.8 Flash is analyzing your calendar, inbox, and drive updates...
            </p>
            <p className="text-xs text-slate-400">Synthesizing executive morning briefing</p>
          </div>
        ) : (
          <div>
            {activeSubTab === 'overview' && (
              <div className="space-y-4">
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed font-normal">
                  {briefing.overview}
                </p>

                {/* Highlight box */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <Flame className="w-3.5 h-3.5 text-amber-600" />
                      Critical Path Today
                    </div>
                    <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                      {briefing.topPriorities[0]}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/80">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                      <Clock className="w-3.5 h-3.5 text-indigo-600" />
                      Urgent Email Action
                    </div>
                    <p className="text-xs text-indigo-800 mt-1 leading-relaxed">
                      {briefing.urgentEmailAction}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeSubTab === 'priorities' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 font-medium mb-1">
                  Prioritized by AI impact ranking based on deadlines and executive visibility:
                </p>
                {briefing.topPriorities.map((item, idx) => (
                  <div 
                    key={idx} 
                    className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 hover:bg-white hover:shadow-xs transition"
                  >
                    <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">
                        {item}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeSubTab === 'schedule' && (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50/60 to-slate-50 border border-indigo-100">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900 mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-600" />
                    Calendar Rhythm & Density Analysis
                  </h4>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {briefing.scheduleInsights}
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 pt-1 px-1">
                  <span>Recommended Focus Window: <strong>11:30 AM – 1:00 PM</strong></span>
                  <button 
                    onClick={() => onNavigateTab('calendar')}
                    className="text-indigo-600 font-semibold hover:underline"
                  >
                    View Timeline &rarr;
                  </button>
                </div>
              </div>
            )}

            {activeSubTab === 'focus' && (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 mb-1 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-emerald-600" />
                    Optimal Energy & Execution Advice
                  </h4>
                  <p className="text-sm text-emerald-950 leading-relaxed">
                    {briefing.focusAdvice}
                  </p>
                </div>
                <p className="text-xs text-slate-500 italic px-1">
                  Tip: Batch reply to low-urgency emails after 4:45 PM once all executive calls conclude.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
