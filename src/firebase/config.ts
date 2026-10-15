import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
  Firestore
} from 'firebase/firestore';

// Prevent transient connection/offline warnings from polluting browser console
try {
  setLogLevel('silent');
} catch {}

const firebaseConfig = {
  projectId: "jovial-archive-442604-g0",
  appId: "1:232641024182:web:98191c4fbcab28d7ce9617",
  apiKey: "AIzaSyDg8qS9kr_9W9STYvBUAoelk0D4nikK2Rc",
  authDomain: "jovial-archive-442604-g0.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-studypulseapp-6f0470ef-a3bd-4e16-9b4a-cfa848aefb6a",
  storageBucket: "jovial-archive-442604-g0.appspot.com",
  messagingSenderId: "232641024182"
};

export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      experimentalForceLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  try {
    dbInstance = initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = dbInstance;

