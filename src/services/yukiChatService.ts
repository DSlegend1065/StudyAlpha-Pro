import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase/config';

export type YukiChatMode = 'solve' | 'simple' | 'board_exam' | 'quiz' | 'casual';

export interface YukiChatRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userPhotoURL?: string | null;
  title: string;
  subject: string;
  mode: YukiChatMode;
  messageCount: number;
  lastMessagePreview?: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface YukiMessageRecord {
  id: string;
  chatId: string;
  userId: string;
  role: 'user' | 'model';
  text: string;
  generatedImageUrl?: string | null;
  generatedImagePrompt?: string | null;
  createdAtMs: number;
}

const LEGACY_LOCAL_CHAT_STORAGE_KEYS = [
  'study_alpha_student_ai_chats_v1',
  'study_alpha_ai_voice_indicator_v1'
];

export function purgeLegacyLocalAiChats(): void {
  try {
    for (const key of LEGACY_LOCAL_CHAT_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function safeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return cleaned || `id_${Date.now()}`;
}

function toMillis(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

function normalizeMode(raw: unknown): YukiChatMode {
  if (raw === 'simple' || raw === 'board_exam' || raw === 'quiz' || raw === 'casual') {
    return raw;
  }
  return 'solve';
}

export function createYukiChatId(userId: string): string {
  const uidPart = safeFirestoreId(userId).slice(0, 18);
  const rand = Math.random().toString(36).slice(2, 8);
  return safeFirestoreId(`yuki_${uidPart}_${Date.now()}_${rand}`);
}

export function createYukiMessageId(prefix: 'u' | 'y'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return safeFirestoreId(`${prefix}_${Date.now()}_${rand}`);
}

export async function ensureYukiChatSession(params: {
  chatId: string;
  user: User;
  title: string;
  subject: string;
  mode: YukiChatMode;
  messageCount: number;
  lastMessagePreview: string;
  isNew: boolean;
}): Promise<void> {
  const chatId = safeFirestoreId(params.chatId);
  const chatRef = doc(db, 'yukiChats', chatId);
  const safeTitle = (params.title || 'New chat with Ruuhhhhiiii').trim().slice(0, 115) || 'New chat with Ruuhhhhiiii';
  const safeSubject = (params.subject || 'All Subjects').trim().slice(0, 60) || 'All Subjects';
  const safePreview = (params.lastMessagePreview || '').trim().slice(0, 250);
  const safeName = (params.user.displayName || params.user.email?.split('@')[0] || 'Student')
    .trim()
    .slice(0, 115);
  const safeEmail = (params.user.email || 'user@studyalpha.app').trim().slice(0, 250);
  const safePhoto = params.user.photoURL ? params.user.photoURL.slice(0, 500) : null;

  try {
    if (params.isNew) {
      await setDoc(chatRef, {
        id: chatId,
        userId: safeFirestoreId(params.user.uid),
        userEmail: safeEmail,
        userName: safeName,
        userPhotoURL: safePhoto,
        title: safeTitle,
        subject: safeSubject,
        mode: normalizeMode(params.mode),
        messageCount: Math.max(0, Math.min(5000, Math.floor(params.messageCount))),
        lastMessagePreview: safePreview || null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(chatRef, {
        title: safeTitle,
        subject: safeSubject,
        mode: normalizeMode(params.mode),
        messageCount: Math.max(0, Math.min(5000, Math.floor(params.messageCount))),
        lastMessagePreview: safePreview || null,
        userName: safeName,
        userPhotoURL: safePhoto,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, params.isNew ? OperationType.CREATE : OperationType.UPDATE, `yukiChats/${chatId}`);
  }
}

export async function appendYukiChatMessage(params: {
  chatId: string;
  messageId: string;
  userId: string;
  role: 'user' | 'model';
  text: string;
  generatedImageUrl?: string | null;
  generatedImagePrompt?: string | null;
}): Promise<void> {
  const chatId = safeFirestoreId(params.chatId);
  const messageId = safeFirestoreId(params.messageId);
  const msgRef = doc(db, 'yukiChats', chatId, 'messages', messageId);

  const safeImageUrl =
    params.generatedImageUrl && params.generatedImageUrl.length <= 215000
      ? params.generatedImageUrl
      : null;
  const safeImagePrompt = params.generatedImagePrompt
    ? params.generatedImagePrompt.trim().slice(0, 490)
    : null;

  try {
    await setDoc(msgRef, {
      id: messageId,
      chatId,
      userId: safeFirestoreId(params.userId),
      role: params.role,
      text: (params.text || '').slice(0, 11800),
      generatedImageUrl: safeImageUrl,
      generatedImagePrompt: safeImagePrompt,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `yukiChats/${chatId}/messages/${messageId}`);
  }
}

/**
 * Strictly isolated per-user fetch: returns ONLY chats owned by the signed-in userId.
 */
export async function fetchUserOwnYukiChats(userId: string): Promise<YukiChatRecord[]> {
  const uid = safeFirestoreId(userId);
  const q = query(collection(db, 'yukiChats'), where('userId', '==', uid), limit(30));
  try {
    const snap = await getDocs(q);
    const items: YukiChatRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId || uid),
        userEmail: String(data.userEmail || ''),
        userName: String(data.userName || 'Student'),
        userPhotoURL: typeof data.userPhotoURL === 'string' ? data.userPhotoURL : null,
        title: String(data.title || 'Chat with Ruuhhhhiiii'),
        subject: String(data.subject || 'All Subjects'),
        mode: normalizeMode(data.mode),
        messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        lastMessagePreview: typeof data.lastMessagePreview === 'string' ? data.lastMessagePreview : null,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt)
      };
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'yukiChats');
  }
}

/**
 * Fetches messages for a specific chat (Firestore rules enforce owner OR admin only).
 */
export async function fetchYukiChatMessages(chatId: string, ownerUserId?: string): Promise<YukiMessageRecord[]> {
  const safeChatId = safeFirestoreId(chatId);
  const colRef = collection(db, 'yukiChats', safeChatId, 'messages');
  const q = ownerUserId
    ? query(colRef, where('userId', '==', safeFirestoreId(ownerUserId)), limit(80))
    : query(colRef, limit(80));
  try {
    const snap = await getDocs(q);
    const items: YukiMessageRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        chatId: safeChatId,
        userId: String(data.userId || ''),
        role: data.role === 'model' ? 'model' : 'user',
        text: String(data.text || ''),
        generatedImageUrl: typeof data.generatedImageUrl === 'string' ? data.generatedImageUrl : null,
        generatedImagePrompt: typeof data.generatedImagePrompt === 'string' ? data.generatedImagePrompt : null,
        createdAtMs: toMillis(data.createdAt)
      };
    });
    return items.sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `yukiChats/${safeChatId}/messages`);
  }
}

