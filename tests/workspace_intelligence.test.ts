/**
 * DAYFLOW Complete Intelligence & Google Workspace Upgrade Automated Tests
 *
 * Verifies:
 * 1. Local timezone & date-boundary helpers (Today, Yesterday, Tomorrow, rollover, ISO timestamp building)
 * 2. Temporal status transitions (All-Day, Ongoing Now, Upcoming, Completed)
 * 3. Deterministic conflict detection before saving new events
 * 4. Condition-aware free time slot discovery ("after 2 PM", "evening", buffer preservation, past-slot exclusion)
 * 5. Personal vs Shared meeting classification & unverified attendee warning on rescheduling
 * 6. Deterministic event swap evaluation (feasible swaps vs overlap rejection)
 * 7. Email thread consolidation & 3-category heuristics (priority, urgent_action_reply, spam_suspect)
 * 8. Drive MIME type identification & ownership attribution
 * 9. Google Meet calendar request construction (conferenceDataVersion=1, hangoutsMeet, safe sendUpdates=none default)
 * 10. Verified Holiday region inference & style-distinct draft reply fallbacks
 */

import assert from 'node:assert';
import {
  getLocalDateKey,
  shiftDateKey,
  getLocalDayBounds,
  getEventTemporalStatus,
  resolveDateFromText,
  computeDurationInfo,
  buildLocalIsoDateTime
} from '../src/services/dateContextService';
import {
  detectOverlapsForProposedTime,
  findAvailableTimeSlots,
  parseSchedulingConditions,
  buildRescheduleProposal,
  evaluateEventSwap,
  isSharedCalendarEvent
} from '../src/services/schedulingEngine';
import {
  classifyEmailHeuristically,
  deduplicateEmailList
} from '../src/services/emailClassificationService';
import {
  identifyDriveFileType,
  buildGoogleCalendarCreateRequest
} from '../src/services/workspaceApiService';
import { buildStyleDistinctFallbackDraft } from '../src/services/geminiService';
import { inferDefaultHolidayPreference } from '../src/services/holidayService';
import {
  cleanEmailDisplayText,
  cleanEmailSnippet,
  decodeHtmlEntities,
  formatHtmlEmailToReadableText
} from '../src/utils/emailTextFormatter';
import { CalendarEvent, EmailItem } from '../src/types/dayflow';

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  \x1b[32m✔\x1b[0m ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  \x1b[31m✘\x1b[0m ${name}`);
    console.error(`    Error: ${err?.message || err}`);
    failed++;
  }
}

function makeEvent(overrides: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: overrides.id || 'evt-1',
    title: overrides.title || 'Sample Event',
    dateKey: overrides.dateKey || '2026-11-14',
    startTime: overrides.startTime || '10:00',
    endTime: overrides.endTime || '11:00',
    attendees: overrides.attendees || [],
    priority: overrides.priority || 'medium',
    category: overrides.category || 'deep_work',
    status: overrides.status || 'confirmed',
    ...overrides
  };
}

async function main() {
  console.log('\n======================================================');
  console.log(' DAYFLOW: Workspace Intelligence & Scheduling Tests');
  console.log('======================================================\n');

  await runTest('Date Context: shiftDateKey & getLocalDayBounds stay strictly aligned to local day', () => {
    const today = '2026-11-14';
    assert.strictEqual(shiftDateKey(today, -1), '2026-11-13');
    assert.strictEqual(shiftDateKey(today, 1), '2026-11-15');

    const bounds = getLocalDayBounds(today);
    assert.strictEqual(bounds.dateKey, '2026-11-14');
    assert.strictEqual(bounds.start.getHours(), 0);
    assert.strictEqual(bounds.start.getMinutes(), 0);
    assert.strictEqual(bounds.end.getHours(), 23);
    assert.strictEqual(bounds.end.getMinutes(), 59);
    assert.ok(bounds.epochEndSec > bounds.epochStartSec);
    assert.ok(buildLocalIsoDateTime(today, '14:30').includes('2026-11-14T14:30:00'));
  });

  await runTest('Date Context: resolveDateFromText maps tomorrow, yesterday, and explicit ISO dates', () => {
    const ref = new Date(2026, 10, 14, 10, 0, 0);
    assert.strictEqual(getLocalDateKey(ref), '2026-11-14');
    assert.strictEqual(resolveDateFromText('What meetings do I have tomorrow?', ref), '2026-11-15');
    assert.strictEqual(resolveDateFromText('Emails from yesterday', ref), '2026-11-13');
    assert.strictEqual(resolveDateFromText('Check 2026-11-20', ref), '2026-11-20');
  });

  await runTest('Temporal Status: distinguishes All-Day, Completed, Ongoing Now, and Upcoming accurately', () => {
    const now = new Date(2026, 10, 14, 14, 30, 0);
    assert.strictEqual(getEventTemporalStatus('2026-11-14', 'All Day', 'All Day', true, now), 'all_day');
    assert.strictEqual(getEventTemporalStatus('2026-11-14', '09:00', '10:00', false, now), 'completed');
    assert.strictEqual(getEventTemporalStatus('2026-11-14', '14:00', '15:00', false, now), 'ongoing');
    assert.strictEqual(getEventTemporalStatus('2026-11-14', '16:00', '17:00', false, now), 'upcoming');
    assert.strictEqual(getEventTemporalStatus('2026-11-13', '16:00', '17:00', false, now), 'completed');
    assert.strictEqual(getEventTemporalStatus('2026-11-15', '09:00', '10:00', false, now), 'upcoming');
    assert.strictEqual(computeDurationInfo('14:00', '15:30').durationLabel, '1 hr 30 min');
  });

  await runTest('Overlap Detection: identifies conflicting events before creating a new event', () => {
    const events = [
      makeEvent({ id: 'e1', title: 'AI Lab', dateKey: '2026-11-15', startTime: '14:00', endTime: '15:30' }),
      makeEvent({ id: 'e2', title: 'All Day Holiday', dateKey: '2026-11-15', startTime: 'All Day', endTime: 'All Day', isAllDay: true })
    ];

    const conflicts = detectOverlapsForProposedTime(events, '2026-11-15', '15:00', '16:00');
    assert.strictEqual(conflicts.length, 1);
    assert.strictEqual(conflicts[0].title, 'AI Lab');

    const clear = detectOverlapsForProposedTime(events, '2026-11-15', '16:00', '17:00');
    assert.strictEqual(clear.length, 0);
  });

  await runTest('Free Slot Finder: honors constraints ("after 2 PM", buffers) and excludes past slots', () => {
    const refNow = new Date(2026, 10, 14, 11, 0, 0);
    const events = [
      makeEvent({ id: 'e1', title: 'Morning Lecture', dateKey: '2026-11-14', startTime: '09:00', endTime: '12:00' }),
      makeEvent({ id: 'e2', title: 'Project Sync', dateKey: '2026-11-14', startTime: '14:00', endTime: '15:00' }),
      makeEvent({ id: 'e3', title: 'Tutoring', dateKey: '2026-11-14', startTime: '17:00', endTime: '18:00' })
    ];

    const cond = parseSchedulingConditions('Find a 1 hour slot after 2 PM for studying');
    assert.strictEqual(cond.afterTime, '14:00');
    assert.strictEqual(cond.durationMinutes, 60);

    const slots = findAvailableTimeSlots(events, {
      dateKey: '2026-11-14',
      durationMinutes: cond.durationMinutes,
      afterTime: cond.afterTime,
      now: refNow
    });

    assert.ok(slots.length >= 2, 'Expected multiple open afternoon/evening slots');
    assert.strictEqual(slots[0].startTime >= '15:10', true);
    assert.strictEqual(slots[0].endTime <= '16:50', true);
    assert.ok(slots.some(s => s.startTime >= '18:10'));
  });

  await runTest('Shared vs Personal Meetings: warns honestly when attendee FreeBusy is unverified', () => {
    const personalEvt = makeEvent({
      id: 'p1',
      title: 'Deep Study Session',
      dateKey: '2026-11-15',
      startTime: '10:00',
      endTime: '11:00',
      attendees: [{ name: 'You', email: 'student@college.edu', self: true }]
    });
    assert.strictEqual(isSharedCalendarEvent(personalEvt).isShared, false);

    const sharedEvt = makeEvent({
      id: 's1',
      title: 'Capstone Team Sync',
      dateKey: '2026-11-15',
      startTime: '13:00',
      endTime: '14:00',
      attendees: [
        { name: 'You', email: 'student@college.edu', self: true },
        { name: 'Teammate', email: 'teammate@college.edu' }
      ]
    });
    assert.strictEqual(isSharedCalendarEvent(sharedEvt).isShared, true);

    const proposal = buildRescheduleProposal({
      event: sharedEvt,
      targetDateKey: '2026-11-15',
      proposedStartTime: '16:00',
      proposedEndTime: '17:00',
      eventsOnTargetDate: [personalEvt, sharedEvt],
      reason: 'User asked to move to 4 PM',
      attendeeAvailabilityVerified: false
    });

    assert.strictEqual(proposal.isSharedMeeting, true);
    assert.strictEqual(proposal.attendeeAvailabilityVerified, false);
    assert.ok(proposal.availabilityNote.toLowerCase().includes('not been confirmed'));
  });

  await runTest('Event Swap Evaluator: approves conflict-free swaps and rejects overlapping swaps', () => {
    const evtA = makeEvent({ id: 'a', title: 'Project Work', dateKey: '2026-11-15', startTime: '09:00', endTime: '10:00' });
    const evtB = makeEvent({ id: 'b', title: 'Study Block', dateKey: '2026-11-15', startTime: '14:00', endTime: '15:00' });
    const evtC = makeEvent({ id: 'c', title: 'Long Workshop', dateKey: '2026-11-15', startTime: '11:00', endTime: '13:30' });
    const evtBlocker = makeEvent({ id: 'd', title: 'Exam', dateKey: '2026-11-15', startTime: '10:00', endTime: '11:30' });

    const goodSwap = evaluateEventSwap(evtA, evtB, [evtA, evtB]);
    assert.strictEqual(goodSwap.feasible, true);
    assert.strictEqual(goodSwap.proposal?.actionType, 'swap');
    assert.strictEqual(goodSwap.proposal?.proposedStartTime, '14:00');
    assert.strictEqual(goodSwap.proposal?.swapTargetProposedStart, '09:00');

    const badSwap = evaluateEventSwap(evtA, evtC, [evtA, evtC, evtBlocker]);
    assert.strictEqual(badSwap.feasible, false);
    assert.ok(badSwap.explanation.toLowerCase().includes('overlap'));
  });

  await runTest('Inbox Deduplication & 3-Category Classification: consolidates threads & respects headers', () => {
    const newsletter = classifyEmailHeuristically({
      subject: 'Important Campus Newsletter',
      snippet: 'Weekly roundup of campus clubs',
      sender: 'news@university.edu',
      isReplied: false,
      hasUnsubscribeHeader: true,
      isAutoSubmitted: true
    });
    assert.strictEqual(newsletter.category, 'priority');
    assert.strictEqual(newsletter.urgency, 'low');

    const threadMsg1: EmailItem = {
      id: 'm1',
      threadId: 'thr-100',
      localDateKey: '2026-11-14',
      receivedTimestamp: 1000,
      sender: 'prof@college.edu',
      senderName: 'Prof',
      avatar: 'P',
      subject: 'Lab Submission',
      snippet: 'Initial note',
      body: 'Initial note',
      receivedAt: '09:00 AM',
      urgency: 'medium',
      category: 'urgent_action_reply',
      isRead: false,
      isReplied: false
    };
    const threadMsg2: EmailItem = {
      ...threadMsg1,
      id: 'm2',
      receivedTimestamp: 2000,
      snippet: 'Updated urgent deadline: submit by 5 PM today',
      category: 'urgent_action_reply',
      urgency: 'high'
    };

    const consolidated = deduplicateEmailList([threadMsg1, threadMsg2]);
    assert.strictEqual(consolidated.length, 1);
    assert.strictEqual(consolidated[0].id, 'm2');
    assert.strictEqual(consolidated[0].threadMessageCount, 2);
  });

  await runTest('Drive File Classification: accurately detects Sheets, Docs, Slides, PDFs, and CSVs', () => {
    assert.strictEqual(identifyDriveFileType('application/vnd.google-apps.spreadsheet', 'Grades').fileType, 'sheet');
    assert.strictEqual(identifyDriveFileType('application/vnd.google-apps.document', 'Report').fileType, 'doc');
    assert.strictEqual(identifyDriveFileType('application/vnd.google-apps.presentation', 'Deck').fileType, 'slide');
    assert.strictEqual(identifyDriveFileType('application/pdf', 'Syllabus.pdf').fileType, 'pdf');
    assert.strictEqual(identifyDriveFileType('text/csv', 'dataset.csv').fileType, 'sheet');
  });

  await runTest('Google Meet Request Builder: sets conferenceDataVersion=1, hangoutsMeet, and safe sendUpdates=none default', () => {
    const req = buildGoogleCalendarCreateRequest({
      calendarId: 'primary',
      title: 'Advisor Project Check-in',
      dateKey: '2026-11-15',
      startTime: '15:00',
      endTime: '15:30',
      timeZone: 'Asia/Kolkata',
      includeMeet: true,
      attendees: ['advisor@college.edu', 'invalid-email']
    });

    assert.ok(req.url.includes('conferenceDataVersion=1'), 'Must request conferenceDataVersion=1 for Meet link creation');
    assert.ok(req.url.includes('sendUpdates=none'), 'Must default sendUpdates=none so invites are not auto-sent');
    assert.strictEqual(req.validAttendees.length, 1);
    assert.strictEqual(req.validAttendees[0], 'advisor@college.edu');
    assert.strictEqual(req.body.conferenceData?.createRequest?.conferenceSolutionKey?.type, 'hangoutsMeet');
    assert.strictEqual(req.body.location, 'Google Meet');
  });

  await runTest('Draft Reply Distinctness & Holiday Preference Inference: generates distinct styles & accurate defaults', () => {
    const email = {
      senderName: 'Prof. Davis',
      subject: 'Capstone Review Slot',
      snippet: 'Are you free at 3 PM?',
      body: 'Are you free at 3 PM?'
    };
    const prof = buildStyleDistinctFallbackDraft(email, 'professional');
    const direct = buildStyleDistinctFallbackDraft(email, 'direct');
    const warm = buildStyleDistinctFallbackDraft(email, 'warm');

    assert.notStrictEqual(prof, direct);
    assert.notStrictEqual(prof, warm);
    assert.notStrictEqual(direct, warm);
    assert.ok(prof.startsWith('Dear '));
    assert.ok(direct.includes('—'));
    assert.ok(warm.includes('Warmly'));

    const inPref = inferDefaultHolidayPreference('Asia/Kolkata');
    assert.strictEqual(inPref.countryCode, 'IN');
    assert.strictEqual(inferDefaultHolidayPreference('America/New_York').countryCode, 'US');
  });

  await runTest('Email Formatting Cleanup: strips preheader entities (&#65279;&#847;&#8199;) and decodes Gmail entities', () => {
    const padded = '&#65279;&#847;&#8199; &#65279;&#847;&#8199; &#65279;&#847;&#8199; Slot I &amp; II &mdash; Boys don&#39;t cry.';
    const cleaned = cleanEmailDisplayText(padded);
    assert.ok(!cleaned.includes('&#65279;'), 'Should remove BOM entity');
    assert.ok(!cleaned.includes('&#847;'), 'Should remove CGJ entity');
    assert.ok(!cleaned.includes('&#8199;'), 'Should remove figure-space entity');
    assert.ok(cleaned.includes("Slot I & II — Boys don't cry."), 'Should decode HTML entities properly');

    const htmlBody = '<div>&#65279;&#847;&#8199;</div><p>Hello Students,</p><p>Please review the <strong>AWS Student AI Bootcamp</strong> schedule.</p><ul><li>Session 1: Basics</li><li>Session 2: Hands-on Lab</li></ul>';
    const formattedHtml = formatHtmlEmailToReadableText(htmlBody);
    assert.ok(formattedHtml.includes('Hello Students,\n\nPlease review the AWS Student AI Bootcamp schedule.'));
    assert.ok(formattedHtml.includes('• Session 1: Basics'));

    const emptyEntitySnippet = '&#65279;&#847;&#8199; &#65279;&#847;&#8199;';
    assert.ok(cleanEmailSnippet(emptyEntitySnippet, htmlBody).includes('Hello Students'));
    assert.strictEqual(decodeHtmlEntities('A &amp; B &#39;Test&#39;'), "A & B 'Test'");
  });

  await runTest('Custom Draft Instructions: obeys "make it long" and specific user conditions across tones', () => {
    const email = {
      senderName: 'Team Unstop',
      subject: 'AWS Student AI Bootcamp',
      snippet: 'Register before Friday to confirm your seat for the hands-on generative AI workshop.',
      body: 'Register before Friday to confirm your seat for the hands-on generative AI workshop.'
    };

    const standardDirect = buildStyleDistinctFallbackDraft(email, 'direct');
    const longDirect = buildStyleDistinctFallbackDraft(email, 'direct', 'make it long');
    const longWithCondition = buildStyleDistinctFallbackDraft(
      email,
      'professional',
      'make it long and ask if recording will be shared'
    );
    const shortWarm = buildStyleDistinctFallbackDraft(
      email,
      'warm',
      'keep it short and ask for Tuesday 3 PM instead'
    );

    assert.ok(longDirect.length > standardDirect.length * 2, 'Long draft must be substantially longer than standard draft');
    assert.ok(longDirect.split('\n\n').length >= 3, 'Long draft must be structured into multiple paragraphs');
    assert.ok(longWithCondition.toLowerCase().includes('recording'), 'Long draft must incorporate user condition');
    assert.ok(!longWithCondition.toLowerCase().includes('make it long'), 'Draft must not echo raw command words');
    assert.ok(shortWarm.toLowerCase().includes('tuesday 3 pm'), 'Short draft must honor custom meeting request');
  });

  console.log(`\nSummary: ${passed}/${passed + failed} Workspace Intelligence Tests Passed (${failed} Failed)\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Workspace intelligence test suite failed:', err);
  process.exit(1);
});
