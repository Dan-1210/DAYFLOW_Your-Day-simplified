import React, { useState } from 'react';
import { 
  HardDrive, 
  FileText, 
  FileSpreadsheet, 
  Presentation, 
  File, 
  Sparkles, 
  Clock, 
  ArrowUpRight, 
  ExternalLink,
  Users
} from 'lucide-react';
import { DriveFile, ActiveTab } from '../types/dayflow';

interface DriveActivityWidgetProps {
  files: DriveFile[];
  onNavigateTab: (tab: ActiveTab) => void;
  isConnected?: boolean;
  onConnectService?: () => void;
}

export const DriveActivityWidget: React.FC<DriveActivityWidgetProps> = ({
  files,
  onNavigateTab,
  isConnected = true,
  onConnectService
}) => {
  const [selectedFileForSummary, setSelectedFileForSummary] = useState<DriveFile | null>(null);

  const getFileIcon = (type: DriveFile['fileType']) => {
    switch (type) {
      case 'doc':
        return <FileText className="w-4 h-4 text-blue-600" />;
      case 'sheet':
        return <FileSpreadsheet className="w-4 h-4 text-emerald-600" />;
      case 'slide':
        return <Presentation className="w-4 h-4 text-amber-600" />;
      case 'pdf':
        return <File className="w-4 h-4 text-rose-600" />;
      default:
        return <File className="w-4 h-4 text-slate-600" />;
    }
  };

  const getFileBadge = (type: DriveFile['fileType']) => {
    switch (type) {
      case 'doc':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">Doc</span>;
      case 'sheet':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">Sheet</span>;
      case 'slide':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">Slides</span>;
      case 'pdf':
        return <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">PDF</span>;
    }
  };

  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 shadow-[0_4px_20px_rgb(0,0,0,0.02)] p-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200/60">
            <HardDrive className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Drive Activity
              </h3>
              {isConnected && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-700">
                  {files.length} Modified Today
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Synced with Google Drive & Docs
            </p>
          </div>
        </div>

        <button
          onClick={() => onNavigateTab('drive')}
          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 transition"
        >
          <span>All Files</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Disconnected State */}
      {!isConnected ? (
        <div className="py-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-800">Google Drive Disconnected</h4>
            <p className="text-xs text-slate-500 max-w-xs mx-auto mt-0.5">
              Connect Google Drive to summarize recently modified Docs, Sheets, and Slides.
            </p>
          </div>
          {onConnectService && (
            <button
              onClick={onConnectService}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
            >
              Connect Drive
            </button>
          )}
        </div>
      ) : files.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-500 mx-auto flex items-center justify-center">
            <HardDrive className="w-5 h-5" />
          </div>
          <h4 className="text-xs font-bold text-slate-800">No Recent Files</h4>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            No recently modified Google Docs, Sheets, or Slides found in your Google Drive.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4">
          {files.slice(0, 4).map((file) => (
            <div
              key={file.id}
              className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 hover:bg-white hover:border-slate-300 hover:shadow-xs transition flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-white border border-slate-200 shadow-2xs">
                      {getFileIcon(file.fileType)}
                    </div>
                    {getFileBadge(file.fileType)}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {file.lastModified}
                  </span>
                </div>

                <h4 className="text-xs font-bold text-slate-900 mt-2 line-clamp-1">
                  {file.name}
                </h4>
                <p className="text-[11px] text-slate-500 line-clamp-2 mt-1 leading-relaxed">
                  {file.aiSummary}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-500 font-medium">
                  By {file.modifiedBy}
                </span>
                <button
                  onClick={() => setSelectedFileForSummary(file)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-indigo-500" />
                  <span>AI TL;DR</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* AI Document TL;DR Modal */}
      {selectedFileForSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-50 border border-indigo-100">
                  {getFileIcon(selectedFileForSummary.fileType)}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 truncate max-w-xs">
                    {selectedFileForSummary.name}
                  </h4>
                  <p className="text-xs text-slate-500">
                    Modified {selectedFileForSummary.lastModified} by {selectedFileForSummary.modifiedBy}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedFileForSummary(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg text-lg"
              >
                &times;
              </button>
            </div>

            {/* AI Summary Banner */}
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-100/80">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 mb-1">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                Executive Synthesis
              </div>
              <p className="text-xs sm:text-sm text-indigo-900 leading-relaxed">
                {selectedFileForSummary.aiSummary}
              </p>
            </div>

            {/* Key Action Takeaways */}
            <div className="space-y-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Key Changes & Next Steps
              </h5>
              <div className="space-y-1.5">
                {selectedFileForSummary.keyPoints.map((point, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{point}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Users className="w-3.5 h-3.5" />
                <span>Shared with {selectedFileForSummary.sharedWithCount} teammates</span>
              </div>
              <button
                onClick={() => setSelectedFileForSummary(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition"
              >
                Close Summary
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
