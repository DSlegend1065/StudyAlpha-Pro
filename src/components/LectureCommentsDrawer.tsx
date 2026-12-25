import React, { useMemo, useState } from 'react';
import { Clock, Send, Smile, Trash2, User, X } from 'lucide-react';
import {
  LectureComment,
  formatCompactCount,
  formatVideoTimestamp
} from '../services/lectureEngagementService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const QUICK_COMMENT_EMOJIS = [
  '👍',
  '❤️',
  '🔥',
  '👏',
  '😂',
  '😮',
  '💯',
  '🙏',
  '📚',
  '✅',
  '💡',
  '🎯',
  '🎉',
  '🚀',
  '🤔',
  '⚡'
] as const;

export function formatRelativeTime(ts: number): string {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 30) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

export function CommentAvatar({
  src,
  name,
  size = 'md'
}: {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';
  if (src && src.startsWith('data:image/')) {
    return (
      <img
        src={src}
        alt={name}
        className={`${dim} rounded-full object-cover object-center shrink-0 border border-white/15 bg-white/10`}
      />
    );
  }
  const initial = (name || '').trim().charAt(0).toUpperCase();
  return (
    <span
      className={`${dim} rounded-full shrink-0 bg-teal-600/80 border border-white/15 text-white font-semibold flex items-center justify-center`}
      aria-hidden="true"
    >
      {initial || <User className="w-3.5 h-3.5" />}
    </span>
  );
}

interface LectureCommentsDrawerProps {
  isOpen: boolean;
  variant: 'side' | 'sheet';
  commentCount: number;
  comments: LectureComment[];
  myDeviceId: string;
  isAdmin: boolean;
  publicIdentity: { name: string; avatarDataUrl: string | null };
  currentVideoTimeSec?: number;
  canSeekTimestamp?: boolean;
  isPosting: boolean;
  deletingId: string | null;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onPostComment: (text: string, videoTimestampSec?: number | null) => Promise<boolean>;
  onDeleteComment: (commentId: string) => void | Promise<void>;
  onSeekToTimestamp?: (seconds: number) => void;
  onClose: () => void;
}

export const LectureCommentsDrawer: React.FC<LectureCommentsDrawerProps> = ({
  isOpen,
  variant,
  commentCount,
  comments,
  myDeviceId,
  isAdmin,
  publicIdentity,
  currentVideoTimeSec = 0,
  canSeekTimestamp = false,
  isPosting,
  deletingId,
  soundEnabled,
  hapticsEnabled,
  onPostComment,
  onDeleteComment,
  onSeekToTimestamp,
  onClose
}) => {
  const [sortMode, setSortMode] = useState<'newest' | 'oldest'>('newest');
  const [commentText, setCommentText] = useState<string>('');
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);
  const [includeTimestamp, setIncludeTimestamp] = useState<boolean>(false);
  const [lockedTimestampSec, setLockedTimestampSec] = useState<number>(0);

  const sortedComments = useMemo(() => {
    const copy = [...comments];
    if (sortMode === 'oldest') {
      copy.sort((a, b) => a.createdAt - b.createdAt);
    } else {
      copy.sort((a, b) => b.createdAt - a.createdAt);
    }
    return copy;
  }, [comments, sortMode]);

  if (!isOpen) return null;

  const stopAll = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const handleToggleTimestamp = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (!includeTimestamp) {
      setLockedTimestampSec(Math.max(0, Math.floor(currentVideoTimeSec || 0)));
      setIncludeTimestamp(true);
    } else {
      setIncludeTimestamp(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    playSound('click', soundEnabled);
    setCommentText((prev) => (prev + emoji).slice(0, 1000));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || isPosting) return;
    const ok = await onPostComment(trimmed, includeTimestamp ? lockedTimestampSec : null);
    if (ok) {
      setCommentText('');
      setShowEmojiPicker(false);
      setIncludeTimestamp(false);
    }
  };

  const isSide = variant === 'side';

  return (
    <div
      data-hud-control="true"
      onPointerDown={stopAll}
      onPointerMove={stopAll}
      onPointerUp={stopAll}
      onClick={stopAll}
      onWheel={stopAll}
      className={
        isSide
          ? 'relative shrink-0 h-full w-[min(330px,38%)] min-w-[220px] max-w-[360px] bg-[#0f0f0f] border-l border-white/15 text-white flex flex-col z-30 select-text'
          : 'fixed inset-x-0 bottom-0 z-[2147483647] max-h-[calc(100dvh-56.25vw)] h-[calc(100dvh-56.25vw)] sm:inset-y-0 sm:left-auto sm:right-0 sm:h-full sm:max-h-none sm:w-[400px] bg-[#0f0f0f] border-t sm:border-t-0 sm:border-l border-white/15 text-white flex flex-col rounded-t-[18px] sm:rounded-none shadow-2xl select-text'
      }
    >
      {/* Mobile Sheet Drag Handle */}
      {!isSide && (
        <div className="sm:hidden pt-2 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
        </div>
      )}

      {/* Header with Count, Sort (Newest / Oldest), and Close */}
      <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-sm font-bold text-white tracking-tight truncate">
            Comments
          </h3>
          <span className="text-xs text-white/60 tabular-nums font-medium">
            {formatCompactCount(commentCount)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            playSound('click', soundEnabled);
            onClose();
          }}
          aria-label="Close comments"
          className="no-liquid w-8 h-8 rounded-full hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sort Chips Row */}
      <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            playSound('click', soundEnabled);
            setSortMode('newest');
          }}
          className={`no-liquid px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            sortMode === 'newest'
              ? 'bg-white text-black'
              : 'bg-white/10 text-white/80 hover:bg-white/15'
          }`}
        >
          Newest
        </button>
        <button
          type="button"
          onClick={() => {
            playSound('click', soundEnabled);
            setSortMode('oldest');
          }}
          className={`no-liquid px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            sortMode === 'oldest'
              ? 'bg-white text-black'
              : 'bg-white/10 text-white/80 hover:bg-white/15'
          }`}
        >
          Oldest
        </button>
      </div>

      {/* Scrollable Real Comments List */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3 space-y-3.5">
        {sortedComments.length === 0 ? (
          <div className="py-10 text-center space-y-1">
            <p className="text-xs font-semibold text-white/75">No comments yet</p>
            <p className="text-[11px] text-white/45">Be the first to share a note or doubt.</p>
          </div>
        ) : (
          sortedComments.map((c) => {
            const canDelete = isAdmin || c.deviceId === myDeviceId;
            return (
              <div key={c.id} className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <CommentAvatar src={c.avatarDataUrl} name={c.deviceName} size="md" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-[11px] font-medium text-white/60 truncate max-w-[180px]">
                        {c.deviceName}
                      </span>
                      {c.createdAt > 0 && (
                        <span className="text-[10px] text-white/40">
                          {formatRelativeTime(c.createdAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-[13px] text-white/95 leading-relaxed break-words whitespace-pre-wrap">
                      {typeof c.videoTimestampSec === 'number' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (canSeekTimestamp && onSeekToTimestamp) {
                              playSound('click', soundEnabled);
                              onSeekToTimestamp(c.videoTimestampSec!);
                            }
                          }}
                          className={`no-liquid inline-flex items-center mr-1.5 px-1.5 py-0.5 rounded bg-[#3ea6ff]/15 text-[#3ea6ff] text-[11px] font-semibold tabular-nums ${
                            canSeekTimestamp ? 'hover:bg-[#3ea6ff]/25 cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          {formatVideoTimestamp(c.videoTimestampSec)}
                        </button>
                      )}
                      {c.text}
                    </p>
                  </div>
                </div>

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void onDeleteComment(c.id)}
                    disabled={deletingId === c.id}
                    aria-label="Delete comment"
                    title="Delete comment"
                    className="no-liquid shrink-0 p-1.5 rounded-full text-white/35 hover:text-rose-400 hover:bg-white/10 cursor-pointer transition-colors disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Sticky Composer with Emoji Support & Timestamp Tag */}
      <div className="shrink-0 border-t border-white/10 bg-[#141414] px-3 py-2.5 space-y-2">
        {showEmojiPicker && (
          <div className="grid grid-cols-8 gap-1 p-1.5 rounded-xl bg-[#212121] border border-white/10">
            {QUICK_COMMENT_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleInsertEmoji(emoji)}
                className="no-liquid h-8 rounded-lg hover:bg-white/15 flex items-center justify-center text-base cursor-pointer transition-transform active:scale-90"
                aria-label={`Insert ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          {canSeekTimestamp && (
            <button
              type="button"
              onClick={handleToggleTimestamp}
              className={`no-liquid inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer transition-colors ${
                includeTimestamp
                  ? 'bg-[#3ea6ff] text-black'
                  : 'bg-white/10 text-white/80 hover:bg-white/15'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>
                {includeTimestamp
                  ? formatVideoTimestamp(lockedTimestampSec)
                  : `Tag ${formatVideoTimestamp(currentVideoTimeSec)}`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playSound('click', soundEnabled);
              setShowEmojiPicker((p) => !p);
            }}
            aria-label="Toggle emoji picker"
            className={`no-liquid inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
              showEmojiPicker
                ? 'bg-white text-black'
                : 'bg-white/10 text-white/80 hover:bg-white/15'
            }`}
          >
            <Smile className="w-3 h-3" />
            <span>Emoji</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <CommentAvatar
            src={publicIdentity.avatarDataUrl}
            name={publicIdentity.name}
            size="sm"
          />
          <input
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            maxLength={1000}
            placeholder="Add a comment..."
            className="flex-1 min-w-0 h-9 px-3 rounded-full bg-[#272727] border border-white/10 focus:border-white/40 text-xs text-white placeholder:text-white/45 outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!commentText.trim() || isPosting}
            aria-label="Post comment"
            className="no-liquid shrink-0 w-9 h-9 rounded-full bg-[#3ea6ff] hover:bg-[#65b8ff] disabled:bg-white/10 disabled:text-white/35 text-black flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
