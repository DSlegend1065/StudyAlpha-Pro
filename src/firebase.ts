import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, Analytics } from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel
} from 'firebase/firestore';
import appletConfig from '../firebase-applet-config.json';

// Default Project ID for Study Alpha Pro
export const DEFAULT_PROJECT_ID = 'Study Alpha pro';
export const DEFAULT_FIREBASE_PROJECT_ID = 'Study Alpha pro';

// Your web app's Firebase configuration loaded from firebase-applet-config.json
export const firebaseConfig = {
  apiKey: appletConfig.apiKey,
  authDomain: appletConfig.authDomain,
  projectId: appletConfig.projectId || DEFAULT_PROJECT_ID,
  storageBucket: appletConfig.storageBucket,
  messagingSenderId: appletConfig.messagingSenderId,
  appId: appletConfig.appId,
  measurementId: appletConfig.measurementId || ""
};

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

// Initialize Firebase Analytics (safe for browser environments)
export let analytics: Analytics | null = null;
if (typeof window !== 'undefined') {
  isSupported().then((supported) => {
    if (supported) {
      analytics = getAnalytics(app);
    }
  }).catch(() => {});
}

// Suppress transient offline logs in dev console
setLogLevel('silent');

// Initialize Cloud Firestore with persistent local cache and target database ID
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    }),
    ignoreUndefinedProperties: true
  },
  appletConfig.firestoreDatabaseId
);

// Initialize Firebase Auth
export const auth = getAuth(app);

// Enforce robust Chromium session persistence in IndexedDB & LocalStorage
setPersistence(auth, indexedDBLocalPersistence).catch(() => {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
});

// 1. Google Authentication Provider
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.addScope('openid');
googleProvider.setCustomParameters({
  prompt: 'select_account',
  display: 'popup'
});

// 2. Apple Authentication Provider
export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');
appleProvider.setCustomParameters({
  locale: 'en'
});

/**
 * Study Alpha Pro Live Realtime Cloud Configuration
 */
export const REALTIME_SERVER_INFO = {
  portalName: 'Study Alpha Pro',
  databaseId: 'studyalpha-pro',
  projectId: 'Study Alpha pro',
  defaultProjectId: 'Study Alpha pro',
  databaseDisplayName: 'Study Alpha pro',
  engine: 'Google Cloud Firestore Realtime Engine',
  syncProtocol: 'HTTP Long-Polling / WebChannel',
  status: 'Online & Realtime Active',
  authMethods: ['Google', 'Apple', 'Gmail / Password']
};
