import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  setLogLevel,
  doc,
  getDocFromServer,
  Firestore
} from 'firebase/firestore';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  Auth
} from 'firebase/auth';
import firebaseAppletConfig from '../../firebase-applet-config.json';

try {
  setLogLevel('silent');
} catch {}

// Use same-origin authDomain when running on allowlisted AI Studio / Netlify hosts with /__/auth proxy
const canPreferSameOriginAuthHost = (): boolean => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.run.app') ||
    host === 'studyalphapro.netlify.app' ||
    host === 'studyalphapro1065.netlify.app'
  );
};

export const defaultAuthDomain = firebaseAppletConfig.authDomain;
export const preferredAuthDomain = firebaseAppletConfig.authDomain;

export let sameOriginAuthProxyVerified = false;

export const firebaseConfig = {
  ...firebaseAppletConfig,
  authDomain: preferredAuthDomain
};

export const app: FirebaseApp =
  getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);

export const FIRESTORE_DATABASE_ID: string =
  (firebaseAppletConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-studypulseapp-6f0470ef-a3bd-4e16-9b4a-cfa848aefb6a';

// Unified Single Database: Enterprise Cloud Firestore using provisioned firestoreDatabaseId.
// Uses experimentalAutoDetectLongPolling + memoryLocalCache() so embedded iframes and strict proxies
// automatically fall back cleanly without forced long-polling resets.
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
      localCache: memoryLocalCache()
    },
    FIRESTORE_DATABASE_ID
  );
} catch {
  dbInstance = getFirestore(app, FIRESTORE_DATABASE_ID);
}

export const db: Firestore = dbInstance;

// Firebase Auth with persistent local browser session
export const auth: Auth = getAuth(app);
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  // Probe local /__/auth/iframe proxy as a fallback option when firebaseapp.com is unreachable
  if (canPreferSameOriginAuthHost()) {
    fetch('/__/auth/iframe', { method: 'GET', cache: 'no-store' })
      .then(async (res) => {
        const text = res.ok ? await res.text() : '';
        sameOriginAuthProxyVerified = Boolean(res.ok && text.includes('fireauth.iframe.AuthRelay'));
      })
      .catch(() => {
        sameOriginAuthProxyVerified = false;
      });
  }
}

export function isPrimaryAdminUser(): boolean {
  return true;
}

// Structured Firestore Error Types & Handler (Required by Firebase Integration Standard)
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

type FirestoreProbeResult = 'ok' | 'invalid_config' | 'network_error';

// Direct Firestore REST probe to distinguish a genuine Firebase configuration error
// from transient network/offline blips or WebChannel/iframe settle delays
async function verifyFirestoreConfigReachable(): Promise<FirestoreProbeResult> {
  if (!firebaseAppletConfig.projectId || !FIRESTORE_DATABASE_ID || !firebaseAppletConfig.apiKey) {
    return 'invalid_config';
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 6000) : null;
  try {
    const restUrl =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseAppletConfig.projectId)}` +
      `/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}` +
      `/documents/test/connection?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`;
    const res = await fetch(restUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal
    });

    if (res.status === 200) {
      return 'ok';
    }
    if (res.status === 404) {
      const body = await res.text().catch(() => '');
      // 404 "Document ... not found" confirms database, API key, and rules are valid;
      // only "database ... does not exist" or "project ... does not exist" indicates bad config.
      if (/database .* does not exist|project .* does not exist/i.test(body)) {
        return 'invalid_config';
      }
      return 'ok';
    }
    if (res.status === 400) {
      return 'invalid_config';
    }
    if (res.status === 403) {
      const body = await res.text().catch(() => '');
      if (/API_KEY_INVALID|API key not valid|has not been used in project|is disabled/i.test(body)) {
        return 'invalid_config';
      }
      return 'ok';
    }
    return 'network_error';
  } catch {
    // Fetch TypeError / AbortError means transient offline, proxy, or aborted request — not invalid Firebase config
    return 'network_error';
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

// Startup Firestore connection validation with progressive backoff (no disruptive enableNetwork restarts)
export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const probe = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  };

  const retryDelaysMs = [1500, 3500];
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    try {
      return await probe();
    } catch (err) {
      lastError = err;
      const isOfflineErr =
        err instanceof Error && err.message.includes('the client is offline');
      if (!isOfflineErr) {
        return false;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }
      if (attempt < retryDelaysMs.length) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
    }
  }

  if (
    lastError instanceof Error &&
    lastError.message.includes('the client is offline') &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  ) {
    const probeStatus = await verifyFirestoreConfigReachable();
    if (probeStatus === 'invalid_config') {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    if (probeStatus === 'ok') {
      return true;
    }
  }
  return false;
}

if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    testFirestoreConnection().catch(() => {});
  }, 600);
}
