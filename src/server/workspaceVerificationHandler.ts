import { Request, Response } from 'express';
import { AuthenticatedUser } from './authMiddleware';

const normalizeEmail = (email?: string | null) => (email || '').trim().toLowerCase();

export interface ServerWorkspaceVerifyResult {
  success: boolean;
  uid: string;
  authenticatedEmail: string | null;
  verifiedGoogleEmail: string | null;
  accountMatches: boolean;
  allConnected: boolean;
  services: {
    gmail: { connected: boolean; error?: string | null };
    calendar: { connected: boolean; error?: string | null };
    drive: { connected: boolean; error?: string | null };
  };
  grantedScopes: string[];
  error?: string;
}

/**
 * Stateless server-side Google Workspace verification handler.
 * Validates Firebase-authenticated user identity against the provided transient Google OAuth
 * access token (sent via X-Google-Access-Token header, never stored or echoed back).
 */
export async function verifyWorkspaceConnectionsForUser(params: {
  user: AuthenticatedUser;
  googleAccessToken: string;
  fetchFn?: typeof fetch;
}): Promise<{ statusCode: number; body: ServerWorkspaceVerifyResult }> {
  const fetchImpl = params.fetchFn || fetch;
  const { user, googleAccessToken } = params;

  if (!googleAccessToken || !googleAccessToken.trim()) {
    return {
      statusCode: 400,
      body: {
        success: false,
        uid: user.uid,
        authenticatedEmail: user.email || null,
        verifiedGoogleEmail: null,
        accountMatches: false,
        allConnected: false,
        services: {
          gmail: { connected: false, error: 'Missing Google OAuth access token.' },
          calendar: { connected: false, error: 'Missing Google OAuth access token.' },
          drive: { connected: false, error: 'Missing Google OAuth access token.' }
        },
        grantedScopes: [],
        error: 'X-Google-Access-Token header is required for Workspace verification.'
      }
    };
  }

  const token = googleAccessToken.trim();

  // 1. Inspect Google tokeninfo
  let grantedScopes: string[] = [];
  let tokenEmail: string | null = null;
  try {
    const infoRes = await fetchImpl(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (!infoRes.ok) {
      return {
        statusCode: 401,
        body: {
          success: false,
          uid: user.uid,
          authenticatedEmail: user.email || null,
          verifiedGoogleEmail: null,
          accountMatches: false,
          allConnected: false,
          services: {
            gmail: { connected: false, error: 'Google OAuth token expired or invalid.' },
            calendar: { connected: false, error: 'Google OAuth token expired or invalid.' },
            drive: { connected: false, error: 'Google OAuth token expired or invalid.' }
          },
          grantedScopes: [],
          error: 'Google OAuth access token is expired, invalid, or revoked.'
        }
      };
    }

    const infoJson = await infoRes.json();
    grantedScopes =
      typeof infoJson.scope === 'string'
        ? infoJson.scope.split(/\s+/).filter(Boolean)
        : [];
    if (typeof infoJson.email === 'string' && infoJson.email.trim()) {
      tokenEmail = infoJson.email.trim();
    }
  } catch (err: any) {
    return {
      statusCode: 502,
      body: {
        success: false,
        uid: user.uid,
        authenticatedEmail: user.email || null,
        verifiedGoogleEmail: null,
        accountMatches: false,
        allConnected: false,
        services: {
          gmail: { connected: false, error: 'Unable to validate Google OAuth token.' },
          calendar: { connected: false, error: 'Unable to validate Google OAuth token.' },
          drive: { connected: false, error: 'Unable to validate Google OAuth token.' }
        },
        grantedScopes: [],
        error: err?.message || 'Network failure while validating Google token.'
      }
    };
  }

  // Enforce strict same-account match with Firebase Auth user
  if (user.email && tokenEmail && normalizeEmail(user.email) !== normalizeEmail(tokenEmail)) {
    return {
      statusCode: 403,
      body: {
        success: false,
        uid: user.uid,
        authenticatedEmail: user.email,
        verifiedGoogleEmail: tokenEmail,
        accountMatches: false,
        allConnected: false,
        services: {
          gmail: { connected: false, error: 'Account mismatch between Google token and Firebase user.' },
          calendar: { connected: false, error: 'Account mismatch between Google token and Firebase user.' },
          drive: { connected: false, error: 'Account mismatch between Google token and Firebase user.' }
        },
        grantedScopes,
        error: `Account mismatch: Google OAuth token belongs to ${tokenEmail}, which does not match authenticated user ${user.email}.`
      }
    };
  }

  const hasGmail =
    grantedScopes.includes('https://www.googleapis.com/auth/gmail.readonly') ||
    grantedScopes.includes('https://mail.google.com/');
  const hasCalendarRead =
    grantedScopes.includes('https://www.googleapis.com/auth/calendar.events.readonly') ||
    grantedScopes.includes('https://www.googleapis.com/auth/calendar.events') ||
    grantedScopes.includes('https://www.googleapis.com/auth/calendar.readonly') ||
    grantedScopes.includes('https://www.googleapis.com/auth/calendar');
  const hasCalendarWrite =
    grantedScopes.includes('https://www.googleapis.com/auth/calendar.events') ||
    grantedScopes.includes('https://www.googleapis.com/auth/calendar');
  const hasDrive =
    grantedScopes.includes('https://www.googleapis.com/auth/drive.readonly') ||
    grantedScopes.includes('https://www.googleapis.com/auth/drive');

  const checkService = async (
    allowed: boolean,
    missingMsg: string,
    url: string,
    serviceName: string
  ): Promise<{ connected: boolean; error?: string | null; email?: string | null }> => {
    if (!allowed) {
      return { connected: false, error: missingMsg };
    }
    try {
      const r = await fetchImpl(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
      });
      if (!r.ok) {
        return {
          connected: false,
          error: `${serviceName} check failed (HTTP ${r.status}).`
        };
      }
      const data = await r.json();
      const email = data?.emailAddress || data?.user?.emailAddress || null;
      if (user.email && email && normalizeEmail(user.email) !== normalizeEmail(email)) {
        return {
          connected: false,
          error: `${serviceName} belongs to ${email}, expected ${user.email}.`,
          email
        };
      }
      return { connected: true, error: null, email };
    } catch (err: any) {
      return { connected: false, error: err?.message || `${serviceName} check failed.` };
    }
  };

  const [gmailRes, calendarRes, driveRes] = await Promise.all([
    checkService(
      hasGmail,
      'Missing mandatory gmail.readonly permission.',
      'https://gmail.googleapis.com/gmail/v1/users/me/profile',
      'Gmail'
    ),
    checkService(
      hasCalendarRead && hasCalendarWrite,
      !hasCalendarRead
        ? 'Missing mandatory calendar.events.readonly permission.'
        : 'Missing mandatory calendar.events permission.',
      'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1',
      'Google Calendar'
    ),
    checkService(
      hasDrive,
      'Missing mandatory drive.readonly permission.',
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
      'Google Drive'
    )
  ]);

  const allConnected = gmailRes.connected && calendarRes.connected && driveRes.connected;

  return {
    statusCode: allConnected ? 200 : 403,
    body: {
      success: allConnected,
      uid: user.uid,
      authenticatedEmail: user.email || null,
      verifiedGoogleEmail: tokenEmail || gmailRes.email || driveRes.email || user.email || null,
      accountMatches: true,
      allConnected,
      services: {
        gmail: { connected: gmailRes.connected, error: gmailRes.error },
        calendar: { connected: calendarRes.connected, error: calendarRes.error },
        drive: { connected: driveRes.connected, error: driveRes.error }
      },
      grantedScopes,
      error: allConnected
        ? undefined
        : [gmailRes.error, calendarRes.error, driveRes.error].filter(Boolean).join(' ')
    }
  };
}

export async function verifyWorkspaceConnectionsRoute(req: Request, res: Response): Promise<void> {
  const user = (req as any).user as AuthenticatedUser | undefined;
  if (!user || !user.uid) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid Firebase ID token is required.',
      code: 'AUTH_REQUIRED'
    });
    return;
  }

  const googleAccessToken = String(req.headers['x-google-access-token'] || '');
  const result = await verifyWorkspaceConnectionsForUser({
    user,
    googleAccessToken
  });
  res.status(result.statusCode).json(result.body);
}
