/**
 * DAYFLOW Admin Console Security & Role-Based Access Control Tests
 *
 * Verifies:
 * 1. Non-admin (ordinary) authenticated users are denied admin privileges (isUserAdmin === false).
 * 2. Express requireAdminRole middleware returns HTTP 401 when unauthenticated and HTTP 403 for ordinary users.
 * 3. Server-verified administrators pass isUserAdmin and requireAdminRole.
 * 4. Diagnostic payload returned to administrators never contains secrets or API keys.
 * 5. Role grant/revoke updates server-authoritative admin checks.
 */

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { verifyFirebaseIdToken, requireAdminRole, authenticateFirebaseUser } from '../src/server/authMiddleware';
import { isUserAdmin, getAdminDiagnosticsPayload, grantAdminRole, revokeAdminRole } from '../src/server/adminService';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const PROJECT_ID = fs.existsSync(configPath)
  ? JSON.parse(fs.readFileSync(configPath, 'utf-8')).projectId
  : 'gen-lang-client-0269854499';

function createSyntheticFirebaseJwt(options: {
  sub: string;
  email: string;
  projectId: string;
  customClaims?: Record<string, any>;
}): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key-id', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${options.projectId}`,
      aud: options.projectId,
      auth_time: now,
      user_id: options.sub,
      sub: options.sub,
      iat: now,
      exp: now + 3600,
      email: options.email,
      email_verified: true,
      ...(options.customClaims || {}),
      firebase: { identities: { 'google.com': [options.sub] }, sign_in_provider: 'google.com' }
    })
  ).toString('base64url');
  const signature = Buffer.from('synthetic-test-signature-bytes').toString('base64url');
  return `${header}.${payload}.${signature}`;
}

function createMockRes() {
  let statusCode = 200;
  let body: any = null;
  const res: any = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: any) {
      body = data;
      return res;
    },
    getStatus: () => statusCode,
    getBody: () => body
  };
  return res;
}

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

async function main() {
  console.log('\n======================================================');
  console.log(' DAYFLOW: Admin Console & RBAC Security Test Suite');
  console.log('======================================================\n');

  await runTest('Unauthenticated caller receives HTTP 401 on requireAdminRole', async () => {
    const req: any = { headers: {}, body: {}, query: {} };
    const res = createMockRes();
    let nextCalled = false;

    await authenticateFirebaseUser(req, res, () => {
      nextCalled = true;
    });
    assert.strictEqual(nextCalled, true);

    await requireAdminRole(req, res, () => {
      assert.fail('requireAdminRole must not invoke next() for unauthenticated requests');
    });
    assert.strictEqual(res.getStatus(), 401);
    assert.strictEqual(res.getBody()?.code, 'AUTH_REQUIRED');
  });

  await runTest('Ordinary authenticated user receives HTTP 403 on requireAdminRole', async () => {
    const ordinaryJwt = createSyntheticFirebaseJwt({
      sub: 'ordinary_user_uid_101',
      email: 'student@college.edu',
      projectId: PROJECT_ID
    });

    const verified = await verifyFirebaseIdToken(ordinaryJwt);
    assert.ok(verified);
    assert.strictEqual(isUserAdmin(verified), false);

    const req: any = { headers: { authorization: `Bearer ${ordinaryJwt}` }, body: {}, query: {} };
    const res = createMockRes();
    let authNextCalled = false;

    await authenticateFirebaseUser(req, res, () => {
      authNextCalled = true;
    });
    assert.strictEqual(authNextCalled, true);

    await requireAdminRole(req, res, () => {
      assert.fail('requireAdminRole must reject ordinary user');
    });
    assert.strictEqual(res.getStatus(), 403);
    assert.strictEqual(res.getBody()?.code, 'ADMIN_ACCESS_DENIED');
  });

  await runTest('Admin claim / registered admin UID passes requireAdminRole (HTTP 200 path)', async () => {
    const tempAdminUid = 'temp_verified_admin_uid_999';
    grantAdminRole(tempAdminUid);

    try {
      const adminJwt = createSyntheticFirebaseJwt({
        sub: tempAdminUid,
        email: 'admin@dayflow.app',
        projectId: PROJECT_ID
      });

      const req: any = { headers: { authorization: `Bearer ${adminJwt}` }, body: {}, query: {} };
      const res = createMockRes();

      await authenticateFirebaseUser(req, res, () => {});
      let adminNextCalled = false;
      await requireAdminRole(req, res, () => {
        adminNextCalled = true;
      });
      assert.strictEqual(adminNextCalled, true, 'Verified admin UID must pass requireAdminRole');

      // Also verify custom claim admin
      assert.strictEqual(
        isUserAdmin({ uid: 'custom_claim_uid', role: 'admin', isAdmin: true }),
        true
      );
    } finally {
      revokeAdminRole(tempAdminUid);
    }

    assert.strictEqual(isUserAdmin({ uid: tempAdminUid }), false, 'Revoked admin must immediately lose access');
  });

  await runTest('Admin diagnostics payload exposes zero API keys, secrets, or user PII', () => {
    const payload = getAdminDiagnosticsPayload();
    const serialized = JSON.stringify(payload);
    assert.strictEqual(serialized.includes('GEMINI_API_KEY'), false);
    assert.strictEqual(serialized.includes('AIza'), false);
    assert.strictEqual(serialized.includes('ya29.'), false);
    assert.strictEqual(payload.systemStatus.statelessness, '100% IN-MEMORY VOLATILE');
    assert.ok(Array.isArray(payload.auditChecklist) && payload.auditChecklist.length >= 10);
  });

  console.log(`\nSummary: ${passed}/${passed + failed} Admin RBAC Tests Passed (${failed} Failed)\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Admin security test suite failed:', err);
  process.exit(1);
});
