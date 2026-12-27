import React, { useState } from 'react';
import {
  Bell,
  MessageSquare,
  Share2,
  ThumbsDown,
  ThumbsUp
} from 'lucide-react';
import {
  LectureComment,
  LectureReactionType,
  LectureStats,
  formatCompactCount
} from '../services/lectureEngagementService';
import { CommentAvatar, formatRelativeTime } from './LectureCommentsDrawer';
import { DEFAULT_CHANNEL_NAME } from '../hooks/useLectureEngagement';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LectureEngagementBarProps {
  title: string;
  description?: string;
  chapter?: string;
  uploadedAt?: string;
  channelDpUrl?: string;
  stats: LectureStats;
  myReaction: LectureReactionType;
  comments: LectureComment[];
  subscriberCount: number;
  isSubscribed: boolean;
  isReacting: boolean;
  isSubscribing: boolean;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onReact: (target: 'like' | 'dislike') => void | Promise<void>;
  onToggleSubscribe: () => void | Promise<void>;
  onOpenComments: () => void;
  onShare?: () => void;
}

export const LectureEngagementBar: React.FC<LectureEngagementBarProps> = ({
  title,
  description,
  chapter,
  uploadedAt,
  channelDpUrl,
  stats,
  myReaction,
  comments,
  subscriberCount,
  isSubscribed,
  isReacting,
  isSubscribing,
  soundEnabled,
  hapticsEnabled,
  onReact,
  onToggleSubscribe,
  onOpenComments,
  onShare
}) => {
  const [moreExpanded, setMoreExpanded] = useState<boolean>(false);

  const uploadedTs = uploadedAt ? Date.parse(uploadedAt) : NaN;
  const uploadedAgo = Number.isFinite(uploadedTs) ? formatRelativeTime(uploadedTs) : '';
  const hasExtraInfo = Boolean(description?.trim() || chapter?.trim());
  const latestComment = comments[0] || null;
  const resolvedChannelDp = '/a_polished_high_contrast_futuristic_neon_gaming.png';
  const displaySubscribers = subscriberCount > 0 ? subscriberCount : 5_000_000;

  return (
    <div
      data-hud-control="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="w-full bg-[#0f0f0f] text-white px-3.5 sm:px-4 pt-3 pb-4 space-y-3 select-text"
    >
      {/* Title + Compact Metadata Line (YouTube mobile watch style) */}
      <div className="space-y-1">
        <h3 className="text-[17px] sm:text-lg font-bold text-white leading-snug tracking-tight line-clamp-2">
          {title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/60 tabular-nums">
          <span className="font-medium text-white/85">Next Toppers</span>
          <span>
            {formatCompactCount(stats.viewCount)} {stats.viewCount === 1 ? 'view' : 'views'}
          </span>
          <span>
            {formatCompactCount(stats.likeCount)} {stats.likeCount === 1 ? 'like' : 'likes'}
          </span>
          {uploadedAgo && <span>{uploadedAgo}</span>}
          {hasExtraInfo && (
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                setMoreExpanded((p) => !p);
              }}
              className="no-liquid text-white font-semibold hover:underline cursor-pointer"
            >
              {moreExpanded ? 'less' : 'more'}
            </button>
          )}
        </div>

        {moreExpanded && hasExtraInfo && (
          <div className="mt-2 rounded-xl bg-white/[0.06] px-3 py-2.5 text-xs text-white/80 space-y-1">
            {chapter && (
              <p>
                <span className="text-white/50 font-medium">Chapter: </span>
                <span>{chapter}</span>
              </p>
            )}
            {description && (
              <p className="whitespace-pre-wrap leading-relaxed">{description}</p>
            )}
          </div>
        )}
      </div>

      {/* StudyAlpha Pro DP + Next Toppers + 5M Subscribers + Subscribe Pill + Joined Like/Dislike + Share + Comments */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-0.5 px-0.5">
        <div className="flex items-center gap-2.5 shrink-0 pr-1">
          <img
            src={resolvedChannelDp}
            alt={DEFAULT_CHANNEL_NAME}
            onError={(e) => {
              const t = e.currentTarget;
              if (t.dataset.fb === '1') return;
              t.dataset.fb = '1';
              t.src = '/pwa-192x192.png';
            }}
            className="w-9 h-9 rounded-full object-cover object-center shrink-0 border border-white/15 bg-slate-900"
          />
          <div className="flex flex-col leading-tight mr-0.5">
            <span className="text-xs font-bold text-white whitespace-nowrap">Next Toppers</span>
            <span className="text-[10.5px] text-white/60 tabular-nums whitespace-nowrap">
              {formatCompactCount(displaySubscribers)} subscribers
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onToggleSubscribe()}
            disabled={isSubscribing}
            className={`no-liquid h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60 ${
              isSubscribed
                ? 'bg-[#272727] hover:bg-[#3a3a3a] text-white'
                : 'bg-white hover:bg-white/90 text-black'
            }`}
          >
            {isSubscribed && <Bell className="w-3.5 h-3.5" />}
            <span>{isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
          </button>
        </div>

        {/* Joined YouTube-style Like / Dislike Pill */}
        <div className="inline-flex items-center rounded-full bg-[#272727] overflow-hidden shrink-0 h-9">
          <button
            type="button"
            onClick={() => void onReact('like')}
            disabled={isReacting}
            aria-label="Like lecture"
            aria-pressed={myReaction === 'like'}
            className={`no-liquid h-full inline-flex items-center gap-1.5 px-3 text-xs font-semibold tabular-nums transition-colors cursor-pointer disabled:opacity-60 ${
              myReaction === 'like'
                ? 'bg-white text-black'
                : 'text-white hover:bg-white/10'
            }`}
          >
            <ThumbsUp
              className={`w-4 h-4 ${myReaction === 'like' ? 'fill-current' : ''}`}
            />
            <span>{formatCompactCount(stats.likeCount)}</span>
          </button>
          <div className="w-px h-5 bg-white/15" aria-hidden="true" />
          <button
            type="button"
            onClick={() => void onReact('dislike')}
            disabled={isReacting}
            aria-label="Dislike lecture"
            aria-pressed={myReaction === 'dislike'}
            className={`no-liquid h-full inline-flex items-center gap-1.5 px-3 text-xs font-semibold tabular-nums transition-colors cursor-pointer disabled:opacity-60 ${
              myReaction === 'dislike'
                ? 'bg-white text-black'
                : 'text-white hover:bg-white/10'
            }`}
          >
            <ThumbsDown
              className={`w-4 h-4 ${myReaction === 'dislike' ? 'fill-current' : ''}`}
            />
          </button>
        </div>

        {/* Share Pill */}
        {onShare && (
          <button
            type="button"
            onClick={() => {
              playSound('click', soundEnabled);
              triggerHaptic('light', hapticsEnabled);
              onShare();
            }}
            aria-label="Share lecture"
            className="no-liquid h-9 px-3.5 rounded-full bg-[#272727] hover:bg-[#3a3a3a] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
        )}

        {/* Comments Action Pill */}
        <button
          type="button"
          onClick={() => {
            playSound('click', soundEnabled);
            triggerHaptic('light', hapticsEnabled);
            onOpenComments();
          }}
          aria-label="Open comments"
          className="no-liquid h-9 px-3.5 rounded-full bg-[#272727] hover:bg-[#3a3a3a] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors tabular-nums"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>{formatCompactCount(stats.commentCount)}</span>
        </button>
      </div>

      {/* Compact YouTube-style Comments Preview Card (NO Shorts section) */}
      <button
        type="button"
        onClick={() => {
          playSound('click', soundEnabled);
          triggerHaptic('light', hapticsEnabled);
          onOpenComments();
        }}
        className="no-liquid w-full rounded-2xl bg-[#272727] hover:bg-[#333333] px-3.5 py-2.5 text-left transition-colors cursor-pointer space-y-1.5 block"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white">Comments</span>
            <span className="text-xs text-white/60 tabular-nums">
              {formatCompactCount(stats.commentCount)}
            </span>
          </div>
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="w-2.5 h-1 rounded-full bg-white/80" />
            <span className="w-1 h-1 rounded-full bg-white/35" />
            <span className="w-1 h-1 rounded-full bg-white/35" />
          </span>
        </div>

        {latestComment ? (
          <div className="flex items-center gap-2 min-w-0">
            <CommentAvatar
              src={latestComment.avatarDataUrl}
              name={latestComment.deviceName}
              size="sm"
            />
            <span className="text-[11px] font-medium text-white/55 shrink-0 max-w-[110px] truncate">
              {latestComment.deviceName}
            </span>
            <p className="text-xs text-white/90 truncate min-w-0">
              {latestComment.text}
            </p>
          </div>
        ) : (
          <p className="text-xs text-white/55">Add a comment...</p>
        )}
      </button>
    </div>
  );
};
