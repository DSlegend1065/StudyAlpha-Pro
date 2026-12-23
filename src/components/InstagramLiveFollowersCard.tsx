import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { fetchApiWithFallback } from '../utils/liveVoiceClient';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';

const INSTAGRAM_PROFILE_URL =
  'https://www.instagram.com/study_alpha_pro?gwpx=NzIwamphcTF5ejAz';
const INSTAGRAM_HANDLE = '@study_alpha_pro';
const TELEGRAM_INVITE_URL = 'https://t.me/+aAndK-9bGfUzOTQ1';

const INSTAGRAM_POLL_INTERVAL_MS = 45_000;
const TELEGRAM_POLL_INTERVAL_MS = 20_000;

interface InstagramLiveResponse {
  ok: boolean;
  username?: string;
  displayName?: string;
  profileUrl?: string;
  followersCount?: number;
  followersText?: string;
  postsCount?: number | null;
}

interface TelegramLiveResponse {
  ok: boolean;
  title?: string;
  inviteUrl?: string;
  subscribersCount?: number;
  subscribersText?: string;
  unitLabel?: 'Subscriber' | 'Subscribers' | 'Member' | 'Members';
  onlineCount?: number | null;
}

const InstagramGlyph: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
    <circle cx="12" cy="12" r="4.25" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const TelegramGlyph: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M21.426 3.553a1.25 1.25 0 0 0-1.335-.185L2.95 10.228a1.25 1.25 0 0 0 .06 2.34l4.38 1.46 1.69 5.07c.23.69 1.1.89 1.61.37l2.43-2.46 4.46 3.29c.76.56 1.85.14 2.04-.78l2.58-14.47a1.25 1.25 0 0 0-.774-1.495ZM9.25 13.4l8.36-5.34-6.48 6.84-.35 2.68-1.26-3.79-.27-.39Z" />
  </svg>
);

