import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut, 
  User 
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App singleton
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = {
  OPENID: 'openid',
  EMAIL: 'email',
  PROFILE: 'profile',
  GMAIL: 'https://www.googleapis.com/auth/gmail.readonly',
  CALENDAR: 'https://www.googleapis.com/auth/calendar.events.readonly',
  CALENDAR_WRITE: 'https://www.googleapis.com/auth/calendar.events',
  CALENDAR_READONLY: 'https://www.googleapis.com/auth/calendar.readonly',
  DRIVE_READONLY: 'https://www.googleapis.com/auth/drive.readonly'
};

// Unified mandatory scopes requested upfront during initial "Continue with Google" onboarding.
// Covers identity + Gmail + Google Calendar (read/list/schedule) + Google Drive (list & content analysis).
export const ALL_SCOPES = [
  WORKSPACE_SCOPES.OPENID,
  WORKSPACE_SCOPES.EMAIL,
  WORKSPACE_SCOPES.PROFILE,
  WORKSPACE_SCOPES.GMAIL,
  WORKSPACE_SCOPES.CALENDAR,
  WORKSPACE_SCOPES.CALENDAR_WRITE,
  WORKSPACE_SCOPES.CALENDAR_READONLY,
  WORKSPACE_SCOPES.DRIVE_READONLY
];

// Flag to track ongoing sign in flow
let isSigningIn = false;

// STRICT MULTI-USER IN-MEMORY TOKEN CACHING:
// Access tokens are bound exclusively to the authenticated user's Firebase UID.
// Tokens are NEVER stored in localStorage or sessionStorage, and are instantly purged
// when the user signs out, switches accounts, or the session ends.
let cachedTokenUserUid: string | null = null;
let cachedAccessToken: string | null = null;
let grantedScopes: string[] = [];

export interface AuthState {
  user: User | null;
  accessToken: string | null;
  grantedScopes: string[];
  isAuthenticated: boolean;
  isLoading: boolean;
  error?: string | null;
}

export interface GoogleTokenInfoResult {
  valid: boolean;
  scopes: string[];
  email?: string;
  emailVerified?: boolean;
  sub?: string;
  expiresIn?: number;
  error?: string;
}

/**
 * Queries Google's tokeninfo endpoint to inspect exact granted scopes, validity, and token owner.
 * Never fabricates granted scopes when Google rejects or expires the token.
 */
export async function fetchTokenInfoFromGoogle(accessToken: string): Promise<GoogleTokenInfoResult> {
  if (!accessToken) {
    return { valid: false, scopes: [], error: 'Missing Google OAuth access token.' };
  }
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!res.ok) {
      if (res.status === 400 || res.status === 401) {
        grantedScopes = [];
      }
      return {
        valid: false,
        scopes: [],
        error:
          res.status === 400 || res.status === 401
            ? 'Google OAuth access token is expired, invalid, or revoked.'
            : `Google token verification failed (HTTP ${res.status}).`
      };
    }
    const data = await res.json();
    const parsedScopes =
      typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : [];
    grantedScopes = parsedScopes;
    return {
      valid: true,
      scopes: parsedScopes,
      email: typeof data.email === 'string' ? data.email : undefined,
      emailVerified:
        data.email_verified === true || data.email_verified === 'true',
      sub: typeof data.sub === 'string' ? data.sub : undefined,
      expiresIn: data.expires_in ? Number(data.expires_in) : undefined
    };
  } catch (err: any) {
    return {
      valid: false,
      scopes: [...grantedScopes],
      error: err?.message || 'Network error while verifying Google OAuth token.'
    };
  }
}

/**
 * Queries Google's tokeninfo endpoint to inspect the exact OAuth scopes granted to an access token.
 */
export async function verifyGrantedScopesFromGoogle(accessToken: string): Promise<string[]> {
  const info = await fetchTokenInfoFromGoogle(accessToken);
  if (info.valid) {
    return info.scopes;
  }
  return [];
}

