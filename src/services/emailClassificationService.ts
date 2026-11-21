import { EmailCategory, EmailItem } from '../types/dayflow';

export type InboxFilterTab = 'all_priority' | 'urgent_action_reply' | 'spam_suspect';

export interface HeuristicClassificationResult {
  category: EmailCategory;
  urgency: 'high' | 'medium' | 'low';
  classificationReason: string;
  spamLabel?: 'Possible Spam' | 'Potential Phishing' | 'Suspicious Sender';
  spamConfidence?: 'low' | 'medium' | 'high';
  spamIndicators?: string[];
}

const KNOWN_TRUSTED_DOMAINS = [
  'google.com',
  'gmail.com',
  'github.com',
  'microsoft.com',
  'apple.com',
  'zoom.us',
  'slack.com',
  'notion.so',
  'linkedin.com',
  'amazon.com',
  'stripe.com'
];

const HIGH_TRUST_BRANDS = ['paypal', 'microsoft', 'google', 'apple', 'bank', 'amazon', 'irs', 'fedex', 'dhl', 'sbi', 'hdfc', 'icici', 'chase'];

function extractDomain(emailAddress: string): string {
  const match = (emailAddress || '').toLowerCase().match(/@([a-z0-9.-]+)/);
  return match ? match[1] : '';
}

/**
 * Inspects content, sender address, display-name mismatch, reply-to mismatch,
 * credential/OTP/payment traps, and suspicious attachments for Spam & Scam detection.
 * Conservative and transparent: never deletes or blocks anything; always flags for manual review.
 */
