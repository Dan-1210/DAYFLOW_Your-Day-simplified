/**
 * DAYFLOW Unified Google Sign-In & Mandatory Workspace Verification Test Suite
 *
 * Verifies:
 * 1. Unified upfront OAuth scope configuration (Identity, Gmail, Calendar, Drive)
 * 2. Universal account support (@gmail.com & any Google Workspace domain — zero hardcoded filters)
 * 3. Mandatory verification gating across all 3 Workspace services (Gmail, Calendar, Drive)
 * 4. Partial consent / missing scope blocking (never fakes connected state)
 * 5. Same-account enforcement (rejects account mismatch across Firebase user & Google OAuth token)
 * 6. Expired/revoked token & Google Workspace org admin policy blocking
 * 7. Runtime 401/403 detection helper (isWorkspaceAuthFailureError)
 * 8. Server-side stateless verification endpoint (HTTP 401 unauthenticated, HTTP 403 cross-user, zero token leakage)
 */

import assert from 'node:assert';
import {
  ALL_SCOPES,
  WORKSPACE_SCOPES,
  hasRequiredCalendarReadScope,
  hasRequiredDriveScope,
  hasRequiredGmailScope,
  canWriteCalendar
} from '../src/services/authService';
import {
  verifyAllWorkspaceConnections,
  isWorkspaceAuthFailureError
} from '../src/services/connectionVerificationService';
import {
  verifyWorkspaceConnectionsForUser,
  verifyWorkspaceConnectionsRoute
} from '../src/server/workspaceVerificationHandler';

const pass = (name: string) => console.log(`  \x1b[32m✔\x1b[0m ${name}`);
const fail = (name: string, err: any) => {
  console.error(`  \x1b[31m✖\x1b[0m ${name}`);
  console.error(`    Error:`, err?.message || err);
};

let total = 0;
let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => Promise<void> | void) {
  total++;
  try {
    await fn();
    pass(name);
    passed++;
  } catch (err) {
    fail(name, err);
    failed++;
  }
}

function makeMockJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function createWorkspaceFetchMock(options: {
  tokenEmail: string;
  grantedScopes: string[];
  tokenInfoStatus?: number;
  gmailStatus?: number;
  gmailEmail?: string;
  gmailErrorBody?: any;
  calendarStatus?: number;
  calendarErrorBody?: any;
  driveStatus?: number;
  driveEmail?: string;
  driveErrorBody?: any;
}): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/oauth2/v3/tokeninfo')) {
      const status = options.tokenInfoStatus ?? 200;
      if (status !== 200) {
        return makeMockJsonResponse(status, { error_description: 'Invalid Value' });
      }
      return makeMockJsonResponse(200, {
        email: options.tokenEmail,
        email_verified: 'true',
        scope: options.grantedScopes.join(' '),
        expires_in: '3599'
      });
    }
    if (url.includes('/oauth2/v3/userinfo')) {
      return makeMockJsonResponse(200, { email: options.tokenEmail });
    }
    if (url.includes('gmail.googleapis.com/gmail/v1/users/me/profile')) {
      const status = options.gmailStatus ?? 200;
      if (status !== 200) {
        return makeMockJsonResponse(status, options.gmailErrorBody || { error: { message: 'Gmail error' } });
      }
      return makeMockJsonResponse(200, { emailAddress: options.gmailEmail || options.tokenEmail });
    }
    if (url.includes('googleapis.com/calendar/v3/calendars/primary/events')) {
      const status = options.calendarStatus ?? 200;
      if (status !== 200) {
        return makeMockJsonResponse(status, options.calendarErrorBody || { error: { message: 'Calendar error' } });
      }
      return makeMockJsonResponse(200, { items: [] });
    }
    if (url.includes('googleapis.com/drive/v3/about')) {
      const status = options.driveStatus ?? 200;
      if (status !== 200) {
        return makeMockJsonResponse(status, options.driveErrorBody || { error: { message: 'Drive error' } });
      }
      return makeMockJsonResponse(200, {
        user: { emailAddress: options.driveEmail || options.tokenEmail, displayName: 'Test User' }
      });
    }
    return makeMockJsonResponse(404, { error: 'Unexpected URL' });
  }) as typeof fetch;
}

const FULL_GRANTED_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  WORKSPACE_SCOPES.GMAIL,
  WORKSPACE_SCOPES.CALENDAR,
  WORKSPACE_SCOPES.CALENDAR_WRITE,
  WORKSPACE_SCOPES.CALENDAR_READONLY,
  WORKSPACE_SCOPES.DRIVE_READONLY
];

