import React, { useState, useEffect, useMemo } from 'react';
import {
  HardDrive,
  FileText,
  FileSpreadsheet,
  Presentation,
  File,
  Image as ImageIcon,
  Sparkles,
  Users,
  Search,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  Folder,
  Lock,
  ShieldAlert,
  Clock,
  Share2,
  ChevronDown,
  UserCheck,
  Info
} from 'lucide-react';
import { DriveFile } from '../../types/dayflow';

interface DriveActivityViewProps {
  files: DriveFile[];
  hasMoreFiles?: boolean;
  isLoadingMore?: boolean;
  isRefreshing?: boolean;
  hasContentScope?: boolean;
  isDemoMode?: boolean;
  onRefreshDrive: () => void;
  onLoadMoreFiles?: () => void;
  onAnalyzeFile?: (file: DriveFile) => Promise<{
    success: boolean;
    updatedFile?: DriveFile;
    requiresContentScope?: boolean;
    error?: string;
  }>;
  onRequestDriveContentScope?: () => Promise<boolean>;
}

type DriveFilterType = 'all' | 'doc' | 'sheet' | 'slide' | 'pdf' | 'recent' | 'shared';

export const DriveActivityView: React.FC<DriveActivityViewProps> = ({
  files,
  hasMoreFiles = false,
  isLoadingMore = false,
  isRefreshing = false,
  hasContentScope = false,
  isDemoMode = false,
  onRefreshDrive,
  onLoadMoreFiles,
  onAnalyzeFile,
  onRequestDriveContentScope
}) => {
  const [selectedFilter, setSelectedFilter] = useState<DriveFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFileId, setActiveFileId] = useState<string | null>(files[0]?.id || null);
  const [copied, setCopied] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [needsContentPermission, setNeedsContentPermission] = useState(false);
  const [isGrantingScope, setIsGrantingScope] = useState(false);

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const filterCounts = useMemo(() => {
    return {
      all: files.length,
      doc: files.filter((f) => f.fileType === 'doc').length,
      sheet: files.filter((f) => f.fileType === 'sheet').length,
      slide: files.filter((f) => f.fileType === 'slide').length,
      pdf: files.filter((f) => f.fileType === 'pdf').length,
      recent: files.filter((f) => (f.modifiedTimestamp ? f.modifiedTimestamp >= sevenDaysAgoMs : true)).length,
      shared: files.filter((f) => Boolean(f.sharedWithMe || f.isSharedDrive || f.sharedWithCount > 1)).length
    };
  }, [files, sevenDaysAgoMs]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      let matchesFilter = true;
      if (selectedFilter === 'doc') matchesFilter = f.fileType === 'doc';
      else if (selectedFilter === 'sheet') matchesFilter = f.fileType === 'sheet';
      else if (selectedFilter === 'slide') matchesFilter = f.fileType === 'slide';
      else if (selectedFilter === 'pdf') matchesFilter = f.fileType === 'pdf';
      else if (selectedFilter === 'recent') matchesFilter = f.modifiedTimestamp ? f.modifiedTimestamp >= sevenDaysAgoMs : true;
      else if (selectedFilter === 'shared') matchesFilter = Boolean(f.sharedWithMe || f.isSharedDrive || f.sharedWithCount > 1);

      const matchesSearch =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.modifiedBy.toLowerCase().includes(q) ||
        (f.ownerName && f.ownerName.toLowerCase().includes(q)) ||
        (f.ownerEmail && f.ownerEmail.toLowerCase().includes(q)) ||
        (f.driveLocationLabel && f.driveLocationLabel.toLowerCase().includes(q)) ||
        (f.parentFolderName && f.parentFolderName.toLowerCase().includes(q)) ||
        (f.fileTypeLabel && f.fileTypeLabel.toLowerCase().includes(q)) ||
        f.aiSummary.toLowerCase().includes(q);

      return matchesFilter && matchesSearch;
    });
  }, [files, selectedFilter, searchQuery, sevenDaysAgoMs]);

  useEffect(() => {
    if (filteredFiles.length === 0) {
      setActiveFileId(null);
      return;
    }
    if (!filteredFiles.some((f) => f.id === activeFileId)) {
      setActiveFileId(filteredFiles[0].id);
      setAnalyzeError(null);
      setNeedsContentPermission(false);
    }
  }, [filteredFiles, activeFileId]);

  const activeFile = useMemo(() => {
    if (!activeFileId) return null;
    return files.find((f) => f.id === activeFileId) || null;
  }, [activeFileId, files]);

  const getFileIcon = (type: DriveFile['fileType']) => {
    switch (type) {
      case 'doc':
        return <FileText className="w-5 h-5 text-blue-600" />;
      case 'sheet':
        return <FileSpreadsheet className="w-5 h-5 text-emerald-600" />;
      case 'slide':
        return <Presentation className="w-5 h-5 text-amber-600" />;
      case 'pdf':
        return <File className="w-5 h-5 text-rose-600" />;
      case 'image':
        return <ImageIcon className="w-5 h-5 text-purple-600" />;
      default:
        return <File className="w-5 h-5 text-slate-600" />;
    }
  };

  const getLocationBadgeClass = (label?: DriveFile['driveLocationLabel']) => {
    if (label === 'Shared With You') return 'bg-purple-50 text-purple-700 border-purple-200';
    if (label === 'Shared Drive') return 'bg-sky-50 text-sky-700 border-sky-200';
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  };

  const handleCopySummary = () => {
    if (!activeFile) return;
    const text = `DAYFLOW Summary for "${activeFile.name}":\n\n${activeFile.aiSummary}\n\nDetails:\n${activeFile.keyPoints.map((p) => `• ${p}`).join('\n')}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTriggerAnalysis = async () => {
    if (!activeFile || !onAnalyzeFile) return;
    setIsAnalyzing(true);
    setAnalyzeError(null);
    setNeedsContentPermission(false);
    try {
      const res = await onAnalyzeFile(activeFile);
      if (!res.success) {
        if (res.requiresContentScope) {
          setNeedsContentPermission(true);
        }
        setAnalyzeError(res.error || 'Could not retrieve file contents.');
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGrantContentAccess = async () => {
    if (!onRequestDriveContentScope) return;
    setIsGrantingScope(true);
    try {
      const granted = await onRequestDriveContentScope();
      if (granted) {
        setNeedsContentPermission(false);
        setAnalyzeError(null);
      }
    } finally {
      setIsGrantingScope(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Google Drive Intelligence
            </h1>
          </div>
        </div>

        <button
          onClick={onRefreshDrive}
          disabled={isRefreshing}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs transition disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
          <span>{isRefreshing ? 'Syncing Drive...' : 'Sync Drive Changes'}</span>
        </button>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 text-xs">
          {[
            { id: 'all', label: `All Files (${filterCounts.all})`, activeClass: 'bg-slate-900 text-white' },
            { id: 'doc', label: `Documents (${filterCounts.doc})`, activeClass: 'bg-blue-600 text-white' },
            { id: 'sheet', label: `Sheets (${filterCounts.sheet})`, activeClass: 'bg-emerald-600 text-white' },
            { id: 'slide', label: `Slides (${filterCounts.slide})`, activeClass: 'bg-amber-600 text-white' },
            { id: 'pdf', label: `PDFs (${filterCounts.pdf})`, activeClass: 'bg-rose-600 text-white' },
            { id: 'recent', label: `Recently Modified (${filterCounts.recent})`, activeClass: 'bg-indigo-600 text-white' },
            { id: 'shared', label: `Shared With Me (${filterCounts.shared})`, activeClass: 'bg-purple-600 text-white' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedFilter(tab.id as DriveFilterType)}
              className={`px-3 py-2 rounded-xl font-bold transition whitespace-nowrap cursor-pointer ${
                selectedFilter === tab.id
                  ? `${tab.activeClass} shadow-xs`
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search files, owners, folders..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Split view */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: File List */}
        <div className="lg:col-span-5 space-y-3 max-h-[760px] overflow-y-auto pr-1">
          {filteredFiles.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-2">
              <HardDrive className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">No Matching Files</h3>
              <p className="text-xs text-slate-500">
                No accessible Google Drive files matched this filter or search query.
              </p>
            </div>
          ) : (
            <>
              {filteredFiles.map((file) => {
                const isSelected = activeFile?.id === file.id;
                const locationLabel =
                  file.driveLocationLabel ||
                  (file.isSharedDrive ? 'Shared Drive' : file.sharedWithMe ? 'Shared With You' : 'My Drive');
                const ownerDisplay = file.ownedByMe ? 'You' : file.ownerName || file.modifiedBy;

                return (
                  <div
                    key={file.id}
                    onClick={() => {
                      setActiveFileId(file.id);
                      setAnalyzeError(null);
                      setNeedsContentPermission(false);
                    }}
                    className={`p-4 rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-amber-50/50 border-amber-300 shadow-xs ring-1 ring-amber-200'
                        : 'bg-white hover:bg-slate-50 border-slate-200/90'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-white border border-slate-200 shadow-2xs shrink-0">
                        {getFileIcon(file.fileType)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {file.name}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {file.size}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                            {file.fileTypeLabel || file.fileType.toUpperCase()}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getLocationBadgeClass(
                              locationLabel
                            )}`}
                          >
                            {locationLabel}
                          </span>
                          {file.parentFolderName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-50 border border-slate-200/80 px-1.5 py-0.5 rounded">
                              <Folder className="w-2.5 h-2.5 text-amber-500" />
                              {file.parentFolderName}
                            </span>
                          )}
                          {file.contentAnalyzed && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                              <Sparkles className="w-2.5 h-2.5" /> Analyzed
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-500 line-clamp-2 mt-1.5 leading-relaxed">
                          {file.aiSummary}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
                          <span className="truncate">
                            Owner: <strong className="text-slate-600">{ownerDisplay}</strong>
                          </span>
                          <span className="truncate max-w-[170px]">
                            Edited {file.lastModified} by {file.modifiedBy}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {hasMoreFiles && onLoadMoreFiles && (
                <button
                  onClick={onLoadMoreFiles}
                  disabled={isLoadingMore}
                  className="w-full py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-indigo-600 flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  {isLoadingMore ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Loading more Drive files...</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      <span>Load More Files from Drive</span>
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>

        {/* Right Column: File Details & Gemini File Understanding */}
        <div className="lg:col-span-7">
          {activeFile ? (
            <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-6">
              {/* Document Header */}
              <div className="space-y-3 pb-4 border-b border-slate-100">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-slate-100 shrink-0">
                      {getFileIcon(activeFile.fileType)}
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                        {activeFile.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                        <span className="font-semibold text-slate-700">
                          {activeFile.fileTypeLabel || activeFile.fileType}
                        </span>
                        <span>•</span>
                        <span>
                          Last Modified {activeFile.lastModified} by{' '}
                          <strong className="text-slate-700">{activeFile.modifiedBy}</strong>
                        </span>
                        <span>•</span>
                        <span>{activeFile.size}</span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${getLocationBadgeClass(
                            activeFile.driveLocationLabel
                          )}`}
                        >
                          {activeFile.driveLocationLabel ||
                            (activeFile.isSharedDrive
                              ? 'Shared Drive'
                              : activeFile.sharedWithMe
                              ? 'Shared With You'
                              : 'My Drive')}
                        </span>

                        {activeFile.parentFolderName && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                            <Folder className="w-3 h-3 text-amber-500" />
                            <span>Folder: {activeFile.parentFolderName}</span>
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg">
                          <UserCheck className="w-3 h-3 text-indigo-600" />
                          <span>
                            Owner: {activeFile.ownedByMe ? 'You' : activeFile.ownerName || 'External Owner'}
                            {activeFile.ownerEmail && !activeFile.ownedByMe ? ` (${activeFile.ownerEmail})` : ''}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={handleCopySummary}
                    className="p-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 border border-slate-200 transition flex items-center gap-1.5 shrink-0 cursor-pointer"
                    title="Copy summary"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
                    <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Ownership & Sharing Visibility Attribution */}
              {activeFile.sharingReason && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5 text-xs text-slate-700">
                  <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900">Why this file appears in your Drive results: </span>
                    <span>{activeFile.sharingReason}</span>
                  </div>
                </div>
              )}

              {/* Honest Distinction: Content Analyzed vs Metadata Only */}
              <div
                className={`p-5 rounded-2xl border space-y-3 ${
                  activeFile.contentAnalyzed
                    ? 'bg-gradient-to-br from-indigo-50/70 via-white to-amber-50/50 border-indigo-200'
                    : 'bg-slate-50/80 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    {activeFile.contentAnalyzed ? (
                      <>
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span>Gemini Content Synthesis</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-4 h-4 text-slate-500" />
                        <span>Metadata Overview (File Content Not Yet Read)</span>
                      </>
                    )}
                  </div>

                  {!isDemoMode && onAnalyzeFile && (
                    <button
                      onClick={handleTriggerAnalysis}
                      disabled={isAnalyzing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className={`w-3.5 h-3.5 text-amber-300 ${isAnalyzing ? 'animate-spin' : ''}`} />
                      <span>
                        {isAnalyzing
                          ? 'Reading & Analyzing...'
                          : activeFile.contentAnalyzed
                          ? 'Re-analyze File Content'
                          : 'Analyze Content with Gemini'}
                      </span>
                    </button>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal">
                  {activeFile.aiSummary}
                </p>

                {!activeFile.contentAnalyzed && !isDemoMode && (
                  <p className="text-[11px] text-slate-500">
                    DAYFLOW never invents file contents from metadata alone. Click &ldquo;Analyze Content with Gemini&rdquo; to read the file via authorized Google Drive APIs and summarize it.
                  </p>
                )}
              </div>

              {/* Permission Request Card if drive.readonly is needed for content */}
              {needsContentPermission && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-bold text-amber-950 block">
                        Additional Google Drive Permission Needed to Read File Contents
                      </span>
                      <p className="text-amber-900 leading-relaxed">
                        Your current session does not have <code className="bg-amber-100 px-1 rounded">drive.readonly</code> active. To let Gemini read and summarize Google Docs, Sheets, or Slides contents, grant <code className="bg-amber-100 px-1 rounded">drive.readonly</code> via Google&apos;s consent prompt. Note: <code className="bg-amber-100 px-1 rounded">drive.readonly</code> is a restricted Google OAuth scope requiring test-user / internal org / CASA Tier 2 verification for public release.
                      </p>
                    </div>
                  </div>
                  {onRequestDriveContentScope && (
                    <div className="flex items-center gap-2 pl-6">
                      <button
                        onClick={handleGrantContentAccess}
                        disabled={isGrantingScope}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-2xs transition cursor-pointer disabled:opacity-50"
                      >
                        {isGrantingScope ? 'Opening Google Consent...' : 'Authorize File Content Reading'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {analyzeError && !needsContentPermission && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {analyzeError}
                </div>
              )}

              {/* Key Highlights & Details */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {activeFile.contentAnalyzed ? 'Key Takeaways from File Content' : 'File Properties & Relevance'}
                </h4>
                <div className="space-y-2">
                  {activeFile.keyPoints.map((point, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-100"
                    >
                      <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {point}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Collaborators & Links */}
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-600">
                  {activeFile.sharedWithMe || activeFile.isSharedDrive ? (
                    <>
                      <Share2 className="w-4 h-4 text-purple-500" />
                      <span>
                        {activeFile.driveLocationLabel || 'Shared'} • Owner:{' '}
                        <strong>{activeFile.ownerName || activeFile.modifiedBy}</strong> • Last modified by{' '}
                        <strong>{activeFile.modifiedBy}</strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <Users className="w-4 h-4 text-slate-400" />
                      <span>
                        Owner: <strong>{activeFile.ownedByMe ? 'You' : activeFile.ownerName || 'You'}</strong> •{' '}
                        {activeFile.sharedWithCount > 1 ? 'Shared from My Drive' : 'Private to My Drive'}
                      </span>
                    </>
                  )}
                </div>

                {activeFile.webViewLink && (
                  <a
                    href={activeFile.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition"
                  >
                    <span>Open in Google Drive</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="h-96 rounded-3xl bg-white border border-slate-200 flex flex-col items-center justify-center text-slate-400 p-6 text-center">
              <HardDrive className="w-10 h-10 mb-2 opacity-50" />
              <p className="text-sm font-semibold text-slate-700">No Document Selected</p>
              <p className="text-xs text-slate-400 mt-1">
                Select a file from the left column to inspect ownership, sharing details, or run Gemini content analysis.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