/**
 * Initialize auth listener with strict multi-user UID validation.
 * Access tokens are cleared immediately if the active user changes or signs out.
 */
export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      // Security check: If cached token belonged to a previous/different user, purge it immediately
      if (cachedTokenUserUid && cachedTokenUserUid !== user.uid) {
        cachedAccessToken = null;
        cachedTokenUserUid = null;
        grantedScopes = [];
      }

      if (cachedAccessToken && cachedTokenUserUid === user.uid) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        // User session exists in Firebase, but Google Workspace OAuth token requires explicit grant
        if (onAuthSuccess) onAuthSuccess(user, null);
      }
    } else {
      // User signed out: Wipe all in-memory token state immediately
      cachedAccessToken = null;
      cachedTokenUserUid = null;
      grantedScopes = [];
      if (onAuthFailure) onAuthFailure();
    }
  });
};

let activeSignInPromise: Promise<{ user: User; accessToken: string } | null> | null = null;

/**
 * Translates Firebase / Google OAuth error codes into clear, honest user-facing messages.
 */
export function formatGoogleAuthError(error: any): string {
  const code = String(error?.code || '');
  const message = String(error?.message || '');

  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the Google sign-in popup. Please allow popups for this site and click "Continue with Google" again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This preview or hosting domain is not authorized in Firebase Authentication yet. Add this domain under Firebase Console > Authentication > Settings > Authorized domains.';
  }
  if (message.includes('access_denied') || code === 'auth/operation-not-allowed') {
    return 'Google OAuth access was denied. If DAYFLOW is in Google Cloud Testing mode, your account must be listed as a Test User or the OAuth consent screen must be published.';
  }
  if (message.includes('admin_policy_enforced') || message.includes('org_internal')) {
    return 'Access is restricted by your Google Workspace organization administrator policy. Contact your Workspace admin to allow DAYFLOW.';
  }
  return message || 'Google authentication could not be completed. Please try again.';
}

/**
 * Perform Google Sign-In with popup.
 * Requests all mandatory unified Google Workspace scopes during initial onboarding.
 * Binds the resulting OAuth token exclusively to the authenticated user's UID.
 */
export const googleSignIn = async (
  scopesToRequest: string[] = ALL_SCOPES,
  options?: { loginHint?: string; prompt?: 'select_account' | 'consent' | 'consent select_account' }
): Promise<{ user: User; accessToken: string } | null> => {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  activeSignInPromise = (async () => {
    try {
      isSigningIn = true;
      const provider = new GoogleAuthProvider();
      const customParams: Record<string, string> = {
        prompt: options?.prompt || 'select_account',
        include_granted_scopes: 'true'
      };
      if (options?.loginHint) {
        customParams.login_hint = options.loginHint;
      }
      provider.setCustomParameters(customParams);

      // Deduplicate scopes (excluding bare openid/email/profile from addScope where Firebase includes them,
      // while safely keeping Workspace scopes explicitly added)
      const uniqueScopes = Array.from(new Set(scopesToRequest));
      uniqueScopes.forEach(scope => {
        if (scope !== 'openid') {
          provider.addScope(scope);
        }
      });

      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);

      if (!credential?.accessToken) {
        throw new Error('Google authentication succeeded, but no Workspace OAuth access token was returned. Please retry and grant all required permissions.');
      }

      // Security: Bind token strictly to this user's unique Firebase UID
      cachedTokenUserUid = result.user.uid;
      cachedAccessToken = credential.accessToken;
      // Do NOT assume all requested scopes were granted — inspect Google's actual granted scope list!
      grantedScopes = [];

      await verifyGrantedScopesFromGoogle(cachedAccessToken);

      return { user: result.user, accessToken: cachedAccessToken };
    } catch (error: any) {
      if (
        error?.code === 'auth/popup-closed-by-user' ||
        error?.code === 'auth/cancelled-popup-request'
      ) {
        return null;
      }
      throw new Error(formatGoogleAuthError(error));
    } finally {
      isSigningIn = false;
      activeSignInPromise = null;
    }
  })();

  return activeSignInPromise;
};

