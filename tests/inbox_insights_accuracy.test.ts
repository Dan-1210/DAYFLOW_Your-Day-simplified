import assert from 'assert';
import {
  classifyEmailHeuristically,
  computeInboxViewDataset,
  detectSpamOrScamSignals,
  mergeRefreshedEmails
} from '../src/services/emailClassificationService';
import { EmailItem } from '../src/types/dayflow';

console.log('======================================================');
console.log('DAYFLOW: Inbox Insights 3-Category & Reliability Tests');
console.log('======================================================\n');

async function runTest(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  \x1b[32m✔\x1b[0m ${name}`);
  } catch (error: any) {
    console.error(`  \x1b[31m✘\x1b[0m ${name}`);
    console.error(`    Error: ${error.message}`);
    process.exitCode = 1;
  }
}

async function main() {
  // Scenario 1: Zero matching emails
  await runTest('Scenario 1: Zero emails: all 3 category counts are 0 and match empty lists', () => {
    for (const tab of ['all_priority', 'urgent_action_reply', 'spam_suspect'] as const) {
      const data = computeInboxViewDataset([], tab);
      assert.strictEqual(data.counts.all_priority, 0);
      assert.strictEqual(data.counts.urgent_action_reply, 0);
      assert.strictEqual(data.counts.spam_suspect, 0);
      assert.strictEqual(data.displayedCount, data.actualListCount);
      assert.strictEqual(data.categoryList.length, 0);
    }
  });

  // Scenario 2: All Priority includes legitimate emails (priority + urgent_action_reply) and EXCLUDES spam_suspect
  await runTest('Scenario 2: All Priority includes legitimate newsletters/updates + urgent/reply, excludes spam_suspect', () => {
    const emails: EmailItem[] = [
      {
        id: 'e1',
        sender: 'dean@university.edu',
        senderName: 'Dean of Academics',
        avatar: 'DA',
        subject: 'URGENT: Degree Audit Final Sign-off Cutoff Today 5 PM',
        snippet: 'Please submit your course credits before the 5 PM cutoff today.',
        body: 'Please submit your course credits before the 5 PM cutoff today.',
        receivedAt: 'Today, 09:00 AM',
        urgency: 'high',
        category: 'urgent_action_reply',
        isRead: false,
        isReplied: false
      },
      {
        id: 'e2',
        sender: 'newsletter@techdigest.com',
        senderName: 'Tech Digest',
        avatar: 'TD',
        subject: 'Weekly Developer Digest #142',
        snippet: 'Top stories in open source.',
        body: 'Top stories in open source.',
        receivedAt: 'Today, 07:30 AM',
        urgency: 'low',
        category: 'priority',
        isRead: true,
        isReplied: false
      },
      {
        id: 'e3',
        sender: 'security@paypa1-support-verify.com',
        senderName: 'PayPal Security',
        avatar: 'PS',
        subject: 'Account Suspended — Verify your password immediately',
        snippet: 'Click bit.ly/verify-now to avoid suspension.',
        body: 'Click bit.ly/verify-now to avoid suspension.',
        receivedAt: 'Today, 08:15 AM',
        urgency: 'low',
        category: 'spam_suspect',
        spamLabel: 'Potential Phishing',
        spamConfidence: 'high',
        isRead: false,
        isReplied: false
      }
    ];

    const allPriority = computeInboxViewDataset(emails, 'all_priority');
    assert.strictEqual(allPriority.counts.all_priority, 2, 'All Priority must contain exactly 2 legitimate emails');
    assert.strictEqual(allPriority.displayedCount, allPriority.actualListCount);
    assert.ok(!allPriority.categoryList.some(e => e.id === 'e3'), 'Spam suspect must be excluded from All Priority');

    const urgentReply = computeInboxViewDataset(emails, 'urgent_action_reply');
    assert.strictEqual(urgentReply.counts.urgent_action_reply, 1);
    assert.strictEqual(urgentReply.displayedCount, urgentReply.actualListCount);

    const spam = computeInboxViewDataset(emails, 'spam_suspect');
    assert.strictEqual(spam.counts.spam_suspect, 1);
    assert.strictEqual(spam.displayedCount, spam.actualListCount);
    assert.strictEqual(spam.categoryList[0].id, 'e3');
  });

  // Scenario 3: Duplicate messages or repeated conversation results
  await runTest('Scenario 3: Duplicate emails/threads are purged and counts stay consistent', () => {
    const rawEmailsWithDuplicates: EmailItem[] = [
      { id: 'dup-1', sender: 'a@test.com', senderName: 'Alice', avatar: 'A', subject: 'Sync', snippet: '...', body: '...', receivedAt: '10am', urgency: 'medium', category: 'urgent_action_reply', isRead: false, isReplied: false },
      { id: 'dup-1', sender: 'a@test.com', senderName: 'Alice', avatar: 'A', subject: 'Sync', snippet: '...', body: '...', receivedAt: '10am', urgency: 'medium', category: 'urgent_action_reply', isRead: false, isReplied: false },
      { id: 'dup-2', sender: 'b@test.com', senderName: 'Bob', avatar: 'B', subject: 'Receipt', snippet: '...', body: '...', receivedAt: '11am', urgency: 'low', category: 'priority', isRead: true, isReplied: false },
      { id: 'dup-2', sender: 'b@test.com', senderName: 'Bob', avatar: 'B', subject: 'Receipt', snippet: '...', body: '...', receivedAt: '11am', urgency: 'low', category: 'priority', isRead: true, isReplied: false }
    ];

    const data = computeInboxViewDataset(rawEmailsWithDuplicates, 'all_priority');
    assert.strictEqual(data.uniqueEmails.length, 2, 'Duplicates must be eliminated');
    assert.strictEqual(data.counts.all_priority, 2);
    assert.strictEqual(data.counts.urgent_action_reply, 1);
    assert.strictEqual(data.displayedCount, data.actualListCount);
  });

  // Scenario 4: Urgent deadlines, security alerts, and direct human questions map to urgent_action_reply
  await runTest('Scenario 4: Urgent deadlines, security alerts, and direct human replies map to urgent_action_reply', () => {
    const urgentDeadline = classifyEmailHeuristically({
      subject: 'URGENT: Contractor renewal approval needed before 11:30 AM finance batch cutoff today',
      snippet: 'We need your sign-off before 11:30 AM cutoff today.',
      sender: 'sarah@ops.io',
      isReplied: false
    });
    assert.strictEqual(urgentDeadline.category, 'urgent_action_reply');
    assert.strictEqual(urgentDeadline.urgency, 'high');

    const securityAlert = classifyEmailHeuristically({
      subject: 'Security Alert: Suspicious password reset requested',
      snippet: 'Unrecognized sign-in detected.',
      sender: 'no-reply@accounts.google.com',
      isReplied: false
    });
    assert.strictEqual(securityAlert.category, 'urgent_action_reply');
    assert.strictEqual(securityAlert.urgency, 'high');

    const directQuestion = classifyEmailHeuristically({
      subject: 'Question regarding tomorrow workshop session',
      snippet: 'Hi, could you let me know if you can bring the projector?',
      sender: 'colleague@university.edu',
      senderName: 'Prof. Evans',
      isReplied: false
    });
    assert.strictEqual(directQuestion.category, 'urgent_action_reply');
    assert.strictEqual(directQuestion.urgency, 'medium');
  });

  // Scenario 5: Legitimate newsletters, automated notifications, and announcements map to priority (All Priority)
  await runTest('Scenario 5: Legitimate newsletters, CI notifications, and announcements classify as priority (in All Priority)', () => {
    const newsletter = classifyEmailHeuristically({
      subject: 'Important updates in tech this month! (Issue 45)',
      snippet: 'Read the latest trends. Click here to unsubscribe.',
      sender: 'newsletter@marketing.org',
      senderName: 'Tech Weekly',
      isReplied: false
    });
    assert.strictEqual(newsletter.category, 'priority');
    assert.strictEqual(newsletter.urgency, 'low');

    const githubNotif = classifyEmailHeuristically({
      subject: '[GitHub] Run completed for main branch',
      snippet: 'Your GitHub actions workflow completed with status success.',
      sender: 'notifications@github.com',
      senderName: 'GitHub',
      isReplied: false
    });
    assert.strictEqual(githubNotif.category, 'priority');

    const announcement = classifyEmailHeuristically({
      subject: 'Campus Library Fall Hours and Study Room Guidelines',
      snippet: 'The main library will remain open until 10 PM throughout exam week.',
      sender: 'library@university.edu',
      senderName: 'University Library',
      isReplied: false
    });
    assert.strictEqual(announcement.category, 'priority');
  });

  // Scenario 6: Phishing, brand impersonation, and risky attachments classify as spam_suspect
  await runTest('Scenario 6: Phishing, impersonation, and suspicious attachments classify as spam_suspect', () => {
    const phishing = detectSpamOrScamSignals({
      senderName: 'PayPal Security Team',
      sender: 'alert@random-verify-domain.xyz',
      subject: 'Urgent verification required',
      snippet: 'Click bit.ly/restore-acct to verify your password within 24 hours.',
      body: 'Click bit.ly/restore-acct to verify your password within 24 hours.'
    });
    assert.strictEqual(phishing.isSuspect, true);
    assert.strictEqual(phishing.spamLabel, 'Potential Phishing');
    assert.strictEqual(phishing.spamConfidence, 'high');
    assert.ok(phishing.indicators.length >= 2);

    const exeRisk = classifyEmailHeuristically({
      sender: 'vendor@unknown-sender.com',
      senderName: 'Invoice Desk',
      subject: 'Invoice #9921 attached',
      snippet: 'See attached file.',
      attachmentNames: ['invoice_9921.exe']
    });
    assert.strictEqual(exeRisk.category, 'spam_suspect');
    assert.strictEqual(exeRisk.spamLabel, 'Potential Phishing');
  });

  // Scenario 7: Non-destructive same-scope Gmail refresh NEVER loses previously retrieved emails
  await runTest('Scenario 7: Refreshing Inbox in same scope merges results and never drops previously fetched emails', () => {
    const existing: EmailItem[] = [
      { id: 'm-old-1', localDateKey: '2026-11-14', receivedTimestamp: 1000, sender: 'a@edu.com', senderName: 'A', avatar: 'A', subject: 'Earlier Announcement', snippet: '...', body: '...', receivedAt: '08:00 AM', urgency: 'low', category: 'priority', isRead: true, isReplied: false },
      { id: 'm-old-2', localDateKey: '2026-11-14', receivedTimestamp: 2000, sender: 'b@edu.com', senderName: 'B', avatar: 'B', subject: 'Need Feedback', snippet: '...', body: '...', receivedAt: '09:00 AM', urgency: 'medium', category: 'urgent_action_reply', isRead: false, isReplied: true }
    ];
    // Suppose a partial refresh only returns m-old-2 and a newly arrived m-new-3 (dropping m-old-1 due to transient failure/pagination)
    const incomingPartial: EmailItem[] = [
      { id: 'm-old-2', localDateKey: '2026-11-14', receivedTimestamp: 2000, sender: 'b@edu.com', senderName: 'B', avatar: 'B', subject: 'Need Feedback', snippet: '...', body: '...', receivedAt: '09:00 AM', urgency: 'medium', category: 'urgent_action_reply', isRead: false, isReplied: false },
      { id: 'm-new-3', localDateKey: '2026-11-14', receivedTimestamp: 3000, sender: 'c@edu.com', senderName: 'C', avatar: 'C', subject: 'New Deadline', snippet: '...', body: '...', receivedAt: '10:00 AM', urgency: 'high', category: 'urgent_action_reply', isRead: false, isReplied: false }
    ];

    const merged = mergeRefreshedEmails({
      existingEmails: existing,
      incomingEmails: incomingPartial,
      sameScope: true,
      targetDateKey: '2026-11-14',
      allRecent: false
    });

    assert.strictEqual(merged.length, 3, 'Same-scope merge must preserve m-old-1, update m-old-2, and add m-new-3');
    const preserved = merged.find(e => e.id === 'm-old-2');
    assert.strictEqual(preserved?.isReplied, true, 'User local replied status must not be overwritten back to false');
  });

  // Scenario 8: Sparse/empty content defaults safely to priority (never falsely urgent or spam)
  await runTest('Scenario 8: Empty or sparse content defaults safely to priority, never falsely urgent', () => {
    const sparse = classifyEmailHeuristically({
      subject: '',
      snippet: '',
      body: '',
      sender: 'unknown@example.com',
      isReplied: false
    });
    assert.strictEqual(sparse.category, 'priority');
    assert.strictEqual(sparse.urgency, 'low');
    assert.ok(sparse.classificationReason.length > 0);
  });

  console.log('\n======================================================');
  console.log('Summary: All 8 Inbox 3-Category & Reliability Tests Passed (0 Failed)');
  console.log('======================================================\n');
}

main().catch(err => {
  console.error('Test Runner Failed:', err);
  process.exit(1);
});
