import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type QuerySnapshot,
  type QueryDocumentSnapshot,
  type DocumentData,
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

export type FirestorePageCursor = QueryDocumentSnapshot<DocumentData> | null;

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: FirestorePageCursor;
  hasMore: boolean;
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

function isMissingIndexError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index') || msg.includes('failed-precondition');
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

function mapChatDoc(d: QueryDocumentSnapshot<DocumentData>, fallbackUid = ''): YukiChatRecord {
  const data = d.data();
  return {
    id: d.id,
    userId: String(data.userId || fallbackUid),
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
}

function mapMessageDoc(d: QueryDocumentSnapshot<DocumentData>, safeChatId: string): YukiMessageRecord {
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
 * Strictly isolated per-user cursor-paginated fetch (uses composite index: userId ASC, updatedAt DESC,
 * with automatic fallback to single-field userId query if composite index is not provisioned yet).
 */
export async function fetchUserOwnYukiChatsPage(
  userId: string,
  pageSize = 15,
  cursor: FirestorePageCursor = null
): Promise<PaginatedResult<YukiChatRecord>> {
  const uid = safeFirestoreId(userId);
  const colRef = collection(db, 'yukiChats');
  const constraints = cursor
    ? [where('userId', '==', uid), orderBy('updatedAt', 'desc'), startAfter(cursor), limit(pageSize)]
    : [where('userId', '==', uid), orderBy('updatedAt', 'desc'), limit(pageSize)];
  const q = query(colRef, ...constraints);
  try {
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapChatDoc(d, uid));
    const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      nextCursor,
      hasMore: snap.docs.length === pageSize
    };
  } catch (err) {
    if (isMissingIndexError(err)) {
      try {
        const fallbackConstraints = cursor
          ? [where('userId', '==', uid), startAfter(cursor), limit(pageSize)]
          : [where('userId', '==', uid), limit(pageSize)];
        const fallbackSnap = await getDocs(query(colRef, ...fallbackConstraints));
        const items = fallbackSnap.docs
          .map((d) => mapChatDoc(d, uid))
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        const nextCursor =
          fallbackSnap.docs.length > 0 ? fallbackSnap.docs[fallbackSnap.docs.length - 1] : null;
        return {
          items,
          nextCursor,
          hasMore: fallbackSnap.docs.length === pageSize
        };
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'yukiChats');
      }
    }
    handleFirestoreError(err, OperationType.LIST, 'yukiChats');
  }
}

export async function fetchUserOwnYukiChats(userId: string): Promise<YukiChatRecord[]> {
  const res = await fetchUserOwnYukiChatsPage(userId, 15, null);
  return res.items;
}

/**
 * Cursor-paginated message fetch (latest page first in Firestore via createdAt DESC,
 * reversed to chronological ASC for rendering, with automatic fallback to single-field userId query).
 */
export async function fetchYukiChatMessagesPage(
  chatId: string,
  ownerUserId?: string,
  pageSize = 30,
  cursor: FirestorePageCursor = null
): Promise<PaginatedResult<YukiMessageRecord>> {
  const safeChatId = safeFirestoreId(chatId);
  const colRef = collection(db, 'yukiChats', safeChatId, 'messages');
  const baseConstraints = ownerUserId
    ? [where('userId', '==', safeFirestoreId(ownerUserId)), orderBy('createdAt', 'desc')]
    : [orderBy('createdAt', 'desc')];
  const q = cursor
    ? query(colRef, ...baseConstraints, startAfter(cursor), limit(pageSize))
    : query(colRef, ...baseConstraints, limit(pageSize));
  try {
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapMessageDoc(d, safeChatId)).reverse();
    const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      nextCursor,
      hasMore: snap.docs.length === pageSize
    };
  } catch (err) {
    if (isMissingIndexError(err) && ownerUserId) {
      try {
        const safeUid = safeFirestoreId(ownerUserId);
        const fallbackQ = cursor
          ? query(colRef, where('userId', '==', safeUid), startAfter(cursor), limit(pageSize))
          : query(colRef, where('userId', '==', safeUid), limit(pageSize));
        const fallbackSnap = await getDocs(fallbackQ);
        const items = fallbackSnap.docs
          .map((d) => mapMessageDoc(d, safeChatId))
          .sort((a, b) => a.createdAtMs - b.createdAtMs);
        const nextCursor =
          fallbackSnap.docs.length > 0 ? fallbackSnap.docs[fallbackSnap.docs.length - 1] : null;
        return {
          items,
          nextCursor,
          hasMore: fallbackSnap.docs.length === pageSize
        };
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, `yukiChats/${safeChatId}/messages`);
      }
    }
    handleFirestoreError(err, OperationType.LIST, `yukiChats/${safeChatId}/messages`);
  }
}

export async function fetchYukiChatMessages(
  chatId: string,
  ownerUserId?: string
): Promise<YukiMessageRecord[]> {
  const res = await fetchYukiChatMessagesPage(chatId, ownerUserId, 30, null);
  return res.items;
}

/**
 * Admin-only paginated global fetch of Yuki chats (sorted by updatedAt DESC).
 */
export async function fetchAllUsersYukiChatsForAdminPage(
  pageSize = 25,
  cursor: FirestorePageCursor = null
): Promise<PaginatedResult<YukiChatRecord>> {
  const colRef = collection(db, 'yukiChats');
  const q = cursor
    ? query(colRef, orderBy('updatedAt', 'desc'), startAfter(cursor), limit(pageSize))
    : query(colRef, orderBy('updatedAt', 'desc'), limit(pageSize));
  try {
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapChatDoc(d));
    const nextCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      nextCursor,
      hasMore: snap.docs.length === pageSize
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'yukiChats');
  }
}

export async function fetchAllUsersYukiChatsForAdmin(): Promise<YukiChatRecord[]> {
  const res = await fetchAllUsersYukiChatsForAdminPage(25, null);
  return res.items;
}

/**
 * Deletes a chat and its messages atomically using chunked writeBatch operations (no composite index needed).
 */
export async function deleteYukiChatAndMessages(chatId: string, ownerUserId?: string): Promise<void> {
  const safeChatId = safeFirestoreId(chatId);
  const colRef = collection(db, 'yukiChats', safeChatId, 'messages');
  try {
    const BATCH_LIMIT = 400;

    while (true) {
      const q: Query<DocumentData> = ownerUserId
        ? query(colRef, where('userId', '==', safeFirestoreId(ownerUserId)), limit(BATCH_LIMIT))
        : query(colRef, limit(BATCH_LIMIT));
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      if (snap.empty) break;

      const batch = writeBatch(db);
      snap.docs.forEach((msgDoc) => {
        batch.delete(msgDoc.ref);
      });
      if (snap.docs.length < BATCH_LIMIT) {
        batch.delete(doc(db, 'yukiChats', safeChatId));
        await batch.commit();
        return;
      }
      await batch.commit();
    }

    const finalBatch = writeBatch(db);
    finalBatch.delete(doc(db, 'yukiChats', safeChatId));
    await finalBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `yukiChats/${safeChatId}`);
  }
}