/**
 * Admin-only global fetch: lists all users' Yuki chats inside Admin Portal.
 * Enforced by Firestore rules (non-admin requests receive PERMISSION_DENIED).
 */
export async function fetchAllUsersYukiChatsForAdmin(): Promise<YukiChatRecord[]> {
  const q = query(collection(db, 'yukiChats'), limit(120));
  try {
    const snap = await getDocs(q);
    const items: YukiChatRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId || ''),
        userEmail: String(data.userEmail || ''),
        userName: String(data.userName || 'Student'),
        userPhotoURL: typeof data.userPhotoURL === 'string' ? data.userPhotoURL : null,
        title: String(data.title || 'Chat with Ruuhhhhiiii'),
        subject: String(data.subject || 'All Subjects'),
        mode: normalizeMode(data.mode),
        messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        lastMessagePreview: typeof data.lastMessagePreview === 'string' ? data.lastMessagePreview : null,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt)
      };
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'yukiChats');
  }
}

export async function deleteYukiChatAndMessages(chatId: string, ownerUserId?: string): Promise<void> {
  const safeChatId = safeFirestoreId(chatId);
  try {
    const msgs = await fetchYukiChatMessages(safeChatId, ownerUserId);
    for (const m of msgs) {
      await deleteDoc(doc(db, 'yukiChats', safeChatId, 'messages', m.id));
    }
    await deleteDoc(doc(db, 'yukiChats', safeChatId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `yukiChats/${safeChatId}`);
  }
}