export function detectSpamOrScamSignals(email: {
  subject?: string;
  snippet?: string;
  body?: string;
  sender?: string;
  senderName?: string;
  replyTo?: string;
  attachmentNames?: string[];
  gmailLabels?: string[];
}): {
  isSuspect: boolean;
  spamLabel?: 'Possible Spam' | 'Potential Phishing' | 'Suspicious Sender';
  spamConfidence?: 'low' | 'medium' | 'high';
  indicators: string[];
} {
  const subject = (email.subject || '').toLowerCase();
  const snippet = (email.snippet || '').toLowerCase();
  const body = (email.body || '').toLowerCase();
  const fullText = `${subject} ${snippet} ${body}`.trim();
  const sender = (email.sender || '').toLowerCase();
  const senderName = (email.senderName || '').toLowerCase();
  const domain = extractDomain(sender);
  const replyToDomain = email.replyTo ? extractDomain(email.replyTo) : '';
  const indicators: string[] = [];

  if (email.gmailLabels?.includes('SPAM')) {
    indicators.push('Marked as Spam by Gmail.');
  }

  // 1. Display name brand impersonation (e.g., Sender Name "PayPal Security" from @random-domain.xyz or @gmail.com)
  for (const brand of HIGH_TRUST_BRANDS) {
    if (
      senderName.includes(brand) &&
      domain &&
      !domain.includes(brand) &&
      !domain.endsWith('.edu')
    ) {
      indicators.push(`Display name references "${brand}" but sender domain is "${domain}".`);
      break;
    }
  }

  // 2. Reply-To domain differs significantly from sender domain (excluding well-known mailing list platforms)
  if (
    replyToDomain &&
    domain &&
    replyToDomain !== domain &&
    !replyToDomain.endsWith(`.${domain}`) &&
    !domain.endsWith(`.${replyToDomain}`) &&
    !KNOWN_TRUSTED_DOMAINS.some(d => domain.endsWith(d))
  ) {
    indicators.push(`Reply-To domain (${replyToDomain}) differs from sender domain (${domain}).`);
  }

  // 3. Phishing / Credential / Financial trap language
  const credentialTraps = [
    'verify your password',
    'confirm your otp',
    'share your otp',
    'enter your pin',
    'bank account will be suspended',
    'update your payment method immediately',
    'wire transfer urgently',
    'buy gift cards',
    'claim your prize',
    'you have won $',
    'lottery winner',
    'unclaimed inheritance',
    'crypto airdrop claim',
    'wallet connect',
    'reactivate your account within 24 hours',
    'click here to avoid suspension'
  ];
  for (const phrase of credentialTraps) {
    if (fullText.includes(phrase)) {
      indicators.push(`Contains high-risk phishing or scam phrase ("${phrase}").`);
      break;
    }
  }

  // 4. Suspicious shortened links or deceptive URL combinations with urgency
  const hasShortUrl =
    /\b(bit\.ly|tinyurl\.com|rb\.gy|t\.co|cutt\.ly|is\.gd)\/\S+/i.test(fullText);
  const hasUrgentThreat =
    fullText.includes('account suspended') ||
    fullText.includes('unauthorized transaction') ||
    fullText.includes('verify immediately') ||
    fullText.includes('urgent verification');

  if (hasShortUrl && hasUrgentThreat) {
    indicators.push('Combines urgent account threat with a shortened/obscured URL.');
  }

  // 5. High-risk executable/script attachment extensions
  const riskyExtensions = ['.exe', '.scr', '.bat', '.cmd', '.vbs', '.js', '.jar', '.iso', '.html', '.htm'];
  const attachments = email.attachmentNames || [];
  const riskyFile = attachments.find(name => riskyExtensions.some(ext => name.toLowerCase().endsWith(ext)));
  if (riskyFile) {
    indicators.push(`Includes potentially risky attachment (${riskyFile}).`);
  }

  // 6. Unsolicited mass spam patterns
  const spamPromoPhrases = [
    '100% free guaranteed',
    'act now limited offer',
    'make $5000 per week',
    'work from home earn $',
    'lowest price prescription',
    'viagra',
    'casino bonus'
  ];
  if (spamPromoPhrases.some(p => fullText.includes(p))) {
    indicators.push('Matches unsolicited commercial spam pattern.');
  }

  if (indicators.length === 0) {
    return { isSuspect: false, indicators: [] };
  }

  const hasPhishingSignal = indicators.some(i =>
    i.includes('Display name references') ||
    i.includes('phishing') ||
    i.includes('shortened/obscured URL') ||
    i.includes('risky attachment')
  );

  const spamLabel: 'Possible Spam' | 'Potential Phishing' | 'Suspicious Sender' = hasPhishingSignal
    ? 'Potential Phishing'
    : indicators.some(i => i.includes('Reply-To'))
    ? 'Suspicious Sender'
    : 'Possible Spam';

  const spamConfidence: 'low' | 'medium' | 'high' =
    indicators.length >= 2 || hasPhishingSignal ? 'high' : 'medium';

  return {
    isSuspect: true,
    spamLabel,
    spamConfidence,
    indicators
  };
}

/**
 * 3-Category Inbox Intelligence Classifier:
 * 1. "spam_suspect": Suspected spam, phishing, or suspicious sender (excluded from All Priority)
 * 2. "urgent_action_reply": Urgent deadlines, critical requests, security alerts, OR direct human questions/confirmations awaiting reply
 * 3. "priority": All other legitimate emails (announcements, informational updates, newsletters, receipts, handled threads)
 */
