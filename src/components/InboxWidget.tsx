import React, { useState } from 'react';
import { 
  Mail, 
  Sparkles, 
  Clock, 
  Send, 
  Check, 
  Paperclip, 
  ExternalLink, 
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FileText
} from 'lucide-react';
import { EmailItem, ActiveTab } from '../types/dayflow';
import { generateDraftReply } from '../services/geminiService';
import { cleanEmailSnippet, decodeHtmlEntities } from '../utils/emailTextFormatter';

interface InboxWidgetProps {
  emails: EmailItem[];
  onMarkReplied: (id: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  isConnected?: boolean;
  onConnectService?: () => void;
}

export const InboxWidget: React.FC<InboxWidgetProps> = ({
  emails,
  onMarkReplied,
  onNavigateTab,
  isConnected = true,
  onConnectService
}) => {
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
  const [draftTone, setDraftTone] = useState<'professional' | 'direct' | 'warm'>('professional');
  const [customInstructions, setCustomInstructions] = useState('');
  const [draftText, setDraftText] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [sentToast, setSentToast] = useState(false);

  const handleOpenDraftModal = async (email: EmailItem) => {
    setSelectedEmail(email);
    setDraftText('');
    setIsDrafting(true);
    const { draft } = await generateDraftReply(email, draftTone, customInstructions);
    setDraftText(draft);
    setIsDrafting(false);
  };

  const handleRegenerateDraft = async (tone: 'professional' | 'direct' | 'warm') => {
    if (!selectedEmail) return;
    setDraftTone(tone);
    setIsDrafting(true);
    const { draft } = await generateDraftReply(selectedEmail, tone, customInstructions);
    setDraftText(draft);
    setIsDrafting(false);
  };

  const handleSendDraft = () => {
    if (!selectedEmail) return;
    onMarkReplied(selectedEmail.id);
    setSentToast(true);
    setTimeout(() => {
      setSentToast(false);
      setSelectedEmail(null);
    }, 1200);
  };

  const legitimateEmails = emails.filter(e => e.category !== 'spam_suspect');
  const actionRequiredCount = legitimateEmails.filter(e => e.category === 'urgent_action_reply' && !e.isReplied).length;

  return (
    <div className="rounded-3xl bg-white border border-slate-200/90 shadow-[0_4px_20px_rgb(0,0,0,0.02)] p-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-200/60">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Inbox Insights
              </h3>
              {isConnected && actionRequiredCount > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-100 text-rose-700">
                  {actionRequiredCount} Urgent / Reply
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Legitimate Gmail threads filtered by AI urgency scoring
            </p>
          </div>
        </div>

        <button
          onClick={() => onNavigateTab('inbox')}
          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 transition"
        >
          <span>All Emails</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Disconnected State */}
      {!isConnected ? (
        <div className="py-8 text-center space-y-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-800">Gmail Disconnected</h4>
            <p className="text-xs text-slate-500 max-w-xs mx-auto mt-0.5">
              Connect Gmail to triage urgent unanswered threads and draft smart replies.
            </p>
          </div>
          {onConnectService && (
            <button
              onClick={onConnectService}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
            >
              Connect Gmail
            </button>
          )}
        </div>
      ) : legitimateEmails.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-500 mx-auto flex items-center justify-center">
            <Mail className="w-5 h-5" />
          </div>
          <h4 className="text-xs font-bold text-slate-800">Inbox Zero</h4>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            No pending or unanswered priority emails in your inbox. You are completely caught up!
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 mt-2">
          {legitimateEmails.slice(0, 3).map((email) => (
          <div 
            key={email.id} 
            className="py-4 first:pt-3 group transition"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <img 
                  src={email.avatar} 
                  alt={email.senderName}
                  className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0" 
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {email.senderName}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {email.receivedAt}
                    </span>
                    {email.category === 'urgent_action_reply' && (
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                        Urgent / Reply
                      </span>
                    )}
                    {email.isReplied && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-medium bg-emerald-100 text-emerald-800">
                        <Check className="w-2.5 h-2.5" /> Replied
                      </span>
                    )}
                  </div>

                  <h4 className="text-xs sm:text-sm font-semibold text-slate-800 mt-0.5 truncate">
                    {decodeHtmlEntities(email.subject)}
                  </h4>
                  <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed break-words">
                    {cleanEmailSnippet(email.snippet, email.body)}
                  </p>

                  {/* Attachment badge */}
                  {email.hasAttachment && (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium">
                      <Paperclip className="w-3 h-3 text-slate-500" />
                      <span className="truncate max-w-[200px]">{email.attachmentName}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="shrink-0 flex flex-col items-end gap-1.5">
                {!email.isReplied ? (
                  <button
                    onClick={() => handleOpenDraftModal(email)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 transition cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-indigo-600" />
                    <span>AI Draft</span>
                  </button>
                ) : (
                  <span className="text-xs text-emerald-600 font-medium py-1.5">
                    Completed
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
        </div>
      )}

      {/* AI Draft Modal */}
      {selectedEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Gemini Smart Reply
                  </h4>
                  <p className="text-xs text-slate-500">
                    To: {selectedEmail.senderName} ({selectedEmail.sender})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedEmail(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                &times;
              </button>
            </div>

            {/* Email Subject Context */}
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 text-xs">
              <span className="font-semibold text-slate-700">Subject: </span>
              <span className="text-slate-600">{selectedEmail.subject}</span>
            </div>

            {/* Tone Selector */}
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Tone:</span>
              {(['professional', 'direct', 'warm'] as const).map((tone) => (
                <button
                  key={tone}
                  onClick={() => handleRegenerateDraft(tone)}
                  disabled={isDrafting}
                  className={`px-3 py-1 rounded-lg font-semibold capitalize transition ${
                    draftTone === tone
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tone}
                </button>
              ))}
            </div>

            {/* Draft textarea */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">
                Generated Draft:
              </label>
              {isDrafting ? (
                <div className="h-36 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Sparkles className="w-4 h-4 text-indigo-600 animate-spin" />
                  Generating draft with Gemini 3.8 Flash...
                </div>
              ) : (
                <textarea
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  rows={5}
                  className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans text-slate-800"
                />
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(draftText);
                  setCopiedDraft(true);
                  setTimeout(() => setCopiedDraft(false), 2000);
                }}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition"
              >
                {copiedDraft ? 'Copied to Clipboard!' : 'Copy Text'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedEmail(null)}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSendDraft}
                  disabled={isDrafting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition"
                >
                  {sentToast ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Marked Replied!</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Reply (Simulated)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
