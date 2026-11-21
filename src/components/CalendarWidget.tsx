import React, { useState } from 'react';
import { 
  Calendar as CalendarIcon, 
  Video, 
  Users, 
  Clock, 
  AlertCircle, 
  ArrowUpRight, 
  ChevronDown, 
  ChevronUp, 
  Sparkles,
  MapPin
} from 'lucide-react';
import { CalendarEvent, ActiveTab } from '../types/dayflow';

interface CalendarWidgetProps {
  events: CalendarEvent[];
  onNavigateTab: (tab: ActiveTab) => void;
  onResolveConflictPrompt?: () => void;
  isConnected?: boolean;
  onConnectService?: () => void;
}

export const CalendarWidget: React.FC<CalendarWidgetProps> = ({
  events,
  onNavigateTab,
  onResolveConflictPrompt,
  isConnected = true,
  onConnectService
}) => {
  const [expandedPrepEventId, setExpandedPrepEventId] = useState<string | null>(null);

  const togglePrep = (id: string) => {
    setExpandedPrepEventId(expandedPrepEventId === id ? null : id);
  };

  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 shadow-[0_4px_20px_rgb(0,0,0,0.02)] p-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-200/60">
            <CalendarIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Today&apos;s Schedule
              </h3>
              {isConnected && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-100 text-indigo-700">
                  {events.length} Events
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Synced with Google Calendar & Meet
            </p>
          </div>
        </div>

        <button
          onClick={() => onNavigateTab('calendar')}
          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 transition"
        >
          <span>Full Day View</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Disconnected State */}
      {!isConnected ? (
        <div className="py-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-800">Google Calendar Disconnected</h4>
            <p className="text-xs text-slate-500 max-w-xs mx-auto mt-0.5">
              Connect Google Calendar to sync meetings and detect schedule conflicts.
            </p>
          </div>
          {onConnectService && (
            <button
              onClick={onConnectService}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
            >
              Connect Calendar
            </button>
          )}
        </div>
      ) : events.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-500 mx-auto flex items-center justify-center">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <h4 className="text-xs font-bold text-slate-800">Clear Calendar Today</h4>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            No meetings scheduled on your Google Calendar for today. Enjoy uninterrupted focus time!
          </p>
        </div>
      ) : (
        <div className="relative mt-4 space-y-3.5">
          {/* Subtle timeline track */}
          <div className="absolute left-[29px] top-3 bottom-3 w-0.5 bg-slate-200/80 -z-0" />

          {events.map((evt) => {
          const isConflict = evt.isConflict;
          return (
            <div 
              key={evt.id} 
              className={`relative z-10 rounded-2xl border transition-all p-3.5 sm:p-4 ${
                isConflict
                  ? 'bg-rose-50/50 border-rose-200 hover:bg-rose-50'
                  : 'bg-slate-50/70 border-slate-200/80 hover:bg-white hover:shadow-xs'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Time & Title info */}
                <div className="flex items-start gap-3">
                  <div className={`px-2.5 py-1.5 rounded-xl text-center shrink-0 border ${
                    isConflict
                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                      : 'bg-white text-slate-800 border-slate-200 shadow-2xs'
                  }`}>
                    <span className="text-xs font-extrabold block">{evt.startTime}</span>
                    <span className="text-[10px] text-slate-500 block">{evt.endTime}</span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                        {evt.title}
                      </h4>
                      {isConflict && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white animate-pulse">
                          <AlertCircle className="w-2.5 h-2.5" />
                          Overlap Alert
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                      {evt.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {evt.location}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Users className="w-3 h-3 text-slate-400" />
                        {evt.attendees.length} Attendees
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right side buttons */}
                <div className="flex items-center gap-2 sm:self-center shrink-0 pl-12 sm:pl-0">
                  {evt.preparationNotes && (
                    <button
                      onClick={() => togglePrep(evt.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 transition"
                      title="AI Preparation notes"
                    >
                      <Sparkles className="w-3 h-3 text-amber-500" />
                      <span>Prep</span>
                      {expandedPrepEventId === evt.id ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  )}

                  {evt.meetUrl && (
                    <a
                      href={evt.meetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition"
                    >
                      <Video className="w-3 h-3 text-emerald-600" />
                      <span>Join Meet</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Collapsible Gemini Prep Notes */}
              {expandedPrepEventId === evt.id && evt.preparationNotes && (
                <div className="mt-3 pt-3 border-t border-slate-200/80 text-xs text-slate-700 bg-white/80 p-3 rounded-xl border border-slate-200/60 flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-indigo-950">AI Executive Prep: </span>
                    <span>{evt.preparationNotes}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        </div>
      )}
    </div>
  );
};