export function classifyEmailHeuristically(email: {
  subject?: string;
  snippet?: string;
  body?: string;
  sender?: string;
  senderName?: string;
  replyTo?: string;
  attachmentNames?: string[];
  gmailLabels?: string[];
  isReplied?: boolean;
  hasUnsubscribeHeader?: boolean;
  isAutoSubmitted?: boolean;
}): HeuristicClassificationResult {
  const subject = (email.subject || '').toLowerCase();
  const body = (email.body || '').toLowerCase();
  const snippet = (email.snippet || '').toLowerCase();
  const content = `${snippet} ${body}`.trim();
  const fullText = `${subject} ${content}`.trim();
  const sender = (email.sender || '').toLowerCase();
  const senderName = (email.senderName || '').toLowerCase();

  // 0. Inspect for Spam & Scam Suspects FIRST
  const spamCheck = detectSpamOrScamSignals(email);
  if (spamCheck.isSuspect) {
    return {
      category: 'spam_suspect',
      urgency: 'low',
      spamLabel: spamCheck.spamLabel,
      spamConfidence: spamCheck.spamConfidence,
      spamIndicators: spamCheck.indicators,
      classificationReason: `${spamCheck.spamLabel} (${spamCheck.spamConfidence || 'medium'} confidence): ${spamCheck.indicators[0]} Verify sender before taking any action.`
    };
  }

  const hasUnsubscribe =
    Boolean(email.hasUnsubscribeHeader) ||
    fullText.includes('unsubscribe') ||
    fullText.includes('manage preferences') ||
    fullText.includes('email preferences') ||
    fullText.includes('view in browser');

  const isAutomated =
    Boolean(email.isAutoSubmitted) ||
    hasUnsubscribe ||
    sender.includes('no-reply') ||
    sender.includes('noreply') ||
    sender.includes('donotreply') ||
    sender.includes('notifications@') ||
    sender.includes('notification@') ||
    sender.includes('newsletter') ||
    sender.includes('news@') ||
    sender.includes('mailer-daemon') ||
    sender.includes('updates@') ||
    sender.includes('marketing@') ||
    sender.includes('digest@') ||
    sender.includes('billing@') ||
    sender.includes('promo@') ||
    sender.includes('receipt') ||
    senderName.includes('automated') ||
    senderName.includes('notification') ||
    senderName.includes('system') ||
    senderName.includes('devops');

  const isCleanAutomatedReport =
    fullText.includes('audit clean') ||
    fullText.includes('tests passed') ||
    fullText.includes('zero high or critical') ||
    fullText.includes('workflow completed');

  // 1. Legitimate Security Alerts
  const hasSecurityAlert =
    fullText.includes('security alert') ||
    fullText.includes('suspicious activity') ||
    fullText.includes('suspicious login') ||
    fullText.includes('unauthorized access') ||
    fullText.includes('password reset requested') ||
    fullText.includes('unrecognized sign-in');

  if (hasSecurityAlert && !isCleanAutomatedReport) {
    return {
      category: 'urgent_action_reply',
      urgency: 'high',
      classificationReason: 'Critical account security alert requiring immediate verification.'
    };
  }

  // 2. Urgent Deadlines, Last-Minute Changes, Critical Requests
  const hasUrgentTimeMarker =
    fullText.includes('today') ||
    fullText.includes('tonight') ||
    fullText.includes('immediately') ||
    fullText.includes('asap') ||
    fullText.includes('cutoff') ||
    fullText.includes('within 24') ||
    fullText.includes('before 5') ||
    fullText.includes('by 5 pm') ||
    fullText.includes('by 11:30') ||
    fullText.includes('tomorrow') ||
    fullText.includes('eod') ||
    fullText.includes('end of day');

  const hasUrgentActionContent =
    ((fullText.includes('deadline') || fullText.includes('submission') || fullText.includes('due')) && hasUrgentTimeMarker) ||
    fullText.includes('batch cutoff today') ||
    fullText.includes('last-minute change') ||
    fullText.includes('rescheduled to today') ||
    fullText.includes('cancelled today') ||
    fullText.includes('urgent:') ||
    fullText.includes('[urgent]') ||
    fullText.includes('immediate action') ||
    fullText.includes('time-sensitive') ||
    fullText.includes('contract renewal before') ||
    fullText.includes('approval needed before') ||
    fullText.includes('payment overdue') ||
    (fullText.includes('sign-off') && hasUrgentTimeMarker);

  if (hasUrgentActionContent && !hasUnsubscribe && !isCleanAutomatedReport) {
    let reason = 'Time-sensitive deadline or urgent action requested.';
    if (fullText.includes('cutoff') || fullText.includes('sign-off')) {
      reason = 'Approaching cutoff or time-sensitive sign-off deadline.';
    } else if (fullText.includes('rescheduled') || fullText.includes('last-minute') || fullText.includes('cancelled')) {
      reason = 'Last-minute schedule or instruction change requiring prompt attention.';
    } else if (fullText.includes('deadline') || fullText.includes('submission') || fullText.includes('due')) {
      reason = 'Submission or registration deadline requires immediate attention.';
    } else if (fullText.includes('approval')) {
      reason = 'Urgent approval requested for a pending decision.';
    }

    return {
      category: 'urgent_action_reply',
      urgency: 'high',
      classificationReason: reason
    };
  }

  // 3. Direct Human Questions / Confirmations / Approvals / Decisions Needing Reply
  if (!email.isReplied && !isAutomated) {
    const isReceiptOrPureNotice =
      fullText.includes('your receipt') ||
      fullText.includes('order confirmation') ||
      fullText.includes('invoice #') ||
      fullText.includes('do not reply to this email');

    const hasQuestionOrReplyExpectation =
      fullText.includes('?') ||
      fullText.includes('can you') ||
      fullText.includes('could you') ||
      fullText.includes('would you') ||
      fullText.includes('let me know') ||
      fullText.includes('please confirm') ||
      fullText.includes('please reply') ||
      fullText.includes('please respond') ||
      fullText.includes('please let us know') ||
      fullText.includes('please send') ||
      fullText.includes('please share') ||
      fullText.includes('please review and') ||
      fullText.includes('review requested') ||
      fullText.includes('feedback requested') ||
      fullText.includes('are you available') ||
      fullText.includes('awaiting your response') ||
      fullText.includes('waiting for your') ||
      fullText.includes('what do you think') ||
      fullText.includes('your thoughts on') ||
      fullText.includes('kindly approve');

    if (hasQuestionOrReplyExpectation && !isReceiptOrPureNotice) {
      let reason = 'Direct question or confirmation request awaiting your reply.';
      if (fullText.includes('confirm') || fullText.includes('approval') || fullText.includes('approve')) {
        reason = 'Direct confirmation or approval feedback requested on this thread.';
      } else if (fullText.includes('available') || fullText.includes('sync') || fullText.includes('meet')) {
        reason = 'Meeting availability or schedule confirmation requested.';
      } else if (fullText.includes('review') || fullText.includes('thoughts') || fullText.includes('feedback')) {
        reason = 'Review feedback or comments requested from you.';
      }

      return {
        category: 'urgent_action_reply',
        urgency: 'medium',
        classificationReason: reason
      };
    }
  }

  // 4. Legitimate Priority / Informational Email (included in All Priority, excluded from Urgent Action / Needs Reply & Spam)
  let priorityReason = 'Legitimate informational email included in All Priority.';
  if (email.isReplied) {
    priorityReason = 'Conversation already replied to and handled.';
  } else if (isAutomated) {
    if (sender.includes('github') || fullText.includes('build') || fullText.includes('deploy')) {
      priorityReason = 'Legitimate automated CI/CD or developer notification.';
    } else if (fullText.includes('newsletter') || fullText.includes('digest') || hasUnsubscribe) {
      priorityReason = 'Legitimate newsletter or periodic digest.';
    } else if (fullText.includes('order') || fullText.includes('receipt') || fullText.includes('invoice')) {
      priorityReason = 'Legitimate confirmation or electronic receipt.';
    } else if (fullText.includes('shared a') || fullText.includes('invited you to edit') || fullText.includes('google docs') || fullText.includes('google drive')) {
      priorityReason = 'Document sharing or collaboration notification.';
    } else {
      priorityReason = 'Automated service update; no direct reply required.';
    }
  } else if (fullText.includes('announcement') || fullText.includes('notice') || fullText.includes('circular') || fullText.includes('update')) {
    priorityReason = 'Legitimate academic, organizational, or project update.';
  }

  return {
    category: 'priority',
    urgency: 'low',
    classificationReason: priorityReason
  };
}

