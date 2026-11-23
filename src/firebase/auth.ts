import {
  GoogleAuthProvider,
  User,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { getFirebaseAuth, isFirebaseConfigured } from './config';

export interface AuthUserInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface AuthStateSnapshot {
  user: AuthUserInfo | null;
  loading: boolean;
  isConfigured: boolean;
}

export type GoogleSignInResult =
  | { ok: true; user: AuthUserInfo }
  | {
      ok: false;
      code: 'not-configured' | 'popup-blocked' | 'unauthorized-domain' | 'cancelled' | 'error';
      message: string;
    };

const TOKEN_REFRESH_THRESHOLD_MS = 50 * 60 * 1000; // 50 minutes

let currentFirebaseUser: User | null = null;
let cachedIdToken: string | null = null;
let tokenIssuedAt = 0;
let inFlightTokenRefresh: Promise<string | null> | null = null;

function toAuthUserInfo(user: User): AuthUserInfo {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export function getCachedIdToken(): string | null {
  return cachedIdToken;
}

export function getTokenIssuedAt(): number {
  return tokenIssuedAt;
}

/**
 * Proactively refreshes the Firebase ID token when >= 50 minutes have elapsed since last issue,
 * preventing 401 errors on synchronous `keepalive` REST PATCH calls during tab unload.
 */
export async function refreshIdTokenIfNeeded(
  thresholdMs: number = TOKEN_REFRESH_THRESHOLD_MS
): Promise<string | null> {
  if (!currentFirebaseUser) {
    return null;
  }

  const now = Date.now();
  if (cachedIdToken && now - tokenIssuedAt < thresholdMs) {
    return cachedIdToken;
  }

  if (inFlightTokenRefresh) {
    return inFlightTokenRefresh;
  }

  inFlightTokenRefresh = currentFirebaseUser
    .getIdToken(true)
    .then((token) => {
      cachedIdToken = token;
      tokenIssuedAt = Date.now();
      return token;
    })
    .catch((err) => {
      console.warn('[firebase/auth] Proactive ID token refresh failed:', err);
      return cachedIdToken;
    })
    .finally(() => {
      inFlightTokenRefresh = null;
    });

  return inFlightTokenRefresh;
}

/**
 * Subscribes to Firebase `onIdTokenChanged` so both login/logout state and refreshed ID tokens
 * stay synchronized automatically.
 */
export function subscribeAuthState(
  listener: (snapshot: AuthStateSnapshot) => void
): () => void {
  if (!isFirebaseConfigured) {
    listener({ user: null, loading: false, isConfigured: false });
    return () => {};
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    listener({ user: null, loading: false, isConfigured: false });
    return () => {};
  }

  return onIdTokenChanged(auth, async (user) => {
    currentFirebaseUser = user;
    if (user) {
      try {
        const token = await user.getIdToken();
        cachedIdToken = token;
        tokenIssuedAt = Date.now();
      } catch (err) {
        console.warn('[firebase/auth] Failed to cache ID token:', err);
      }
      listener({
        user: toAuthUserInfo(user),
        loading: false,
        isConfigured: true,
      });
    } else {
      cachedIdToken = null;
      tokenIssuedAt = 0;
      listener({
        user: null,
        loading: false,
        isConfigured: true,
      });
    }
  });
}

/**
 * Launches Google sign-in via popup.
 * Handles `auth/popup-blocked` cleanly with an actionable retry prompt rather than relying on
 * `signInWithRedirect`, which often loses sessions under modern third-party cookie restrictions.
 */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (!isFirebaseConfigured) {
    return {
      ok: false,
      code: 'not-configured',
      message: 'Firebase 환경변수가 설정되지 않아 로컬 전용 모드로 동작 중입니다.',
    };
  }

  const auth = getFirebaseAuth();
  if (!auth) {
    return {
      ok: false,
      code: 'not-configured',
      message: 'Firebase Auth를 초기화할 수 없습니다.',
    };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const cred = await signInWithPopup(auth, provider);
    currentFirebaseUser = cred.user;
    try {
      cachedIdToken = await cred.user.getIdToken();
      tokenIssuedAt = Date.now();
    } catch {
      // onIdTokenChanged will also sync token
    }
    return { ok: true, user: toAuthUserInfo(cred.user) };
  } catch (err: unknown) {
    const errorCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (errorCode === 'auth/popup-blocked') {
      return {
        ok: false,
        code: 'popup-blocked',
        message:
          '브라우저 팝업이 차단되었습니다. 주소창에서 팝업 차단을 해제한 뒤 [다시 시도]를 눌러주세요.',
      };
    }

    if (errorCode === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'unknown';
      return {
        ok: false,
        code: 'unauthorized-domain',
        message: `현재 도메인(${host})이 Firebase 허용 도메인에 등록되지 않았습니다. Firebase Console → Authentication → Settings → Authorized domains에 추가해주세요.`,
      };
    }

    if (
      errorCode === 'auth/popup-closed-by-user' ||
      errorCode === 'auth/cancelled-popup-request'
    ) {
      return {
        ok: false,
        code: 'cancelled',
        message: '로그인이 취소되었습니다.',
      };
    }

    const message =
      err instanceof Error ? err.message : 'Google 로그인 중 알 수 없는 오류가 발생했습니다.';
    return {
      ok: false,
      code: 'error',
      message,
    };
  }
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  currentFirebaseUser = null;
  cachedIdToken = null;
  tokenIssuedAt = 0;
  if (auth) {
    await signOut(auth);
  }
}
