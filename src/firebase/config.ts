import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  enableNetwork,
  setLogLevel,
  doc,
  getDocFromServer,
  Firestore
} from 'firebase/firestore';
import { getDatabase, Database } from 'firebase/database';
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
export const preferredAuthDomain = canPreferSameOriginAuthHost()
  ? window.location.host
  : firebaseAppletConfig.authDomain;

export let sameOriginAuthProxyVerified = false;

export const firebaseConfig = {
  ...firebaseAppletConfig,
  authDomain: preferredAuthDomain
};

export const app: FirebaseApp =
  getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);

// Enterprise Firestore using provisioned firestoreDatabaseId.
// Uses experimentalForceLongPolling + memoryLocalCache() so embedded iframes, mobile carriers,
// and strict proxies never drop Firestore's WebChannel stream with false "client is offline" errors.
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
      experimentalLongPollingOptions: {
        timeoutSeconds: 15
      },
      localCache: memoryLocalCache()
    },
    firebaseAppletConfig.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firebaseAppletConfig.firestoreDatabaseId);
}

export const db: Firestore = dbInstance;

// Firebase Auth with persistent local browser session
export const auth: Auth = getAuth(app);
if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  // Verify whether local /__/auth/iframe proxy is active; fall back to firebaseapp.com if static host serves SPA HTML
  if (canPreferSameOriginAuthHost()) {
    fetch('/__/auth/iframe', { method: 'GET', cache: 'no-store' })
      .then(async (res) => {
        const text = res.ok ? await res.text() : '';
        if (res.ok && text.includes('fireauth.iframe.AuthRelay')) {
          sameOriginAuthProxyVerified = true;
          (auth.config as { authDomain?: string }).authDomain = window.location.host;
        } else {
          sameOriginAuthProxyVerified = false;
          (auth.config as { authDomain?: string }).authDomain = firebaseAppletConfig.authDomain;
        }
      })
      .catch(() => {
        sameOriginAuthProxyVerified = false;
        (auth.config as { authDomain?: string }).authDomain = firebaseAppletConfig.authDomain;
      });
  }
}

// Secondary RTDB app for 20,000 Device Keys sync (preserves existing RTDB database)
const legacyRtdbConfig = {
  apiKey: firebaseAppletConfig.apiKey,
  authDomain: firebaseAppletConfig.authDomain,
  databaseURL: 'https://study-alpha-pro-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'study-alpha-pro',
  storageBucket: 'study-alpha-pro.firebasestorage.app',
  messagingSenderId: '37020698161',
  appId: '1:37020698161:web:f419bf302a1faf8b22f710'
};

let rtdbInstance: Database | null = null;
try {
  const rtdbApp =
    getApps().find((a) => a.name === 'rtdb-keys-bridge') ||
    initializeApp(legacyRtdbConfig, 'rtdb-keys-bridge');
  rtdbInstance = getDatabase(rtdbApp);
} catch {
  rtdbInstance = null;
}

export const rtdb: Database | null = rtdbInstance;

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
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Direct Firestore REST probe to distinguish a real Firebase configuration error
// from a transient WebChannel/iframe network settle delay
async function verifyFirestoreConfigReachable(): Promise<boolean> {
  if (!firebaseAppletConfig.projectId || !firebaseAppletConfig.firestoreDatabaseId || !firebaseAppletConfig.apiKey) {
    return false;
  }
  try {
    const restUrl =
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseAppletConfig.projectId)}` +
      `/databases/${encodeURIComponent(firebaseAppletConfig.firestoreDatabaseId)}` +
      `/documents/test/connection?key=${encodeURIComponent(firebaseAppletConfig.apiKey)}`;
    const res = await fetch(restUrl, { method: 'GET', cache: 'no-store' });
    // 200 (doc exists) or 404 (doc absent, rules allowed get) confirms projectId, apiKey, databaseId, and rules are valid
    return res.status === 200 || res.status === 404;
  } catch {
    return false;
  }
}

// Startup Firestore connection validation with enableNetwork recovery & progressive backoff
export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const probe = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  };

  const retryDelaysMs = [1200, 2800];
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
        await enableNetwork(db).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
    }
  }

  if (
    lastError instanceof Error &&
    lastError.message.includes('the client is offline') &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  ) {
    const configValid = await verifyFirestoreConfigReachable();
    if (!configValid) {
      console.error('Please check your Firebase configuration.');
    } else {
      await enableNetwork(db).catch(() => {});
      return true;
    }
  }
  return false;
}

if (typeof window !== 'undefined') {
  testFirestoreConnection().catch(() => {});
}