/**
 * Deduplicates emails strictly by ID and threadId (preserving unique IDs when threadId absent).
 */
export function deduplicateEmailList(emails: EmailItem[]): EmailItem[] {
  const seenIds = new Set<string>();
  const seenThreads = new Map<string, number>();
  const result: EmailItem[] = [];

  for (const email of emails) {
    if (!email || !email.id || seenIds.has(email.id)) continue;
    seenIds.add(email.id);

    if (email.threadId) {
      const existingIdx = seenThreads.get(email.threadId);
      if (existingIdx !== undefined) {
        const existing = result[existingIdx];
        const existingTs = existing.receivedTimestamp || 0;
        const currTs = email.receivedTimestamp || 0;
        const count = (existing.threadMessageCount || 1) + 1;
        if (currTs > existingTs) {
          result[existingIdx] = { ...email, threadMessageCount: count };
        } else {
          result[existingIdx] = { ...existing, threadMessageCount: count };
        }
        continue;
      }
      seenThreads.set(email.threadId, result.length);
    }

    result.push({ ...email, threadMessageCount: email.threadMessageCount || 1 });
  }

  return result;
}

/**
 * Non-destructive refresh merge:
 * Ensures refreshing the SAME scope (e.g., same selected local date or All Recent)
 * NEVER loses previously retrieved legitimate emails due to partial pagination or transient errors.
 * When switching to a different date/scope cleanly, uses the newly fetched dataset.
 */
