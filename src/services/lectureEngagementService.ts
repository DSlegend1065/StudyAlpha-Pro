import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { getOrCreateRecognizedDeviceId } from './authAndDeviceService';
import { detectDeviceMetadata, getPublicDeviceName } from '../utils/deviceKeyVerification';
import { getPublicDeviceProfileIdentity } from './deviceProfileService';

export interface LectureStats {
  materialId: string;
  viewCount: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  updatedAt: number;
}

export type LectureReactionType = 'like' | 'dislike' | null;

export interface LectureComment {
  id: string;
  materialId: string;
  deviceId: string;
  deviceName: string;
  avatarDataUrl?: string;
  text: string;
  videoTimestampSec?: number;
  createdAt: number;
}

export function formatVideoTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export function sanitizeEngagementId(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return cleaned || 'lecture_unknown';
}

export function getEngagementDeviceId(): string {
  return sanitizeEngagementId(getOrCreateRecognizedDeviceId());
}

export function createEmptyLectureStats(materialId: string): LectureStats {
  return {
    materialId: sanitizeEngagementId(materialId),
    viewCount: 0,
    likeCount: 0,
    dislikeCount: 0,
    commentCount: 0,
    updatedAt: 0
  };
}

export const BASE_NEXT_TOPPERS_SUBSCRIBERS = 5_000_000;

/**
 * Deterministic organic baseline likes per lecture strictly under 500 (182–468).
 * Same video always shows the same realistic baseline plus any real user likes.
 */
export function getSeededBaseLikes(rawMaterialId: string): number {
  const key = sanitizeEngagementId(rawMaterialId);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = Math.abs(hash);
  return 182 + (positive % 287); // strictly between 182 and 468 (< 500)
}

/**
 * Deterministic realistic baseline views scaled cleanly from seeded likes (~9x–15x likes).
 * Ensures views and likes always look proportional together, plus any real unique-device views.
 */
export function getSeededBaseViews(rawMaterialId: string): number {
  const key = sanitizeEngagementId(rawMaterialId);
  let hash = 374761393;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 668265263);
  }
  const positive = Math.abs(hash);
  const baseLikes = getSeededBaseLikes(rawMaterialId);
  const multiplier = 9 + (positive % 7); // 9x to 15x
  const jitter = (positive >> 4) % 180;
  return baseLikes * multiplier + jitter;
}

export function formatCompactCount(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (safe < 1000) return String(safe);
  if (safe < 1_000_000) {
    const val = safe / 1000;
    return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}K`;
  }
  const val = safe / 1_000_000;
  return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}M`;
}

export function subscribeToLectureStats(
  rawMaterialId: string,
  onUpdate: (stats: LectureStats) => void
): () => void {
  const materialId = sanitizeEngagementId(rawMaterialId);
  const statsRef = doc(db, 'lectureEngagement', materialId);

  return onSnapshot(
    statsRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(createEmptyLectureStats(materialId));
        return;
      }
      const d = snap.data() as Partial<LectureStats>;
      onUpdate({
        materialId,
        viewCount: typeof d.viewCount === 'number' && d.viewCount > 0 ? Math.floor(d.viewCount) : 0,
        likeCount: typeof d.likeCount === 'number' && d.likeCount > 0 ? Math.floor(d.likeCount) : 0,
        dislikeCount:
          typeof d.dislikeCount === 'number' && d.dislikeCount > 0 ? Math.floor(d.dislikeCount) : 0,
        commentCount:
          typeof d.commentCount === 'number' && d.commentCount > 0 ? Math.floor(d.commentCount) : 0,
        updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0
      });
    },
    (err) => {
      console.debug('Lecture stats subscription notice:', err);
      onUpdate(createEmptyLectureStats(materialId));
    }
  );
}

export function subscribeToDeviceReaction(
  rawMaterialId: string,
  onUpdate: (reaction: LectureReactionType) => void
): () => void {
  const materialId = sanitizeEngagementId(rawMaterialId);
  const deviceId = getEngagementDeviceId();
  const reactionRef = doc(db, 'lectureEngagement', materialId, 'reactions', deviceId);

  return onSnapshot(
    reactionRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const d = snap.data() as { reaction?: string };
      onUpdate(d.reaction === 'like' || d.reaction === 'dislike' ? d.reaction : null);
    },
    () => {
      onUpdate(null);
    }
  );
}

