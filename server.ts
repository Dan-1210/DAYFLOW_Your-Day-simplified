import dns from 'dns';
dns.setDefaultResultOrder('ipv4first');

import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import dotenv from 'dotenv';
import { cleanEmailDisplayText, decodeHtmlEntities } from './src/utils/emailTextFormatter';
import { analyzeUserDraftInstructions, buildConditionAwareFallbackDraft } from './src/utils/draftReplyHelper';

dotenv.config();

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Initialize Google GenAI client
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});
// Helper with generous timeout (25s) to ensure AI responses complete reliably without prematurely timing out
async function withTimeout<T>(promise: Promise<T>, ms: number = 25000): Promise<T> {
  let timeoutId: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('AI request timed out; fallback applied')), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId!);
  }
}

// Helper to generate genuinely personalized briefings derived strictly from caller's actual context
function getSmartFallbackBriefing(context: any) {
  const events = Array.isArray(context?.events) ? context.events : [];
  const emails = (Array.isArray(context?.emails) ? context.emails : []).filter((e: any) => e.category !== 'spam_suspect');
  const driveFiles = Array.isArray(context?.driveFiles) ? context.driveFiles : [];
  const tasks = Array.isArray(context?.tasks) ? context.tasks : [];
  const conflicts = Array.isArray(context?.conflicts) ? context.conflicts : [];

  const unreadEmails = emails.filter((e: any) => !e.isReplied);
  const urgentEmails = unreadEmails.filter((e: any) => e.category === 'urgent_action_reply' || e.urgency === 'high');

  // Honest overview derived strictly from live counts
  let overview = "Good day! Your workspace feeds are synchronized.";
  if (events.length === 0 && unreadEmails.length === 0) {
    overview = "Good day! You have a calm day ahead with a completely clear calendar and no urgent unread emails awaiting response. An ideal opportunity for uninterrupted focus.";
  } else if (events.length > 0 && unreadEmails.length === 0) {
    overview = `Good day! You have ${events.length} scheduled meeting${events.length === 1 ? '' : 's'} on your calendar today and an empty inbox. Focus on your upcoming sessions.`;
  } else if (events.length === 0 && unreadEmails.length > 0) {
    overview = `Good day! You have zero meetings scheduled today, allowing dedicated bandwidth to address ${unreadEmails.length} unread conversation${unreadEmails.length === 1 ? '' : 's'} in your inbox.`;
  } else {
    overview = `Good day! Today includes ${events.length} scheduled session${events.length === 1 ? '' : 's'} and ${unreadEmails.length} unread email thread${unreadEmails.length === 1 ? '' : 's'} needing your review.`;
  }

  // Real Top Priorities from live data
  const topPriorities: string[] = [];
  if (conflicts.length > 0) {
    topPriorities.push(`Resolve schedule clash between "${conflicts[0].event1Title}" and "${conflicts[0].event2Title}"`);
  }
  if (urgentEmails.length > 0) {
    topPriorities.push(`Review urgent message from ${urgentEmails[0].senderName}: "${urgentEmails[0].subject}"`);
  } else if (unreadEmails.length > 0) {
    topPriorities.push(`Respond to ${unreadEmails[0].senderName} regarding "${unreadEmails[0].subject}"`);
  }
  if (events.length > 0) {
    topPriorities.push(`Prepare for next event: "${events[0].title}" scheduled at ${events[0].startTime}`);
  }
  if (driveFiles.length > 0) {
    topPriorities.push(`Review recently updated Google Drive file: "${driveFiles[0].name}"`);
  }
  if (tasks.length > 0 && tasks.some((t: any) => !t.completed)) {
    const nextTask = tasks.find((t: any) => !t.completed);
    if (nextTask) topPriorities.push(`Complete action item: ${nextTask.title}`);
  }
  if (topPriorities.length === 0) {
    topPriorities.push("All workspace items in order — enjoy your uninterrupted focus day");
    topPriorities.push("Plan and structure key goals for upcoming milestones");
    topPriorities.push("Review ongoing documents and organize collaborative files");
  }

  // Real Schedule Insights
  let scheduleInsights = "Your calendar is completely open today with no scheduled commitments. Perfect for deep concentration.";
  if (events.length > 0) {
    scheduleInsights = `You have ${events.length} event${events.length === 1 ? '' : 's'} scheduled between ${events[0].startTime} and ${events[events.length - 1].endTime}.`;
  }

  // Real Urgent Email Action
  let urgentEmailAction = "Inbox zero — no urgent messages requiring immediate follow-up.";
  if (urgentEmails.length > 0) {
    urgentEmailAction = `High priority: "${urgentEmails[0].subject}" from ${urgentEmails[0].senderName}.`;
  } else if (unreadEmails.length > 0) {
    urgentEmailAction = `Unread: "${unreadEmails[0].subject}" from ${unreadEmails[0].senderName}.`;
  }

  // Real Focus Advice
  let focusAdvice = "Protect your open blocks for high-value strategic execution.";
  if (events.length >= 3) {
    focusAdvice = "Meeting-dense schedule today: reserve 15-minute buffers between calls to consolidate action points.";
  } else if (unreadEmails.length > 3) {
    focusAdvice = "Batch-process incoming emails during designated 30-minute review windows to avoid context switching.";
  }

  return {
    overview,
    topPriorities: topPriorities.slice(0, 3),
    scheduleInsights,
    urgentEmailAction,
    focusAdvice,
    generatedAt: "Synchronized with your actual Google Workspace"
  };
}

import { authenticateFirebaseUser, verifyFirebaseIdToken, requireAdminRole } from './src/server/authMiddleware';
import { isUserAdmin, getAdminDiagnosticsPayload, grantAdminRole, revokeAdminRole, listAdminUids } from './src/server/adminService';
import { verifyWorkspaceConnectionsRoute } from './src/server/workspaceVerificationHandler';

// API: Administrator Status Check (Server-authoritative)
app.get('/api/admin/status', authenticateFirebaseUser, (req: Request, res: Response) => {
  const user = (req as any).user;
  const admin = isUserAdmin(user);
  res.json({
    success: true,
    isAdmin: admin,
    role: admin ? 'admin' : 'user',
    uid: user?.uid || null
  });
});