export function mergeRefreshedEmails(params: {
  existingEmails: EmailItem[];
  incomingEmails: EmailItem[];
  sameScope: boolean;
  targetDateKey?: string;
  allRecent?: boolean;
}): EmailItem[] {
  const { existingEmails, incomingEmails, sameScope, targetDateKey, allRecent } = params;

  if (!sameScope) {
    return deduplicateEmailList(incomingEmails).sort(
      (a, b) => (b.receivedTimestamp || 0) - (a.receivedTimestamp || 0)
    );
  }

  const byId = new Map<string, EmailItem>();

  // Preserve valid previously loaded items from the same scope first
  for (const item of existingEmails) {
    if (!item || !item.id) continue;
    if (!allRecent && targetDateKey && item.localDateKey && item.localDateKey !== targetDateKey) {
      continue;
    }
    byId.set(item.id, item);
  }

  // Merge newly retrieved items on top (updating classification/read/replied status while adding new ones)
  for (const item of incomingEmails) {
    if (!item || !item.id) continue;
    const prev = byId.get(item.id);
    byId.set(item.id, prev ? { ...prev, ...item, isReplied: prev.isReplied || item.isReplied } : item);
  }

  return deduplicateEmailList(Array.from(byId.values())).sort(
    (a, b) => (b.receivedTimestamp || 0) - (a.receivedTimestamp || 0)
  );
}

/**
 * Authoritative 3-category dataset & counts calculation shared by UI & tests:
 * - all_priority: ALL legitimate emails (category !== 'spam_suspect')
 * - urgent_action_reply: strict subset of All Priority (category === 'urgent_action_reply')
 * - spam_suspect: suspected spam/scam emails only (category === 'spam_suspect')
 */
export function computeInboxViewDataset(emails: EmailItem[], activeTab: InboxFilterTab) {
  const uniqueEmails = deduplicateEmailList(emails);

  const allPriorityList = uniqueEmails.filter(e => e.category !== 'spam_suspect');
  const urgentActionReplyList = allPriorityList.filter(e => e.category === 'urgent_action_reply');
  const spamSuspectList = uniqueEmails.filter(e => e.category === 'spam_suspect');

  const counts = {
    all_priority: allPriorityList.length,
    urgent_action_reply: urgentActionReplyList.length,
    spam_suspect: spamSuspectList.length
  };

  const categoryList =
    activeTab === 'all_priority'
      ? allPriorityList
      : activeTab === 'urgent_action_reply'
      ? urgentActionReplyList
      : spamSuspectList;

  return {
    uniqueEmails,
    counts,
    categoryList,
    displayedCount: counts[activeTab],
    actualListCount: categoryList.length
  };
}

