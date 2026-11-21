import {
  ServiceVerificationDetail,
  ServiceVerificationErrorCode,
  WorkspaceVerificationState
} from '../types/dayflow';
import {
  canWriteCalendar,
  hasRequiredCalendarReadScope,
  hasRequiredDriveScope,
  hasRequiredGmailScope
} from './authService';

function makeEmptyDetail(status: ServiceVerificationDetail['status'] = 'pending'): ServiceVerificationDetail {
  return {
    status,
    connected: false,
    verifiedEmail: null,
    grantedScopes: [],
    error: null,
    errorCode: status === 'pending' ? 'UNVERIFIED' : undefined,
    checkedAt: null
  };
}

export function createInitialVerificationState(
  authenticatedEmail: string | null = null
): WorkspaceVerificationState {
  return {
    overallStatus: 'unverified',
    allConnected: false,
    accountMatches: false,
    authenticatedEmail,
    verifiedGoogleEmail: null,
    identity: {
      ...makeEmptyDetail('pending'),
      verifiedEmail: authenticatedEmail
    },
    gmail: makeEmptyDetail('pending'),
    calendar: makeEmptyDetail('pending'),
    drive: makeEmptyDetail('pending'),
    failureSummary: null,
    lastVerifiedAt: null
  };
}

function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

async function parseGoogleError(
  res: Response,
  serviceLabel: string,
  requiredScopeHint: string
): Promise<{ message: string; errorCode: ServiceVerificationErrorCode }> {
  let rawMessage = '';
  let reason = '';
  try {
    const json = await res.json();
    rawMessage = json?.error?.message || json?.error_description || '';
    const errItem = Array.isArray(json?.error?.errors) ? json.error.errors[0] : null;
    reason = errItem?.reason || json?.error?.status || '';
  } catch {
    // Ignore non-JSON error body
  }

  const combined = `${rawMessage} ${reason}`.toLowerCase();

  if (res.status === 401) {
    return {
      errorCode: 'TOKEN_EXPIRED',
      message: `${serviceLabel} authorization expired or was revoked. Please authorize with Google again.`
    };
  }

  if (res.status === 403) {
    if (
      combined.includes('insufficient') ||
      combined.includes('scope') ||
      combined.includes('permission_denied') ||
      combined.includes('insufficientpermissions')
    ) {
      return {
        errorCode: 'MISSING_SCOPE',
        message: `${serviceLabel} permission was not granted (${requiredScopeHint}). All three Google Workspace integrations are required.`
      };
    }
    if (
      combined.includes('admin_policy') ||
      combined.includes('org_internal') ||
      combined.includes('accessnotconfigured') ||
      combined.includes('blocked') ||
      combined.includes('disabled')
    ) {
      return {
        errorCode: 'ORG_POLICY_BLOCKED',
        message: `${serviceLabel} access is blocked by Google Workspace administrator policy or API restrictions (${rawMessage || `HTTP ${res.status}`}).`
      };
    }
    return {
      errorCode: 'MISSING_SCOPE',
      message: `${serviceLabel} returned HTTP 403 (${rawMessage || `missing ${requiredScopeHint}`}).`
    };
  }

  return {
    errorCode: 'API_ERROR',
    message: `${serviceLabel} verification failed (HTTP ${res.status}${rawMessage ? `: ${rawMessage}` : ''}).`
  };
}

export interface VerifyWorkspaceParams {
  accessToken: string | null;
  expectedEmail?: string | null;
  onProgress?: (state: WorkspaceVerificationState) => void;
  fetchFn?: typeof fetch;
}

/**
 * Runs real, lightweight authenticated Google API checks across Identity, Gmail, Calendar, and Drive.
 * Never fabricates connected state: all four checks (plus same-account email matching) must pass
 * before `allConnected` becomes true.
 */