// API: Administrator Diagnostics & Governance (Strictly protected by requireAdminRole)
app.get('/api/admin/diagnostics', authenticateFirebaseUser, requireAdminRole, (req: Request, res: Response) => {
  const diagnostics = getAdminDiagnosticsPayload();
  res.json({
    success: true,
    data: diagnostics
  });
});

// API: Administrator Role Assignment (Strictly protected by requireAdminRole)
app.post('/api/admin/assign-role', authenticateFirebaseUser, requireAdminRole, (req: Request, res: Response) => {
  const { targetUid, role } = req.body;
  if (!targetUid || typeof targetUid !== 'string') {
    return res.status(400).json({ success: false, error: 'targetUid is required' });
  }

  if (role === 'admin') {
    grantAdminRole(targetUid);
    return res.json({ success: true, message: `Granted administrator role to UID: ${targetUid}` });
  } else if (role === 'user') {
    revokeAdminRole(targetUid);
    return res.json({ success: true, message: `Revoked administrator role from UID: ${targetUid}` });
  } else {
    return res.status(400).json({ success: false, error: 'Invalid role. Expected "admin" or "user".' });
  }
});

// API: Server-side Token Verification & Diagnostic Route
app.post('/api/auth/verify-token', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      valid: false,
      error: 'Missing or malformed Authorization header. Expected Bearer <token>.'
    });
  }

  const token = authHeader.substring(7).trim();
  const verified = await verifyFirebaseIdToken(token);

  if (!verified) {
    return res.status(401).json({
      valid: false,
      error: 'Invalid, expired, or untrusted Firebase ID token.'
    });
  }

  return res.json({
    valid: true,
    uid: verified.uid,
    email: verified.email,
    tokenExp: verified.tokenExp
  });
});

// API: Cross-User Parameter Tampering Validation Endpoint
app.post('/api/user/validate-access', authenticateFirebaseUser, (req: Request, res: Response) => {
  const currentUser = (req as any).user;
  const targetUid = req.body?.targetUid || req.body?.userId;

  if (targetUid && currentUser && targetUid !== currentUser.uid) {
    return res.status(403).json({
      accessGranted: false,
      error: 'Cross-user data access denied: Caller UID does not match target UID.'
    });
  }

  return res.json({
    accessGranted: true,
    callerUid: currentUser ? currentUser.uid : 'demo-anonymous',
    targetUid: targetUid || (currentUser ? currentUser.uid : 'demo-anonymous')
  });
});

// API: Stateless Mandatory Google Workspace Verification (Gmail, Calendar, Drive + Account Match)
app.post('/api/workspace/verify-connections', authenticateFirebaseUser, verifyWorkspaceConnectionsRoute);

// Helper to run Gemini with fallback model chain (gemini-4-hydrogen -> gemini-2.5-flash)
async function generateWithFallback(
  contents: string,
  config?: { systemInstruction?: string; responseMimeType?: string },
  timeoutMs: number = 25000
): Promise<string | undefined> {
  if (!apiKey) return undefined;
  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config
      }),
      timeoutMs
    );
    if (response.text) return response.text;
  } catch {
    try {
      const fallback = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents,
          config
        }),
        Math.min(timeoutMs, 20000)
      );
      if (fallback.text) return fallback.text;
    } catch {
      // Fall back to deterministic local engine
    }
  }
  return undefined;
}

// API: Daily Briefing Generator with Server-side Authentication & Anti-Spoofing
app.post('/api/briefing', authenticateFirebaseUser, async (req: Request, res: Response) => {
  try {
    const { events, emails, driveFiles, tasks, conflicts, dateStr } = req.body;

    if (!apiKey) {
      return res.json({
        success: true,
        data: getSmartFallbackBriefing({ events, emails, driveFiles, tasks, conflicts }),
        isFallback: true,
        notice: "Using local AI engine."
      });
    }

    const prompt = `You are DAYFLOW, an elite executive daily briefing assistant.
Analyze this user's day for ${dateStr || 'today'} and generate a structured JSON daily briefing.

Calendar Events:
${JSON.stringify((events || []).slice(0, 20), null, 2)}

Schedule Conflicts:
${JSON.stringify(conflicts || [], null, 2)}

Emails (legitimate inbox items):
${JSON.stringify((emails || []).filter((e: any) => e.category !== 'spam_suspect').slice(0, 20).map((e: any) => ({
  senderName: e.senderName,
  subject: e.subject,
  category: e.category,
  urgency: e.urgency,
  isReplied: e.isReplied,
  snippet: e.snippet
})), null, 2)}

Recently Modified Drive Files:
${JSON.stringify((driveFiles || []).slice(0, 12).map((f: any) => ({
  name: f.name,
  fileType: f.fileTypeLabel || f.fileType,
  lastModified: f.lastModified,
  modifiedBy: f.modifiedBy
})), null, 2)}

Tasks & Deadlines:
${JSON.stringify(tasks || [], null, 2)}

Return ONLY valid JSON matching this structure:
{
  "overview": "A polished 2-3 sentence executive morning greeting and overview of today's workload and rhythm",
  "topPriorities": ["Priority 1 with specific context", "Priority 2", "Priority 3"],
  "scheduleInsights": "Insight regarding calendar density, buffer times, and potential friction points",
  "urgentEmailAction": "Specific recommendation for the most time-sensitive email requiring immediate reply",
  "focusAdvice": "A tactical tip on when to do deep work vs meetings based on their schedule"
}`;

    const responseText = await generateWithFallback(
      prompt,
      { responseMimeType: 'application/json' },
      25000
    );

    const text = responseText || '{}';
    let data;
    try {
      const cleaned = text.replace(/^```json/m, '').replace(/```$/m, '').trim();
      data = JSON.parse(cleaned);
      if (!data.overview || !Array.isArray(data.topPriorities)) {
        data = getSmartFallbackBriefing({ events, emails, driveFiles, tasks, conflicts });
      }
    } catch {
      data = getSmartFallbackBriefing({ events, emails, driveFiles, tasks, conflicts });
    }

    res.json({ success: true, data, isFallback: !responseText });
  } catch {
    res.json({
      success: true,
      data: getSmartFallbackBriefing(req.body),
      isFallback: true,
      notice: "Executive briefing prepared using local synthesis engine."
    });
  }
});