export const InstagramLiveFollowersCard: React.FC = () => {
  const { soundEnabled, hapticsEnabled } = useStudy();
  const mountedRef = useRef<boolean>(true);

  // Instagram state
  const [igFollowersText, setIgFollowersText] = useState<string | null>(null);
  const [igFollowersCount, setIgFollowersCount] = useState<number | null>(null);
  const [igPostsCount, setIgPostsCount] = useState<number | null>(null);
  const [igProfileUrl, setIgProfileUrl] = useState<string>(INSTAGRAM_PROFILE_URL);
  const [igLoading, setIgLoading] = useState<boolean>(true);

  // Telegram state
  const [tgTitle, setTgTitle] = useState<string>('STUDY ALPHA PRO');
  const [tgSubscribersText, setTgSubscribersText] = useState<string | null>(null);
  const [tgUnitLabel, setTgUnitLabel] = useState<string>('Subscribers');
  const [tgOnlineCount, setTgOnlineCount] = useState<number | null>(null);
  const [tgInviteUrl, setTgInviteUrl] = useState<string>(TELEGRAM_INVITE_URL);
  const [tgLoading, setTgLoading] = useState<boolean>(true);

  const fetchInstagramCount = useCallback(async () => {
    if (!mountedRef.current) return;
    try {
      const resp = await fetchApiWithFallback(
        '/api/instagram/live-followers',
        { method: 'GET', cache: 'no-store' },
        { perOriginTimeoutMs: 7500 }
      );
      const data = (await resp.json().catch(() => null)) as InstagramLiveResponse | null;
      if (!mountedRef.current) return;

      if (resp.ok && data?.ok && typeof data.followersCount === 'number') {
        setIgFollowersCount(data.followersCount);
        setIgFollowersText(data.followersText || data.followersCount.toLocaleString('en-US'));
        setIgPostsCount(typeof data.postsCount === 'number' ? data.postsCount : null);
        if (data.profileUrl) setIgProfileUrl(data.profileUrl);
      }
    } catch {
      // Retry silently on next interval
    } finally {
      if (mountedRef.current) setIgLoading(false);
    }
  }, []);

  const fetchTelegramCount = useCallback(async () => {
    if (!mountedRef.current) return;
    try {
      const resp = await fetchApiWithFallback(
        '/api/telegram/live-members',
        { method: 'GET', cache: 'no-store' },
        { perOriginTimeoutMs: 7500 }
      );
      const data = (await resp.json().catch(() => null)) as TelegramLiveResponse | null;
      if (!mountedRef.current) return;

      if (resp.ok && data?.ok && typeof data.subscribersCount === 'number') {
        setTgSubscribersText(
          data.subscribersText || data.subscribersCount.toLocaleString('en-US')
        );
        if (data.unitLabel) setTgUnitLabel(data.unitLabel);
        if (data.title) setTgTitle(data.title);
        setTgOnlineCount(typeof data.onlineCount === 'number' ? data.onlineCount : null);
        if (data.inviteUrl) setTgInviteUrl(data.inviteUrl);
      }
    } catch {
      // Retry silently on next interval
    } finally {
      if (mountedRef.current) setTgLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchInstagramCount();
    void fetchTelegramCount();

    const igInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchInstagramCount();
      }
    }, INSTAGRAM_POLL_INTERVAL_MS);

    const tgInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchTelegramCount();
      }
    }, TELEGRAM_POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchInstagramCount();
        void fetchTelegramCount();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      mountedRef.current = false;
      window.clearInterval(igInterval);
      window.clearInterval(tgInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [fetchInstagramCount, fetchTelegramCount]);

  return (
    <section
      aria-label="Study Alpha Pro Instagram and Telegram community counts"
      className="w-full max-w-4xl mx-auto px-0.5"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
        {/* Instagram Curved Rectangular Card */}
        <div className="solid-liquid-glass-card relative w-full rounded-[22px] sm:rounded-[24px] px-3.5 py-3 sm:px-4 sm:py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <a
                href={igProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Study Alpha Pro on Instagram"
                className="no-liquid w-11 h-11 sm:w-12 sm:h-12 rounded-[15px] sm:rounded-[16px] bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(221,42,123,0.45)] hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 focus-visible:ring-offset-2"
              >
                <InstagramGlyph className="w-5 h-5 sm:w-6 sm:h-6" />
              </a>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 min-w-0">
                  <span className="shrink-0 text-slate-700 dark:text-slate-200">Instagram</span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={igProfileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-slate-900 dark:hover:text-white truncate transition-colors"
                  >
                    {INSTAGRAM_HANDLE}
                  </a>
                </div>

                <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
                  {igLoading ? (
                    <span className="text-xs sm:text-sm font-medium text-slate-400 dark:text-slate-400">
                      Loading followers…
                    </span>
                  ) : igFollowersText !== null ? (
                    <>
                      <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums leading-none">
                        {igFollowersText}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {igFollowersCount === 1 ? 'Follower' : 'Followers'}
                      </span>
                      {igPostsCount !== null && (
                        <span className="hidden min-[400px]:inline text-xs font-medium text-slate-400 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          · {igPostsCount} {igPostsCount === 1 ? 'Post' : 'Posts'}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                      {INSTAGRAM_HANDLE}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <a
              href={igProfileUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                playSound('click', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
              }}
              className="no-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-[13px] bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.45)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-white focus-visible:ring-offset-2"
            >
              <span>Follow</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>

        {/* Telegram Channel Curved Rectangular Card */}
        <div className="solid-liquid-glass-card relative w-full rounded-[22px] sm:rounded-[24px] px-3.5 py-3 sm:px-4 sm:py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <a
                href={tgInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Join Study Alpha Pro on Telegram"
                className="no-liquid w-11 h-11 sm:w-12 sm:h-12 rounded-[15px] sm:rounded-[16px] bg-gradient-to-tr from-[#1D9BF0] via-[#2AABEE] to-[#38BDF8] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(42,171,238,0.5)] hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
              >
                <TelegramGlyph className="w-5 h-5 sm:w-6 sm:h-6 -ml-0.5" />
              </a>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 min-w-0">
                  <span className="shrink-0 text-slate-700 dark:text-slate-200">Telegram</span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={tgInviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-slate-900 dark:hover:text-white truncate transition-colors"
                  >
                    {tgTitle}
                  </a>
                </div>

                <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
                  {tgLoading ? (
                    <span className="text-xs sm:text-sm font-medium text-slate-400 dark:text-slate-400">
                      Loading subscribers…
                    </span>
                  ) : tgSubscribersText !== null ? (
                    <>
                      <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums leading-none">
                        {tgSubscribersText}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {tgUnitLabel}
                      </span>
                      {tgOnlineCount !== null && tgOnlineCount > 0 && (
                        <span className="hidden min-[400px]:inline text-xs font-medium text-slate-400 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          · {tgOnlineCount.toLocaleString('en-US')} online
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                      Official Channel
                    </span>
                  )}
                </div>
              </div>
            </div>

            <a
              href={tgInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                playSound('click', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
              }}
              className="no-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-[13px] bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-[0_6px_16px_-6px_rgba(2,132,199,0.45)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
            >
              <span>Join</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