export function subscribeToLectureComments(
  rawMaterialId: string,
  onUpdate: (comments: LectureComment[]) => void
): () => void {
  const materialId = sanitizeEngagementId(rawMaterialId);
  const q = query(
    collection(db, 'lectureEngagement', materialId, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: LectureComment[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Partial<LectureComment>;
        if (!d || typeof d.text !== 'string' || !d.text.trim()) return;
        list.push({
          id: docSnap.id,
          materialId,
          deviceId: String(d.deviceId || ''),
          deviceName: String(d.deviceName || 'Smart Device').slice(0, 120),
          avatarDataUrl:
            typeof d.avatarDataUrl === 'string' && d.avatarDataUrl.startsWith('data:image/')
              ? d.avatarDataUrl.slice(0, 250000)
              : undefined,
          text: d.text.slice(0, 1000),
          videoTimestampSec:
            typeof d.videoTimestampSec === 'number' &&
            Number.isFinite(d.videoTimestampSec) &&
            d.videoTimestampSec >= 0
              ? Math.floor(d.videoTimestampSec)
              : undefined,
          createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0
        });
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      console.debug('Lecture comments subscription notice:', err);
      onUpdate([]);
    }
  );
}

/**
 * Records a genuine unique-device view (one view per physical device per lecture).
 * Refreshing or reopening on the same device updates `lastWatchedAt` without inflating views.
 */
export async function recordRealLectureView(rawMaterialId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const materialId = sanitizeEngagementId(rawMaterialId);
  const deviceId = getEngagementDeviceId();
  const meta = await detectDeviceMetadata().catch(() => null);
  const deviceName = (meta?.publicDeviceName || getPublicDeviceName()).slice(0, 120);

  const statsRef = doc(db, 'lectureEngagement', materialId);
  const viewRef = doc(db, 'lectureEngagement', materialId, 'views', deviceId);

  try {
    await runTransaction(db, async (tx) => {
      const [statsSnap, viewSnap] = await Promise.all([tx.get(statsRef), tx.get(viewRef)]);
      const now = Date.now();

      if (viewSnap.exists()) {
        const existingView = viewSnap.data() as { firstWatchedAt?: number };
        tx.set(viewRef, {
          deviceId,
          materialId,
          deviceName,
          firstWatchedAt:
            typeof existingView.firstWatchedAt === 'number' ? existingView.firstWatchedAt : now,
          lastWatchedAt: now
        });
        return;
      }

      const prevStats = statsSnap.exists()
        ? (statsSnap.data() as Partial<LectureStats>)
        : createEmptyLectureStats(materialId);

      const nextViewCount = Math.max(0, Math.floor(Number(prevStats.viewCount || 0))) + 1;
      const nextLikeCount = Math.max(0, Math.floor(Number(prevStats.likeCount || 0)));
      const nextDislikeCount = Math.max(0, Math.floor(Number(prevStats.dislikeCount || 0)));
      const nextCommentCount = Math.max(0, Math.floor(Number(prevStats.commentCount || 0)));

      tx.set(statsRef, {
        materialId,
        viewCount: nextViewCount,
        likeCount: nextLikeCount,
        dislikeCount: nextDislikeCount,
        commentCount: nextCommentCount,
        updatedAt: now
      });

      tx.set(viewRef, {
        deviceId,
        materialId,
        deviceName,
        firstWatchedAt: now,
        lastWatchedAt: now
      });
    });
  } catch (err) {
    console.debug('Record lecture view notice:', err);
  }
}

/**
 * Atomically toggles or switches Like / Dislike for this physical device.
 */
export async function toggleLectureReaction(
  rawMaterialId: string,
  target: 'like' | 'dislike'
): Promise<LectureReactionType> {
  const materialId = sanitizeEngagementId(rawMaterialId);
  const deviceId = getEngagementDeviceId();
  const meta = await detectDeviceMetadata().catch(() => null);
  const deviceName = (meta?.publicDeviceName || getPublicDeviceName()).slice(0, 120);

  const statsRef = doc(db, 'lectureEngagement', materialId);
  const reactionRef = doc(db, 'lectureEngagement', materialId, 'reactions', deviceId);

  let resultingReaction: LectureReactionType = target;

  await runTransaction(db, async (tx) => {
    const [statsSnap, reactionSnap] = await Promise.all([tx.get(statsRef), tx.get(reactionRef)]);
    const now = Date.now();

    const prevStats = statsSnap.exists()
      ? (statsSnap.data() as Partial<LectureStats>)
      : createEmptyLectureStats(materialId);

    const viewCount = Math.max(0, Math.floor(Number(prevStats.viewCount || 0)));
    let likeCount = Math.max(0, Math.floor(Number(prevStats.likeCount || 0)));
    let dislikeCount = Math.max(0, Math.floor(Number(prevStats.dislikeCount || 0)));
    const commentCount = Math.max(0, Math.floor(Number(prevStats.commentCount || 0)));

    const prevReactionRaw = reactionSnap.exists()
      ? (reactionSnap.data() as { reaction?: string }).reaction
      : null;
    const prevReaction: LectureReactionType =
      prevReactionRaw === 'like' || prevReactionRaw === 'dislike' ? prevReactionRaw : null;

    if (prevReaction === target) {
      // Remove existing vote
      resultingReaction = null;
      if (target === 'like') likeCount = Math.max(0, likeCount - 1);
      else dislikeCount = Math.max(0, dislikeCount - 1);
      tx.delete(reactionRef);
    } else {
      // Add new vote or switch from opposite
      resultingReaction = target;
      if (prevReaction === 'like') likeCount = Math.max(0, likeCount - 1);
      if (prevReaction === 'dislike') dislikeCount = Math.max(0, dislikeCount - 1);
      if (target === 'like') likeCount += 1;
      else dislikeCount += 1;

      tx.set(reactionRef, {
        deviceId,
        materialId,
        deviceName,
        reaction: target,
        updatedAt: now
      });
    }

    tx.set(statsRef, {
      materialId,
      viewCount,
      likeCount,
      dislikeCount,
      commentCount,
      updatedAt: now
    });
  });

  return resultingReaction;
}

/**
 * Adds a real device comment (uses public device name ONLY — never Gmail or personal name).
 */
export async function addLectureComment(
  rawMaterialId: string,
  rawText: string,
  videoTimestampSec?: number | null
): Promise<LectureComment> {
  const trimmed = (rawText || '').trim().slice(0, 1000);
  if (!trimmed) {
    throw new Error('Please write a comment before posting.');
  }

  const materialId = sanitizeEngagementId(rawMaterialId);
  const deviceId = getEngagementDeviceId();
  const profileIdentity = getPublicDeviceProfileIdentity();
  const meta = await detectDeviceMetadata().catch(() => null);
  const deviceName = (
    profileIdentity.name ||
    meta?.publicDeviceName ||
    getPublicDeviceName()
  ).slice(0, 120);
  const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const statsRef = doc(db, 'lectureEngagement', materialId);
  const commentRef = doc(db, 'lectureEngagement', materialId, 'comments', commentId);

  const safeTimestamp =
    typeof videoTimestampSec === 'number' &&
    Number.isFinite(videoTimestampSec) &&
    videoTimestampSec >= 0 &&
    videoTimestampSec <= 86400
      ? Math.floor(videoTimestampSec)
      : undefined;

  const comment: LectureComment = {
    id: commentId,
    materialId,
    deviceId,
    deviceName,
    ...(profileIdentity.avatarDataUrl ? { avatarDataUrl: profileIdentity.avatarDataUrl } : {}),
    text: trimmed,
    ...(safeTimestamp !== undefined ? { videoTimestampSec: safeTimestamp } : {}),
    createdAt: Date.now()
  };

  await runTransaction(db, async (tx) => {
    const statsSnap = await tx.get(statsRef);
    const now = Date.now();
    comment.createdAt = now;

    const prevStats = statsSnap.exists()
      ? (statsSnap.data() as Partial<LectureStats>)
      : createEmptyLectureStats(materialId);

    tx.set(statsRef, {
      materialId,
      viewCount: Math.max(0, Math.floor(Number(prevStats.viewCount || 0))),
      likeCount: Math.max(0, Math.floor(Number(prevStats.likeCount || 0))),
      dislikeCount: Math.max(0, Math.floor(Number(prevStats.dislikeCount || 0))),
      commentCount: Math.max(0, Math.floor(Number(prevStats.commentCount || 0))) + 1,
      updatedAt: now
    });

    tx.set(commentRef, comment);
  });

  return comment;
}

export async function deleteLectureComment(
  rawMaterialId: string,
  commentId: string
): Promise<void> {
  const materialId = sanitizeEngagementId(rawMaterialId);
  const safeCommentId = sanitizeEngagementId(commentId);
  const statsRef = doc(db, 'lectureEngagement', materialId);
  const commentRef = doc(db, 'lectureEngagement', materialId, 'comments', safeCommentId);

  await runTransaction(db, async (tx) => {
    const [statsSnap, commentSnap] = await Promise.all([tx.get(statsRef), tx.get(commentRef)]);
    if (!commentSnap.exists()) return;
    tx.delete(commentRef);

    if (statsSnap.exists()) {
      const prevStats = statsSnap.data() as Partial<LectureStats>;
      tx.set(statsRef, {
        materialId,
        viewCount: Math.max(0, Math.floor(Number(prevStats.viewCount || 0))),
        likeCount: Math.max(0, Math.floor(Number(prevStats.likeCount || 0))),
        dislikeCount: Math.max(0, Math.floor(Number(prevStats.dislikeCount || 0))),
        commentCount: Math.max(0, Math.floor(Number(prevStats.commentCount || 0)) - 1),
        updatedAt: Date.now()
      });
    }
  });
}

export function subscribeToChannelStats(
  rawChannelId: string,
  onUpdate: (subscriberCount: number) => void
): () => void {
  const channelId = sanitizeEngagementId(rawChannelId);
  const statsRef = doc(db, 'channelStats', channelId);
  return onSnapshot(
    statsRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(0);
        return;
      }
      const d = snap.data() as { subscriberCount?: number };
      onUpdate(
        typeof d.subscriberCount === 'number' && d.subscriberCount > 0
          ? Math.floor(d.subscriberCount)
          : 0
      );
    },
    () => onUpdate(0)
  );
}

