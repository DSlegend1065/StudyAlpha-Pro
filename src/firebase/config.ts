import { initializeApp, getApps } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  projectId: "ai-studio-studypulseapp-6f0470ef-a3bd-4e16-9b4a-cfa848aefb6a",
  databaseId: "ai-studio-studypulseapp-6f0470ef-a3bd-4e16-9b4a-cfa848aefb6a"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const db = getFirestore(app);