// Helper to generate genuinely grounded answers using retrieved workspace context
function buildContextualAssistantResponse(query: string, context: any): string {
  const events = Array.isArray(context?.events) ? context.events : [];
  const emails = Array.isArray(context?.emails) ? context.emails : [];
  const driveFiles = Array.isArray(context?.driveFiles) ? context.driveFiles : [];
  const conflicts = Array.isArray(context?.conflicts) ? context.conflicts : [];
  const freeSlots = Array.isArray(context?.freeSlots) ? context.freeSlots : [];
  const holidays = Array.isArray(context?.holidays) ? context.holidays : [];
  const holidayPref = context?.holidayPreference;
  const targetDateLabel = context?.targetDateLabel || context?.targetDateKey || 'today';
  const proposedAction = context?.proposedCalendarAction;

  const q = (query || '').toLowerCase();

  // 0. If a concrete scheduling/rescheduling/swap/Meet proposal was prepared by the scheduling engine
  if (proposedAction) {
    if (proposedAction.actionType === 'create') {
      const conflictWarning = proposedAction.conflictsDetected?.length > 0
        ? `\n\n⚠️ **Overlap Warning:** This time overlaps with **${proposedAction.conflictsDetected[0].title}** (${proposedAction.conflictsDetected[0].startTime} – ${proposedAction.conflictsDetected[0].endTime}). You can adjust the time before saving.`
        : '';
      const meetNote = proposedAction.includeMeet
        ? `\n• **Google Meet:** Real Google Meet conference link will be generated upon confirmation.`
        : '';
      const inviteNote = proposedAction.inviteeEmails?.length
        ? `\n• **Participants:** ${proposedAction.inviteeEmails.join(', ')} (invitations ${proposedAction.sendNotifications ? 'will be sent' : 'held until you enable invites'})`
        : '';
      return `I prepared a schedule preview for **${proposedAction.title}** on **${proposedAction.proposedDateKey}** from **${proposedAction.proposedStartTime} – ${proposedAction.proposedEndTime}**.${meetNote}${inviteNote}\n\n• **Reason:** ${proposedAction.reason}${conflictWarning}\n\nReview the confirmation preview card below to create this on Google Calendar or choose another slot.`;
    }
    if (proposedAction.actionType === 'reschedule' || proposedAction.actionType === 'swap') {
      const attendeeNote = proposedAction.isSharedMeeting
        ? `\n\n⚠️ **Shared Meeting Notice:** This event includes other participants (${proposedAction.affectedAttendees?.map((a: any) => a.name).join(', ') || 'external attendees'}). **${proposedAction.availabilityNote}**`
        : `\n\n✓ **Personal Event:** No external attendees will be disrupted.`;
      return `Here is a proposed schedule adjustment for **${proposedAction.title}**:\n\n• **Original Time:** ${proposedAction.originalDateKey} (${proposedAction.originalStartTime} – ${proposedAction.originalEndTime})\n• **Proposed Time:** ${proposedAction.proposedDateKey} (${proposedAction.proposedStartTime} – ${proposedAction.proposedEndTime})\n• **Reason:** ${proposedAction.reason}${attendeeNote}\n\nNothing has been changed on your Google Calendar yet. Use the preview card below to confirm, request another slot, or cancel.`;
    }
  }

  // 0b. Holiday Queries
  if (q.includes('holiday') || q.includes('public holiday') || q.includes('festival')) {
    if (holidays.length === 0) {
      return `No verified public holidays were found on **${targetDateLabel}** for ${holidayPref?.countryName || 'your configured region'}.`;
    }
    const holidayLines = holidays
      .map((h: any) => `• **${h.name}**${h.localName ? ` (${h.localName})` : ''} — ${h.countryName}${h.region ? ` (${h.region})` : ''} *[Source: ${h.source === 'google_calendar' ? 'Google Holiday Calendar' : 'Official Holiday Registry'}]*`)
      .join('\n');
    return `Verified public holiday${holidays.length === 1 ? '' : 's'} on **${targetDateLabel}**:\n\n${holidayLines}`;
  }

  // 1. Free slots / When can I schedule...
  if (
    q.includes('free slot') ||
    q.includes('free time') ||
    q.includes('when can i') ||
    q.includes('fit ') ||
    q.includes('available slot') ||
    q.includes('open slot') ||
    q.includes('suggest a time') ||
    q.includes('suggest a better time')
  ) {
    if (freeSlots.length === 0) {
      return `I checked your calendar for **${targetDateLabel}** (${events.length} scheduled event${events.length === 1 ? '' : 's'}) and found **no open slots** matching those exact conditions.\n\nTry relaxing the time window or checking the next day.`;
    }
    const slotLines = freeSlots
      .map((s: any, idx: number) => `${idx + 1}. **${s.startTime} – ${s.endTime}** (${s.durationMinutes} min) — ${s.reason}`)
      .join('\n');
    return `Based on your actual calendar for **${targetDateLabel}**, here are the verified available slots:\n\n${slotLines}\n\nLet me know if you want to schedule an activity or Google Meet in one of these windows.`;
  }

  // 2. Cross-service: Deadlines conflicting with schedule or documents relevant to meetings
  if ((q.includes('document') || q.includes('file') || q.includes('drive')) && (q.includes('meeting') || q.includes('tomorrow') || q.includes('today'))) {
    if (events.length === 0 || driveFiles.length === 0) {
      return `I checked your schedule for **${targetDateLabel}** (${events.length} events) and your Google Drive (${driveFiles.length} accessible files). ${events.length === 0 ? 'There are no meetings scheduled on that day to match documents against.' : 'No recently modified Drive files matched your current meetings.'}`;
    }
    const matches: string[] = [];
    for (const evt of events) {
      const words = (evt.title || '').toLowerCase().split(/\s+/).filter((w: string) => w.length > 3);
      const related = driveFiles.filter((f: any) =>
        words.some((w: string) => (f.name || '').toLowerCase().includes(w) || (f.description || '').toLowerCase().includes(w))
      );
      if (related.length > 0) {
        matches.push(`• For **${evt.title}** (${evt.startTime}): [${related[0].name}](${related[0].webViewLink || '#'})`);
      }
    }
    if (matches.length > 0) {
      return `Here are the Drive files related to your meetings on **${targetDateLabel}**:\n\n${matches.join('\n')}`;
    }
    const recentList = driveFiles.slice(0, 3).map((f: any) => `• [${f.name}](${f.webViewLink || '#'}) (${f.fileTypeLabel || f.fileType}, owner: ${f.ownerName || f.modifiedBy})`).join('\n');
    return `I didn't find exact title matches between your **${targetDateLabel}** meetings and Drive files, but here are your most recently updated files:\n\n${recentList}`;
  }

  // 3. Calendar / Meetings / Conflicts
  if (q.includes('conflict') || q.includes('clash') || q.includes('overlap')) {
    if (conflicts.length === 0) {
      return `Your schedule for **${targetDateLabel}** has **no overlapping events** (${events.length} total event${events.length === 1 ? '' : 's'}).`;
    }
    const list = conflicts.map((c: any) => `• **${c.timeSlot}**: ${c.event1Title} overlaps with ${c.event2Title}`).join('\n');
    return `I detected **${conflicts.length} schedule conflict${conflicts.length === 1 ? '' : 's'}** on **${targetDateLabel}**:\n\n${list}`;
  }

  if (q.includes('meeting') || q.includes('calendar') || q.includes('schedule') || q.includes('event') || q.includes('tomorrow')) {
    const holidayBanner = holidays.length > 0
      ? `🎉 **Public Holiday (${holidays[0].countryName}):** ${holidays.map((h: any) => h.name).join(', ')}\n\n`
      : '';
    if (events.length === 0) {
      return `${holidayBanner}You have **no meetings or events** scheduled for **${targetDateLabel}**. Your calendar is completely clear for focused work.`;
    }
    const eventList = events
      .map((e: any) => {
        const linkPart = e.htmlLink ? ` — [Open in Calendar](${e.htmlLink})` : '';
        const meetPart = e.meetUrl ? ` • [Join Meet](${e.meetUrl})` : '';
        const sharedTag = e.isSharedMeeting ? ' *(Shared)*' : ' *(Personal)*';
        return `• **${e.startTime} – ${e.endTime}**: ${e.title}${sharedTag}${e.location ? ` (${e.location})` : ''}${meetPart}${linkPart}`;
      })
      .join('\n');
    const conflictNote = conflicts.length > 0 ? `\n\n⚠️ **Overlap Notice:** ${conflicts[0].explanation}` : '';
    return `${holidayBanner}Here is your schedule for **${targetDateLabel}** (${events.length} event${events.length === 1 ? '' : 's'}):\n\n${eventList}${conflictNote}`;
  }

  // 4. Emails / Inbox / Deadlines / Spam & Scam
  if (
    q.includes('email') ||
    q.includes('inbox') ||
    q.includes('message') ||
    q.includes('attention') ||
    q.includes('reply') ||
    q.includes('deadline') ||
    q.includes('announcement') ||
    q.includes('spam') ||
    q.includes('scam') ||
    q.includes('phishing')
  ) {
    if (emails.length === 0) {
      return `**Inbox Zero:** No matching emails were found in your connected Gmail account for **${targetDateLabel}**.`;
    }

    if (q.includes('spam') || q.includes('scam') || q.includes('phishing')) {
      const suspects = emails.filter((e: any) => e.category === 'spam_suspect');
      if (suspects.length === 0) {
        return `No suspected spam or phishing emails were detected for **${targetDateLabel}**.`;
      }
      const list = suspects.map((m: any) => `• **${m.senderName || m.sender}** [${m.spamLabel || 'Suspicious'} — ${m.spamConfidence || 'medium'}]: ${m.subject}${m.classificationReason ? ` — *${m.classificationReason}*` : ''}`).join('\n');
      return `**Spam & Scam Suspects (${suspects.length})** — *Manual verification recommended; never click unverified links*:\n\n${list}`;
    }

    const legitimate = emails.filter((e: any) => e.category !== 'spam_suspect');
    let filtered = legitimate;
    let heading = `All Priority legitimate emails for **${targetDateLabel}** (${legitimate.length})`;

    if (q.includes('reply') || q.includes('urgent') || q.includes('important') || q.includes('deadline')) {
      filtered = legitimate.filter((e: any) => e.category === 'urgent_action_reply' && !e.isReplied);
      heading = `Urgent Action / Needs Reply (${filtered.length})`;
    }

    if (filtered.length === 0) {
      return `No emails matched that filter for **${targetDateLabel}** (out of ${legitimate.length} legitimate emails checked).`;
    }

    const mailList = filtered
      .slice(0, 8)
      .map((m: any) => {
        const link = m.webLink ? ` — [Open in Gmail](${m.webLink})` : '';
        return `• **${m.senderName || m.sender}**: ${m.subject}${m.classificationReason ? ` — *${m.classificationReason}*` : ''}${link}`;
      })
      .join('\n');
    return `${heading}:\n\n${mailList}`;
  }

  // 5. Drive / Spreadsheets / Presentations / Documents
  if (
    q.includes('drive') ||
    q.includes('file') ||
    q.includes('document') ||
    q.includes('sheet') ||
    q.includes('spreadsheet') ||
    q.includes('slide') ||
    q.includes('presentation') ||
    q.includes('pdf')
  ) {
    if (driveFiles.length === 0) {
      return "No accessible files were found in your connected Google Drive.";
    }

    let filtered = driveFiles;
    if (q.includes('sheet') || q.includes('spreadsheet')) {
      filtered = driveFiles.filter((f: any) => f.fileType === 'sheet');
    } else if (q.includes('slide') || q.includes('presentation')) {
      filtered = driveFiles.filter((f: any) => f.fileType === 'slide');
    } else if (q.includes('pdf')) {
      filtered = driveFiles.filter((f: any) => f.fileType === 'pdf');
    } else if (q.includes('doc')) {
      filtered = driveFiles.filter((f: any) => f.fileType === 'doc');
    }

    const listToShow = filtered.length > 0 ? filtered : driveFiles;
    const fileList = listToShow
      .slice(0, 6)
      .map((f: any) => {
        const link = f.webViewLink ? ` — [Open in Drive](${f.webViewLink})` : '';
        const analysisNote = f.contentAnalyzed
          ? `\n  Summary: ${f.aiSummary}`
          : ` *(Metadata only — open Drive Activity to run content analysis)*`;
        return `• **${f.name}** (${f.fileTypeLabel || f.fileType}, modified ${f.lastModified})${link}${analysisNote}`;
      })
      .join('\n');

    return filtered.length > 0
      ? `Here are the matching Google Drive files:\n\n${fileList}`
      : `I didn't find that exact file type, so here are your most recently updated Drive files:\n\n${fileList}`;
  }

  // 6. Priorities / Complete Overview / Focus
  if (q.includes('focus') || q.includes('priority') || q.includes('prioritize') || q.includes('should i do') || q.includes('overview') || q.includes('today')) {
    const priorities: string[] = [];
    if (holidays.length > 0) {
      priorities.push(`**Public Holiday (${holidays[0].countryName}):** ${holidays.map((h: any) => h.name).join(', ')}`);
    }
    if (conflicts.length > 0) {
      priorities.push(`**Resolve calendar conflict:** ${conflicts[0].explanation}`);
    }
    const urgentOrReply = emails.filter((e: any) => e.category === 'urgent_action_reply' && !e.isReplied);
    if (urgentOrReply.length > 0) {
      priorities.push(`**Urgent Action / Needs Reply:** ${urgentOrReply[0].senderName} — ${urgentOrReply[0].subject}`);
    }
    if (events.length > 0) {
      priorities.push(`**Schedule:** ${events.length} event${events.length === 1 ? '' : 's'} on **${targetDateLabel}** (first: ${events[0].title} at ${events[0].startTime}).`);
    }
    if (driveFiles.length > 0) {
      priorities.push(`**Recent Drive work:** ${driveFiles[0].name} (owner: ${driveFiles[0].ownerName || driveFiles[0].modifiedBy}).`);
    }
    if (priorities.length === 0) {
      return `Your workspace for **${targetDateLabel}** is completely clear with 0 scheduled events and no urgent unread emails — ideal for deep focus work.`;
    }
    return `Here is what deserves your attention for **${targetDateLabel}**:\n\n${priorities.map((p, i) => `${i + 1}. ${p}`).join('\n')}`;
  }

  // General grounded summary
  const legitimateEmails = emails.filter((e: any) => e.category !== 'spam_suspect');
  const actionEmails = legitimateEmails.filter((e: any) => e.category === 'urgent_action_reply' && !e.isReplied);
  return `I checked your connected Google Workspace data for **${targetDateLabel}**:\n\n• **Calendar:** ${events.length} scheduled event${events.length === 1 ? '' : 's'}${holidays.length > 0 ? ` • Holiday: ${holidays[0].name}` : ''}\n• **Gmail (All Priority):** ${legitimateEmails.length} legitimate email${legitimateEmails.length === 1 ? '' : 's'} (${actionEmails.length} urgent/needs reply)\n• **Drive:** ${driveFiles.length} accessible file${driveFiles.length === 1 ? '' : 's'}\n\nAsk me for free slots, to schedule a Google Meet, check public holidays, inspect Drive ownership, or review emails.`;
}