export function subscribeToDeviceSubscription(
  rawChannelId: string,
  onUpdate: (subscribed: boolean) => void
): () => void {
  const channelId = sanitizeEngagementId(rawChannelId);
  const deviceId = getEngagementDeviceId();
  const subRef = doc(db, 'channelStats', channelId, 'subscribers', deviceId);
  return onSnapshot(
    subRef,
    (snap) => {
      onUpdate(snap.exists());
    },
    () => onUpdate(false)
  );
}

/**
 * Toggles real per-device subscription for a channel (e.g. next_toppers). Starts at 0.
 */
export async function toggleChannelSubscription(rawChannelId: string): Promise<boolean> {
  const channelId = sanitizeEngagementId(rawChannelId);
  const deviceId = getEngagementDeviceId();
  const statsRef = doc(db, 'channelStats', channelId);
  const subRef = doc(db, 'channelStats', channelId, 'subscribers', deviceId);

  let nextSubscribed = false;

  await runTransaction(db, async (tx) => {
    const [statsSnap, subSnap] = await Promise.all([tx.get(statsRef), tx.get(subRef)]);
    const now = Date.now();
    const prevCount = statsSnap.exists()
      ? Math.max(0, Math.floor(Number((statsSnap.data() as { subscriberCount?: number }).subscriberCount || 0)))
      : 0;

    if (subSnap.exists()) {
      nextSubscribed = false;
      tx.delete(subRef);
      tx.set(statsRef, {
        channelId,
        subscriberCount: Math.max(0, prevCount - 1),
        updatedAt: now
      });
    } else {
      nextSubscribed = true;
      tx.set(subRef, {
        deviceId,
        channelId,
        subscribedAt: now
      });
      tx.set(statsRef, {
        channelId,
        subscriberCount: prevCount + 1,
        updatedAt: now
      });
    }
  });

  return nextSubscribed;
}
