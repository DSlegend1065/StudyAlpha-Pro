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
  ExternalLink,
  PictureInPicture2,
  Server,
  Sparkles
} from 'lucide-react';
import Hls from 'hls.js';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { StreamAheadBufferManager } from '../utils/streamAheadBufferManager';
import { getAccessToken, unlockDriveAccessWithGoogle } from '../services/googleWorkspaceService';
import { resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
import { withStreamProxyBase, normalizeMeshOrProxyUrl } from '../utils/driveUtils';
import { shardVideoToMultiCloudMesh } from '../utils/driveMeshClient';

export type VideoQualityOption = 'auto' | 'original' | '1080p' | '720p' | '480p' | '360p';

interface CustomVideoPlayerProps {
  src: string;
  meshStreamUrl?: string;
  backupSrc?: string;
  directFallbackSrc?: string;
  hlsProxyManifestSrc?: string;
  cloudFileFallbackUrl?: string;
  streamingProviderLabel?: string;
  openInNativeUrl?: string;
  title?: string;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  isFullscreen?: boolean;
  isRotatedLandscape?: boolean;
  isPipActive?: boolean;
  onTogglePip?: () => void;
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
  if (!src.includes('/api/media/gdrive-stream/')) return null;
  try {
    const parsed = new URL(src, 'http://localhost');
    const parts = parsed.pathname.split('/').filter(Boolean);
    const idx = parts.indexOf('gdrive-stream');
    const fileId = idx >= 0 ? parts[idx + 1] || '' : '';
    if (!fileId) return null;
    return {
      fileId,
      rk: parsed.searchParams.get('rk') || ''
    };
  } catch {
    return null;
  }
}

function isHlsStreamUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(url) || url.includes('/api/media/hls-manifest');
}

