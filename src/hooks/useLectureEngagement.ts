import { useCallback, useEffect, useState } from 'react';
import {
  BASE_NEXT_TOPPERS_SUBSCRIBERS,
  LectureComment,
  LectureReactionType,
  LectureStats,
  addLectureComment,
  createEmptyLectureStats,
  deleteLectureComment,
  getEngagementDeviceId,
  getSeededBaseLikes,
  getSeededBaseViews,
  recordRealLectureView,
  subscribeToChannelStats,
  subscribeToDeviceReaction,
  subscribeToDeviceSubscription,
  subscribeToLectureComments,
  subscribeToLectureStats,
  toggleChannelSubscription,
  toggleLectureReaction
} from '../services/lectureEngagementService';
import { getPublicDeviceProfileIdentity } from '../services/deviceProfileService';
import { detectDeviceMetadata } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const DEFAULT_CHANNEL_ID = 'next_toppers';
export const DEFAULT_CHANNEL_NAME = 'Next Toppers';

interface UseLectureEngagementOptions {
  enabled: boolean;
  materialId: string;
  channelId?: string;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onShowToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

export function useLectureEngagement({
  enabled,
  materialId,
  channelId = DEFAULT_CHANNEL_ID,
  soundEnabled,
  hapticsEnabled,
  onShowToast
}: UseLectureEngagementOptions) {
  const [stats, setStats] = useState<LectureStats>(() => createEmptyLectureStats(materialId));
  const [myReaction, setMyReaction] = useState<LectureReactionType>(null);
  const [comments, setComments] = useState<LectureComment[]>([]);
  const [subscriberCount, setSubscriberCount] = useState<number>(0);
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [isReacting, setIsReacting] = useState<boolean>(false);
  const [isSubscribing, setIsSubscribing] = useState<boolean>(false);
  const [isPosting, setIsPosting] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [publicIdentity, setPublicIdentity] = useState(() => getPublicDeviceProfileIdentity());
  const myDeviceId = getEngagementDeviceId();

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const syncIdentity = () => {
      if (active) setPublicIdentity(getPublicDeviceProfileIdentity());
    };
    syncIdentity();
    detectDeviceMetadata()
      .then(() => syncIdentity())
      .catch(() => {});
    window.addEventListener('sapro-device-profile-updated', syncIdentity);
    return () => {
      active = false;
      window.removeEventListener('sapro-device-profile-updated', syncIdentity);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !materialId) return;
    setStats(createEmptyLectureStats(materialId));
    setMyReaction(null);
    setComments([]);

    const unsubStats = subscribeToLectureStats(materialId, setStats);
    const unsubReaction = subscribeToDeviceReaction(materialId, setMyReaction);
    const unsubComments = subscribeToLectureComments(materialId, setComments);

    void recordRealLectureView(materialId);

    return () => {
      unsubStats();
      unsubReaction();
      unsubComments();
    };
  }, [enabled, materialId]);

  useEffect(() => {
    if (!enabled || !channelId) return;
    const unsubSubCount = subscribeToChannelStats(channelId, setSubscriberCount);
    const unsubMySub = subscribeToDeviceSubscription(channelId, setIsSubscribed);
    return () => {
      unsubSubCount();
      unsubMySub();
    };
  }, [enabled, channelId]);

  const handleReact = useCallback(
    async (target: 'like' | 'dislike') => {
      if (!enabled || isReacting) return;
      setIsReacting(true);
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      try {
        const next = await toggleLectureReaction(materialId, target);
        setMyReaction(next);
      } catch {
        onShowToast?.('Could not update reaction right now.', 'error');
      } finally {
        setIsReacting(false);
      }
    },
    [enabled, hapticsEnabled, isReacting, materialId, onShowToast, soundEnabled]
  );

  const handleToggleSubscribe = useCallback(async () => {
    if (!enabled || isSubscribing) return;
    setIsSubscribing(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      const next = await toggleChannelSubscription(channelId);
      setIsSubscribed(next);
      onShowToast?.(
        next ? `Subscribed to ${DEFAULT_CHANNEL_NAME}` : `Unsubscribed from ${DEFAULT_CHANNEL_NAME}`,
        'success'
      );
    } catch {
      onShowToast?.('Could not update subscription right now.', 'error');
    } finally {
      setIsSubscribing(false);
    }
  }, [channelId, enabled, hapticsEnabled, isSubscribing, onShowToast, soundEnabled]);

  const handlePostComment = useCallback(
    async (rawText: string, videoTimestampSec?: number | null): Promise<boolean> => {
      const trimmed = (rawText || '').trim();
      if (!enabled || !trimmed || isPosting) return false;
      setIsPosting(true);
      playSound('click', soundEnabled);
      try {
        await addLectureComment(materialId, trimmed, videoTimestampSec);
        triggerHaptic('success', hapticsEnabled);
        return true;
      } catch (err: unknown) {
        onShowToast?.(err instanceof Error ? err.message : 'Could not post comment.', 'error');
        return false;
      } finally {
        setIsPosting(false);
      }
    },
    [enabled, hapticsEnabled, isPosting, materialId, onShowToast, soundEnabled]
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (!enabled || deletingId) return;
      setDeletingId(commentId);
      playSound('click', soundEnabled);
      try {
        await deleteLectureComment(materialId, commentId);
      } catch {
        onShowToast?.('Could not delete comment.', 'error');
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, enabled, materialId, onShowToast, soundEnabled]
  );

  const seededBaseLikes = materialId ? getSeededBaseLikes(materialId) : 0;
  const seededBaseViews = materialId ? getSeededBaseViews(materialId) : 0;
  const displayStats: LectureStats = {
    ...stats,
    viewCount: stats.viewCount + seededBaseViews,
    likeCount: stats.likeCount + seededBaseLikes
  };
  const displaySubscriberCount = BASE_NEXT_TOPPERS_SUBSCRIBERS + subscriberCount;

  return {
    stats: displayStats,
    myReaction,
    comments,
    subscriberCount: displaySubscriberCount,
    isSubscribed,
    isReacting,
    isSubscribing,
    isPosting,
    deletingId,
    myDeviceId,
    publicIdentity,
    handleReact,
    handleToggleSubscribe,
    handlePostComment,
    handleDeleteComment
  };
}