/**
 * Re-prompts the currently signed-in Google account with prompt='consent' to authorize all mandatory scopes
 * (or specific additional scopes).
 */
export const requestAdditionalWorkspaceScopes = async (
  additionalScopes: string[] = ALL_SCOPES
): Promise<{ user: User; accessToken: string; grantedScopes: string[] } | null> => {
  const currentUser = auth.currentUser;
  const combinedScopes = Array.from(new Set([...ALL_SCOPES, ...additionalScopes]));

  const res = await googleSignIn(combinedScopes, {
    loginHint: currentUser?.email || undefined,
    prompt: 'consent'
  });

  if (!res) return null;
  return {
    user: res.user,
    accessToken: res.accessToken,
    grantedScopes: [...grantedScopes]
  };
};

/**
 * Invalidates the in-memory Google OAuth access token (e.g., on HTTP 401/403 revocation or service disconnect)
 * without wiping Firebase user identity unless user switches accounts or signs out.
 */
export const invalidateCachedAccessToken = (): void => {
  cachedAccessToken = null;
  cachedTokenUserUid = null;
  grantedScopes = [];
};

/**
 * Get current in-memory access token with optional UID verification.
 * Guarantees that token cannot be accessed by a different user session.
 */
export const getAccessToken = (expectedUid?: string): string | null => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    cachedAccessToken = null;
    cachedTokenUserUid = null;
    return null;
  }

  if (expectedUid && currentUser.uid !== expectedUid) {
    return null;
  }

  if (cachedTokenUserUid && cachedTokenUserUid !== currentUser.uid) {
    cachedAccessToken = null;
    cachedTokenUserUid = null;
    grantedScopes = [];
    return null;
  }

  return cachedAccessToken;
};

/**
 * Get current user's Firebase ID token for authenticating backend requests
 */
export const getIdToken = async (): Promise<string | null> => {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
};

/**
 * Check if a specific scope is granted in this session for the current user
 */
export const hasScope = (scope: string): boolean => {
  return grantedScopes.includes(scope);
};

export const getGrantedScopes = (): string[] => {
  return [...grantedScopes];
};

export const hasRequiredGmailScope = (scopes: string[] = grantedScopes): boolean => {
  return (
    scopes.includes(WORKSPACE_SCOPES.GMAIL) ||
    scopes.includes('https://mail.google.com/')
  );
};

export const hasRequiredCalendarReadScope = (scopes: string[] = grantedScopes): boolean => {
  return (
    scopes.includes(WORKSPACE_SCOPES.CALENDAR) ||
    scopes.includes(WORKSPACE_SCOPES.CALENDAR_WRITE) ||
    scopes.includes(WORKSPACE_SCOPES.CALENDAR_READONLY) ||
    scopes.includes('https://www.googleapis.com/auth/calendar')
  );
};

export const canWriteCalendar = (scopes: string[] = grantedScopes): boolean => {
  return (
    scopes.includes(WORKSPACE_SCOPES.CALENDAR_WRITE) ||
    scopes.includes('https://www.googleapis.com/auth/calendar')
  );
};

export const hasRequiredDriveScope = (scopes: string[] = grantedScopes): boolean => {
  return (
    scopes.includes(WORKSPACE_SCOPES.DRIVE_READONLY) ||
    scopes.includes('https://www.googleapis.com/auth/drive')
  );
};

export const canReadDriveContent = (): boolean => {
  return hasRequiredDriveScope(grantedScopes);
};

/**
 * Secure Logout - completely clears in-memory credentials and purges active user state
 */
export const logout = async (): Promise<void> => {
  try {
    await signOut(auth);
  } catch (err) {
    console.warn("Sign out notice:", err);
  } finally {
    cachedAccessToken = null;
    cachedTokenUserUid = null;
    grantedScopes = [];
    isSigningIn = false;
    activeSignInPromise = null;
  }
};