export const CustomVideoPlayer: React.FC<CustomVideoPlayerProps> = ({
  src,
  meshStreamUrl,
  backupSrc,
  directFallbackSrc,
  hlsProxyManifestSrc,
  cloudFileFallbackUrl,
  streamingProviderLabel,
  openInNativeUrl,
  title,
  soundEnabled = true,
  hapticsEnabled = true,
  isFullscreen = false,
  isRotatedLandscape = false,
  isPipActive = false,
  onTogglePip,
  onToggleFullscreen,
  onVideoRef,
  onStreamError
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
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
  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; height: number }>>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [needsTapToStart, setNeedsTapToStart] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  const [streamSourceMode, setStreamSourceMode] = useState<'primary' | 'backup'>('primary');
  // Multi-tier HTML5 + Bypass stream engine:
  // 0 = Primary Server Smart Proxy (OAuth API v3 / HD Transcode / Confirm + Stream-Ahead 10MB RAM)
  // 1 = Server Raw Original Proxy (mode=raw)
  // 2 = Browser-Direct Residential IP Google CDN / Discovered HLS Manifest (bypasses Cloud Run IP quota)
  // 3 = Server 360p Fast Zero-Buffer Transcode (mode=transcode&q=360p)
  const [streamTier, setStreamTier] = useState<0 | 1 | 2 | 3>(0);
  const [resolvedCloudBlobUrl, setResolvedCloudBlobUrl] = useState<string>('');
  const [browserDirectUrl, setBrowserDirectUrl] = useState<string>('');
  const [discoveredDriveHlsUrl, setDiscoveredDriveHlsUrl] = useState<string>('');
  const [driveFailureReason, setDriveFailureReason] = useState<string>('');
  const [discoveredMeshUrl, setDiscoveredMeshUrl] = useState<string>('');
  const [meshPlatformCount, setMeshPlatformCount] = useState<number>(0);
  const [isShardingToMesh, setIsShardingToMesh] = useState<boolean>(false);
  const [shardProgressLabel, setShardProgressLabel] = useState<string>('');
  const [isUnlockingGoogle, setIsUnlockingGoogle] = useState<boolean>(false);
  const [aiRecoveryNotice, setAiRecoveryNotice] = useState<string>('');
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
  const autoMeshTriedRef = useRef<Set<string>>(new Set());

  const effectiveBaseSrc =
    streamSourceMode === 'backup' && backupSrc ? backupSrc : src;

  const driveMeta = useMemo(() => parseDriveProxyMeta(effectiveBaseSrc), [effectiveBaseSrc]);
  const isDriveProxySrc = Boolean(driveMeta);
  const isUniversalProxySrc = effectiveBaseSrc.includes('/api/media/proxy-stream');
  const isCloudRangeProxySrc = effectiveBaseSrc.includes('/api/media/cloud-stream/');
  const isHlsSrc = useMemo(() => isHlsStreamUrl(effectiveBaseSrc), [effectiveBaseSrc]);

  const resolvedOpenInNativeUrl = useMemo(() => {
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
            setStreamTier(0);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isDriveProxySrc]);

  // Cloud Range Proxy fallback: assemble local IndexedDB/Firestore blob ONLY if /api/media/cloud-stream fails (Tier 1)
  useEffect(() => {
    if (
      streamSourceMode !== 'primary' ||
      !isCloudRangeProxySrc ||
      streamTier !== 1 ||
      !cloudFileFallbackUrl ||
      resolvedCloudBlobUrl
    ) {
      return;
    }
    let active = true;
    setLoadingStatus('Preparing cloud stream...');
    resolveCloudFileToObjectUrl(cloudFileFallbackUrl, (pct) => {
      if (active) setLoadingStatus(`Loading cloud video (${pct}%)...`);
    })
      .then((res) => {
        if (active && res.objectUrl) {
          setResolvedCloudBlobUrl(res.objectUrl);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cloudFileFallbackUrl, isCloudRangeProxySrc, resolvedCloudBlobUrl, streamSourceMode, streamTier]);

  // Auto-discover if this Google Drive video has already been sliced into Multi-Cloud Pieces
  useEffect(() => {
    setDiscoveredMeshUrl('');
    setMeshPlatformCount(0);
    if (!driveMeta?.fileId) return;
    let active = true;
    fetch(withStreamProxyBase(`/api/media/mesh-status/${encodeURIComponent(driveMeta.fileId)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          st: {
            exists?: boolean;
            status?: string;
            streamUrl?: string;
            platformsUsed?: string[];
          } | null
        ) => {
          if (!active || !st?.exists || st.status !== 'ready' || !st.streamUrl) return;
          setDiscoveredMeshUrl(withStreamProxyBase(st.streamUrl));
          setMeshPlatformCount(Array.isArray(st.platformsUsed) ? st.platformsUsed.length : 2);
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [driveMeta?.fileId]);

  // Discover available Google Drive quality renditions + HLS + direct browser CDN bypass URL
  useEffect(() => {
    if (!driveMeta) {
      setAvailableQualities(['auto', 'original']);
      setDetectedQualities([]);
      setDiscoveredDriveHlsUrl('');
      setBrowserDirectUrl('');
      setDriveFailureReason('');
      return;
    }
    let active = true;
    const rkQuery = driveMeta.rk ? `?rk=${encodeURIComponent(driveMeta.rk)}` : '';
    const sidParam = oauthSessionId ? `${rkQuery ? '&' : '?'}sid=${encodeURIComponent(oauthSessionId)}` : '';

    // Pre-fetch browser-direct residential IP candidate & failure diagnostics immediately
    fetch(
      withStreamProxyBase(
        `/api/media/gdrive-resolve-all/${encodeURIComponent(driveMeta.fileId)}${rkQuery}${sidParam}`
      )
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            detectedQualities?: string[];
            hlsUrl?: string;
            directBrowserUrl?: string;
            directConfirmed?: boolean;
            failureReason?: string;
          } | null
        ) => {
          if (!active || !data) return;
          if (Array.isArray(data.detectedQualities)) {
            setDetectedQualities(data.detectedQualities);
          }
          if (data.hlsUrl) setDiscoveredDriveHlsUrl(data.hlsUrl);
          if (data.directBrowserUrl) setBrowserDirectUrl(data.directBrowserUrl);
          if (data.failureReason) setDriveFailureReason(data.failureReason);
          setAvailableQualities(['auto', 'original', '1080p', '720p', '480p', '360p']);
        }
      )
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [driveMeta, oauthSessionId]);

  // When Tier 2 Browser-Direct Residential IP bypass is reached, ensure we have a fresh confirmed Google CDN URL
  useEffect(() => {
    if (!driveMeta || streamTier !== 2 || browserDirectUrl) return;
    let active = true;
    const rkQuery = driveMeta.rk ? `?rk=${encodeURIComponent(driveMeta.rk)}` : '';
    fetch(
      withStreamProxyBase(
        `/api/media/gdrive-confirm-url/${encodeURIComponent(driveMeta.fileId)}${rkQuery}`
      )
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { directUrl?: string; reason?: string } | null) => {
        if (!active || !data) return;
        if (data.reason) setDriveFailureReason(data.reason);
        setBrowserDirectUrl(
          data.directUrl ||
            `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveMeta.fileId)}&export=download&confirm=t`
        );
      })
      .catch(() => {
        if (active) {
          setBrowserDirectUrl(
            `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveMeta.fileId)}&export=download&confirm=t`
          );
        }
      });
    return () => {
      active = false;
    };
  }, [browserDirectUrl, driveMeta, streamTier]);

  const activeMeshStreamUrl = useMemo(() => {
    if (discoveredMeshUrl) return normalizeMeshOrProxyUrl(discoveredMeshUrl);
    if (meshStreamUrl) return normalizeMeshOrProxyUrl(meshStreamUrl);
    return '';
  }, [discoveredMeshUrl, meshStreamUrl]);

  const activeStreamUrl = useMemo(() => {
    if (streamSourceMode === 'primary' && activeMeshStreamUrl) {
      return retrySeed > 0
        ? `${activeMeshStreamUrl}${activeMeshStreamUrl.includes('?') ? '&' : '?'}r=${retrySeed}`
        : activeMeshStreamUrl;
    }

    if (streamSourceMode === 'primary' && isCloudRangeProxySrc && streamTier >= 1) {
      return resolvedCloudBlobUrl || '';
    }

    if (streamSourceMode === 'primary' && isHlsSrc && streamTier >= 1 && hlsProxyManifestSrc) {
      return hlsProxyManifestSrc;
    }

    if (streamSourceMode === 'primary' && isUniversalProxySrc && streamTier >= 1 && directFallbackSrc) {
      return directFallbackSrc;
    }

    if (driveMeta) {
      if (streamTier === 2) {
        if (discoveredDriveHlsUrl) return discoveredDriveHlsUrl;
        if (browserDirectUrl) return browserDirectUrl;
        const rkParam = driveMeta.rk ? `&resourcekey=${encodeURIComponent(driveMeta.rk)}` : '';
        return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveMeta.fileId)}&export=download&confirm=t${rkParam}`;
      }
      let url = effectiveBaseSrc;
      const params: string[] = [];
      if (streamTier === 1) {
        params.push('mode=raw');
      } else if (streamTier === 3) {
        params.push('mode=transcode');
        params.push('q=360p');
      }
      if (streamTier !== 3 && selectedQuality !== 'auto') {
        params.push(`q=${encodeURIComponent(selectedQuality)}`);
      }
      if (oauthSessionId) params.push(`sid=${encodeURIComponent(oauthSessionId)}`);
      if (retrySeed > 0) params.push(`r=${retrySeed}`);
      if (params.length > 0) {
        url = `${url}${url.includes('?') ? '&' : '?'}${params.join('&')}`;
      }
      return url;
    }

    let url = effectiveBaseSrc;
    if (retrySeed > 0 && !url.startsWith('blob:') && !url.startsWith('data:')) {
      url = `${url}${url.includes('?') ? '&' : '?'}r=${retrySeed}`;
    }
    return url;
  }, [
    activeMeshStreamUrl,
    browserDirectUrl,
    directFallbackSrc,
    discoveredDriveHlsUrl,
    driveMeta,
    effectiveBaseSrc,
    hlsProxyManifestSrc,
    isCloudRangeProxySrc,
    isHlsSrc,
    isUniversalProxySrc,
    oauthSessionId,
    resolvedCloudBlobUrl,
    retrySeed,
    selectedQuality,
    streamSourceMode,
    streamTier
  ]);

  const isActiveUrlHls = useMemo(() => isHlsStreamUrl(activeStreamUrl), [activeStreamUrl]);

  // Attach hls.js for adaptive .m3u8 playlists (Chrome/Edge/Firefox PC & Android); use native HLS on Safari
  useEffect(() => {
    const vid = videoRef.current;
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {}
      hlsRef.current = null;
    }
    setHlsLevels([]);
    setSelectedHlsLevel(-1);

    if (!vid || !activeStreamUrl || !isActiveUrlHls) {
      return;
    }

    if (!Hls.isSupported()) {
      if (vid.canPlayType('application/vnd.apple.mpegurl')) {
        vid.src = activeStreamUrl;
      }
      return;
    }

    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: true,
      startFragPrefetch: true,
      maxBufferLength: 30,
      maxMaxBufferLength: 60,
      backBufferLength: 15,
      manifestLoadingTimeOut: 6000,
      fragLoadingTimeOut: 8000
    });
    hlsRef.current = hls;

    hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
      hasMetadataOrBytesRef.current = true;
      const levels = Array.isArray(data?.levels)
        ? data.levels
            .map((lvl, index) => ({ index, height: lvl.height || 0 }))
            .filter((l) => l.height > 0)
        : [];
      setHlsLevels(levels);
      setIsBuffering(false);
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data?.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
        return;
      }
      if (streamSourceMode === 'primary' && streamTier === 0 && hlsProxyManifestSrc && activeStreamUrl !== hlsProxyManifestSrc) {
        setStreamTier(1);
        return;
      }
      if (streamSourceMode === 'primary' && backupSrc) {
        setStreamSourceMode('backup');
        setStreamTier(0);
        return;
      }
      setIsBuffering(false);
      setStreamError('Unable to load HLS live/video stream. Tap Retry or Switch Server.');
    });

    hls.loadSource(activeStreamUrl);
    hls.attachMedia(vid);

    return () => {
      try {
        hls.destroy();
      } catch {}
      if (hlsRef.current === hls) {
        hlsRef.current = null;
      }
    };
  }, [activeStreamUrl, backupSrc, hlsProxyManifestSrc, isActiveUrlHls, streamSourceMode, streamTier]);

  // Stream-Ahead Buffer Manager: instantiate and warm immediately (0ms delay) for YouTube-like instant playback
  useEffect(() => {
    if (!activeStreamUrl || isActiveUrlHls) return;
    if (activeStreamUrl.startsWith('blob:') || activeStreamUrl.startsWith('data:')) return;
    const manager = new StreamAheadBufferManager(activeStreamUrl);
    streamAheadRef.current = manager;
    streamAheadStartedRef.current = true;
    manager.start();
    return () => {
      manager.destroy();
      if (streamAheadRef.current === manager) {
        streamAheadRef.current = null;
      }
    };
  }, [activeStreamUrl, isActiveUrlHls]);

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
    setStreamSourceMode('primary');
    setStreamTier(0);
    setResolvedCloudBlobUrl('');
    setBrowserDirectUrl('');
    setDiscoveredDriveHlsUrl('');
    setDriveFailureReason('');
    setAiRecoveryNotice('');
    setSelectedQuality('auto');
    setQualityMenuOpen(false);
    setRetrySeed(0);
    pendingResumeTimeRef.current = null;
  }, [src, backupSrc]);

  // Reset playback state whenever the active stream URL changes
  useEffect(() => {
    autoPlayStartedRef.current = false;
    userPausedRef.current = false;
    playbackInFlightRef.current = false;
    hasMetadataOrBytesRef.current = false;
    clearBufferingTimers();
    setIsPlaying(false);
    setIsBuffering(true);
    setLoadingStatus(
      streamSourceMode === 'backup'
        ? 'Streaming via Backup Mirror...'
        : isHlsSrc
        ? 'Loading adaptive stream...'
        : streamTier === 0
        ? 'Streaming via server...'
        : streamTier === 1
        ? isUniversalProxySrc
          ? 'Connecting direct CDN stream...'
          : isCloudRangeProxySrc
          ? 'Loading cloud video...'
          : 'Connecting HD direct stream...'
        : streamTier === 2
        ? 'Bypassing Drive limit via browser CDN...'
        : 'Optimizing zero-buffer 360p stream...'
    );
    if (pendingResumeTimeRef.current === null) {
      setCurrentTime(0);
    }
    setDuration(0);
    setBufferedTime(0);
    setStreamError(null);
    setNeedsTapToStart(false);
    setHudVisible(true);
  }, [activeStreamUrl, clearBufferingTimers, isCloudRangeProxySrc, isHlsSrc, isUniversalProxySrc, streamSourceMode, streamTier]);

  const handleShardCurrentVideoToMesh = useCallback(async () => {
    if (isShardingToMesh || !driveMeta?.fileId) return;
    setIsShardingToMesh(true);
    setShardProgressLabel('Slicing MP4 into Multi-Cloud Pieces...');
    try {
      const result = await shardVideoToMultiCloudMesh({
        url: openInNativeUrl || `https://drive.google.com/file/d/${driveMeta.fileId}/view`,
        fileId: driveMeta.fileId,
        title,
        allowInteractiveAuth: true,
        onProgress: (_pct, msg) => setShardProgressLabel(msg)
      });
      setDiscoveredMeshUrl(withStreamProxyBase(result.streamUrl));
      setMeshPlatformCount(result.platformsUsed.length);
      setStreamError(null);
      setStreamSourceMode('primary');
      setStreamTier(0);
      setIsBuffering(true);
      setRetrySeed((s) => s + 1);
      showCommandFeedback(`Multi-Cloud Pieces Ready (${result.totalPieces} chunks)`);
    } catch (err: any) {
      showCommandFeedback(err?.message || 'Could not shard video');
    } finally {
      setIsShardingToMesh(false);
      setShardProgressLabel('');
    }
  }, [driveMeta?.fileId, isShardingToMesh, openInNativeUrl, showCommandFeedback, title]);

  const handleUnlockDriveWithGoogle = useCallback(async () => {
    if (isUnlockingGoogle) return;
    setIsUnlockingGoogle(true);
    try {
      const token = await unlockDriveAccessWithGoogle();
      if (!token) {
        showCommandFeedback('Google permission not granted');
        return;
      }
      const resp = await fetch(withStreamProxyBase('/api/media/gdrive-auth-session'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!resp.ok) {
        showCommandFeedback('Could not activate Drive session');
        return;
      }
      const data = (await resp.json().catch(() => null)) as { sid?: string } | null;
      if (data?.sid) {
        oauthSessionIdRef.current = data.sid;
        setOauthSessionId(data.sid);
        setStreamError(null);
        setStreamTier(0);
        setIsBuffering(true);
        setRetrySeed((s) => s + 1);
        showCommandFeedback('Google Drive Unlocked · HD Stream');
      }
    } catch {
      showCommandFeedback('Google Sign-In cancelled');
    } finally {
      setIsUnlockingGoogle(false);
    }
  }, [isUnlockingGoogle, showCommandFeedback]);

  const triggerFinalStreamRecovery = useCallback(async () => {
    // 1. If primary failed and backup mirror exists, switch seamlessly to backup
    if (streamSourceMode === 'primary' && backupSrc) {
      setStreamSourceMode('backup');
      setStreamTier(0);
      showCommandFeedback('Switching to Backup Mirror...');
    } else if (isDriveProxySrc && driveMeta) {
      // NEVER render Google Drive's native /preview video player!
      // Automatically attempt non-interactive Multi-Cloud Piece Slicing (server pull or silent OAuth)
      const fid = driveMeta.fileId;
      if (!activeMeshStreamUrl && !autoMeshTriedRef.current.has(fid)) {
        autoMeshTriedRef.current.add(fid);
        setIsShardingToMesh(true);
        setIsBuffering(true);
        setLoadingStatus('Routing video pieces to Multi-Cloud Mesh...');
        setShardProgressLabel('Slicing MP4 to Multi-Cloud...');
        try {
          const result = await shardVideoToMultiCloudMesh({
            url: openInNativeUrl || `https://drive.google.com/file/d/${fid}/view`,
            fileId: fid,
            title,
            allowInteractiveAuth: false,
            onProgress: (_pct, msg) => {
              setShardProgressLabel(msg);
              setLoadingStatus(msg);
            }
          });
          setDiscoveredMeshUrl(withStreamProxyBase(result.streamUrl));
          setMeshPlatformCount(result.platformsUsed.length);
          setStreamError(null);
          setStreamSourceMode('primary');
          setStreamTier(0);
          setIsBuffering(true);
          setRetrySeed((s) => s + 1);
          showCommandFeedback(`Multi-Cloud Ready (${result.totalPieces} pieces)`);
          return;
        } catch {
          // Fall through cleanly to our Custom Multi-Cloud Recovery overlay (zero Drive iframe!)
        } finally {
          setIsShardingToMesh(false);
          setShardProgressLabel('');
        }
      }

      setIsBuffering(false);
      setIsPlaying(false);
      setStreamError(
        'Google Drive blocked direct datacenter streaming. Tap "Slice to Multi-Cloud" or "Unlock with Google" to stream inside the custom player.'
      );
      if (onStreamError) onStreamError();
    } else {
      setIsBuffering(false);
      setIsPlaying(false);
      setStreamError(
        backupSrc
          ? 'Primary and backup mirror streams could not connect right now. Tap Retry or Switch Mirror.'
          : 'Unable to stream this video directly right now. Tap Retry Stream.'
      );
      if (onStreamError) onStreamError();
    }

    // 2. Consult Dual-Gemini Orchestrator in background (non-blocking) for root-cause telemetry & notice
    fetch('/api/ai/stream-orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: effectiveBaseSrc,
        fileId: driveMeta?.fileId,
        provider: streamingProviderLabel || (isDriveProxySrc ? 'gdrive' : 'external'),
        errorReason: driveFailureReason || 'direct_range_tiers_exhausted',
        currentTier: streamTier,
        hasOAuth: Boolean(oauthSessionId),
        hasBackupMirror: Boolean(backupSrc),
        effectiveNetwork:
          (navigator as unknown as { connection?: { effectiveType?: string } })?.connection
            ?.effectiveType || '4g',
        isTouchDevice: typeof window !== 'undefined' && 'ontouchstart' in window
      })
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((aiPlan: { userNotice?: string } | null) => {
        if (aiPlan?.userNotice) {
          setAiRecoveryNotice(aiPlan.userNotice);
        }
      })
      .catch(() => {});
  }, [
    activeMeshStreamUrl,
    backupSrc,
    driveFailureReason,
    driveMeta,
    effectiveBaseSrc,
    isDriveProxySrc,
    oauthSessionId,
    onStreamError,
    openInNativeUrl,
    showCommandFeedback,
    streamSourceMode,
    streamTier,
    streamingProviderLabel,
    title
  ]);

  const advanceFallbackTier = useCallback(
    (reason?: string): boolean => {
      const vid = videoRef.current;
      if (vid && vid.currentTime > 0 && pendingResumeTimeRef.current === null) {
        pendingResumeTimeRef.current = vid.currentTime;
      }

      if (streamSourceMode === 'primary') {
        if (isDriveProxySrc && streamTier < 3) {
          // If server probe already confirmed a quota/login/permission block, jump straight from Tier 0 -> Tier 2
          const nextTier = (
            streamTier === 0 &&
            (driveFailureReason === 'quota_exceeded' ||
              driveFailureReason === 'permission_denied' ||
              driveFailureReason === 'login_wall')
              ? 2
              : streamTier + 1
          ) as 1 | 2 | 3;
          setStreamTier(nextTier);
          if (reason) showCommandFeedback(reason);
          return true;
        }
        if (isUniversalProxySrc && directFallbackSrc && streamTier === 0) {
          setStreamTier(1);
          showCommandFeedback('Switching to direct CDN server...');
          return true;
        }
        if (isCloudRangeProxySrc && cloudFileFallbackUrl && streamTier === 0) {
          setStreamTier(1);
          showCommandFeedback('Switching to cloud blob stream...');
          return true;
        }
        if (isHlsSrc && hlsProxyManifestSrc && streamTier === 0) {
          setStreamTier(1);
          showCommandFeedback('Switching to CORS stream proxy...');
          return true;
        }
        if (backupSrc) {
          setStreamSourceMode('backup');
          setStreamTier(0);
          showCommandFeedback('Switched to Backup Mirror');
          return true;
        }
      } else if (backupSrc && isDriveProxySrc && streamTier < 3) {
        const nextTier = (streamTier + 1) as 1 | 2 | 3;
        setStreamTier(nextTier);
        if (reason) showCommandFeedback(reason);
        return true;
      }
      return false;
    },
    [
      backupSrc,
      cloudFileFallbackUrl,
      directFallbackSrc,
      driveFailureReason,
      hlsProxyManifestSrc,
      isCloudRangeProxySrc,
      isDriveProxySrc,
      isHlsSrc,
      isUniversalProxySrc,
      showCommandFeedback,
      streamSourceMode,
      streamTier
    ]
  );

  // Smart watchdog across backend proxy, browser CDN bypass, HLS, and Backup Mirror
  useEffect(() => {
    if (streamError) return;
    if (streamSourceMode === 'primary' && isCloudRangeProxySrc && streamTier >= 1 && !resolvedCloudBlobUrl) {
      return;
    }
    const timeoutMs =
      streamTier === 0 ? 4500 : streamTier === 1 ? 4000 : streamTier === 2 ? 4000 : 4500;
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
      // Never interrupt a tier that already has metadata or buffered bytes flowing
      if (hasMetadataOrBytesRef.current && vid.readyState >= 1) {
        return;
      }
      if (vid.readyState < 2) {
        const msg =
          streamTier === 0
            ? 'Switching to HD direct stream...'
            : streamTier === 1
            ? 'Bypassing via browser Google CDN...'
            : 'Switching to fast 360p stream...';
        const escalated = advanceFallbackTier(msg);
        if (!escalated) {
          void triggerFinalStreamRecovery();
        }
      }
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [
    activeStreamUrl,
    advanceFallbackTier,
    isCloudRangeProxySrc,
    resolvedCloudBlobUrl,
    streamError,
    streamSourceMode,
    streamTier,
    triggerFinalStreamRecovery
  ]);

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
    if (duration > 0) {
      streamAheadRef.current?.onSeek(t, duration);
    }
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
      } else if ((e.key === 'p' || e.key === 'P') && onTogglePip) {
        e.preventDefault();
        onTogglePip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTogglePip, seekBySeconds, toggleMute, togglePlayPause]);

  const effectiveTime = scrubPreviewTime !== null ? scrubPreviewTime : currentTime;
  const playedPct = duration > 0 ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100)) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, Math.max(0, (bufferedTime / duration) * 100)) : 0;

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
        key={`${effectiveBaseSrc}-${streamSourceMode}-${isActiveUrlHls ? 'hls' : activeStreamUrl || 'pending'}`}
        src={isActiveUrlHls && Hls.isSupported() ? undefined : activeStreamUrl || undefined}
        controls={false}
        controlsList="nodownload nofullscreen noremoteplayback"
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
          streamAheadRef.current?.onSeek(v.currentTime || 0, v.duration || duration || 0);
          clearBufferingTimers();
          waitingTimerRef.current = window.setTimeout(() => {
            const curr = videoRef.current;
            if (curr && !curr.paused && curr.readyState < 3) {
              setLoadingStatus('Loading...');
              setIsBuffering(true);
            }
          }, 350);

          // If a heavy HD Drive stream stalls >3.5s mid-playback, switch seamlessly to fast 360p proxy at current timestamp
          if (isDriveProxySrc && streamTier < 3) {
            stallSwitchTimerRef.current = window.setTimeout(() => {
              const curr = videoRef.current;
              if (curr && !curr.paused && curr.readyState < 3) {
                pendingResumeTimeRef.current = curr.currentTime || 0;
                setStreamTier(3);
                showCommandFeedback('Switching to instant 360p stream...');
              }
            }, 3500);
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
          // Ignore empty src errors while Tier 1 blob or HLS engine is attaching
          if (!activeStreamUrl) return;
          if (isActiveUrlHls && Hls.isSupported()) return;
          clearBufferingTimers();
          if (advanceFallbackTier()) {
            return;
          }
          void triggerFinalStreamRecovery();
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
        <div className="pointer-events-none absolute inset-0 z-[15] flex flex-col items-center justify-center gap-2.5 bg-black/45">
          <div className="w-10 h-10 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
          <span className="text-[11px] font-semibold text-white/85 drop-shadow">
            {loadingStatus}
          </span>
        </div>
      )}

      {/* Custom Stream Error & Multi-Cloud Recovery Overlay (Zero Google Drive Native Player) */}
      {streamError && (
        <div
          data-player-control="true"
          className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/92 p-6 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-full bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="max-w-sm space-y-1.5">
            <p className="text-sm font-bold text-white">{title || 'Video Stream Unavailable'}</p>
            <p className="text-xs text-slate-300 leading-relaxed">{streamError}</p>
            {aiRecoveryNotice && (
              <p className="text-[11px] font-medium text-sky-300 leading-relaxed">
                AI Orchestrator: {aiRecoveryNotice}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {driveMeta?.fileId && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleShardCurrentVideoToMesh();
                }}
                disabled={isShardingToMesh}
                className="no-liquid px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition disabled:opacity-60"
              >
                <Server className="w-3.5 h-3.5" />
                <span>{isShardingToMesh ? shardProgressLabel || 'Slicing...' : 'Slice to Multi-Cloud & Play'}</span>
              </button>
            )}
            {isDriveProxySrc && !oauthSessionId && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleUnlockDriveWithGoogle();
                }}
                disabled={isUnlockingGoogle}
                className="no-liquid px-4 py-2.5 rounded-full bg-indigo-500/90 hover:bg-indigo-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isUnlockingGoogle ? 'Connecting...' : 'Unlock with Google'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (oauthSessionIdRef.current && oauthSessionIdRef.current !== oauthSessionId) {
                  setOauthSessionId(oauthSessionIdRef.current);
                }
                setStreamError(null);
                setStreamSourceMode('primary');
                setStreamTier(0);
                setResolvedCloudBlobUrl('');
                setLoadingStatus('Loading video...');
                setIsBuffering(true);
                setRetrySeed((s) => s + 1);
              }}
              className="no-liquid px-4 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Stream</span>
            </button>
            {backupSrc && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const nextMode = streamSourceMode === 'primary' ? 'backup' : 'primary';
                  setStreamError(null);
                  setStreamSourceMode(nextMode);
                  setStreamTier(0);
                  setLoadingStatus(
                    nextMode === 'backup' ? 'Switching to Backup Mirror...' : 'Switching to Primary Stream...'
                  );
                  setIsBuffering(true);
                  setRetrySeed((s) => s + 1);
                }}
                className="no-liquid px-4 py-2.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
              >
                <Server className="w-3.5 h-3.5" />
                <span>{streamSourceMode === 'primary' ? 'Switch Mirror' : 'Try Primary'}</span>
              </button>
            )}
            {!driveMeta && resolvedOpenInNativeUrl && (
              <a
                href={resolvedOpenInNativeUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="no-liquid px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Source</span>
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
          {/* Minimal Title & Streaming Server Row (Top Left — leaves Top Right cleanly for Close button) */}
          <div className="px-4 sm:px-6 pt-3.5 pr-20 flex items-center gap-2 pointer-events-none">
            {title && (
              <p className="text-xs sm:text-sm font-bold text-white/95 truncate drop-shadow">
                {title}
              </p>
            )}
            {(activeMeshStreamUrl ||
              (streamingProviderLabel && !/google\s*drive\s*proxy/i.test(streamingProviderLabel)) ||
              streamSourceMode === 'backup') && (
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/12 border border-white/15 text-[10px] font-mono font-bold text-sky-200 backdrop-blur-md">
                {streamSourceMode === 'backup'
                  ? 'Mirror Server'
                  : activeMeshStreamUrl
                  ? `Multi-Cloud Pieces${meshPlatformCount > 0 ? ` (${meshPlatformCount})` : ''}`
                  : streamingProviderLabel}
              </span>
            )}
            {backupSrc && (
              <button
                type="button"
                data-player-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  const vid = videoRef.current;
                  if (vid && vid.currentTime > 0) {
                    pendingResumeTimeRef.current = vid.currentTime;
                  }
                  const nextMode = streamSourceMode === 'primary' ? 'backup' : 'primary';
                  setStreamSourceMode(nextMode);
                  setStreamTier(0);
                  showCommandFeedback(
                    nextMode === 'backup' ? 'Switched to Backup Mirror' : 'Switched to Primary Server'
                  );
                  playSound('click', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                }}
                className="no-liquid pointer-events-auto shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 hover:bg-sky-500/35 border border-white/20 text-[10px] font-bold text-white cursor-pointer transition"
                title="Switch Streaming Server / Mirror"
              >
                <Server className="w-3 h-3 text-sky-300" />
                <span>{streamSourceMode === 'backup' ? 'Primary' : 'Mirror'}</span>
              </button>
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
                className="absolute right-3 sm:right-6 bottom-16 sm:bottom-20 z-40 w-44 sm:w-48 max-h-[58%] overflow-y-auto rounded-2xl bg-slate-950/95 border border-white/20 backdrop-blur-xl shadow-2xl py-1.5"
              >
                <div className="px-3.5 py-1.5 border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Video Quality
                </div>
                {isActiveUrlHls && hlsLevels.length > 0 ? (
                  <>
                    <button
                      type="button"
                      data-player-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setQualityMenuOpen(false);
                        setSelectedHlsLevel(-1);
                        if (hlsRef.current) hlsRef.current.currentLevel = -1;
                        showCommandFeedback('Quality: Auto');
                        playSound('click', soundEnabled);
                      }}
                      className={`no-liquid w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold transition cursor-pointer ${
                        selectedHlsLevel === -1
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'text-white/90 hover:bg-white/10'
                      }`}
                    >
                      <span>Auto (Adaptive)</span>
                      {selectedHlsLevel === -1 && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>
                    {hlsLevels.map((lvl) => {
                      const active = selectedHlsLevel === lvl.index;
                      return (
                        <button
                          key={lvl.index}
                          type="button"
                          data-player-control="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            setQualityMenuOpen(false);
                            setSelectedHlsLevel(lvl.index);
                            if (hlsRef.current) hlsRef.current.currentLevel = lvl.index;
                            showCommandFeedback(`Quality: ${lvl.height}p`);
                            playSound('click', soundEnabled);
                          }}
                          className={`no-liquid w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold transition cursor-pointer ${
                            active
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'text-white/90 hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <span>{lvl.height}p</span>
                            <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/10 text-sky-300">
                              HLS
                            </span>
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </>
                ) : (
                  availableQualities.map((q) => {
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
                  })
                )}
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
            <div className="flex items-center justify-between gap-1 sm:gap-2 text-white">
              <div className="flex items-center gap-1 sm:gap-3 min-w-0">
                <button
                  type="button"
                  data-player-control="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlayPause(true);
                  }}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="no-liquid w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  data-player-control="true"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="no-liquid w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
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

                <span className="text-[10px] xs:text-[11px] sm:text-xs font-mono font-bold tabular-nums text-white/90 whitespace-nowrap truncate">
                  {formatTime(effectiveTime)} / {formatTime(duration)}
                </span>
              </div>

              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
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
                  className={`no-liquid h-8 sm:h-9 px-2 sm:px-3 rounded-full border text-[10px] xs:text-[11px] sm:text-xs font-mono font-bold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer active:scale-90 transition ${
                    qualityMenuOpen
                      ? 'bg-sky-500/30 border-sky-400/60 text-sky-200'
                      : 'bg-white/12 hover:bg-white/20 border-white/15 text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-300" />
                  <span>
                    {isActiveUrlHls && hlsLevels.length > 0
                      ? selectedHlsLevel === -1
                        ? 'Auto'
                        : `${hlsLevels.find((l) => l.index === selectedHlsLevel)?.height || ''}p`
                      : QUALITY_META[selectedQuality].short}
                  </span>
                </button>

                {/* Playback Speed */}
                <button
                  type="button"
                  data-player-control="true"
                  onClick={cyclePlaybackRate}
                  aria-label="Playback Speed"
                  className="no-liquid h-8 sm:h-9 px-2 sm:px-3 rounded-full bg-white/12 hover:bg-white/20 border border-white/15 text-[10px] xs:text-[11px] sm:text-xs font-mono font-bold text-sky-300 cursor-pointer active:scale-90 transition"
                >
                  {playbackRate}x
                </button>

                {/* Native Picture-in-Picture Toggle */}
                {onTogglePip && (
                  <button
                    type="button"
                    data-player-control="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      playSound('click', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      onTogglePip();
                    }}
                    aria-label={isPipActive ? 'Exit Picture-in-Picture (P)' : 'Picture-in-Picture (P)'}
                    title={isPipActive ? 'Exit Picture-in-Picture (P)' : 'Picture-in-Picture (P)'}
                    className={`no-liquid w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer active:scale-90 transition ${
                      isPipActive
                        ? 'bg-sky-500/35 border border-sky-400/60 text-sky-200'
                        : 'bg-white/12 hover:bg-white/20 text-white'
                    }`}
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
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
                    className="no-liquid w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer active:scale-90 transition"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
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
