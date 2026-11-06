import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, Analytics } from 'firebase/analytics';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
  Firestore
} from 'firebase/firestore';
import { getDatabase, Database } from 'firebase/database';
import { getAuth, Auth } from 'firebase/auth';

// Prevent transient connection/offline warnings from polluting browser console
try {
  setLogLevel('silent');
} catch {}

// Your web app's Firebase configuration
// Connected project: study-alpha-pro
export const firebaseConfig = {
  apiKey: "AIzaSyDkgl7fuWBm7UUTZjvbBRvyHycNZmSmybI",
  authDomain: "study-alpha-pro.firebaseapp.com",
  databaseURL: "https://study-alpha-pro-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "study-alpha-pro",
  storageBucket: "study-alpha-pro.firebasestorage.app",
  messagingSenderId: "37020698161",
  appId: "1:37020698161:web:f419bf302a1faf8b22f710",
  measurementId: "G-5LYPYTD5SX"
};

// Initialize Firebase
export const app: FirebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Analytics safely (supports browser environments & offline)
export let analytics: Analytics | null = null;
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) {
        try {
          analytics = getAnalytics(app);
        } catch (e) {
          console.warn('Firebase analytics initialization skipped:', e);
        }
      }
    })
    .catch(() => {});
}

// Initialize Firestore with robust local caching & long-polling resilience
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(app, {
    experimentalForceLongPolling: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch {
  try {
    dbInstance = initializeFirestore(app, {
      experimentalForceLongPolling: true
    });
  } catch {
    dbInstance = getFirestore(app);
  }
}

export const db: Firestore = dbInstance;

// Realtime Database instance
let rtdbInstance: Database | null = null;
try {
  rtdbInstance = getDatabase(app);
} catch (e) {
  // Graceful fallback
}

export const rtdb: Database | null = rtdbInstance;

// Firebase Auth instance
export const auth: Auth = getAuth(app);

