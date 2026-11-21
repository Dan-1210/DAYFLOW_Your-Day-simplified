import React, { useState } from 'react';
import { AlertCircle, Clock, Check, Sparkles, ArrowRight, X } from 'lucide-react';
import { ScheduleConflict } from '../types/dayflow';

interface ConflictAlertBannerProps {
  conflicts: ScheduleConflict[];
  onResolveConflict: (conflictId: string, resolutionAction: 'reschedule_design' | 'delegate') => void;
  onDismissConflict?: (conflictId: string) => void;
}

export const ConflictAlertBanner: React.FC<ConflictAlertBannerProps> = ({
  conflicts,
  onResolveConflict,
  onDismissConflict
}) => {
  const [isResolving, setIsResolving] = useState<string | null>(null);

  if (!conflicts || conflicts.length === 0) return null;

  return (
    <div className="space-y-3">
      {conflicts.map((conflict) => (
        <div
          key={conflict.id}
          className="relative overflow-hidden rounded-2xl border border-rose-200/90 bg-gradient-to-r from-rose-50/90 via-amber-50/50 to-white p-5 shadow-sm"
        >
          {/* Accent vertical pill */}
          <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-rose-500" />

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                  Direct Calendar Conflict
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                  <Clock className="w-3 h-3 text-slate-500" />
                  {conflict.timeSlot}
                </span>
              </div>

              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Overlapping: &ldquo;{conflict.event1Title}&rdquo; & &ldquo;{conflict.event2Title}&rdquo;
              </h3>

              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                {conflict.explanation}
              </p>

              {/* Gemini Recommendation Pill */}
              <div className="mt-2 flex items-start gap-2 bg-indigo-50/70 border border-indigo-100/80 rounded-xl p-2.5 text-xs text-indigo-950">
                <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-indigo-900">Gemini Recommendation: </span>
                  <span className="text-indigo-800">{conflict.suggestedResolution}</span>
                </div>
              </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="flex flex-wrap sm:flex-col items-stretch gap-2 shrink-0">
              <button
                onClick={() => {
                  setIsResolving(conflict.id);
                  setTimeout(() => {
                    onResolveConflict(conflict.id, 'reschedule_design');
                    setIsResolving(null);
                  }, 600);
                }}
                disabled={isResolving === conflict.id}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition active:scale-98 cursor-pointer"
              >
                {isResolving === conflict.id ? (
                  <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>Reschedule Design to 3:15 PM</span>
              </button>

              <button
                onClick={() => onResolveConflict(conflict.id, 'delegate')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition"
              >
                <span>Delegate to Liam</span>
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