/**
 * Classify ALL emails in the dataset using Gemini API (chunked in batches of 20),
 * with content-aware heuristic & spam/scam baseline and fallback.
 */
export async function classifyEmailsWithGemini(
  emails: EmailItem[],
  token?: string
): Promise<EmailItem[]> {
  if (!emails || emails.length === 0) return [];

  const uniqueEmails = deduplicateEmailList(emails);

  // Pre-classify heuristically so every email has a solid baseline
  const baseline = uniqueEmails.map(email => {
    const heur = classifyEmailHeuristically({
      subject: email.subject,
      snippet: email.snippet,
      body: email.body,
      sender: email.sender,
      senderName: email.senderName,
      attachmentNames: email.attachmentNames,
      gmailLabels: email.labels,
      isReplied: email.isReplied
    });
    return {
      ...email,
      category: heur.category,
      urgency: heur.urgency,
      spamLabel: heur.spamLabel,
      spamConfidence: heur.spamConfidence,
      spamIndicators: heur.spamIndicators,
      classificationReason: email.classificationReason || heur.classificationReason
    };
  });

  if (!token) {
    return baseline;
  }

  const batchSize = 20;
  const classMap = new Map<
    string,
    {
      category: EmailCategory;
      urgency: 'high' | 'medium' | 'low';
      classificationReason: string;
      spamLabel?: 'Possible Spam' | 'Potential Phishing' | 'Suspicious Sender';
      spamConfidence?: 'low' | 'medium' | 'high';
      spamIndicators?: string[];
    }
  >();

  for (let i = 0; i < baseline.length; i += batchSize) {
    const chunk = baseline.slice(i, i + batchSize);
    try {
      const payload = chunk.map(e => ({
        id: e.id,
        sender: e.sender,
        senderName: e.senderName,
        subject: e.subject,
        snippet: e.snippet,
        body: (e.body || e.snippet || '').slice(0, 700),
        receivedAt: e.receivedAt,
        attachmentNames: e.attachmentNames || (e.attachmentName ? [e.attachmentName] : []),
        isReplied: e.isReplied
      }));

      const res = await fetch('/api/emails/classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ emails: payload })
      });

      if (!res.ok) continue;

      const data = await res.json();
      if (data.success && Array.isArray(data.classifications)) {
        for (const item of data.classifications) {
          if (
            item.id &&
            (item.category === 'priority' ||
              item.category === 'urgent_action_reply' ||
              item.category === 'spam_suspect')
          ) {
            classMap.set(item.id, {
              category: item.category,
              urgency:
                item.urgency ||
                (item.category === 'urgent_action_reply' ? 'high' : 'low'),
              classificationReason:
                item.classificationReason || 'Classified by Gemini AI intelligence.',
              spamLabel: item.category === 'spam_suspect' ? (item.spamLabel || 'Possible Spam') : undefined,
              spamConfidence: item.category === 'spam_suspect' ? (item.spamConfidence || 'medium') : undefined,
              spamIndicators: Array.isArray(item.spamIndicators) ? item.spamIndicators : undefined
            });
          }
        }
      }
    } catch (err) {
      console.warn('AI classification batch notice; keeping baseline:', err);
    }
  }

  return baseline.map(email => {
    const aiClass = classMap.get(email.id);
    if (aiClass) {
      // If strong deterministic phishing indicators exist, preserve spam_suspect safety classification
      if (email.category === 'spam_suspect' && email.spamConfidence === 'high' && aiClass.category !== 'spam_suspect') {
        return email;
      }
      return {
        ...email,
        category: aiClass.category,
        urgency: aiClass.urgency,
        classificationReason: aiClass.classificationReason,
        spamLabel: aiClass.spamLabel,
        spamConfidence: aiClass.spamConfidence,
        spamIndicators: aiClass.spamIndicators?.length ? aiClass.spamIndicators : email.spamIndicators
      };
    }
    return email;
  });
}
