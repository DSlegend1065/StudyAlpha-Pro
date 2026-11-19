import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  AlertCircle,
  RefreshCw,
  SlidersHorizontal,
  Check,
  Smartphone,
  ExternalLink
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { StreamAheadBufferManager } from '../utils/streamAheadBufferManager';
import { getAccessToken } from '../services/googleWorkspaceService';

export type VideoQualityOption = 'auto' | 'original' | '1080p' | '720p' | '480p' | '360p';

interface CustomVideoPlayerProps {
  src: string;
  drivePreviewUrl?: string;
  openInNativeUrl?: string;
  title?: string;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  isFullscreen?: boolean;
  isRotatedLandscape?: boolean;
  onToggleRotate?: () => void;
  onToggleFullscreen?: () => void;
  onVideoRef?: (el: HTMLVideoElement | null) => void;
  onStreamError?: () => void;
}

const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;

const QUALITY_META: Record<VideoQualityOption, { label: string; short: string; badge?: string }> = {
  auto: { label: 'Auto (Smart)', short: 'Auto' },
  original: { label: 'Original', short: 'HD', badge: 'Source' },
  '1080p': { label: '1080p Full HD', short: '1080p', badge: 'FHD' },
  '720p': { label: '720p HD', short: '720p', badge: 'HD' },
  '480p': { label: '480p Standard', short: '480p' },
  '360p': { label: '360p Data Saver', short: '360p' }
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseDriveProxyMeta(src: string): { fileId: string; rk: string } | null {
  if (!src.startsWith('/api/media/gdrive-stream/')) return null;
  try {
    const parsed = new URL(src, 'http://localhost');
    const parts = parsed.pathname.split('/').filter(Boolean);
    const fileId = parts[3] || '';
    if (!fileId) return null;
    return {
      fileId,
      rk: parsed.searchParams.get('rk') || ''
    };
  } catch {
    return null;
  }
}

export const CustomVideoPlayer: React.FC<CustomVideoPlayerProps> = ({
  src,
  drivePreviewUrl,
  openInNativeUrl,
  title,
  soundEnabled = true,
  hapticsEnabled = true,
  isFullscreen = false,
  isRotatedLandscape = false,
  onToggleRotate,
  onToggleFullscreen,
  onVideoRef,
  onStreamError
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const hideHudTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; zone: 'left' | 'center' | 'right' } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [loadingStatus, setLoadingStatus] = useState<string>('Loading video...');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [selectedQuality, setSelectedQuality] = useState<VideoQualityOption>('auto');
  const [availableQualities, setAvailableQualities] = useState<VideoQualityOption[]>([
    'auto',
    'original',
    '1080p',
    '720p',
    '480p',
    '360p'
  ]);
  const [detectedQualities, setDetectedQualities] = useState<string[]>([]);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [needsTapToStart, setNeedsTapToStart] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  // Multi-tier stream fallback:
  // 0 = Server Proxy (10MB Stream-Ahead), 1 = Server Proxy Transcode,
  // 2 = Confirmed Direct Browser drive.usercontent.google.com (with fresh uuid),
  // 3 = Direct Browser drive.google.com/uc,
  // 4 = Adaptive Cinema Fallback (Google Drive transcoded HLS/H.264 stream with pop-out shield)
  const [streamTier, setStreamTier] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [confirmedDirectUrl, setConfirmedDirectUrl] = useState<string>('');
  const [confirmUrlReady, setConfirmUrlReady] = useState<boolean>(false);
  const [oauthSessionId, setOauthSessionId] = useState<string>('');
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const [feedbackBadge, setFeedbackBadge] = useState<{ id: number; text: string } | null>(null);

  const autoPlayStartedRef = useRef(false);
  const userPausedRef = useRef(false);
  const playbackInFlightRef = useRef(false);
  const hasMetadataOrBytesRef = useRef(false);
  const streamAheadStartedRef = useRef(false);
  const waitingTimerRef = useRef<number | null>(null);
  const stallSwitchTimerRef = useRef<number | null>(null);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const streamAheadRef = useRef<StreamAheadBufferManager | null>(null);

  const driveMeta = useMemo(() => parseDriveProxyMeta(src), [src]);
  const isDriveProxySrc = Boolean(driveMeta);
  const resolvedDrivePreviewUrl = useMemo(() => {
    if (drivePreviewUrl) return drivePreviewUrl;
    if (!driveMeta) return '';
    const rkQuery = driveMeta.rk ? `?resourcekey=${encodeURIComponent(driveMeta.rk)}` : '';
    return `https://drive.google.com/file/d/${encodeURIComponent(driveMeta.fileId)}/preview${rkQuery}`;
  }, [driveMeta, drivePreviewUrl]);
  const resolvedOpenInDriveUrl = useMemo(() => {
    if (openInNativeUrl) return openInNativeUrl;
    if (!driveMeta) return '';
    const rkQuery = driveMeta.rk ? `?resourcekey=${encodeURIComponent(driveMeta.rk)}` : '';
    return `https://drive.google.com/file/d/${encodeURIComponent(driveMeta.fileId)}/view${rkQuery}`;
  }, [driveMeta, openInNativeUrl]);

  const oauthSessionIdRef = useRef<string>('');

  // If user is signed into Google with Drive scope, register ephemeral OAuth stream session
  // without interrupting an already-playing video element.
  useEffect(() => {
    if (!isDriveProxySrc) return;
    let active = true;
    getAccessToken()
      .then(async (token) => {
        if (!active || !token) return;
        const resp = await fetch('/api/media/gdrive-auth-session', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!resp.ok || !active) return;
        const data = (await resp.json().catch(() => null)) as { sid?: string } | null;
        if (active && data?.sid) {
          oauthSessionIdRef.current = data.sid;
          const vid = videoRef.current;
          if (!autoPlayStartedRef.current && (!vid || vid.readyState < 1)) {
            setOauthSessionId(data.sid);
            setStreamError(null);
            setStreamTier((curr) => (curr === 4 ? curr : 0));
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isDriveProxySrc]);

  // Resolve fresh confirmed direct URL (with uuid token for >100MB Drive videos) BEFORE mounting Tier 2 <video>
  useEffect(() => {
    if (!driveMeta || streamTier !== 2) return;
    let active = true;
    const ctrl = new AbortController();
    const timeoutId = window.setTimeout(() => ctrl.abort(), 6500);
    setConfirmUrlReady(false);
    const rkQuery = driveMeta.rk ? `?rk=${encodeURIComponent(driveMeta.rk)}` : '';
    fetch(`/api/media/gdrive-confirm-url/${encodeURIComponent(driveMeta.fileId)}${rkQuery}`, {
      signal: ctrl.signal
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { directUrl?: string; confirmed?: boolean; reason?: string } | null) => {
        if (!active) return;
        // If Drive reported quota_exceeded or permission_denied on direct download, skip straight to Tier 4 adaptive stream
        if (
          (data?.reason === 'quota_exceeded' || data?.reason === 'permission_denied') &&
          resolvedDrivePreviewUrl
        ) {
          setStreamTier(4);
          return;
        }
        if (data?.directUrl) {
          setConfirmedDirectUrl(data.directUrl);
        }
        setConfirmUrlReady(true);
      })
      .catch(() => {
        if (active) setConfirmUrlReady(true);
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      ctrl.abort();
    };
  }, [driveMeta, resolvedDrivePreviewUrl, streamTier]);

  // Discover available Google Drive quality renditions in background
  useEffect(() => {
    if (!driveMeta) {
      setAvailableQualities(['auto', 'original']);
      setDetectedQualities([]);
      return;
    }
    let active = true;
    const rkQuery = driveMeta.rk ? `?rk=${encodeURIComponent(driveMeta.rk)}` : '';
    fetch(`/api/media/gdrive-stream/${encodeURIComponent(driveMeta.fileId)}/qualities${rkQuery}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { detectedTranscodes?: string[] } | null) => {
        if (!active) return;
        const detected = Array.isArray(data?.detectedTranscodes) ? data.detectedTranscodes : [];
        setDetectedQualities(detected);
        setAvailableQualities(['auto', 'original', '1080p', '720p', '480p', '360p']);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [driveMeta]);

  const activeStreamUrl = useMemo(() => {
    if (driveMeta) {
      if (streamTier === 4) {
        return resolvedDrivePreviewUrl;
      }
      const rkParam = driveMeta.rk ? `&resourcekey=${encodeURIComponent(driveMeta.rk)}` : '';
      if (streamTier === 2) {
        // Wait until fresh uuid confirm URL resolves so <video> doesn't immediately error on unconfirmed >100MB Drive URL
        if (!confirmUrlReady) return '';
        return (
          confirmedDirectUrl ||
          `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveMeta.fileId)}&export=download&confirm=t${rkParam}`
        );
      }
      if (streamTier === 3) {
        return `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(driveMeta.fileId)}${rkParam}`;
      }
      let url = src;
      const params: string[] = [];
      if (streamTier === 1) params.push('mode=transcode');
      if (selectedQuality !== 'auto') params.push(`q=${encodeURIComponent(selectedQuality)}`);
      if (oauthSessionId) params.push(`sid=${encodeURIComponent(oauthSessionId)}`);
      if (retrySeed > 0) params.push(`r=${retrySeed}`);
      if (params.length > 0) {
        url = `${url}${url.includes('?') ? '&' : '?'}${params.join('&')}`;
      }
      return url;
    }

    let url = src;
    if (retrySeed > 0 && !url.startsWith('blob:') && !url.startsWith('data:')) {
      url = `${url}${url.includes('?') ? '&' : '?'}r=${retrySeed}`;
    }
    return url;
  }, [
    confirmUrlReady,
    confirmedDirectUrl,
    driveMeta,
    oauthSessionId,
    resolvedDrivePreviewUrl,
    retrySeed,
    selectedQuality,
    src,
    streamTier
  ]);

  // Stream-Ahead Buffer Manager: instantiate for Tier 0/1, then kick off 10 MB lookahead
  // right after metadata/moov atom handshake completes so startup bandwidth is never starved on large >100MB lectures
  useEffect(() => {
    if (!activeStreamUrl) return;
    if (streamTier >= 2) return;
    const manager = new StreamAheadBufferManager(activeStreamUrl);
    streamAheadRef.current = manager;
    streamAheadStartedRef.current = false;
    const deferredWarmTimer = window.setTimeout(() => {
      if (!streamAheadStartedRef.current && streamAheadRef.current === manager) {
        streamAheadStartedRef.current = true;
        manager.start();
      }
    }, 2400);
    return () => {
      window.clearTimeout(deferredWarmTimer);
      manager.destroy();
      if (streamAheadRef.current === manager) {
        streamAheadRef.current = null;
      }
    };
  }, [activeStreamUrl, streamTier]);

  const clearBufferingTimers = useCallback(() => {
    if (waitingTimerRef.current) {
      window.clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = null;
    }
    if (stallSwitchTimerRef.current) {
      window.clearTimeout(stallSwitchTimerRef.current);
      stallSwitchTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (onVideoRef) onVideoRef(videoRef.current);
    return () => {
      if (onVideoRef) onVideoRef(null);
    };
  }, [onVideoRef, activeStreamUrl]);

  const showCommandFeedback = useCallback((text: string) => {
    const id = Date.now();
    setFeedbackBadge({ id, text });
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackBadge((curr) => (curr?.id === id ? null : curr));
    }, 1050);
  }, []);

  const scheduleHudAutoHide = useCallback(
    (forcePlaying?: boolean) => {
      if (hideHudTimerRef.current) {
        window.clearTimeout(hideHudTimerRef.current);
        hideHudTimerRef.current = null;
      }
      const playing = forcePlaying ?? (videoRef.current ? !videoRef.current.paused : isPlaying);
      if (playing && !isScrubbing && !qualityMenuOpen) {
        hideHudTimerRef.current = window.setTimeout(() => {
          setHudVisible(false);
        }, 3000);
      }
    },
    [isPlaying, isScrubbing, qualityMenuOpen]
  );

  const revealHud = useCallback(() => {
    setHudVisible(true);
    scheduleHudAutoHide();
  }, [scheduleHudAutoHide]);

  // Reset tier & quality when switching to a brand-new video source
  useEffect(() => {
    setStreamTier(0);
    setConfirmedDirectUrl('');
    setConfirmUrlReady(false);
    setSelectedQuality('auto');
    setQualityMenuOpen(false);
    setRetrySeed(0);
    pendingResumeTimeRef.current = null;
  }, [src]);

  // Reset playback state whenever the active stream URL changes
  useEffect(() => {
    autoPlayStartedRef.current = false;
    userPausedRef.current = false;
    playbackInFlightRef.current = false;
    hasMetadataOrBytesRef.current = false;
    clearBufferingTimers();
    setIsPlaying(false);
    setIsBuffering(streamTier < 4);
    setLoadingStatus(
      streamTier === 0
        ? 'Loading video...'
        : streamTier === 1
        ? 'Switching to fast MP4 stream...'
        : streamTier === 2 || streamTier === 3
        ? 'Connecting direct stream...'
        : 'Starting adaptive stream...'
    );
    if (pendingResumeTimeRef.current === null) {
      setCurrentTime(0);
    }
    setDuration(0);
    setBufferedTime(0);
    setStreamError(null);
    setNeedsTapToStart(false);
    setHudVisible(true);
  }, [activeStreamUrl, clearBufferingTimers, streamTier]);

  const advanceFallbackTier = useCallback(
    (reason?: string): boolean => {
      if (!isDriveProxySrc) return false;
      const vid = videoRef.current;
      if (vid && vid.currentTime > 0 && pendingResumeTimeRef.current === null) {
        pendingResumeTimeRef.current = vid.currentTime;
      }
      const maxTier = resolvedDrivePreviewUrl ? 4 : 3;
      if (streamTier < maxTier) {
        const nextTier = (streamTier + 1) as 1 | 2 | 3 | 4;
        setStreamTier(nextTier);
        if (reason) showCommandFeedback(reason);
        return true;
      }
      return false;
    },
    [isDriveProxySrc, resolvedDrivePreviewUrl, showCommandFeedback, streamTier]
  );

  // Smart escalation watchdog: gives large >100MB Aarambh lectures enough time to complete virus-scan + EOF moov atom
  // and never kills a tier that has already started receiving metadata/bytes
  useEffect(() => {
    if (streamError || streamTier === 4) return;
    if (streamTier === 2 && !confirmUrlReady) return;
    const timeoutMs =
      streamTier === 0 ? 10500 : streamTier === 1 ? 7500 : streamTier === 2 ? 7000 : 4500;
    const timer = window.setTimeout(() => {
      const vid = videoRef.current;
      if (!vid) return;
      if (!vid.paused && vid.readyState >= 2) {
        setIsBuffering(false);
        return;
      }
      if (vid.readyState >= 2 && vid.paused && !userPausedRef.current) {
        setIsBuffering(false);
        setNeedsTapToStart(true);
        setHudVisible(true);
        return;
      }
      // If metadata/bytes are already flowing on a large lecture, allow it to finish buffering instead of killing Tier 0
      if (hasMetadataOrBytesRef.current && vid.readyState >= 1) {
        return;
      }
      if (vid.readyState < 2) {
        const escalated = advanceFallbackTier(
          streamTier === 0
            ? 'Switching to fast stream...'
            : streamTier < 3
            ? 'Trying direct Drive stream...'
            : 'Switching to adaptive stream...'
        );
        if (!escalated) {
          setIsBuffering(false);
          setStreamError(
            'Unable to start this video stream. Verify the Google Drive file is shared as "Anyone with the link" and tap Retry.'
          );
        }
      }
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [activeStreamUrl, advanceFallbackTier, confirmUrlReady, streamError, streamTier]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      clearBufferingTimers();
      if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, [clearBufferingTimers]);

  const attemptAutoplay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || userPausedRef.current || autoPlayStartedRef.current || playbackInFlightRef.current) {
      return;
    }
    playbackInFlightRef.current = true;
    try {
      vid.playsInline = true;
      vid.setAttribute('playsinline', '');
      vid.setAttribute('webkit-playsinline', '');
      vid.playbackRate = playbackRate;
      const p = vid.play();
      if (p !== undefined) {
        p.then(() => {
          autoPlayStartedRef.current = true;
          playbackInFlightRef.current = false;
          setIsPlaying(true);
          setNeedsTapToStart(false);
          setIsBuffering(false);
          scheduleHudAutoHide(true);
        }).catch(() => {
          try {
            vid.muted = true;
            setIsMuted(true);
            const mutedPlay = vid.play();
            if (mutedPlay !== undefined) {
              mutedPlay
                .then(() => {
                  autoPlayStartedRef.current = true;
                  playbackInFlightRef.current = false;
                  setIsPlaying(true);
                  setNeedsTapToStart(false);
                  setIsBuffering(false);
                  showCommandFeedback('Muted autoplay · Tap audio to unmute');
                  scheduleHudAutoHide(true);
                })
                .catch(() => {
                  playbackInFlightRef.current = false;
                  setNeedsTapToStart(true);
                  setIsBuffering(false);
                  setHudVisible(true);
                });
            } else {
              playbackInFlightRef.current = false;
            }
          } catch {
            playbackInFlightRef.current = false;
            setNeedsTapToStart(true);
            setIsBuffering(false);
            setHudVisible(true);
          }
        });
      } else {
        playbackInFlightRef.current = false;
      }
    } catch {
      playbackInFlightRef.current = false;
      setNeedsTapToStart(true);
      setIsBuffering(false);
    }
  }, [playbackRate, scheduleHudAutoHide, showCommandFeedback]);

  const togglePlayPause = useCallback(
    (explicitUnmute = false) => {
      const vid = videoRef.current;
      if (!vid) return;
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      setQualityMenuOpen(false);

      if (explicitUnmute && vid.muted) {
        vid.muted = false;
        setIsMuted(false);
      }

      if (vid.paused || vid.ended) {
        userPausedRef.current = false;
        vid.play()
          .then(() => {
            autoPlayStartedRef.current = true;
            setIsPlaying(true);
            setIsBuffering(false);
            setNeedsTapToStart(false);
            showCommandFeedback('Playing');
            setHudVisible(true);
            scheduleHudAutoHide(true);
          })
          .catch(() => {
            setNeedsTapToStart(true);
            setIsBuffering(false);
          });
      } else {
        userPausedRef.current = true;
        vid.pause();
        setIsPlaying(false);
        setIsBuffering(false);
        showCommandFeedback('Paused');
        setHudVisible(true);
        if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
      }
    },
    [hapticsEnabled, scheduleHudAutoHide, showCommandFeedback, soundEnabled]
  );

  const seekBySeconds = useCallback(
    (delta: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : duration;
      const target = Math.max(0, Math.min(dur || Infinity, vid.currentTime + delta));
      vid.currentTime = target;
      setCurrentTime(target);
      streamAheadRef.current?.onSeek(target, dur);
      playSound('pop', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      showCommandFeedback(delta > 0 ? `+${delta}s` : `${delta}s`);
      revealHud();
    },
    [duration, hapticsEnabled, revealHud, showCommandFeedback, soundEnabled]
  );

  const toggleMute = useCallback(
    (e?: React.MouseEvent | React.PointerEvent) => {
      if (e) e.stopPropagation();
      const vid = videoRef.current;
      if (!vid) return;
      const nextMuted = !vid.muted;
      vid.muted = nextMuted;
      if (!nextMuted && vid.volume === 0) {
        vid.volume = 1;
        setVolume(1);
      }
      setIsMuted(nextMuted);
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      showCommandFeedback(nextMuted ? 'Muted' : 'Sound On');
      revealHud();
    },
    [hapticsEnabled, revealHud, showCommandFeedback, soundEnabled]
  );

  const cyclePlaybackRate = useCallback(
    (e?: React.MouseEvent | React.PointerEvent) => {
      if (e) e.stopPropagation();
      const vid = videoRef.current;
      const idx = PLAYBACK_SPEEDS.indexOf(playbackRate as (typeof PLAYBACK_SPEEDS)[number]);
      const nextRate = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
      setPlaybackRate(nextRate);
      if (vid) vid.playbackRate = nextRate;
      playSound('pop', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      showCommandFeedback(`Speed ${nextRate}x`);
      revealHud();
    },
    [hapticsEnabled, playbackRate, revealHud, showCommandFeedback, soundEnabled]
  );

  const handleSelectQuality = useCallback(
    (nextQuality: VideoQualityOption) => {
      setQualityMenuOpen(false);
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);

      if (nextQuality === selectedQuality) {
        showCommandFeedback(`Quality: ${QUALITY_META[nextQuality].label}`);
        scheduleHudAutoHide();
        return;
      }

      const vid = videoRef.current;
      if (vid && vid.currentTime > 0) {
        pendingResumeTimeRef.current = vid.currentTime;
      }
      setSelectedQuality(nextQuality);

      if (isDriveProxySrc) {
        // Explicit resolution choices prefer transcoded renditions (Tier 1) if available,
        // while Original / Auto starts at Tier 0 (full original source + Stream-Ahead)
        if (nextQuality === 'original' || nextQuality === 'auto') {
          setStreamTier(0);
        } else {
          setStreamTier(1);
        }
      }

      showCommandFeedback(`Quality: ${QUALITY_META[nextQuality].label}`);
      revealHud();
    },
    [hapticsEnabled, isDriveProxySrc, revealHud, scheduleHudAutoHide, selectedQuality, showCommandFeedback, soundEnabled]
  );

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('[data-player-control="true"]')) {
      return;
    }

    if (qualityMenuOpen) {
      setQualityMenuOpen(false);
      scheduleHudAutoHide();
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    // When CSS-rotated 90° clockwise on a portrait mobile screen, horizontal player axis maps to screen Y
    const relX = rect
      ? isRotatedLandscape
        ? (e.clientY - rect.top) / Math.max(rect.height, 1)
        : (e.clientX - rect.left) / Math.max(rect.width, 1)
      : 0.5;
    const zone: 'left' | 'center' | 'right' =
      relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center';

    const now = Date.now();
    const last = lastTapRef.current;

    if (last && now - last.time < 280 && last.zone === zone) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = null;

      if (zone === 'left') {
        seekBySeconds(-10);
      } else if (zone === 'right') {
        seekBySeconds(10);
      } else {
        togglePlayPause(true);
      }
      return;
    }

    lastTapRef.current = { time: now, x: e.clientX, zone };

    if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      setHudVisible((prev) => {
        const next = !prev;
        if (next) {
          scheduleHudAutoHide();
        } else if (hideHudTimerRef.current) {
          window.clearTimeout(hideHudTimerRef.current);
        }
        return next;
      });
    }, 220);
  };

  // Timeline scrubbing with pointer capture (automatically supports CSS 90° rotated landscape axis)
  const computeTimeFromPointer = useCallback(
    (clientX: number, clientY: number): number => {
      const bar = progressBarRef.current;
      if (!bar || !duration) return 0;
      const rect = bar.getBoundingClientRect();
      const pct = isRotatedLandscape
        ? Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(rect.height, 1)))
        : Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
      return pct * duration;
    },
    [duration, isRotatedLandscape]
  );

  const handleScrubStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    setIsScrubbing(true);
    setQualityMenuOpen(false);
    if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
    const t = computeTimeFromPointer(e.clientX, e.clientY);
    setScrubPreviewTime(t);
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    e.stopPropagation();
    const t = computeTimeFromPointer(e.clientX, e.clientY);
    setScrubPreviewTime(t);
  };

  const handleScrubEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    const t = computeTimeFromPointer(e.clientX, e.clientY);
    if (videoRef.current && Number.isFinite(t)) {
      const dur =
        Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0
          ? videoRef.current.duration
          : duration;
      videoRef.current.currentTime = t;
      setCurrentTime(t);
      streamAheadRef.current?.onSeek(t, dur);
    }
    setIsScrubbing(false);
    setScrubPreviewTime(null);
    triggerHaptic('light', hapticsEnabled);
    scheduleHudAutoHide();
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlayPause(true);
      } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        seekBySeconds(-10);
      } else if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        seekBySeconds(10);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seekBySeconds, toggleMute, togglePlayPause]);

  const effectiveTime = scrubPreviewTime !== null ? scrubPreviewTime : currentTime;
  const playedPct = duration > 0 ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100)) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, Math.max(0, (bufferedTime / duration) * 100)) : 0;

  if (streamTier === 4 && resolvedDrivePreviewUrl) {
    return (
      <div
        ref={containerRef}
        onContextMenu={(e) => e.preventDefault()}
        className="relative w-full h-full bg-black select-none overflow-hidden flex items-center justify-center"
      >
        {/* Adaptive Google Drive Cinema Fallback (plays >100MB, quota-limited, and HEVC/MKV lectures reliably) */}
        <iframe
          key={resolvedDrivePreviewUrl}
          src={resolvedDrivePreviewUrl}
          title={title || 'Lecture Video'}
          className="w-full h-full border-none block bg-black"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
        />

        {/* Top-Right Pop-out Shield covering Google Drive's external pop-out button */}
        <div
          aria-hidden="true"
          onClick={(e) => e.stopPropagation()}
          className="absolute top-0 right-0 w-16 h-16 z-30 bg-black/95 pointer-events-auto"
        />

        {/* Minimal Top-Left Title + Subtle Controls (leaves Top-Right for Modal Close X) */}
        <div className="absolute top-3 left-3 z-40 flex items-center gap-2 pointer-events-auto">
          {onToggleRotate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleRotate();
              }}
              title={isRotatedLandscape ? 'Exit Landscape Rotation' : 'Rotate to Landscape'}
              className="no-liquid h-8 px-2.5 rounded-full bg-black/75 hover:bg-white/20 text-white border border-white/20 inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{isRotatedLandscape ? 'Portrait' : 'Landscape'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setStreamTier(0);
              setRetrySeed((s) => s + 1);
            }}
            title="Switch back to Direct Stream Player"
            className="no-liquid h-8 px-2.5 rounded-full bg-black/75 hover:bg-sky-500/80 text-white border border-white/20 inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Direct</span>
          </button>
          {resolvedOpenInDriveUrl && (
            <a
              href={resolvedOpenInDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="Open directly in Google Drive App"
              className="no-liquid h-8 px-2.5 rounded-full bg-sky-500/25 hover:bg-sky-500/80 text-sky-200 hover:text-white border border-sky-400/35 inline-flex items-center gap-1.5 text-[11px] font-bold transition"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Drive</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      onPointerUp={handleSurfacePointerUp}
      style={{ touchAction: 'manipulation' }}
      className="relative w-full h-full bg-black select-none overflow-hidden flex items-center justify-center"
    >
      {/* Underlying HTML5 <video> with native controls & pointer events strictly disabled
          so neither the browser nor Google Drive ever intercepts user touches */}
      <video
        ref={videoRef}
        key={`${activeStreamUrl || 'pending-confirm'}`}
        src={activeStreamUrl || undefined}
        controls={false}
        controlsList="nodownload nofullscreen noremoteplayback"
        disablePictureInPicture
        playsInline
        preload="auto"
        className="w-full h-full object-contain pointer-events-none select-none bg-black"
        onLoadedMetadata={(e) => {
          hasMetadataOrBytesRef.current = true;
          if (!streamAheadStartedRef.current && streamAheadRef.current) {
            streamAheadStartedRef.current = true;
            streamAheadRef.current.start();
          }
          const v = e.currentTarget;
          const dur = Number.isFinite(v.duration) ? v.duration : 0;
          setDuration(dur);
          if (pendingResumeTimeRef.current !== null && pendingResumeTimeRef.current > 0) {
            const target =
              dur > 0
                ? Math.min(pendingResumeTimeRef.current, Math.max(0, dur - 1))
                : pendingResumeTimeRef.current;
            pendingResumeTimeRef.current = null;
            try {
              v.currentTime = target;
              setCurrentTime(target);
            } catch {}
          }
          if (v.readyState >= 2) {
            clearBufferingTimers();
            setIsBuffering(false);
          }
          attemptAutoplay();
        }}
        onLoadedData={() => {
          clearBufferingTimers();
          setIsBuffering(false);
          attemptAutoplay();
        }}
        onCanPlay={() => {
          clearBufferingTimers();
          setIsBuffering(false);
          attemptAutoplay();
        }}
        onCanPlayThrough={() => {
          clearBufferingTimers();
          setIsBuffering(false);
        }}
        onPlay={() => {
          autoPlayStartedRef.current = true;
          setIsPlaying(true);
          setNeedsTapToStart(false);
          scheduleHudAutoHide(true);
        }}
        onPlaying={() => {
          clearBufferingTimers();
          autoPlayStartedRef.current = true;
          setIsPlaying(true);
          setIsBuffering(false);
          setNeedsTapToStart(false);
        }}
        onPause={() => {
          clearBufferingTimers();
          setIsPlaying(false);
          setIsBuffering(false);
          setHudVisible(true);
        }}
        onEnded={() => {
          clearBufferingTimers();
          setIsPlaying(false);
          setIsBuffering(false);
          setHudVisible(true);
        }}
        onTimeUpdate={(e) => {
          if (isScrubbing) return;
          const v = e.currentTarget;
          if (!v.paused && v.readyState >= 2) {
            clearBufferingTimers();
            setIsBuffering(false);
            setIsPlaying(true);
          }
          setCurrentTime(v.currentTime || 0);
          if (Number.isFinite(v.duration) && v.duration > 0) {
            setDuration(v.duration);
          }
          let nextBufferedEnd = bufferedTime;
          if (v.buffered && v.buffered.length > 0) {
            nextBufferedEnd = v.buffered.end(v.buffered.length - 1);
            setBufferedTime(nextBufferedEnd);
          }
          if (Number.isFinite(v.duration) && v.duration > 0) {
            streamAheadRef.current?.onPlaybackProgress(
              v.currentTime || 0,
              v.duration,
              nextBufferedEnd
            );
          }
        }}
        onProgress={(e) => {
          const v = e.currentTarget;
          if (v.buffered && v.buffered.length > 0) {
            hasMetadataOrBytesRef.current = true;
            const end = v.buffered.end(v.buffered.length - 1);
            setBufferedTime(end);
            if (Number.isFinite(v.duration) && v.duration > 0) {
              streamAheadRef.current?.onPlaybackProgress(v.currentTime || 0, v.duration, end);
            }
          }
        }}
        onWaiting={() => {
          const v = videoRef.current;
          if (!v || v.paused || v.readyState >= 3) return;
          clearBufferingTimers();
          waitingTimerRef.current = window.setTimeout(() => {
            const curr = videoRef.current;
            if (curr && !curr.paused && curr.readyState < 3) {
              setLoadingStatus('Buffering...');
              setIsBuffering(true);
            }
          }, 450);

          // If a heavy raw Drive file stalls >6.5s mid-playback, switch seamlessly at current timestamp
          if (isDriveProxySrc && streamTier === 0) {
            stallSwitchTimerRef.current = window.setTimeout(() => {
              const curr = videoRef.current;
              if (curr && !curr.paused && curr.readyState < 3) {
                pendingResumeTimeRef.current = curr.currentTime || 0;
                setStreamTier(1);
                showCommandFeedback('Optimizing stream speed...');
              }
            }, 6500);
          }
        }}
        onSeeked={() => {
          clearBufferingTimers();
          setIsBuffering(false);
        }}
        onVolumeChange={(e) => {
          setIsMuted(e.currentTarget.muted || e.currentTarget.volume === 0);
          setVolume(e.currentTarget.volume);
        }}
        onError={() => {
          // Ignore empty src errors while Tier 2 is awaiting fresh uuid confirm URL
          if (!activeStreamUrl) return;
          clearBufferingTimers();
          if (advanceFallbackTier()) {
            return;
          }
          setIsBuffering(false);
          setIsPlaying(false);
          setStreamError(
            'Unable to stream this video directly. Make sure the Google Drive file is shared as "Anyone with the link" and tap Retry.'
          );
          if (onStreamError) onStreamError();
        }}
      />

      {/* Live Action Command Feedback Pill */}
      {feedbackBadge && (
        <div className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full bg-black/75 border border-white/25 text-xs font-bold text-white shadow-xl backdrop-blur-md animate-fadeIn">
          {feedbackBadge.text}
        </div>
      )}

      {/* Buffering Indicator */}
      {isBuffering && !streamError && (
        <div className="pointer-events-none absolute inset-0 z-15 flex flex-col items-center justify-center gap-2.5 bg-black/45">
          <div className="w-10 h-10 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
          <span className="text-[11px] font-semibold text-white/85 drop-shadow">
            {loadingStatus}
          </span>
        </div>
      )}

      {/* Stream Error State (stays inside our custom player, never leaks Drive native UI) */}
      {streamError && (
        <div
          data-player-control="true"
          className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/90 p-6 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="max-w-sm space-y-1.5">
            <p className="text-sm font-bold text-white">{title || 'Video Stream Unavailable'}</p>
            <p className="text-xs text-slate-300 leading-relaxed">{streamError}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (oauthSessionIdRef.current && oauthSessionIdRef.current !== oauthSessionId) {
                  setOauthSessionId(oauthSessionIdRef.current);
                }
                setStreamError(null);
                setStreamTier(0);
                setLoadingStatus('Loading video...');
                setIsBuffering(true);
                setRetrySeed((s) => s + 1);
              }}
              className="no-liquid px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Stream</span>
            </button>
            {resolvedOpenInDriveUrl && (
              <a
                href={resolvedOpenInDriveUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="no-liquid px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Drive</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Tap-to-Start Overlay if Mobile Browser Blocked Autoplay */}
      {needsTapToStart && !streamError && (
        <div
          data-player-control="true"
          onClick={(e) => {
            e.stopPropagation();
            togglePlayPause(true);
          }}
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/55 cursor-pointer"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlayPause(true);
            }}
            aria-label="Play Video"
            className="no-liquid w-16 h-16 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 flex items-center justify-center shadow-[0_0_30px_rgba(56,189,248,0.55)] active:scale-90 transition cursor-pointer"
          >
            <Play className="w-8 h-8 fill-current ml-0.5" />
          </button>
        </div>
      )}

      {/* Custom Interactive Player Controls HUD */}
      {!streamError && !needsTapToStart && (
        <div
          className={`absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-200 ${
            hudVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 26%, rgba(0,0,0,0) 68%, rgba(0,0,0,0.82) 100%)'
          }}
        >
          {/* Minimal Title Row (Top Left — leaves Top Right cleanly for Close button) */}
          <div className="px-4 sm:px-6 pt-3.5 pr-16 pointer-events-none">
            {title && (
              <p className="text-xs sm:text-sm font-bold text-white/95 truncate drop-shadow">
                {title}
              </p>
            )}
          </div>

          {/* Center Transport Controls (-10s | Play/Pause | +10s) */}
          <div className="flex items-center justify-center gap-6 sm:gap-10 pointer-events-none">
            <button
              type="button"
              data-player-control="true"
              onClick={(e) => {
                e.stopPropagation();
                seekBySeconds(-10);
              }}
              aria-label="Rewind 10 seconds"
              className="no-liquid pointer-events-auto w-12 h-12 rounded-full bg-black/55 hover:bg-black/75 border border-white/25 text-white flex flex-col items-center justify-center backdrop-blur-md active:scale-90 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="text-[9px] font-mono font-bold -mt-0.5">10</span>
            </button>

            <button
              type="button"
              data-player-control="true"
              onClick={(e) => {
                e.stopPropagation();
                togglePlayPause(true);
              }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="no-liquid pointer-events-auto w-16 h-16 rounded-full bg-white/95 hover:bg-white text-slate-950 flex items-center justify-center shadow-[0_8px_28px_rgba(0,0,0,0.5)] active:scale-90 transition cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              data-player-control="true"
              onClick={(e) => {
                e.stopPropagation();
                seekBySeconds(10);
              }}
              aria-label="Forward 10 seconds"
              className="no-liquid pointer-events-auto w-12 h-12 rounded-full bg-black/55 hover:bg-black/75 border border-white/25 text-white flex flex-col items-center justify-center backdrop-blur-md active:scale-90 transition cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span className="text-[9px] font-mono font-bold -mt-0.5">10</span>
            </button>
          </div>

          {/* Bottom Timeline & Compact Controls */}
          <div
            data-player-control="true"
            onClick={(e) => e.stopPropagation()}
            className="relative px-3.5 sm:px-6 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2 space-y-2"
          >
            {/* Quality Selector Popover Menu */}
            {qualityMenuOpen && (
              <div
                data-player-control="true"
                onClick={(e) => e.stopPropagation()}
                className="absolute right-4 sm:right-6 bottom-20 z-40 w-48 rounded-2xl bg-slate-950/95 border border-white/20 backdrop-blur-xl shadow-2xl overflow-hidden py-1.5"
              >
                <div className="px-3.5 py-1.5 border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Video Quality
                </div>
                {availableQualities.map((q) => {
                  const meta = QUALITY_META[q];
                  const active = selectedQuality === q;
                  const isDetected = detectedQualities.includes(q);
                  return (
                    <button
                      key={q}
                      type="button"
                      data-player-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectQuality(q);
                      }}
                      className={`no-liquid w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'text-white/90 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span>{meta.label}</span>
                        {(meta.badge || isDetected) && (
                          <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10 text-sky-300">
                            {meta.badge || 'MP4'}
                          </span>
                        )}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Interactive Scrubber */}
            <div
              ref={progressBarRef}
              onPointerDown={handleScrubStart}
              onPointerMove={handleScrubMove}
              onPointerUp={handleScrubEnd}
              onPointerCancel={handleScrubEnd}
              style={{ touchAction: 'none' }}
              className="relative w-full h-7 flex items-center cursor-pointer group"
            >
              <div className="relative w-full h-1.5 group-hover:h-2 rounded-full bg-white/25 overflow-hidden transition-all">
                <div
                  className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-400 to-cyan-300 rounded-full"
                  style={{ width: `${playedPct}%` }}
                />
              </div>

              <div
                style={{ left: `${playedPct}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 border-sky-400 shadow-md transition-transform group-hover:scale-125"
              />

              {isScrubbing && scrubPreviewTime !== null && (
                <div
                  style={{ left: `${playedPct}%` }}
                  className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-black/85 border border-white/25 text-[11px] font-mono font-bold text-white"
                >
                  {formatTime(scrubPreviewTime)}
                </div>
              )}
            </div>

            {/* Bottom Controls Row */}
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  data-player-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlayPause(true);
                  }}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="no-liquid w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer active:scale-90 transition"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  data-player-control="true"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="no-liquid w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer active:scale-90 transition"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-amber-300" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>

                <input
                  type="range"
                  data-player-control="true"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setVolume(v);
                    if (videoRef.current) {
                      videoRef.current.volume = v;
                      videoRef.current.muted = v === 0;
                    }
                    setIsMuted(v === 0);
                    revealHud();
                  }}
                  aria-label="Volume"
                  className="hidden sm:block w-20 accent-sky-400 cursor-pointer"
                />

                <span className="text-[11px] sm:text-xs font-mono font-bold tabular-nums text-white/90 whitespace-nowrap">
                  {formatTime(effectiveTime)} / {formatTime(duration)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Quality Control Selector */}
                <button
                  type="button"
                  data-player-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQualityMenuOpen((prev) => !prev);
                    setHudVisible(true);
                    if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
                    playSound('click', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  aria-label="Video Quality"
                  title="Video Quality"
                  className={`no-liquid h-9 px-2.5 sm:px-3 rounded-full border text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-90 transition ${
                    qualityMenuOpen
                      ? 'bg-sky-500/30 border-sky-400/60 text-sky-200'
                      : 'bg-white/12 hover:bg-white/20 border-white/15 text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-sky-300" />
                  <span>{QUALITY_META[selectedQuality].short}</span>
                </button>

                {/* Playback Speed */}
                <button
                  type="button"
                  data-player-control="true"
                  onClick={cyclePlaybackRate}
                  aria-label="Playback Speed"
                  className="no-liquid h-9 px-2.5 sm:px-3 rounded-full bg-white/12 hover:bg-white/20 border border-white/15 text-xs font-mono font-bold text-sky-300 cursor-pointer active:scale-90 transition"
                >
                  {playbackRate}x
                </button>

                {/* Orientation Toggle */}
                {onToggleRotate && (
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      playSound('click', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      onToggleRotate();
                      showCommandFeedback(isRotatedLandscape ? 'Portrait View' : 'Landscape View');
                    }}
                    aria-label="Toggle Landscape Rotation"
                    title="Toggle Landscape Rotation"
                    className="no-liquid w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer active:scale-90 transition"
                  >
                    <Smartphone
                      className={`w-4 h-4 transition-transform ${
                        isRotatedLandscape ? 'rotate-90 text-sky-300' : 'text-white'
                      }`}
                    />
                  </button>
                )}

                {onToggleFullscreen && (
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      playSound('click', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      onToggleFullscreen();
                    }}
                    aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                    className="no-liquid w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer active:scale-90 transition"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