// API: Contextual AI Assistant Chat with Retrieval Grounding & Scheduling Reasoning
app.post('/api/assistant/chat', authenticateFirebaseUser, async (req: Request, res: Response) => {
  try {
    const { message, history, context } = req.body;

    if (!apiKey) {
      return res.json({
        success: true,
        reply: buildContextualAssistantResponse(message, context),
        proposedCalendarAction: context?.proposedCalendarAction || null,
        isFallback: true
      });
    }

    const compactContext = {
      todayDateKey: context?.todayDateKey,
      currentTimeStr: context?.currentTimeStr,
      timeZone: context?.timeZone,
      targetDateKey: context?.targetDateKey,
      targetDateLabel: context?.targetDateLabel,
      canWriteCalendar: Boolean(context?.canWriteCalendar),
      canReadDriveContent: Boolean(context?.canReadDriveContent),
      holidays: context?.holidays || [],
      holidayPreference: context?.holidayPreference || null,
      events: (context?.events || []).map((e: any) => ({
        id: e.id,
        title: e.title,
        dateKey: e.dateKey,
        startTime: e.startTime,
        endTime: e.endTime,
        durationLabel: e.durationLabel,
        temporalStatus: e.temporalStatus,
        location: e.location,
        calendarName: e.calendarName,
        isSharedMeeting: e.isSharedMeeting,
        attendees: (e.attendees || []).map((a: any) => ({ name: a.name, email: a.email, self: a.self })),
        htmlLink: e.htmlLink,
        meetUrl: e.meetUrl
      })),
      conflicts: context?.conflicts || [],
      verifiedFreeSlots: context?.freeSlots || [],
      proposedCalendarAction: context?.proposedCalendarAction || null,
      emails: (context?.emails || []).slice(0, 25).map((m: any) => ({
        id: m.id,
        senderName: m.senderName,
        sender: m.sender,
        subject: m.subject,
        category: m.category,
        spamLabel: m.spamLabel,
        spamConfidence: m.spamConfidence,
        urgency: m.urgency,
        receivedAt: m.receivedAt,
        localDateKey: m.localDateKey,
        isReplied: m.isReplied,
        classificationReason: m.classificationReason,
        snippet: m.snippet,
        webLink: m.webLink
      })),
      driveFiles: (context?.driveFiles || []).slice(0, 25).map((f: any) => ({
        id: f.id,
        name: f.name,
        fileType: f.fileTypeLabel || f.fileType,
        lastModified: f.lastModified,
        modifiedBy: f.modifiedBy,
        ownerName: f.ownerName,
        ownedByMe: f.ownedByMe,
        driveLocationLabel: f.driveLocationLabel,
        sharingReason: f.sharingReason,
        parentFolderName: f.parentFolderName,
        contentAnalyzed: Boolean(f.contentAnalyzed),
        aiSummary: f.aiSummary,
        extractedTextPreview: f.extractedTextPreview ? f.extractedTextPreview.slice(0, 1500) : undefined,
        webViewLink: f.webViewLink
      })),
      tasks: context?.tasks || []
    };

    const systemPrompt = `You are DAYFLOW, a friendly, natural, and highly accurate personal productivity assistant.
You are integrated with the currently authenticated user's Gmail, Google Calendar, and Google Drive.

CRITICAL GROUNDING & SAFETY RULES:
1. Answer the EXACT question asked concisely in natural conversational Markdown. Do NOT repeat full dashboard summaries unless asked for an overview. Do NOT put ordinary sentences in quotation marks.
2. NEVER invent emails, calendar events, holidays, Google Meet links, deadlines, free times, or file contents. Only reference items present in the retrieved context below.
3. INBOX CATEGORIES: Inbox uses exactly 3 categories: "All Priority" (all legitimate non-spam emails: category "priority" or "urgent_action_reply"), "Urgent Action / Needs Reply" (category "urgent_action_reply"), and "Spam & Scam Suspects" (category "spam_suspect"). Never cite spam_suspect emails as priority tasks; advise manual verification if asked about spam/phishing.
4. HOLIDAYS: Only report public holidays listed in "holidays" for the user's configured country/region. If "holidays" is empty, say no verified holiday was found for that date.
5. SCHEDULING, GOOGLE MEET & FREE SLOTS:
   - Only suggest free slots listed in "verifiedFreeSlots" (already computed against the user's real calendar and conditions).
   - For Google Meet requests, confirm proposed title, time, participants, and whether a Meet link will be created upon confirmation. NEVER fabricate a meet.google.com link or claim the meeting/invitations have been sent before explicit confirmation in the preview card.
   - Distinguish personal activities vs shared meetings with external attendees, and state when attendee availability has NOT been verified.
6. GOOGLE DRIVE OWNERSHIP & CONTENT:
   - Distinguish "ownerName" / "driveLocationLabel" ("My Drive", "Shared With You", "Shared Drive") from "modifiedBy".
   - Only summarize file contents if "contentAnalyzed" is true or "extractedTextPreview" is provided.
7. MULTI-TURN MEMORY:
   - Use the conversation history to resolve references like "the second one" or "only after 2 PM".

Retrieved Workspace Context:
${JSON.stringify(compactContext, null, 2)}`;

    const chatContent = [
      ...(history || []).slice(-8).map((m: any) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`),
      `User: ${message}`
    ].join('\n\n');

    const responseText = await generateWithFallback(
      chatContent,
      { systemInstruction: systemPrompt },
      25000
    );

    res.json({
      success: true,
      reply: responseText || buildContextualAssistantResponse(message, context),
      proposedCalendarAction: context?.proposedCalendarAction || null,
      isFallback: !responseText
    });
  } catch {
    res.json({
      success: true,
      reply: buildContextualAssistantResponse(req.body?.message, req.body?.context),
      proposedCalendarAction: req.body?.context?.proposedCalendarAction || null,
      isFallback: true
    });
  }
});

// API: Gemini-Powered Google Drive File Understanding (only when actual content is supplied)
app.post('/api/drive/analyze', authenticateFirebaseUser, async (req: Request, res: Response) => {
  try {
    const { fileName, fileTypeLabel, contentText } = req.body;
    if (!contentText || typeof contentText !== 'string' || !contentText.trim()) {
      return res.status(400).json({
        success: false,
        error: 'File content text is required to perform content analysis. Never analyze from metadata alone.'
      });
    }

    const trimmedContent = contentText.slice(0, 12000);

    const buildDeterministicSummary = () => {
      const lines = trimmedContent
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
      const preview = lines.slice(0, 3).join(' ').slice(0, 260);
      return {
        summary: `Extracted content summary for "${fileName}" (${fileTypeLabel || 'Drive file'}): ${preview}${preview.length >= 260 ? '...' : ''}`,
        keyPoints: lines.slice(0, 4).map(l => l.slice(0, 140))
      };
    };

    if (!apiKey) {
      return res.json({ success: true, ...buildDeterministicSummary(), isFallback: true });
    }

    const prompt = `You are DAYFLOW. Summarize and extract key insights from the actual content of this ${fileTypeLabel || 'Google Drive file'} named "${fileName}".
Never invent facts not in the content below.

File Content:
${trimmedContent}

Return strictly valid JSON:
{
  "summary": "Clear 2-3 sentence summary explaining what this file contains and its purpose.",
  "keyPoints": ["Key takeaway 1", "Key takeaway 2", "Key takeaway 3"]
}`;

    const responseText = await generateWithFallback(
      prompt,
      { responseMimeType: 'application/json' },
      22000
    );

    if (responseText) {
      try {
        const cleaned = responseText.replace(/^```json/m, '').replace(/```$/m, '').trim();
        const parsed = JSON.parse(cleaned);
        if (parsed.summary && Array.isArray(parsed.keyPoints)) {
          return res.json({
            success: true,
            summary: parsed.summary,
            keyPoints: parsed.keyPoints.slice(0, 5),
            isFallback: false
          });
        }
      } catch {
        // Fall through to deterministic summary
      }
    }

    return res.json({ success: true, ...buildDeterministicSummary(), isFallback: true });
  } catch {
    return res.status(500).json({ success: false, error: 'Failed to analyze Drive file content.' });
  }
});

// API: Intelligent 3-Category Email & Spam/Scam Classification with Gemini
app.post('/api/emails/classify', authenticateFirebaseUser, async (req: Request, res: Response) => {
  try {
    const { emails } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.json({ success: true, classifications: [] });
    }

    if (!apiKey) {
      return res.json({ success: true, classifications: [] });
    }

    const simplifiedEmails = emails.slice(0, 25).map((e: any) => ({
      id: e.id,
      sender: e.sender || '',
      senderName: e.senderName || '',
      subject: e.subject || '',
      snippet: e.snippet || '',
      body: (e.body || e.snippet || '').slice(0, 600),
      attachmentNames: Array.isArray(e.attachmentNames) ? e.attachmentNames : [],
      receivedAt: e.receivedAt || '',
      isReplied: !!e.isReplied
    }));

    const prompt = `You are DAYFLOW, an expert executive email triage and anti-phishing assistant.
Analyze each email's FULL content, sender address vs display name, links, requests, attachments, and deadlines.
Classify each email into EXACTLY ONE category:

1. "urgent_action_reply": Legitimate emails that require immediate action OR genuinely expect the user to reply (urgent deadlines, critical approvals, confirmations, direct human questions, time-sensitive requests, real account security alerts).
   - EXCLUDE ordinary newsletters, promotional updates, automated receipts, and clean CI/CD notices.
   - Set urgency to "high" for time-sensitive deadlines/security alerts or "medium" for direct reply requests.

2. "priority": All other legitimate emails that should appear in All Priority (informational updates, newsletters, announcements, receipts, event notices, or already-replied legitimate threads).
   - Set urgency to "low".

3. "spam_suspect": Suspected spam, phishing, scam, or deceptive emails (domain impersonation, display name vs email domain mismatch, credential/OTP/password/bank/gift-card traps, deceptive urgent threats with suspicious links, risky executable/script attachments, or unsolicited commercial spam).
   - Set urgency to "low".
   - Provide "spamLabel" ("Possible Spam" | "Potential Phishing" | "Suspicious Sender"), "spamConfidence" ("low" | "medium" | "high"), and "spamIndicators" (array of concise reasons). Be careful not to misclassify ordinary newsletters or college announcements as spam unless deceptive/suspicious signals exist.

Input emails:
${JSON.stringify(simplifiedEmails, null, 2)}

Return strictly a JSON array:
[
  {
    "id": "string (must match input id)",
    "category": "urgent_action_reply" | "priority" | "spam_suspect",
    "urgency": "high" | "medium" | "low",
    "classificationReason": "Concise 1-sentence reason grounded in actual email content",
    "spamLabel": "Possible Spam | Potential Phishing | Suspicious Sender (only when spam_suspect)",
    "spamConfidence": "low | medium | high (only when spam_suspect)",
    "spamIndicators": ["reason 1"]
  }
]`;

    const textResponse = await generateWithFallback(
      prompt,
      { responseMimeType: 'application/json' },
      20000
    );

    let parsedClassifications: any[] = [];
    if (textResponse) {
      try {
        const cleaned = textResponse.replace(/^```json/m, '').replace(/```$/m, '').trim();
        parsedClassifications = JSON.parse(cleaned);
      } catch {
        // Fallback applies cleanly
      }
    }

    res.json({
      success: true,
      classifications: Array.isArray(parsedClassifications) ? parsedClassifications : []
    });
  } catch {
    res.json({ success: true, classifications: [], notice: 'Heuristic engine applied' });
  }
});

// API: Extract Meeting Details from an Email for Google Meet Scheduling
app.post('/api/emails/extract-meeting', authenticateFirebaseUser, async (req: Request, res: Response) => {
  const { email, todayDateKey, timeZone } = req.body || {};
  const senderEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.sender || '') ? email.sender : '';
  const cleanSubj = String(email?.subject || 'Follow-up Meeting').replace(/^(re|fwd|urgent):\s*/i, '').trim();

  const buildFallback = () => ({
    title: `Meet: ${cleanSubj}`.slice(0, 80),
    purpose: String(email?.snippet || cleanSubj).slice(0, 220),
    suggestedDateKey: email?.localDateKey || todayDateKey || new Date().toISOString().slice(0, 10),
    suggestedStartTime: undefined,
    durationMinutes: 30,
    participants: senderEmail ? [{ name: email?.senderName || senderEmail.split('@')[0], email: senderEmail }] : [],
    sourceEmailId: email?.id || ''
  });

  if (!apiKey || !email) {
    return res.json({ success: true, suggestion: buildFallback(), isFallback: true });
  }

  try {
    const prompt = `Extract meeting details from this email so the user can review before scheduling a Google Meet.
Today's local date: ${todayDateKey || 'today'} (${timeZone || 'local'}).
Sender: ${email.senderName || ''} <${email.sender || ''}>
Subject: ${email.subject || ''}
Body: ${(email.body || email.snippet || '').slice(0, 1600)}

Rules:
- Only suggest a date/time if mentioned or implied reasonably; otherwise use today's date (${todayDateKey}) and leave suggestedStartTime null.
- Never invent participant emails that do not appear in Sender or Body.
- Return strictly JSON:
{
  "title": "concise meeting title",
  "purpose": "1-2 sentence meeting agenda/purpose from the email",
  "suggestedDateKey": "YYYY-MM-DD",
  "suggestedStartTime": "HH:MM in 24h or null",
  "durationMinutes": 30 or 45 or 60,
  "participants": [{"name": "string", "email": "valid email"}]
}`;

    const raw = await generateWithFallback(prompt, { responseMimeType: 'application/json' }, 18000);
    if (raw) {
      try {
        const cleaned = raw.replace(/^```json/m, '').replace(/```$/m, '').trim();
        const parsed = JSON.parse(cleaned);
        const participants = Array.isArray(parsed.participants)
          ? parsed.participants.filter((p: any) => p?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email))
          : [];
        if (participants.length === 0 && senderEmail) {
          participants.push({ name: email.senderName || senderEmail, email: senderEmail });
        }
        return res.json({
          success: true,
          suggestion: {
            title: parsed.title || `Meet: ${cleanSubj}`,
            purpose: parsed.purpose || String(email.snippet || cleanSubj).slice(0, 220),
            suggestedDateKey: /^\d{4}-\d{2}-\d{2}$/.test(parsed.suggestedDateKey || '') ? parsed.suggestedDateKey : (todayDateKey || new Date().toISOString().slice(0, 10)),
            suggestedStartTime: /^\d{2}:\d{2}$/.test(parsed.suggestedStartTime || '') ? parsed.suggestedStartTime : undefined,
            durationMinutes: typeof parsed.durationMinutes === 'number' ? parsed.durationMinutes : 30,
            participants,
            sourceEmailId: email.id || ''
          },
          isFallback: false
        });
      } catch {
        // Fallback below
      }
    }
  } catch {
    // Fallback below
  }

  return res.json({ success: true, suggestion: buildFallback(), isFallback: true });
});

function buildStylePrompt(tone: 'professional' | 'direct' | 'warm', email: any, userNote: string, signOff: string): string {
  const analysis = analyzeUserDraftInstructions(userNote);
  const cleanedSubject = decodeHtmlEntities(email?.subject || '') || '(No Subject)';
  const cleanedBody = cleanEmailDisplayText(email?.body, email?.snippet).slice(0, 1800);

  const lengthOverrideRule = analysis.wantsLong
    ? `- LENGTH OVERRIDE (HIGHEST PRIORITY): The user explicitly requested a LONG, DETAILED reply. Write 3 to 5 well-developed paragraphs (~200 to 350 words) thoroughly addressing the email's details, context, and next steps. Do NOT make it short even if tone is Direct.`
    : analysis.wantsShort
    ? `- LENGTH OVERRIDE (HIGHEST PRIORITY): The user explicitly requested a SHORT/BRIEF reply. Keep it strictly 1 to 3 concise sentences.`
    : '';

  const bulletRule = analysis.wantsBullets
    ? `- FORMAT REQUIREMENT: Structure the key points cleanly using bullet points.`
    : '';

  const styleGuide =
    tone === 'direct'
      ? `STYLE: DIRECT & CONCISE
${analysis.wantsLong ? '- Clear, decisive, action-oriented language without fluff (expanded into thorough structured paragraphs per user length instruction).' : '- 2 to 4 crisp, decisive sentences unless user instructions request more detail.'}
- Focus immediately on the core answer, confirmation, or next step and preserve exact dates/facts.`
      : tone === 'warm'
      ? `STYLE: WARM & COLLABORATIVE
- Genuine, friendly, approachable conversational tone with natural human warmth.
- Acknowledge the sender warmly, address every question/detail thoughtfully, and end with an encouraging collaborative closing.`
      : `STYLE: PROFESSIONAL & STRUCTURED
- Polished, formal executive/academic tone with clear structure and courteous framing.
- Use a formal salutation, address key commitments/timelines accurately, and close cleanly.`;

  return `You are drafting a standalone email reply tailored closely to the sender's actual message and the user's explicit instructions.
CRITICAL RULES:
- Address the REAL substance, questions, dates, or topics in the Original Message below. Never write vague boilerplate when concrete content is present.
- Strictly follow EVERY user condition below (they override any default template rules).
${lengthOverrideRule}
${bulletRule}

${styleGuide}

USER INSTRUCTIONS (MUST FOLLOW): ${userNote?.trim() ? userNote.trim() : 'Respond appropriately and concretely based on the email content.'}

Original Sender: ${decodeHtmlEntities(email?.senderName || '')} <${email?.sender || ''}>
Subject: ${cleanedSubject}
Original Message:
${cleanedBody}

Preferred sign-off name context: ${signOff}

Output ONLY the ready-to-send email reply body.`;
}

function buildServerFallbackDraft(
  tone: 'professional' | 'direct' | 'warm',
  email: any,
  signOffName: string,
  userNote: string = ''
): string {
  return buildConditionAwareFallbackDraft(email || {}, tone, userNote, signOffName);
}

// API: Draft Email Reply Generator (Single Style, Distinct Prompt)
app.post('/api/draft-reply', authenticateFirebaseUser, async (req: Request, res: Response) => {
  const { email, tone = 'professional', userNote = '' } = req.body;
  const validTone: 'professional' | 'direct' | 'warm' =
    tone === 'direct' || tone === 'warm' ? tone : 'professional';
  const authenticatedUser = (req as any).user;
  const userFirstName = authenticatedUser?.name?.split(' ')[0] || '';

  try {
    if (!apiKey) {
      return res.json({
        success: true,
        draft: buildServerFallbackDraft(validTone, email, userFirstName, userNote),
        isFallback: true
      });
    }

    const prompt = buildStylePrompt(validTone, email, userNote, userFirstName || 'User');
    const draftText = await generateWithFallback(prompt, undefined, 22000);

    res.json({
      success: true,
      draft: draftText || buildServerFallbackDraft(validTone, email, userFirstName, userNote),
      isFallback: !draftText
    });
  } catch {
    res.json({
      success: true,
      draft: buildServerFallbackDraft(validTone, email, userFirstName, userNote),
      isFallback: true
    });
  }
});

// API: Independent 3-Style Draft Reply Comparison Generator
app.post('/api/draft-reply/compare', authenticateFirebaseUser, async (req: Request, res: Response) => {
  const { email, userNote = '' } = req.body;
  const authenticatedUser = (req as any).user;
  const userFirstName = authenticatedUser?.name?.split(' ')[0] || '';

  try {
    if (!apiKey) {
      return res.json({
        success: true,
        drafts: {
          professional: buildServerFallbackDraft('professional', email, userFirstName, userNote),
          direct: buildServerFallbackDraft('direct', email, userFirstName, userNote),
          warm: buildServerFallbackDraft('warm', email, userFirstName, userNote)
        },
        isFallback: true
      });
    }

    // Generate all 3 styles completely independently in parallel so they never share one base template
    const [profText, directText, warmText] = await Promise.all([
      generateWithFallback(buildStylePrompt('professional', email, userNote, userFirstName || 'User'), undefined, 22000),
      generateWithFallback(buildStylePrompt('direct', email, userNote, userFirstName || 'User'), undefined, 22000),
      generateWithFallback(buildStylePrompt('warm', email, userNote, userFirstName || 'User'), undefined, 22000)
    ]);

    res.json({
      success: true,
      drafts: {
        professional: profText || buildServerFallbackDraft('professional', email, userFirstName, userNote),
        direct: directText || buildServerFallbackDraft('direct', email, userFirstName, userNote),
        warm: warmText || buildServerFallbackDraft('warm', email, userFirstName, userNote)
      },
      isFallback: !profText || !directText || !warmText
    });
  } catch {
    res.json({
      success: true,
      drafts: {
        professional: buildServerFallbackDraft('professional', email, userFirstName, userNote),
        direct: buildServerFallbackDraft('direct', email, userFirstName, userNote),
        warm: buildServerFallbackDraft('warm', email, userFirstName, userNote)
      },
      isFallback: true
    });
  }
});

// Graceful JSON error handler for oversized or malformed payloads
app.use((err: any, _req: Request, res: Response, next: any) => {
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    return res.status(413).json({
      success: false,
      error: 'Request payload exceeded size limit. Compacting workspace context is recommended.'
    });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: 'Malformed JSON request payload.'
    });
  }
  return next(err);
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DAYFLOW server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
