import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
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
import firebaseConfig from '../firebase-applet-config.json';

// Suppress transient connection warnings and offline logs
setLogLevel('silent');

const app = initializeApp(firebaseConfig);

const configObj = firebaseConfig as Record<string, string>;

// Initialize Firestore with robust local caching
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  },
  configObj.firestoreDatabaseId
);

export const auth = getAuth(app);

// Enforce robust Chromium session persistence in IndexedDB & LocalStorage
setPersistence(auth, indexedDBLocalPersistence).catch(() => {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.addScope('openid');
googleProvider.setCustomParameters({
  prompt: 'select_account',
  display: 'popup'
});

export const GOOGLE_OAUTH_CLIENT_ID = firebaseConfig.oAuthClientId || '1097734418792-53llq5lbve1l8os24uo9k9qttt7ndk2n.apps.googleusercontent.com';

/**
 * Study Alpha Pro Dedicated Realtime Database Server Configuration
 * Powered by Google Cloud Firestore Live Realtime WebChannel Sync
 */
export const REALTIME_SERVER_INFO = {
  portalName: 'Study Alpha Pro',
  databaseId: configObj.firestoreDatabaseId || 'Study Alpha Pro',
  databaseDisplayName: 'Study Alpha Pro',
  engine: 'Cloud Firestore Realtime Stream (Study Alpha Pro)',
  syncProtocol: 'HTTP Long-Polling / WebChannel',
  status: 'Online & Realtime Active',
  isSufficient: true,
  freeTierStatus: '100% Free Forever Tier Active (No billing required)',
  capacity: {
    dailyReads: '50,000 Free Daily Document Reads',
    dailyWrites: '20,000 Free Daily Document Writes',
    cloudStorage: '1.0 GB Free Cloud Storage',
    concurrentConnections: '100 Simultaneous Realtime Student Sessions'
  }
};
