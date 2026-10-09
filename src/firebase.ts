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

// Your web app's Firebase configuration
export const firebaseConfig = {
  apiKey: "AIzaSyBjgeCnY4E8cW6RYuy6wGbVWo-UNXsq760",
  authDomain: "studyalpha-pro.firebaseapp.com",
  projectId: "studyalpha-pro",
  storageBucket: "studyalpha-pro.firebasestorage.app",
  messagingSenderId: "727984144868",
  appId: "1:727984144868:web:cb48dc725f6f1b99b0c7f1",
  measurementId: "G-B23SNNK3F6"
};

// Initialize Firebase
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

// Initialize Cloud Firestore with persistent local cache
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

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
  projectId: 'studyalpha-pro',
  databaseDisplayName: 'Study Alpha Pro (studyalpha-pro)',
  engine: 'Google Cloud Firestore Realtime Engine',
  syncProtocol: 'HTTP Long-Polling / WebChannel',
  status: 'Online & Realtime Active',
  authMethods: ['Google', 'Apple', 'Gmail / Password']
};