export async function verifyAllWorkspaceConnections(
  params: VerifyWorkspaceParams
): Promise<WorkspaceVerificationState> {
  const fetchImpl = params.fetchFn || fetch;
  const expectedEmail = params.expectedEmail || null;
  const emit = (s: WorkspaceVerificationState) => {
    if (params.onProgress) {
      params.onProgress({
        ...s,
        identity: { ...s.identity },
        gmail: { ...s.gmail },
        calendar: { ...s.calendar },
        drive: { ...s.drive }
      });
    }
  };

  let state = createInitialVerificationState(expectedEmail);
  state.overallStatus = 'verifying';
  state.identity.status = expectedEmail ? 'checking' : 'pending';
  emit(state);

  if (!params.accessToken) {
    const missingMsg = expectedEmail
      ? 'Google Workspace session token is not active in memory. Authorize with Google to verify Gmail, Calendar, and Drive.'
      : 'No active Google OAuth session found. Please click "Continue with Google".';

    state = {
      ...state,
      overallStatus: 'failed',
      allConnected: false,
      accountMatches: false,
      identity: {
        status: expectedEmail ? 'connected' : 'error',
        connected: Boolean(expectedEmail),
        verifiedEmail: expectedEmail,
        grantedScopes: [],
        error: expectedEmail ? null : missingMsg,
        errorCode: expectedEmail ? undefined : 'TOKEN_EXPIRED',
        checkedAt: new Date().toISOString()
      },
      gmail: { ...makeEmptyDetail('error'), errorCode: 'TOKEN_EXPIRED', error: missingMsg },
      calendar: { ...makeEmptyDetail('error'), errorCode: 'TOKEN_EXPIRED', error: missingMsg },
      drive: { ...makeEmptyDetail('error'), errorCode: 'TOKEN_EXPIRED', error: missingMsg },
      failureSummary: missingMsg
    };
    emit(state);
    return state;
  }

  const token = params.accessToken;
  const nowIso = new Date().toISOString();

  // 1. Inspect tokeninfo & userinfo for granted scopes and same-account match
  let grantedScopes: string[] = [];
  let verifiedGoogleEmail: string | null = null;

  try {
    const tokenInfoRes = await fetchImpl(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (!tokenInfoRes.ok) {
      const errMsg =
        tokenInfoRes.status === 400 || tokenInfoRes.status === 401
          ? 'Google OAuth access token expired or was revoked. Please authorize again.'
          : `Google token inspection failed (HTTP ${tokenInfoRes.status}).`;
      state = {
        ...state,
        overallStatus: 'failed',
        allConnected: false,
        identity: {
          status: 'error',
          connected: false,
          verifiedEmail: null,
          grantedScopes: [],
          error: errMsg,
          errorCode: 'TOKEN_EXPIRED',
          checkedAt: nowIso
        },
        gmail: { ...makeEmptyDetail('error'), errorCode: 'TOKEN_EXPIRED', error: errMsg },
        calendar: { ...makeEmptyDetail('error'), errorCode: 'TOKEN_EXPIRED', error: errMsg },
        drive: { ...makeEmptyDetail('error'), errorCode: 'TOKEN_EXPIRED', error: errMsg },
        failureSummary: errMsg
      };
      emit(state);
      return state;
    }

    const tokenInfo = await tokenInfoRes.json();
    grantedScopes =
      typeof tokenInfo.scope === 'string'
        ? tokenInfo.scope.split(/\s+/).filter(Boolean)
        : [];
    if (typeof tokenInfo.email === 'string' && tokenInfo.email.trim()) {
      verifiedGoogleEmail = tokenInfo.email.trim();
    }

    if (!verifiedGoogleEmail) {
      try {
        const userInfoRes = await fetchImpl('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (userInfoRes.ok) {
          const ui = await userInfoRes.json();
          if (typeof ui.email === 'string' && ui.email.trim()) {
            verifiedGoogleEmail = ui.email.trim();
          }
        }
      } catch {
        // Fallback to Gmail / Drive identity check below
      }
    }
  } catch (err: any) {
    const netErr = err?.message || 'Network error while verifying Google account identity.';
    state = {
      ...state,
      overallStatus: 'failed',
      allConnected: false,
      identity: {
        status: 'error',
        connected: false,
        verifiedEmail: null,
        grantedScopes: [],
        error: netErr,
        errorCode: 'API_ERROR',
        checkedAt: nowIso
      },
      gmail: { ...makeEmptyDetail('error'), errorCode: 'API_ERROR', error: netErr },
      calendar: { ...makeEmptyDetail('error'), errorCode: 'API_ERROR', error: netErr },
      drive: { ...makeEmptyDetail('error'), errorCode: 'API_ERROR', error: netErr },
      failureSummary: netErr
    };
    emit(state);
    return state;
  }

  // Same-account verification against Firebase signed-in email
  if (
    expectedEmail &&
    verifiedGoogleEmail &&
    normalizeEmail(expectedEmail) !== normalizeEmail(verifiedGoogleEmail)
  ) {
    const mismatchMsg = `Account mismatch: Google Workspace token belongs to ${verifiedGoogleEmail}, but you are signed in as ${expectedEmail}. Use the same Google account for all connections.`;
    state = {
      ...state,
      overallStatus: 'failed',
      allConnected: false,
      accountMatches: false,
      verifiedGoogleEmail,
      identity: {
        status: 'error',
        connected: false,
        verifiedEmail: verifiedGoogleEmail,
        grantedScopes,
        error: mismatchMsg,
        errorCode: 'ACCOUNT_MISMATCH',
        checkedAt: nowIso
      },
      gmail: { ...makeEmptyDetail('error'), errorCode: 'ACCOUNT_MISMATCH', error: mismatchMsg },
      calendar: { ...makeEmptyDetail('error'), errorCode: 'ACCOUNT_MISMATCH', error: mismatchMsg },
      drive: { ...makeEmptyDetail('error'), errorCode: 'ACCOUNT_MISMATCH', error: mismatchMsg },
      failureSummary: mismatchMsg
    };
    emit(state);
    return state;
  }

  state.verifiedGoogleEmail = verifiedGoogleEmail || expectedEmail;
  state.accountMatches = true;
  state.identity = {
    status: 'connected',
    connected: true,
    verifiedEmail: state.verifiedGoogleEmail,
    grantedScopes,
    error: null,
    checkedAt: nowIso
  };
  state.gmail = { ...makeEmptyDetail('checking'), grantedScopes };
  state.calendar = { ...makeEmptyDetail('checking'), grantedScopes };
  state.drive = { ...makeEmptyDetail('checking'), grantedScopes };
  emit(state);

  // 2. Verify Gmail, Google Calendar, and Google Drive concurrently with lightweight authenticated checks
  const checkGmail = async (): Promise<ServiceVerificationDetail> => {
    if (!hasRequiredGmailScope(grantedScopes)) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'MISSING_SCOPE',
        error: 'Gmail permission (gmail.readonly) was not granted during Google consent.',
        checkedAt: new Date().toISOString()
      };
    }

    try {
      const res = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json'
        }
      });
      if (!res.ok) {
        const parsed = await parseGoogleError(res, 'Gmail', 'gmail.readonly');
        return {
          status: 'error',
          connected: false,
          grantedScopes,
          errorCode: parsed.errorCode,
          error: parsed.message,
          checkedAt: new Date().toISOString()
        };
      }
      const data = await res.json();
      const gmailEmail = typeof data.emailAddress === 'string' ? data.emailAddress : state.verifiedGoogleEmail;

      if (expectedEmail && gmailEmail && normalizeEmail(expectedEmail) !== normalizeEmail(gmailEmail)) {
        return {
          status: 'error',
          connected: false,
          verifiedEmail: gmailEmail,
          grantedScopes,
          errorCode: 'ACCOUNT_MISMATCH',
          error: `Gmail belongs to ${gmailEmail}, which does not match ${expectedEmail}.`,
          checkedAt: new Date().toISOString()
        };
      }

      return {
        status: 'connected',
        connected: true,
        verifiedEmail: gmailEmail,
        grantedScopes,
        error: null,
        checkedAt: new Date().toISOString()
      };
    } catch (err: any) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'API_ERROR',
        error: err?.message || 'Unable to reach Gmail API.',
        checkedAt: new Date().toISOString()
      };
    }
  };

  const checkCalendar = async (): Promise<ServiceVerificationDetail> => {
    if (!hasRequiredCalendarReadScope(grantedScopes)) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'MISSING_SCOPE',
        error: 'Google Calendar read permission (calendar.events.readonly) was not granted during Google consent.',
        checkedAt: new Date().toISOString()
      };
    }
    if (!canWriteCalendar(grantedScopes)) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'MISSING_SCOPE',
        error: 'Google Calendar scheduling permission (calendar.events) was not granted during Google consent.',
        checkedAt: new Date().toISOString()
      };
    }

    try {
      const res = await fetchImpl(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1&singleEvents=true',
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        }
      );
      if (!res.ok) {
        const parsed = await parseGoogleError(
          res,
          'Google Calendar',
          'calendar.events.readonly & calendar.events'
        );
        return {
          status: 'error',
          connected: false,
          grantedScopes,
          errorCode: parsed.errorCode,
          error: parsed.message,
          checkedAt: new Date().toISOString()
        };
      }

      return {
        status: 'connected',
        connected: true,
        verifiedEmail: state.verifiedGoogleEmail,
        grantedScopes,
        error: null,
        checkedAt: new Date().toISOString()
      };
    } catch (err: any) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'API_ERROR',
        error: err?.message || 'Unable to reach Google Calendar API.',
        checkedAt: new Date().toISOString()
      };
    }
  };

  const checkDrive = async (): Promise<ServiceVerificationDetail> => {
    if (!hasRequiredDriveScope(grantedScopes)) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'MISSING_SCOPE',
        error: 'Google Drive read permission (drive.readonly) was not granted during Google consent.',
        checkedAt: new Date().toISOString()
      };
    }

    try {
      const res = await fetchImpl(
        'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        }
      );
      if (!res.ok) {
        const parsed = await parseGoogleError(res, 'Google Drive', 'drive.readonly');
        return {
          status: 'error',
          connected: false,
          grantedScopes,
          errorCode: parsed.errorCode,
          error: parsed.message,
          checkedAt: new Date().toISOString()
        };
      }

      const data = await res.json();
      const driveEmail =
        typeof data?.user?.emailAddress === 'string'
          ? data.user.emailAddress
          : state.verifiedGoogleEmail;

      if (expectedEmail && driveEmail && normalizeEmail(expectedEmail) !== normalizeEmail(driveEmail)) {
        return {
          status: 'error',
          connected: false,
          verifiedEmail: driveEmail,
          grantedScopes,
          errorCode: 'ACCOUNT_MISMATCH',
          error: `Google Drive belongs to ${driveEmail}, which does not match ${expectedEmail}.`,
          checkedAt: new Date().toISOString()
        };
      }

      return {
        status: 'connected',
        connected: true,
        verifiedEmail: driveEmail,
        grantedScopes,
        error: null,
        checkedAt: new Date().toISOString()
      };
    } catch (err: any) {
      return {
        status: 'error',
        connected: false,
        grantedScopes,
        errorCode: 'API_ERROR',
        error: err?.message || 'Unable to reach Google Drive API.',
        checkedAt: new Date().toISOString()
      };
    }
  };

  const [gmailResult, calendarResult, driveResult] = await Promise.all([
    checkGmail(),
    checkCalendar(),
    checkDrive()
  ]);

  const accountMatches =
    state.accountMatches &&
    gmailResult.errorCode !== 'ACCOUNT_MISMATCH' &&
    driveResult.errorCode !== 'ACCOUNT_MISMATCH';

  const allConnected =
    state.identity.connected &&
    accountMatches &&
    gmailResult.connected &&
    calendarResult.connected &&
    driveResult.connected;

  const failedReasons = [
    gmailResult.error,
    calendarResult.error,
    driveResult.error
  ].filter(Boolean);

  const finalState: WorkspaceVerificationState = {
    overallStatus: allConnected ? 'verified' : 'failed',
    allConnected,
    accountMatches,
    authenticatedEmail: expectedEmail,
    verifiedGoogleEmail: state.verifiedGoogleEmail,
    identity: {
      ...state.identity,
      connected: state.identity.connected && accountMatches,
      status: state.identity.connected && accountMatches ? 'connected' : 'error'
    },
    gmail: gmailResult,
    calendar: calendarResult,
    drive: driveResult,
    failureSummary:
      failedReasons.length > 0
        ? failedReasons.join(' ')
        : allConnected
        ? null
        : 'One or more mandatory Google Workspace connections failed verification.',
    lastVerifiedAt: new Date().toISOString()
  };

  emit(finalState);
  return finalState;
}

/**
 * Inspects runtime Google API errors to detect expired or revoked mandatory tokens/scopes.
 */
export function isWorkspaceAuthFailureError(err: any): {
  isAuthError: boolean;
  reason?: string;
} {
  const msg = String(err?.message || err || '').toLowerCase();
  if (
    msg.includes('access token expired') ||
    msg.includes('session expired') ||
    msg.includes('permission not granted') ||
    msg.includes('reconnect') ||
    msg.includes('insufficient') ||
    msg.includes('http 401')
  ) {
    return {
      isAuthError: true,
      reason: String(err?.message || 'Google Workspace authorization expired or was revoked.')
    };
  }
  return { isAuthError: false };
}