async function runSuite() {
  console.log('\n\x1b[1m\x1b[36mDAYFLOW Unified Google Sign-In & Mandatory Workspace Verification Suite\x1b[0m');
  console.log('──────────────────────────────────────────────────────────────────────\n');

  console.log('\x1b[1mGroup 1: Upfront Scope Configuration\x1b[0m');
  await runTest('1.1 ALL_SCOPES includes required Identity, Gmail, Calendar & Drive scopes without unnecessary duplicates', () => {
    assert.ok(ALL_SCOPES.includes('openid'));
    assert.ok(ALL_SCOPES.includes('email'));
    assert.ok(ALL_SCOPES.includes('profile'));
    assert.ok(ALL_SCOPES.includes('https://www.googleapis.com/auth/gmail.readonly'));
    assert.ok(ALL_SCOPES.includes('https://www.googleapis.com/auth/calendar.events.readonly'));
    assert.ok(ALL_SCOPES.includes('https://www.googleapis.com/auth/calendar.events'));
    assert.ok(ALL_SCOPES.includes('https://www.googleapis.com/auth/calendar.readonly'));
    assert.ok(ALL_SCOPES.includes('https://www.googleapis.com/auth/drive.readonly'));

    assert.strictEqual(ALL_SCOPES.includes('https://www.googleapis.com/auth/drive.metadata.readonly'), false);
    assert.strictEqual(ALL_SCOPES.includes('https://www.googleapis.com/auth/gmail.modify'), false);

    assert.strictEqual(hasRequiredGmailScope(ALL_SCOPES), true);
    assert.strictEqual(hasRequiredCalendarReadScope(ALL_SCOPES), true);
    assert.strictEqual(canWriteCalendar(ALL_SCOPES), true);
    assert.strictEqual(hasRequiredDriveScope(ALL_SCOPES), true);
  });

  console.log('\n\x1b[1mGroup 2: Mandatory Multi-Account & Same-Account Verification\x1b[0m');
  await runTest('2.1 Standard @gmail.com user passes all 4 mandatory checks and unlocks Dashboard', async () => {
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'maya.patel@gmail.com',
      grantedScopes: FULL_GRANTED_SCOPES
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-gmail-user',
      expectedEmail: 'maya.patel@gmail.com',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'verified');
    assert.strictEqual(res.allConnected, true);
    assert.strictEqual(res.accountMatches, true);
    assert.strictEqual(res.identity.connected, true);
    assert.strictEqual(res.gmail.connected, true);
    assert.strictEqual(res.calendar.connected, true);
    assert.strictEqual(res.drive.connected, true);
    assert.strictEqual(res.failureSummary, null);
  });

  await runTest('2.2 Any educational or corporate Google Workspace domain passes without domain restriction', async () => {
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'alex.chen@acme-enterprise.org',
      grantedScopes: FULL_GRANTED_SCOPES
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-workspace-user',
      expectedEmail: 'alex.chen@acme-enterprise.org',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'verified');
    assert.strictEqual(res.allConnected, true);
    assert.strictEqual(res.verifiedGoogleEmail, 'alex.chen@acme-enterprise.org');
  });

  await runTest('2.3 Partial consent (missing Drive scope) blocks Dashboard entry honestly', async () => {
    const scopesWithoutDrive = FULL_GRANTED_SCOPES.filter(s => s !== WORKSPACE_SCOPES.DRIVE_READONLY);
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'user@gmail.com',
      grantedScopes: scopesWithoutDrive
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-no-drive',
      expectedEmail: 'user@gmail.com',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'failed');
    assert.strictEqual(res.allConnected, false);
    assert.strictEqual(res.gmail.connected, true);
    assert.strictEqual(res.calendar.connected, true);
    assert.strictEqual(res.drive.connected, false);
    assert.strictEqual(res.drive.errorCode, 'MISSING_SCOPE');
    assert.ok(res.failureSummary?.includes('drive.readonly'));
  });

  await runTest('2.4 Partial consent (missing Calendar write scope) blocks Dashboard entry', async () => {
    const scopesWithoutCalWrite = FULL_GRANTED_SCOPES.filter(s => s !== WORKSPACE_SCOPES.CALENDAR_WRITE);
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'user@gmail.com',
      grantedScopes: scopesWithoutCalWrite
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-no-cal-write',
      expectedEmail: 'user@gmail.com',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'failed');
    assert.strictEqual(res.allConnected, false);
    assert.strictEqual(res.calendar.connected, false);
    assert.strictEqual(res.calendar.errorCode, 'MISSING_SCOPE');
  });

  await runTest('2.5 Account mismatch (different Google OAuth email vs signed-in Firebase email) is rejected', async () => {
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'other.person@gmail.com',
      grantedScopes: FULL_GRANTED_SCOPES
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-wrong-account',
      expectedEmail: 'primary.user@gmail.com',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'failed');
    assert.strictEqual(res.allConnected, false);
    assert.strictEqual(res.accountMatches, false);
    assert.strictEqual(res.identity.connected, false);
    assert.strictEqual(res.identity.errorCode, 'ACCOUNT_MISMATCH');
  });

  await runTest('2.6 Expired/revoked OAuth access token (HTTP 401) blocks Dashboard with TOKEN_EXPIRED', async () => {
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'user@gmail.com',
      grantedScopes: FULL_GRANTED_SCOPES,
      tokenInfoStatus: 401
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-expired',
      expectedEmail: 'user@gmail.com',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'failed');
    assert.strictEqual(res.allConnected, false);
    assert.strictEqual(res.identity.errorCode, 'TOKEN_EXPIRED');
  });

  await runTest('2.7 Workspace admin policy block (403 org_internal) surfaces ORG_POLICY_BLOCKED cleanly', async () => {
    const fetchFn = createWorkspaceFetchMock({
      tokenEmail: 'student@campus.edu',
      grantedScopes: FULL_GRANTED_SCOPES,
      driveStatus: 403,
      driveErrorBody: {
        error: {
          message: 'Access blocked by admin_policy_enforced',
          errors: [{ reason: 'admin_policy_enforced' }]
        }
      }
    });
    const res = await verifyAllWorkspaceConnections({
      accessToken: 'tok-org-blocked',
      expectedEmail: 'student@campus.edu',
      fetchFn
    });

    assert.strictEqual(res.overallStatus, 'failed');
    assert.strictEqual(res.allConnected, false);
    assert.strictEqual(res.drive.connected, false);
    assert.strictEqual(res.drive.errorCode, 'ORG_POLICY_BLOCKED');
  });

  await runTest('2.8 Missing in-memory token after page reload does NOT fake connected Workspace services', async () => {
    const res = await verifyAllWorkspaceConnections({
      accessToken: null,
      expectedEmail: 'returning.user@gmail.com'
    });

    assert.strictEqual(res.overallStatus, 'failed');
    assert.strictEqual(res.allConnected, false);
    assert.strictEqual(res.identity.connected, true);
    assert.strictEqual(res.gmail.connected, false);
    assert.strictEqual(res.calendar.connected, false);
    assert.strictEqual(res.drive.connected, false);
  });

  console.log('\n\x1b[1mGroup 3: Runtime Expiry Helper & Server Stateless Verification\x1b[0m');
  await runTest('3.1 isWorkspaceAuthFailureError catches expired/revoked errors and ignores transient network text', () => {
    assert.strictEqual(isWorkspaceAuthFailureError(new Error('Google access token expired or revoked.')).isAuthError, true);
    assert.strictEqual(isWorkspaceAuthFailureError(new Error('HTTP 401 Unauthorized')).isAuthError, true);
    assert.strictEqual(isWorkspaceAuthFailureError(new Error('Socket timeout fetching event')).isAuthError, false);
  });

  await runTest('3.2 Server verifyWorkspaceConnectionsRoute rejects unauthenticated caller with HTTP 401', async () => {
    let statusAssigned = 0;
    let payloadSent: any = null;
    const mockReq: any = { headers: {} };
    const mockRes: any = {
      status(code: number) {
        statusAssigned = code;
        return this;
      },
      json(body: any) {
        payloadSent = body;
      }
    };
    await verifyWorkspaceConnectionsRoute(mockReq, mockRes);
    assert.strictEqual(statusAssigned, 401);
    assert.strictEqual(payloadSent.success, false);
    assert.strictEqual(payloadSent.code, 'AUTH_REQUIRED');
  });

  await runTest('3.3 Server verifyWorkspaceConnectionsForUser isolates User A vs User B and rejects cross-account tokens (403)', async () => {
    const userA = { uid: 'uid-user-a', email: 'userA@gmail.com', emailVerified: true };
    const userB = { uid: 'uid-user-b', email: 'userB@company.io', emailVerified: true };

    const secretToken = 'ya29.super-secret-transient-token';
    const crossAccountRes = await verifyWorkspaceConnectionsForUser({
      user: userA,
      googleAccessToken: secretToken,
      fetchFn: createWorkspaceFetchMock({
        tokenEmail: 'userB@company.io',
        grantedScopes: FULL_GRANTED_SCOPES
      })
    });

    assert.strictEqual(crossAccountRes.statusCode, 403);
    assert.strictEqual(crossAccountRes.body.accountMatches, false);
    assert.strictEqual(crossAccountRes.body.allConnected, false);
    assert.strictEqual(JSON.stringify(crossAccountRes.body).includes(secretToken), false);

    const validUserBRes = await verifyWorkspaceConnectionsForUser({
      user: userB,
      googleAccessToken: secretToken,
      fetchFn: createWorkspaceFetchMock({
        tokenEmail: 'userB@company.io',
        grantedScopes: FULL_GRANTED_SCOPES
      })
    });

    assert.strictEqual(validUserBRes.statusCode, 200);
    assert.strictEqual(validUserBRes.body.allConnected, true);
    assert.strictEqual(validUserBRes.body.uid, 'uid-user-b');
    assert.strictEqual(JSON.stringify(validUserBRes.body).includes(secretToken), false);
  });

  console.log('\n──────────────────────────────────────────────────────────────────────');
  console.log(`\x1b[1mTest Summary:\x1b[0m ${passed}/${total} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

runSuite();
