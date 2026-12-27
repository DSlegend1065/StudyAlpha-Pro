import React, { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import {
  resolveMediaUrl,
  toEmbeddableDriveUrl,
  isDirectVideoFileUrl,
  isDirectDocumentFileUrl,
  isHlsStreamUrl,
  isDirectAudioFileUrl,
  isDirectImageFileUrl,
  isSafeHttpUrl,
  isWebLinkResource,
  isProtonDriveUrl,
  extractDriveFileId,
  extractYouTubeId,
  extractYouTubeStartSeconds,
  buildYouTubeEmbedUrl,
  sanitizeInputUrl,
  buildWorkerStreamUrl,
  buildDriveProxyStreamUrl,
  buildDirectDriveDownloadUrl,
  buildAndroidVlcIntentUrl,
  buildDesktopVlcProtocolUrl
} from '../utils/driveUtils';
import mpegts from 'mpegts.js';
import Hls from 'hls.js';
import { reportDetectedVideoDuration } from '../utils/videoDurationService';
import {
  GoogleDriveVideoFile,
  BackendDriveResolveResult,
  fetchGoogleDriveFileMeta,
  fetchGoogleDriveVideoBlobUrl,
  resolveDriveVideoViaBackend,
  getCachedDriveResolveSync,
  isSameOriginDriveBackendLikelyAvailable,
  markSameOriginDriveBackendUnavailable,
  resolveTsSeekPoint,
  fetchTsSeekResultMeta,
  ensureBackendDriveStreamTicket,
  getCachedBackendDriveStreamTicketSync
} from '../services/googleWorkspaceService';
import {
  getCachedWorkerHealthSync,
  probeWorkerHealth
} from '../services/streamingConfigService';
import {
  getCloudFileObjectUrlSync,
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from '../utils/cloudFileStorage';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import {
  pauseBackgroundMidframes,
  resumeBackgroundMidframes
} from '../utils/videoMidframeExtractor';
import {
  getNetworkAdaptationState,
  markRuntimeSlowConnection,
  subscribeNetworkAdaptation,
  NetworkAdaptationState
} from '../utils/networkAdaptation';
import {
  buildPdfCacheKey,
  buildPdfStreamProxyUrl,
  fetchPdfMeta,
  getCachedPdfMetaSync,
  isBackendPdfProxyAvailable,
  unwrapLegacyNetlifyProxyUrl
} from '../utils/pdfCacheService';
import {
  triggerDirectMaterialDownload,
  triggerRealtimeStreamDownload
} from '../utils/directDownloadService';
import {
  recordCourseVideoProgress,
  schedulePredictiveVideoPreload,
  pausePredictivePreloading,
  resumePredictivePreloading,
  getNextLectureInSequence,
  prefetchActiveVideoAhead,
  cancelActiveAheadPrefetch
} from '../services/predictiveVideoPreloader';
import { useStudy } from '../context/StudyContext';
import { MobilePdfCanvasViewer } from './MobilePdfCanvasViewer';
import { ProtonDriveDirectPanel } from './ProtonDriveDirectPanel';
import { LectureEngagementBar } from './LectureEngagementBar';
import { LectureCommentsDrawer } from './LectureCommentsDrawer';
import { HybridEngineSwitcher } from './HybridEngineSwitcher';
import { useLectureEngagement } from '../hooks/useLectureEngagement';
import { formatCompactCount } from '../services/lectureEngagementService';
import {
  DashJsMediaPlayer,
  HybridAudioTrackOption,
  HybridEngineMode,
  HybridQualityOption,
  buildHybridProxyUrl,
  detectHybridVideoRoute,
  loadDashJs,
  resolveConfiguredProxyBaseUrl
} from '../utils/hybridVideoRouter';
import {
  X,
  AlertCircle,
  ExternalLink,
  FolderOpen,
  FileText,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  PictureInPicture2,
  RotateCcw,
  RotateCw,
  RefreshCw,
  Tv,
  SlidersHorizontal,
  Gauge,
  Check,
  Sun,
  KeyRound,
  Download,
  SkipForward,
  Link2,
  Copy,
  ThumbsUp,
  ThumbsDown,
  MessageSquare,
  Shield,
  Globe,
  Headphones,
  MoreVertical,
  Cast,
  Sparkles,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  onSelectMaterial?: (material: StudyMaterial, keepFullscreen?: boolean) => void;
  initialFullscreen?: boolean;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 3, 4, 5] as const;
const VIDEO_QUALITIES = ['auto', '1080p', '720p', '480p', '360p', '240p'] as const;
type VideoQuality = (typeof VIDEO_QUALITIES)[number];

const VIDEO_QUALITY_LABELS: Record<VideoQuality, string> = {
  auto: 'Auto',
  '1080p': '1080p',
  '720p': '720p',
  '480p': '480p',
  '360p': '360p',
  '240p': '240p'
};

type MediaBufferPhase =
  | 'idle'
  | 'metadata'
  | 'initializing'
  | 'buffering'
  | 'stalled'
  | 'ready'
  | 'paused-ready';

const BUFFER_PHASE_LABELS: Record<MediaBufferPhase, string> = {
  idle: 'Loading...',
  metadata: 'Loading...',
  initializing: 'Loading...',
  buffering: 'Loading...',
  stalled: 'Loading...',
  ready: '',
  'paused-ready': 'Ready to play'
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const VIDEO_PLAYBACK_STORAGE_PREFIX = 'studypulse_video_playback_time:';

function readSavedVideoPlaybackTime(storageKey: string): number {
  if (!storageKey || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { time?: number; duration?: number } | number;
    const time = typeof parsed === 'number' ? parsed : Number(parsed?.time);
    const duration = typeof parsed === 'object' && parsed !== null ? Number(parsed.duration) : 0;
    if (!Number.isFinite(time) || time <= 1) return 0;
    if (Number.isFinite(duration) && duration > 0 && time >= duration - 2) return 0;
    return time;
  } catch {
    return 0;
  }
}

function writeSavedVideoPlaybackTime(storageKey: string, time: number, duration: number): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    if (!Number.isFinite(time) || time <= 1) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    if (Number.isFinite(duration) && duration > 0 && time >= duration - 2) {
      window.localStorage.removeItem(storageKey);
      return;
    }
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({
        time: Math.floor(time * 10) / 10,
        duration: Number.isFinite(duration) ? duration : 0,
        updatedAt: Date.now()
      })
    );
  } catch {}
}

interface UseVideoPlaybackPersistenceOptions {
  enabled: boolean;
  videoKey: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isAnchoredStream: boolean;
  tsSeekOffsetRef: React.MutableRefObject<number>;
  effectiveTotalDuration: number;
  resumeTimeRef: React.MutableRefObject<number>;
  onRestoreTime: (restoredSeconds: number) => void;
}

function useVideoPlaybackPersistence({
  enabled,
  videoKey,
  videoRef,
  isAnchoredStream,
  tsSeekOffsetRef,
  effectiveTotalDuration,
  resumeTimeRef,
  onRestoreTime
}: UseVideoPlaybackPersistenceOptions) {
  const storageKey = enabled && videoKey ? `${VIDEO_PLAYBACK_STORAGE_PREFIX}${videoKey}` : '';
  const latestLogicalTimeRef = useRef<number>(0);
  const latestDurationRef = useRef<number>(0);
  const isAnchoredRef = useRef<boolean>(isAnchoredStream);
  const activeStorageKeyRef = useRef<string>(storageKey);
  const closedManuallyRef = useRef<boolean>(false);

  isAnchoredRef.current = isAnchoredStream;
  activeStorageKeyRef.current = storageKey;
  if (effectiveTotalDuration > 0) {
    latestDurationRef.current = effectiveTotalDuration;
  }

  const getCurrentPersistableTime = useCallback((): number => {
    const vid = videoRef.current;
    if (
      vid &&
      !closedManuallyRef.current &&
      (vid.getAttribute('src') || vid.srcObject || isAnchoredRef.current)
    ) {
      const raw = vid.currentTime || 0;
      const logical = isAnchoredRef.current ? tsSeekOffsetRef.current + raw : raw;
      if (Number.isFinite(logical) && (logical > 0 || vid.readyState >= 1)) {
        return logical;
      }
    }
    return latestLogicalTimeRef.current;
  }, [tsSeekOffsetRef, videoRef]);

  const savePlaybackTime = useCallback(() => {
    const key = activeStorageKeyRef.current;
    if (!key) return;
    const current = getCurrentPersistableTime();
    const vid = videoRef.current;
    const dur =
      latestDurationRef.current > 0
        ? latestDurationRef.current
        : vid && Number.isFinite(vid.duration)
        ? vid.duration
        : 0;
    writeSavedVideoPlaybackTime(key, current, dur);
  }, [getCurrentPersistableTime, videoRef]);

  const markManualCloseAndSave = useCallback(() => {
    savePlaybackTime();
    closedManuallyRef.current = true;
  }, [savePlaybackTime]);

  const updatePlaybackProgress = useCallback((logicalTime: number, durationSec?: number) => {
    if (Number.isFinite(logicalTime) && logicalTime >= 0) {
      latestLogicalTimeRef.current = logicalTime;
    }
    if (durationSec && Number.isFinite(durationSec) && durationSec > 0) {
      latestDurationRef.current = durationSec;
    }
  }, []);

  const clearSavedPlaybackTime = useCallback(() => {
    latestLogicalTimeRef.current = 0;
    resumeTimeRef.current = 0;
    if (activeStorageKeyRef.current && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(activeStorageKeyRef.current);
      } catch {}
    }
  }, [resumeTimeRef]);

  // Restore saved playback position when video opens and persist it on modal close/unmount/tab hide
  useLayoutEffect(() => {
    closedManuallyRef.current = false;
    if (!storageKey) {
      resumeTimeRef.current = 0;
      latestLogicalTimeRef.current = 0;
      latestDurationRef.current = 0;
      return;
    }

    const restored = readSavedVideoPlaybackTime(storageKey);
    resumeTimeRef.current = restored;
    latestLogicalTimeRef.current = restored;
    latestDurationRef.current = 0;
    onRestoreTime(restored);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        savePlaybackTime();
      }
    };

    window.addEventListener('pagehide', savePlaybackTime);
    window.addEventListener('beforeunload', savePlaybackTime);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', savePlaybackTime);
      window.removeEventListener('beforeunload', savePlaybackTime);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (!closedManuallyRef.current) {
        savePlaybackTime();
      }
    };
  }, [onRestoreTime, resumeTimeRef, savePlaybackTime, storageKey]);

  return {
    savePlaybackTime,
    markManualCloseAndSave,
    updatePlaybackProgress,
    clearSavedPlaybackTime
  };
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose,
  onSelectMaterial,
  initialFullscreen = false
}) => {
  const {
    studyMaterials,
    soundEnabled,
    hapticsEnabled,
    showToast,
    streamWorkerBaseUrl,
    driveAccessToken,
    connectGoogleDriveAccount,
    isDriveSigningIn,
    uiMode,
    isAdmin,
    folderDpOverrides
  } = useStudy();
  const isOldUi = uiMode === 'old';
  const isVaromPlayerActive = true;
  const [pdfAutoFallbackToDrive, setPdfAutoFallbackToDrive] = useState<boolean>(false);
  const [preferCanvasForDrivePdf, setPreferCanvasForDrivePdf] = useState<boolean>(false);

  const subFolderLower = (material.subFolderId || '').trim().toLowerCase();
  const subjectLower = (material.subjectId || '').trim().toLowerCase();

  const rawMaterialUrl = unwrapLegacyNetlifyProxyUrl(
    sanitizeInputUrl(material.driveUrl || material.pdfUrl || '')
  );
  const initialSyncCloudHit = isCloudFileUrl(rawMaterialUrl)
    ? getCloudFileObjectUrlSync(rawMaterialUrl)
    : null;

  const [resolvedCloudObjectUrl, setResolvedCloudObjectUrl] = useState<string>(
    () => initialSyncCloudHit?.objectUrl || ''
  );
  const [resolvedCloudMimeType, setResolvedCloudMimeType] = useState<string>(
    () => initialSyncCloudHit?.mimeType || ''
  );
  const [resolvedCloudFileType, setResolvedCloudFileType] = useState<
    'video' | 'photo' | 'pdf' | ''
  >(() => initialSyncCloudHit?.fileType || '');
  const [cloudLoadProgressPct, setCloudLoadProgressPct] = useState<number>(() =>
    initialSyncCloudHit ? 100 : 0
  );
  const [cloudLoadError, setCloudLoadError] = useState<string>('');
  const [pdfStreamTicket, setPdfStreamTicket] = useState<string>(
    () => getCachedBackendDriveStreamTicketSync()
  );
  const [pdfTicketReady, setPdfTicketReady] = useState<boolean>(
    () => !driveAccessToken || Boolean(getCachedBackendDriveStreamTicketSync())
  );

  // Synchronous 0ms cache hits for pre-warmed / recently opened Drive videos & Worker health
  const initialSyncBackendResolve = rawMaterialUrl
    ? getCachedDriveResolveSync(rawMaterialUrl, {
        workerBaseUrl: streamWorkerBaseUrl || undefined
      })
    : null;
  const initialSyncWorkerHealth = streamWorkerBaseUrl
    ? getCachedWorkerHealthSync(streamWorkerBaseUrl)
    : { checked: true, ok: false, normalized: '' };
  const initialResolvedDurationSec =
    initialSyncBackendResolve?.durationSec && initialSyncBackendResolve.durationSec > 0
      ? initialSyncBackendResolve.durationSec
      : initialSyncBackendResolve?.file?.durationMillis
      ? Number(initialSyncBackendResolve.file.durationMillis) / 1000
      : 0;

  // Backend Drive extraction & direct HTML5 streaming state
  const initialIsDriveVideo = Boolean(
    rawMaterialUrl && !isCloudFileUrl(rawMaterialUrl) && resolveMediaUrl(rawMaterialUrl).type === 'gdrive'
  );
  const [backendResolved, setBackendResolved] = useState<BackendDriveResolveResult | null>(
    () => initialSyncBackendResolve
  );
  const [isResolvingBackend, setIsResolvingBackend] = useState<boolean>(
    () => initialIsDriveVideo && !initialSyncBackendResolve
  );
  const [backendResolveSettled, setBackendResolveSettled] = useState<boolean>(
    () => !initialIsDriveVideo || Boolean(initialSyncBackendResolve)
  );
  const [cloudRetryNonce, setCloudRetryNonce] = useState<number>(0);
  const [verifiedWorkerUrl, setVerifiedWorkerUrl] = useState<string>(() =>
    initialSyncWorkerHealth.checked && initialSyncWorkerHealth.ok ? streamWorkerBaseUrl : ''
  );
  const [workerProbeDone, setWorkerProbeDone] = useState<boolean>(
    () => !streamWorkerBaseUrl || initialSyncWorkerHealth.checked
  );
  const [driveFileMeta, setDriveFileMeta] = useState<GoogleDriveVideoFile | null>(() =>
    initialSyncBackendResolve?.file
      ? {
          id: initialSyncBackendResolve.file.id,
          name: initialSyncBackendResolve.file.name,
          mimeType: initialSyncBackendResolve.file.mimeType,
          size: initialSyncBackendResolve.file.size,
          thumbnailLink: initialSyncBackendResolve.file.thumbnailLink
        }
      : null
  );
  const [driveDirectBlobUrl, setDriveDirectBlobUrl] = useState<string>('');
  const [driveDirectPct, setDriveDirectPct] = useState<number>(0);
  const [driveDirectLoading, setDriveDirectLoading] = useState<boolean>(false);
  const [driveDirectError, setDriveDirectError] = useState<boolean>(false);
  const [driveAuthNeeded, setDriveAuthNeeded] = useState<boolean>(false);

  // Native HTML5 <video> streaming state + MPEG-TS MSE support + Quality scaling
  const [directVideoSrc, setDirectVideoSrc] = useState<string>('');
  const [isMpegTsDetected, setIsMpegTsDetected] = useState<boolean>(
    () => initialSyncBackendResolve?.containerFormat === 'mpegts'
  );
  const [tsStartByte, setTsStartByte] = useState<number>(0);
  const [tsTargetSeek, setTsTargetSeek] = useState<{ targetSec: number; seekId: string } | null>(
    null
  );
  const [tsSeekOffsetSec, setTsSeekOffsetSec] = useState<number>(0);
  const [tsTotalDurationSec, setTsTotalDurationSec] = useState<number>(
    () => (initialResolvedDurationSec > 0 ? initialResolvedDurationSec : 0)
  );
  const tsSeekSeqRef = useRef<number>(0);
  const pendingSeekTargetRef = useRef<number | null>(null);
  const pendingSeekSetAtRef = useRef<number>(0);
  const seekReconcileRef = useRef<{
    epoch: number;
    targetSec: number;
    anchorSec: number;
    issuedAt: number;
    mode: 'native' | 'mpegts' | 'quality';
    seekId: string;
    metaReconciled: boolean;
    frameCommitted: boolean;
  } | null>(null);
  const [networkState, setNetworkState] = useState<NetworkAdaptationState>(() =>
    getNetworkAdaptationState()
  );
  const manualQualityOverrideRef = useRef<boolean>(false);
  const [videoQuality, setVideoQuality] = useState<VideoQuality>('auto');
  const [qualitySeekSec, setQualitySeekSec] = useState<number>(0);
  const [qualitySwitchGen, setQualitySwitchGen] = useState<number>(0);
  const [showQualityMenu, setShowQualityMenu] = useState<boolean>(false);
  const [workerStreamFailed, setWorkerStreamFailed] = useState<boolean>(false);
  const [tsProxyFailed, setTsProxyFailed] = useState<boolean>(false);
  const [tsMseFailed, setTsMseFailed] = useState<boolean>(false);
  const [directDriveHtml5Failed, setDirectDriveHtml5Failed] = useState<boolean>(false);
  const [driveIframeFallback, setDriveIframeFallback] = useState<boolean>(false);
  const [externalIframeFallback, setExternalIframeFallback] = useState<boolean>(false);
  const [videoError, setVideoError] = useState<boolean>(false);
  const [streamReloadNonce, setStreamReloadNonce] = useState<number>(0);
  const [pdfIframeLoaded, setPdfIframeLoaded] = useState<boolean>(false);
  const [pdfMetaSettled, setPdfMetaSettled] = useState<boolean>(false);
  const [largePdfAutoInfo, setLargePdfAutoInfo] = useState<{
    totalBytes: number;
    filename: string;
    allowPreviewOverride: boolean;
  } | null>(null);
  const lastResolvedDirectSrcRef = useRef<string>('');

  // Native HTML5 <video> controls & floating HUD state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [bufferPhase, setBufferPhase] = useState<MediaBufferPhase>('idle');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(
    () => (initialResolvedDurationSec > 0 ? initialResolvedDurationSec : 0)
  );
  const [bufferedPct, setBufferedPct] = useState<number>(0);

  useEffect(() => {
    const effectiveDur =
      isMpegTsDetected && tsTotalDurationSec > 0 ? tsTotalDurationSec : duration;
    const rawDurationUrl = sanitizeInputUrl(material.driveUrl || material.pdfUrl || '');
    if (rawDurationUrl && Number.isFinite(effectiveDur) && effectiveDur > 0.5) {
      reportDetectedVideoDuration(rawDurationUrl, effectiveDur);
    }
  }, [material.driveUrl, material.pdfUrl, duration, tsTotalDurationSec, isMpegTsDetected]);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const [hoverScrubTime, setHoverScrubTime] = useState<number | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1);
  const [videoBrightness, setVideoBrightness] = useState<number>(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);
  const [moreMenuView, setMoreMenuView] = useState<'root' | 'speed' | 'quality' | 'audio' | null>(null);
  const [ambientModeEnabled, setAmbientModeEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('sapro_player_ambient_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [commentsDrawerOpen, setCommentsDrawerOpen] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(initialFullscreen);
  const [isRotatedLandscape, setIsRotatedLandscape] = useState<boolean>(false);
  const [seekFeedback, setSeekFeedback] = useState<{
    side: 'left' | 'right';
    amount: number;
    key: number;
  } | null>(null);
  const [verticalOsd, setVerticalOsd] = useState<{
    kind: 'brightness' | 'volume';
    percent: number;
  } | null>(null);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720
  }));

  const fullscreenOverlayRef = useRef<HTMLDivElement>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);
  const videoWrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubberTrackRef = useRef<HTMLDivElement>(null);
  const scrubberPointerIdRef = useRef<number | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement>(null);
  const volumePointerIdRef = useRef<number | null>(null);
  const mpegtsPlayerRef = useRef<mpegts.Player | null>(null);
  const tsSeekOffsetRef = useRef<number>(0);
  const tsSeekInflightRef = useRef<number>(0);
  const tsSeekAbortCtrlRef = useRef<AbortController | null>(null);
  const tsProbeAttemptedRef = useRef<boolean>(false);
  const lastKnownDurationRef = useRef<number>(0);
  const wasPlayingBeforeSwitchRef = useRef<boolean>(false);
  const wasPlayingBeforeScrubRef = useRef<boolean>(false);
  const pendingPlayAfterSeekRef = useRef<boolean>(false);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const controlsTimeoutRef = useRef<number | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const verticalOsdTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const scrubTargetRef = useRef<number>(0);
  const stallWatchdogRef = useRef<number | null>(null);
  const stallRecoveryCountRef = useRef<number>(0);
  const watchdogPatienceCountRef = useRef<number>(0);
  const resumeTimeRef = useRef<number>(0);
  const lastPlaybackTimeRef = useRef<number>(0);
  const tsInitialResumeRequestedRef = useRef<string>('');
  const hasAttemptedInitialAutoPlayRef = useRef<boolean>(false);
  const isResettingVideoRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const codecTranscodeFallbackAttemptedRef = useRef<boolean>(false);
  const streamLowNetRef = useRef<boolean>(getNetworkAdaptationState().isSlowNetwork);
  const destroyedMpegTsPlayersRef = useRef<WeakSet<mpegts.Player>>(new WeakSet());
  const lastMountedMpegTsUrlRef = useRef<string>('');
  const lastScrubNativeSeekAtRef = useRef<number>(0);
  const optimisticMountErrorRef = useRef<boolean>(false);
  const controlsVisibleRef = useRef<boolean>(true);
  const lastTimeStateUpdateAtRef = useRef<number>(0);
  const lastBufferedPctRef = useRef<number>(0);
  const lastMouseWakeAtRef = useRef<number>(0);
  const playerSessionIdRef = useRef<string>(
    `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  );
  const qualityRetryCountRef = useRef<number>(0);
  const qualitySeekGraceUntilRef = useRef<number>(0);
  const autoDownloadedPdfKeyRef = useRef<string>('');
  const mpegtsRuntimeRef = useRef<{
    sizeBytes?: number;
    durationSec?: number;
    tsTotalDurationSec: number;
    tsStartByte: number;
    hasActiveWorkerUrl: boolean;
    streamWorkerBaseUrl: string;
    tsProxyFailed: boolean;
    tsMseFailed: boolean;
    backendStreamUrl?: string;
    backendSupportsTranscode?: boolean;
    isDriveVideo: boolean;
    extractedDriveFileId: string;
    videoQuality: VideoQuality;
    qualitySeekSec: number;
  }>({
    tsTotalDurationSec: 0,
    tsStartByte: 0,
    hasActiveWorkerUrl: false,
    streamWorkerBaseUrl: '',
    tsProxyFailed: false,
    tsMseFailed: false,
    isDriveVideo: false,
    extractedDriveFileId: '',
    videoQuality: 'auto',
    qualitySeekSec: 0
  });
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center'
  });
  const gestureRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    height: number;
    width: number;
    rotated: boolean;
    half: 'left' | 'right';
    zone35: 'left' | 'right' | 'center';
    isMiddle: boolean;
    verticalMode: 'brightness' | 'volume' | null;
    startBrightness: number;
    startVolume: number;
    moved: boolean;
  } | null>(null);
  const playerInitializedRef = useRef<boolean>(false);

  const [inspectedUrlMeta, setInspectedUrlMeta] = useState<{
    finalUrl: string;
    detectedKind: 'video' | 'hls' | 'audio' | 'image' | 'pdf' | 'html' | 'binary';
    canEmbed: boolean;
    title?: string;
    thumbnailUrl?: string;
    mediaUrl?: string;
  } | null>(null);
  const [isInspectingUrl, setIsInspectingUrl] = useState(false);
  const [externalViewMode, setExternalViewMode] = useState<'embed' | 'card'>('embed');
  const [forceExternalEmbed, setForceExternalEmbed] = useState(false);
  const [copiedExternalLink, setCopiedExternalLink] = useState(false);
  const [useHlsProxyFallback, setUseHlsProxyFallback] = useState(false);
  const [useExternalMediaProxy, setUseExternalMediaProxy] = useState(false);
  const [usePhotoProxyFallback, setUsePhotoProxyFallback] = useState(false);
  const [useAudioProxyFallback, setUseAudioProxyFallback] = useState(false);
  const [engineMode, setEngineMode] = useState<HybridEngineMode>('auto');
  const [adaptiveQualities, setAdaptiveQualities] = useState<HybridQualityOption[]>([]);
  const [selectedAdaptiveQuality, setSelectedAdaptiveQuality] = useState<number>(-1);
  const [audioTracks, setAudioTracks] = useState<HybridAudioTrackOption[]>([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState<number>(0);
  const [showAudioMenu, setShowAudioMenu] = useState<boolean>(false);
  const hlsPlayerRef = useRef<Hls | null>(null);
  const dashPlayerRef = useRef<DashJsMediaPlayer | null>(null);
  const dashRawTracksRef = useRef<unknown[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isCloudUrl = isCloudFileUrl(rawMaterialUrl);
  const baseMedia = resolveMediaUrl(rawMaterialUrl);

  // Reset per-material link & fallback state and inspect external HTTP URLs non-blockingly
  useEffect(() => {
    setInspectedUrlMeta(null);
    setExternalViewMode('embed');
    setForceExternalEmbed(false);
    setExternalIframeFallback(false);
    setCopiedExternalLink(false);
    setUseHlsProxyFallback(false);
    setUseExternalMediaProxy(false);
    setUsePhotoProxyFallback(false);
    setUseAudioProxyFallback(false);
    setEngineMode('auto');
    setAdaptiveQualities([]);
    setSelectedAdaptiveQuality(-1);
    setAudioTracks([]);
    setSelectedAudioTrack(0);
    setShowAudioMenu(false);

    const shouldInspect =
      !isCloudUrl &&
      baseMedia.type === 'external' &&
      /^https?:\/\//i.test(rawMaterialUrl) &&
      isSameOriginDriveBackendLikelyAvailable();

    if (!shouldInspect) {
      setIsInspectingUrl(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    setIsInspectingUrl(true);

    void fetch(`/api/url/inspect?url=${encodeURIComponent(rawMaterialUrl)}`, {
      signal: controller.signal,
      cache: 'default'
    })
      .then(async (resp) => {
        if (!resp.ok) return null;
        return (await resp.json()) as {
          ok?: boolean;
          finalUrl?: string;
          detectedKind?: 'video' | 'hls' | 'audio' | 'image' | 'pdf' | 'html' | 'binary';
          canEmbed?: boolean;
          title?: string;
          thumbnailUrl?: string;
          mediaUrl?: string;
        };
      })
      .then((data) => {
        if (cancelled || !data || !data.ok || !data.detectedKind || !data.finalUrl) return;
        setInspectedUrlMeta({
          finalUrl: data.finalUrl,
          detectedKind: data.detectedKind,
          canEmbed: data.canEmbed !== false,
          ...(data.title ? { title: data.title } : {}),
          ...(data.thumbnailUrl ? { thumbnailUrl: data.thumbnailUrl } : {}),
          ...(data.mediaUrl ? { mediaUrl: data.mediaUrl } : {})
        });
        if (data.detectedKind === 'html' && !data.mediaUrl) {
          setExternalIframeFallback(true);
          setIsBuffering(false);
          setVideoError(false);
        }
      })
      .catch(() => {
        // Non-fatal: fall back seamlessly to direct playback / iframe embed
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (!cancelled) {
          setIsInspectingUrl(false);
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [rawMaterialUrl, isCloudUrl, baseMedia.type]);

  const effectiveMaterialUrl =
    inspectedUrlMeta?.mediaUrl || inspectedUrlMeta?.finalUrl || rawMaterialUrl;

  const media = useMemo(() => {
    const resolved = resolveMediaUrl(effectiveMaterialUrl);
    if (resolved.type === 'external' && inspectedUrlMeta) {
      if (inspectedUrlMeta.detectedKind === 'hls') {
        return {
          ...resolved,
          type: 'hls' as const,
          directStreamUrl: effectiveMaterialUrl,
          providerLabel: 'HLS Stream',
          canEmbed: true
        };
      }
      if (inspectedUrlMeta.detectedKind === 'video') {
        return {
          ...resolved,
          type: 'video' as const,
          directStreamUrl: effectiveMaterialUrl,
          providerLabel: 'Direct Video',
          canEmbed: true
        };
      }
      if (inspectedUrlMeta.detectedKind === 'audio') {
        return {
          ...resolved,
          type: 'audio' as const,
          directStreamUrl: effectiveMaterialUrl,
          providerLabel: 'Audio Lecture',
          canEmbed: true
        };
      }
      if (inspectedUrlMeta.detectedKind === 'image') {
        return {
          ...resolved,
          type: 'image' as const,
          directStreamUrl: effectiveMaterialUrl,
          viewerUrl: effectiveMaterialUrl,
          providerLabel: 'Image',
          canEmbed: true
        };
      }
      if (inspectedUrlMeta.detectedKind === 'pdf') {
        return {
          ...resolved,
          type: 'document' as const,
          directStreamUrl: effectiveMaterialUrl,
          viewerUrl: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(effectiveMaterialUrl)}`,
          providerLabel: 'PDF Reader',
          canEmbed: true
        };
      }
      return {
        ...resolved,
        canEmbed: inspectedUrlMeta.canEmbed
      };
    }
    return resolved;
  }, [effectiveMaterialUrl, inspectedUrlMeta]);

  const isProtonDriveRaw =
    !isCloudUrl &&
    (media.type === 'proton' || isProtonDriveUrl(effectiveMaterialUrl) || isProtonDriveUrl(rawMaterialUrl));

  const isPhotoMaterial =
    !isProtonDriveRaw &&
    (material.type === 'photo' ||
      subFolderLower === 'photos' ||
      resolvedCloudFileType === 'photo' ||
      resolvedCloudMimeType.startsWith('image/') ||
      media.type === 'image' ||
      isDirectImageFileUrl(effectiveMaterialUrl) ||
      rawMaterialUrl.startsWith('data:image/') ||
      /[?&]type=photo/i.test(rawMaterialUrl));

  const isAudioMaterial =
    !isPhotoMaterial &&
    !isProtonDriveRaw &&
    (media.type === 'audio' || isDirectAudioFileUrl(effectiveMaterialUrl));

  const hybridRoute = useMemo(
    () => detectHybridVideoRoute(effectiveMaterialUrl),
    [effectiveMaterialUrl]
  );

  const ytVideoId = !isPhotoMaterial && !isAudioMaterial && !isProtonDriveRaw ? extractYouTubeId(effectiveMaterialUrl) : null;
  const isYouTubeMedia = media.type === 'youtube' || Boolean(ytVideoId);
  const isPlatformVideoEmbed =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isProtonDriveRaw &&
    (hybridRoute.engine === 'vimeo' || hybridRoute.engine === 'dailymotion');
  const isDashMedia =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isProtonDriveRaw &&
    hybridRoute.isDash;
  const isHlsMedia =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isProtonDriveRaw &&
    (media.type === 'hls' || isHlsStreamUrl(effectiveMaterialUrl));

  const openDirectLinkUrl =
    !isCloudUrl && isSafeHttpUrl(media.openInNativeUrl || effectiveMaterialUrl)
      ? media.openInNativeUrl || effectiveMaterialUrl
      : '';

  const onlineMcqTargetUrl =
    media.viewerUrl && isSafeHttpUrl(media.viewerUrl)
      ? media.viewerUrl
      : openDirectLinkUrl;

  const isOnlineMcqPurePage =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isCloudUrl &&
    !media.isFolder &&
    !isYouTubeMedia &&
    !isHlsMedia &&
    subFolderLower === 'online_mcq' &&
    Boolean(onlineMcqTargetUrl);

  const isProtonDriveMaterial =
    isProtonDriveRaw &&
    !isOnlineMcqPurePage;

  const isPlatformEmbed =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isOnlineMcqPurePage &&
    !isProtonDriveMaterial &&
    !isPlatformVideoEmbed &&
    media.type === 'embed' &&
    Boolean(media.viewerUrl && isSafeHttpUrl(media.viewerUrl));

  const isConfirmedNonVideoHtml =
    (inspectedUrlMeta?.detectedKind === 'html' && !inspectedUrlMeta?.mediaUrl) ||
    material.type === 'link' ||
    (subFolderLower === 'online_mcq' && isWebLinkResource(effectiveMaterialUrl));

  const isVideoIntentMaterial =
    material.type === 'video' ||
    subFolderLower === 'lecture' ||
    subjectLower === 'marathon';

  const isLinkIntentMaterial =
    material.type === 'link' ||
    (subFolderLower === 'online_mcq' &&
      material.type !== 'pdf' &&
      material.type !== 'video' &&
      isWebLinkResource(effectiveMaterialUrl));

  const isDocumentIntentMaterial =
    !isLinkIntentMaterial &&
    (['pdf', 'notes', 'questions', 'dpp', 'module', 'acp', 'test', 'document'].includes(
      String(material.type || '').toLowerCase()
    ) ||
      [
        'notes',
        'acp',
        'dpp',
        'module',
        'test',
        'qna',
        'sample_papers',
        'pdf',
        'pdfs',
        'book',
        'books',
        'pyq',
        'worksheet',
        'solution',
        'solutions',
        'revision'
      ].includes(subFolderLower) ||
      /\.pdf(?:$|[?#&%])/i.test(effectiveMaterialUrl) ||
      /\.pdf\b/i.test(material.title || ''));

  const isExternalLinkMaterial =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isOnlineMcqPurePage &&
    !isProtonDriveMaterial &&
    !isPlatformEmbed &&
    !isCloudUrl &&
    !media.isFolder &&
    !isYouTubeMedia &&
    !isHlsMedia &&
    media.type === 'external' &&
    !isDirectVideoFileUrl(effectiveMaterialUrl) &&
    !isDirectDocumentFileUrl(effectiveMaterialUrl) &&
    (isLinkIntentMaterial || (!isDocumentIntentMaterial && !isVideoIntentMaterial));

  const isDeclaredDocument =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isOnlineMcqPurePage &&
    !isProtonDriveMaterial &&
    !isPlatformEmbed &&
    !isYouTubeMedia &&
    !isHlsMedia &&
    !isExternalLinkMaterial &&
    (isDocumentIntentMaterial ||
      media.type === 'document' ||
      /docs\.google\.com\/(document|spreadsheets|presentation)\//i.test(effectiveMaterialUrl));

  const isVideoLecture =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isOnlineMcqPurePage &&
    !isProtonDriveMaterial &&
    !isPlatformEmbed &&
    !isDeclaredDocument &&
    !isExternalLinkMaterial &&
    !media.isFolder &&
    (material.type === 'video' ||
      subFolderLower === 'lecture' ||
      subjectLower === 'marathon' ||
      resolvedCloudFileType === 'video' ||
      resolvedCloudMimeType.startsWith('video/') ||
      media.type === 'video' ||
      isHlsMedia ||
      isDashMedia ||
      isPlatformVideoEmbed ||
      isYouTubeMedia ||
      isDirectVideoFileUrl(effectiveMaterialUrl) ||
      media.type === 'gdrive');

  const isDocumentMaterial =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isOnlineMcqPurePage &&
    !isProtonDriveMaterial &&
    !isPlatformEmbed &&
    !isVideoLecture &&
    !isExternalLinkMaterial &&
    (isDeclaredDocument ||
      resolvedCloudFileType === 'pdf' ||
      resolvedCloudMimeType === 'application/pdf' ||
      media.type === 'gdrive' ||
      media.type === 'document');

  const youtubeStartSec = ytVideoId ? extractYouTubeStartSeconds(effectiveMaterialUrl) : 0;
  const youtubeEmbedUrl = ytVideoId
    ? buildYouTubeEmbedUrl(ytVideoId, {
        startSec: youtubeStartSec,
        autoplay: true
      })
    : '';
  const unifiedEmbedUrl =
    youtubeEmbedUrl || (isPlatformVideoEmbed ? hybridRoute.embedUrl || '' : '');
  const hasConfiguredProxy = Boolean(resolveConfiguredProxyBaseUrl(streamWorkerBaseUrl));

  const engagement = useLectureEngagement({
    enabled: isVideoLecture,
    materialId: material.id,
    channelId: 'next_toppers',
    soundEnabled,
    hapticsEnabled,
    onShowToast: showToast
  });

  // Track viewport dimensions cleanly for rotated mobile landscape fullscreen + live network status
  useEffect(() => {
    const syncDims = () => {
      setViewportDims({ w: window.innerWidth, h: window.innerHeight });
    };
    syncDims();
    window.addEventListener('resize', syncDims, { passive: true });
    window.addEventListener('orientationchange', syncDims, { passive: true });
    const unsubNet = subscribeNetworkAdaptation(setNetworkState);
    return () => {
      window.removeEventListener('resize', syncDims);
      window.removeEventListener('orientationchange', syncDims);
      unsubNet();
    };
  }, []);

  // Resolve cloudfile:// blobs cleanly (instant 0ms hit when already cached in RAM, live progress otherwise)
  useEffect(() => {
    let active = true;
    if (!isCloudUrl) {
      setResolvedCloudObjectUrl('');
      setResolvedCloudMimeType('');
      setResolvedCloudFileType('');
      setCloudLoadProgressPct(0);
      setCloudLoadError('');
      return;
    }

    const syncHit = getCloudFileObjectUrlSync(rawMaterialUrl);
    if (syncHit) {
      setResolvedCloudObjectUrl(syncHit.objectUrl);
      setResolvedCloudMimeType(syncHit.mimeType || '');
      setResolvedCloudFileType(syncHit.fileType || '');
      setCloudLoadProgressPct(100);
      setCloudLoadError('');
      return;
    }

    setCloudLoadError('');
    setCloudLoadProgressPct(0);

    resolveCloudFileToObjectUrl(rawMaterialUrl, (pct) => {
      if (active) setCloudLoadProgressPct(pct);
    })
      .then((res) => {
        if (!active) return;
        setResolvedCloudObjectUrl(res.objectUrl);
        setResolvedCloudMimeType(res.mimeType || '');
        setResolvedCloudFileType(res.fileType || '');
        setCloudLoadProgressPct(100);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setCloudLoadError((err as { message?: string })?.message || 'Could not load cloud file');
      });

    return () => {
      active = false;
    };
  }, [isCloudUrl, rawMaterialUrl, cloudRetryNonce]);

  const pdfCacheKey =
    isDocumentMaterial && !isCloudUrl ? buildPdfCacheKey(rawMaterialUrl) : '';

  // Ensure authenticated Drive stream ticket when signed in (public PDFs mount immediately at 0ms)
  useEffect(() => {
    let active = true;
    if (!isDocumentMaterial || isCloudUrl || !pdfCacheKey || !driveAccessToken) {
      setPdfTicketReady(true);
      return;
    }

    const existingTicket = getCachedBackendDriveStreamTicketSync();
    if (existingTicket) {
      setPdfStreamTicket(existingTicket);
      setPdfTicketReady(true);
      return;
    }

    setPdfTicketReady(false);
    const ticketSafetyTimer = window.setTimeout(() => {
      if (active) setPdfTicketReady(true);
    }, 1200);
    ensureBackendDriveStreamTicket()
      .then((ticket) => {
        if (!active) return;
        window.clearTimeout(ticketSafetyTimer);
        if (ticket) setPdfStreamTicket(ticket);
        setPdfTicketReady(true);
      })
      .catch(() => {
        if (active) {
          window.clearTimeout(ticketSafetyTimer);
          setPdfTicketReady(true);
        }
      });

    return () => {
      active = false;
      window.clearTimeout(ticketSafetyTimer);
    };
  }, [driveAccessToken, isCloudUrl, isDocumentMaterial, pdfCacheKey]);

  const extractedDriveFileId =
    media.type === 'gdrive'
      ? backendResolved?.fileId || extractDriveFileId(rawMaterialUrl) || media.fileId || ''
      : '';
  const isDriveVideo =
    isVideoLecture && !isCloudUrl && media.type === 'gdrive' && Boolean(extractedDriveFileId);
  const hasBackendStream = Boolean(backendResolved?.streamUrl);
  const hasActiveWorkerUrl = Boolean(
    streamWorkerBaseUrl && verifiedWorkerUrl === streamWorkerBaseUrl && !workerStreamFailed
  );

  // Lightweight preconnect hint for verified/configured streaming Worker origin while metadata resolves (Varom UI only)
  useEffect(() => {
    if (!isVaromPlayerActive || !isDriveVideo || !streamWorkerBaseUrl || typeof document === 'undefined') return;
    let origin = '';
    try {
      origin = new URL(streamWorkerBaseUrl).origin;
    } catch {
      return;
    }
    const existing = document.head.querySelector(`link[rel="preconnect"][href="${origin}"]`);
    if (existing) return;
    const preconnectLink = document.createElement('link');
    preconnectLink.rel = 'preconnect';
    preconnectLink.href = origin;
    preconnectLink.crossOrigin = 'anonymous';
    document.head.appendChild(preconnectLink);
    return () => {
      if (preconnectLink.parentNode) {
        preconnectLink.parentNode.removeChild(preconnectLink);
      }
    };
  }, [isDriveVideo, isVaromPlayerActive, streamWorkerBaseUrl]);

  // Verify any configured Cloudflare Worker base URL via CORS JSON health check (instant 0ms hit when cached)
  useEffect(() => {
    let active = true;
    if (!isVaromPlayerActive || !isDriveVideo || !streamWorkerBaseUrl) {
      setVerifiedWorkerUrl('');
      setWorkerProbeDone(true);
      return;
    }

    const syncCheck = getCachedWorkerHealthSync(streamWorkerBaseUrl);
    if (syncCheck.checked) {
      setVerifiedWorkerUrl(syncCheck.ok ? streamWorkerBaseUrl : '');
      setWorkerProbeDone(true);
      return;
    }

    setWorkerProbeDone(false);
    probeWorkerHealth(streamWorkerBaseUrl)
      .then((res) => {
        if (!active) return;
        setVerifiedWorkerUrl(res.ok ? streamWorkerBaseUrl : '');
      })
      .catch(() => {
        if (active) setVerifiedWorkerUrl('');
      })
      .finally(() => {
        if (active) setWorkerProbeDone(true);
      });

    return () => {
      active = false;
    };
  }, [isDriveVideo, isVaromPlayerActive, streamWorkerBaseUrl]);

  useEffect(() => {
    const syncCached = rawMaterialUrl
      ? getCachedDriveResolveSync(rawMaterialUrl, {
          workerBaseUrl: streamWorkerBaseUrl || undefined
        })
      : null;
    const cachedDuration =
      syncCached?.durationSec && syncCached.durationSec > 0
        ? syncCached.durationSec
        : syncCached?.file?.durationMillis
        ? Number(syncCached.file.durationMillis) / 1000
        : 0;

    setWorkerStreamFailed(false);
    setTsProxyFailed(false);
    setTsMseFailed(false);
    setDirectDriveHtml5Failed(false);
    setDriveIframeFallback(false);
    setExternalIframeFallback(false);
    setDriveAuthNeeded(false);
    lastResolvedDirectSrcRef.current = '';
    setIsMpegTsDetected(syncCached?.containerFormat === 'mpegts');
    setTsStartByte(0);
    setTsTargetSeek(null);
    setTsSeekOffsetSec(0);
    setTsTotalDurationSec(cachedDuration > 0 ? cachedDuration : 0);
    manualQualityOverrideRef.current = false;
    setVideoQuality('auto');
    setQualitySeekSec(0);
    setQualitySwitchGen((g) => g + 1);
    setShowQualityMenu(false);
    setShowSpeedMenu(false);
    setCommentsDrawerOpen(false);
    setBufferPhase('idle');
    tsSeekOffsetRef.current = 0;
    tsSeekInflightRef.current = 0;
    lastMountedMpegTsUrlRef.current = '';
    if (tsSeekAbortCtrlRef.current) {
      try {
        tsSeekAbortCtrlRef.current.abort();
      } catch {}
      tsSeekAbortCtrlRef.current = null;
    }
    pendingSeekTargetRef.current = null;
    pendingSeekSetAtRef.current = 0;
    seekReconcileRef.current = null;
    tsProbeAttemptedRef.current = false;
    codecTranscodeFallbackAttemptedRef.current = false;
    streamLowNetRef.current = getNetworkAdaptationState().isSlowNetwork;
    tsInitialResumeRequestedRef.current = '';
    lastKnownDurationRef.current = cachedDuration > 0 ? cachedDuration : 0;
    wasPlayingBeforeSwitchRef.current = false;
    wasPlayingBeforeScrubRef.current = false;
    pendingPlayAfterSeekRef.current = false;
    stallRecoveryCountRef.current = 0;
    lastPlaybackTimeRef.current = 0;
    hasAttemptedInitialAutoPlayRef.current = false;
    optimisticMountErrorRef.current = false;
    lastTimeStateUpdateAtRef.current = 0;
    lastBufferedPctRef.current = 0;
  }, [material.id, driveAccessToken, streamWorkerBaseUrl, uiMode, rawMaterialUrl]);

  // Step 1-2 Backend API Pipeline: 0ms synchronous cache hydration when pre-warmed, else single deduplicated resolve
  useEffect(() => {
    let active = true;

    if (!isVaromPlayerActive || !isDriveVideo || !rawMaterialUrl) {
      setBackendResolved(null);
      setDriveFileMeta(null);
      setIsResolvingBackend(false);
      setBackendResolveSettled(true);
      return;
    }

    const applyResolved = (res: BackendDriveResolveResult | null) => {
      setBackendResolved(res);
      if (res?.containerFormat === 'mpegts') {
        setIsMpegTsDetected(true);
      }
      const resolvedDurationSec =
        res?.durationSec && res.durationSec > 0
          ? res.durationSec
          : res?.file?.durationMillis
          ? Number(res.file.durationMillis) / 1000
          : 0;
      if (resolvedDurationSec > 0) {
        setTsTotalDurationSec(resolvedDurationSec);
        setDuration(resolvedDurationSec);
        lastKnownDurationRef.current = resolvedDurationSec;
      }
      if (res?.file) {
        setDriveFileMeta({
          id: res.file.id,
          name: res.file.name,
          mimeType: res.file.mimeType,
          size: res.file.size,
          thumbnailLink: res.file.thumbnailLink
        });
      } else {
        setDriveFileMeta(null);
      }
    };

    const syncHit = getCachedDriveResolveSync(rawMaterialUrl, {
      workerBaseUrl: streamWorkerBaseUrl || undefined
    });
    if (syncHit) {
      applyResolved(syncHit);
      setIsResolvingBackend(false);
      setBackendResolveSettled(true);
      return;
    }

    setBackendResolved(null);
    setDriveFileMeta(null);
    setIsResolvingBackend(true);
    setBackendResolveSettled(false);

    resolveDriveVideoViaBackend(rawMaterialUrl, {
      workerBaseUrl: streamWorkerBaseUrl || undefined
    })
      .then((res) => {
        if (!active) return;
        applyResolved(res);
      })
      .catch(() => {
        if (!active) return;
        setBackendResolved(null);
      })
      .finally(() => {
        if (active) {
          setIsResolvingBackend(false);
          setBackendResolveSettled(true);
        }
      });

    return () => {
      active = false;
    };
  }, [isDriveVideo, isVaromPlayerActive, rawMaterialUrl, driveAccessToken, streamWorkerBaseUrl]);

  // Fallback client-side Google Drive metadata check when backend resolver is unavailable (Varom UI only)
  useEffect(() => {
    let active = true;

    if (
      !isVaromPlayerActive ||
      !isDriveVideo ||
      !extractedDriveFileId ||
      !driveAccessToken ||
      isResolvingBackend ||
      backendResolved?.file
    ) {
      return;
    }

    fetchGoogleDriveFileMeta(extractedDriveFileId, media.resourceKey)
      .then((meta) => {
        if (active) {
          setDriveFileMeta(meta);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    isVaromPlayerActive,
    isDriveVideo,
    extractedDriveFileId,
    media.resourceKey,
    driveAccessToken,
    isResolvingBackend,
    backendResolved?.file
  ]);

  // Client-side Google Drive Blob fallback ONLY when Worker AND backend range streamer are both unavailable (Varom UI only)
  useEffect(() => {
    let active = true;
    let createdObjectUrl = '';
    const abortCtrl = new AbortController();

    setDriveDirectError(false);
    setDriveDirectPct(0);

    if (
      !isVaromPlayerActive ||
      !isDriveVideo ||
      !workerProbeDone ||
      hasActiveWorkerUrl ||
      isResolvingBackend ||
      !backendResolveSettled ||
      hasBackendStream ||
      !driveAccessToken ||
      !extractedDriveFileId
    ) {
      setDriveDirectLoading(false);
      setDriveDirectBlobUrl('');
      return () => {
        abortCtrl.abort();
      };
    }

    setDriveDirectLoading(true);
    setDriveDirectBlobUrl('');

    const knownSize = driveFileMeta?.size ? Number(driveFileMeta.size) : undefined;
    fetchGoogleDriveVideoBlobUrl(extractedDriveFileId, {
      resourceKey: media.resourceKey,
      knownSizeBytes: Number.isFinite(knownSize) ? knownSize : undefined,
      onProgress: (pct) => {
        if (active) setDriveDirectPct(pct);
      },
      signal: abortCtrl.signal
    })
      .then((res) => {
        if (!active) {
          URL.revokeObjectURL(res.objectUrl);
          return;
        }
        createdObjectUrl = res.objectUrl;
        setDriveDirectBlobUrl(res.objectUrl);
        setDriveDirectLoading(false);
      })
      .catch(() => {
        if (!active || abortCtrl.signal.aborted) return;
        setDriveDirectLoading(false);
        setDriveDirectError(true);
      });

    return () => {
      active = false;
      abortCtrl.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [
    isVaromPlayerActive,
    isDriveVideo,
    workerProbeDone,
    hasActiveWorkerUrl,
    isResolvingBackend,
    backendResolveSettled,
    hasBackendStream,
    driveAccessToken,
    extractedDriveFileId,
    media.resourceKey,
    driveFileMeta?.size,
    streamReloadNonce
  ]);

  const canUseMpegTsMse = typeof window !== 'undefined' && mpegts.isSupported();
  const canSelectQuality = Boolean(
    isVideoLecture &&
      !unifiedEmbedUrl &&
      !driveIframeFallback &&
      !externalIframeFallback &&
      engineMode !== 'iframe' &&
      !media.isFolder
  );
  const useDashMode =
    isVideoLecture &&
    isDashMedia &&
    engineMode !== 'iframe' &&
    Boolean(directVideoSrc);
  const useHlsMode =
    isVideoLecture &&
    isHlsMedia &&
    !useDashMode &&
    engineMode !== 'iframe' &&
    videoQuality === 'auto' &&
    Boolean(directVideoSrc) &&
    !directVideoSrc.includes('/api/video/stream');
  const useMpegTsMseMode =
    isVideoLecture &&
    !useHlsMode &&
    !useDashMode &&
    engineMode !== 'iframe' &&
    canUseMpegTsMse &&
    !tsMseFailed &&
    ((isMpegTsDetected && videoQuality === 'auto') ||
      (videoQuality !== 'auto' && directVideoSrc.includes('format=ts')));
  const isAnchoredStream = isMpegTsDetected || videoQuality !== 'auto';

  const activeEngineLabel = useMemo(() => {
    if (engineMode === 'iframe' || externalIframeFallback || driveIframeFallback) {
      return 'Iframe';
    }
    if (engineMode === 'proxy' || useExternalMediaProxy || useHlsProxyFallback) {
      return 'Proxy';
    }
    if (isDashMedia) return 'DASH';
    if (isHlsMedia) return 'HLS';
    if (isYouTubeMedia) return 'YouTube';
    if (hybridRoute.engine === 'vimeo') return 'Vimeo';
    if (hybridRoute.engine === 'dailymotion') return 'Dailymotion';
    if (isDriveVideo) return 'Drive';
    if (isCloudUrl) return 'Cloud';
    return hybridRoute.providerLabel || 'Direct';
  }, [
    engineMode,
    externalIframeFallback,
    driveIframeFallback,
    useExternalMediaProxy,
    useHlsProxyFallback,
    isDashMedia,
    isHlsMedia,
    isYouTubeMedia,
    hybridRoute.engine,
    hybridRoute.providerLabel,
    isDriveVideo,
    isCloudUrl
  ]);

  const handleSelectEngineMode = useCallback(
    (nextMode: HybridEngineMode) => {
      setEngineMode(nextMode);
      setVideoError(false);
      setDriveDirectError(false);
      setShowQualityMenu(false);
      setShowSpeedMenu(false);
      setShowAudioMenu(false);
      stallRecoveryCountRef.current = 0;

      if (nextMode === 'iframe') {
        setForceExternalEmbed(true);
        setExternalIframeFallback(true);
        setDirectVideoSrc('');
        setIsBuffering(false);
        return;
      }

      setExternalIframeFallback(false);
      setDriveIframeFallback(false);
      setForceExternalEmbed(false);
      setIsBuffering(true);

      if (nextMode === 'proxy') {
        setUseExternalMediaProxy(true);
        setUseHlsProxyFallback(true);
      } else if (nextMode === 'native') {
        setUseExternalMediaProxy(false);
        setUseHlsProxyFallback(false);
      } else {
        setUseExternalMediaProxy(false);
        setUseHlsProxyFallback(false);
      }
      setStreamReloadNonce((n) => n + 1);
    },
    []
  );

  // Direct HTML5 <video> Stream Resolution (Worker Proxy -> Backend /api/drive/stream -> DASH/HLS -> Direct -> CORS Proxy -> Universal Iframe)
  useEffect(() => {
    let nextSrc = '';
    let shouldTriggerDriveIframe = false;
    const useLowNetFlag = streamLowNetRef.current;
    const preferredQualityFormat = canUseMpegTsMse && !tsMseFailed ? 'ts' : 'mp4';

    if (!isVideoLecture || unifiedEmbedUrl || engineMode === 'iframe') {
      nextSrc = '';
    } else if (isCloudUrl) {
      nextSrc = resolvedCloudObjectUrl || '';
    } else if (isDashMedia && effectiveMaterialUrl) {
      const shouldProxyDash =
        engineMode === 'proxy' || (engineMode === 'auto' && useExternalMediaProxy);
      nextSrc =
        shouldProxyDash && (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable())
          ? buildHybridProxyUrl(effectiveMaterialUrl, 'dash', {
              adminWorkerBaseUrl: streamWorkerBaseUrl
            })
          : effectiveMaterialUrl;
    } else if (media.type === 'hls' && media.directStreamUrl) {
      if (
        engineMode !== 'proxy' &&
        videoQuality !== 'auto' &&
        isSameOriginDriveBackendLikelyAvailable() &&
        /^https?:\/\//i.test(media.directStreamUrl)
      ) {
        const vParams = new URLSearchParams({
          url: media.directStreamUrl,
          quality: videoQuality,
          format: preferredQualityFormat,
          ss: String(Math.max(0, Math.floor(qualitySeekSec))),
          sid: playerSessionIdRef.current,
          qgen: String(qualitySwitchGen)
        });
        if (useLowNetFlag) vParams.set('lowNet', '1');
        if (streamReloadNonce > 0) vParams.set('retry', String(streamReloadNonce));
        nextSrc = `/api/video/stream?${vParams.toString()}`;
      } else {
        const shouldProxyHls =
          engineMode === 'proxy' || (engineMode === 'auto' && useHlsProxyFallback);
        nextSrc =
          shouldProxyHls && (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable())
            ? buildHybridProxyUrl(media.directStreamUrl, 'hls', {
                adminWorkerBaseUrl: streamWorkerBaseUrl
              })
            : media.directStreamUrl;
      }
    } else if (media.type === 'video' && media.directStreamUrl) {
      if (
        engineMode !== 'proxy' &&
        videoQuality !== 'auto' &&
        isSameOriginDriveBackendLikelyAvailable() &&
        /^https?:\/\//i.test(media.directStreamUrl)
      ) {
        const vParams = new URLSearchParams({
          url: media.directStreamUrl,
          quality: videoQuality,
          format: preferredQualityFormat,
          ss: String(Math.max(0, Math.floor(qualitySeekSec))),
          sid: playerSessionIdRef.current,
          qgen: String(qualitySwitchGen)
        });
        if (useLowNetFlag) vParams.set('lowNet', '1');
        if (streamReloadNonce > 0) vParams.set('retry', String(streamReloadNonce));
        nextSrc = `/api/video/stream?${vParams.toString()}`;
      } else {
        const shouldProxyVideo =
          engineMode === 'proxy' || (engineMode === 'auto' && useExternalMediaProxy);
        nextSrc =
          shouldProxyVideo &&
          (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable()) &&
          /^https?:\/\//i.test(media.directStreamUrl)
            ? buildHybridProxyUrl(media.directStreamUrl, 'video', {
                adminWorkerBaseUrl: streamWorkerBaseUrl
              })
            : media.directStreamUrl;
      }
    } else if (media.type === 'gdrive' && extractedDriveFileId) {
      const workerStream = hasActiveWorkerUrl
        ? buildWorkerStreamUrl(streamWorkerBaseUrl, extractedDriveFileId, media.resourceKey)
        : '';

      const withLowNet = (streamUrl: string): string => {
        if (!streamUrl || !useLowNetFlag || !streamUrl.includes('/api/drive/stream')) {
          return streamUrl;
        }
        return streamUrl.includes('lowNet=1')
          ? streamUrl
          : `${streamUrl}${streamUrl.includes('?') ? '&' : '?'}lowNet=1`;
      };

      const activeDriveTicket = driveAccessToken
        ? pdfStreamTicket || getCachedBackendDriveStreamTicketSync()
        : '';
      const canOptimisticSameOrigin = Boolean(
        isSameOriginDriveBackendLikelyAvailable() && (!driveAccessToken || activeDriveTicket)
      );
      const stillResolvingBackend = isResolvingBackend || !backendResolveSettled;
      const effectiveQualityBaseUrl =
        backendResolved?.streamUrl && backendResolved.supportsTranscode !== false
          ? backendResolved.streamUrl
          : canOptimisticSameOrigin
          ? buildDriveProxyStreamUrl(
              extractedDriveFileId,
              media.resourceKey,
              activeDriveTicket || undefined
            )
          : '';

      if (!workerProbeDone && !backendResolved?.streamUrl && !canOptimisticSameOrigin) {
        nextSrc = '';
      } else if (videoQuality !== 'auto' && effectiveQualityBaseUrl) {
        const sep = effectiveQualityBaseUrl.includes('?') ? '&' : '?';
        const qParams = new URLSearchParams({
          quality: videoQuality,
          format: preferredQualityFormat,
          ss: String(Math.max(0, Math.floor(qualitySeekSec))),
          sid: playerSessionIdRef.current,
          qgen: String(qualitySwitchGen)
        });
        if (isMpegTsDetected) {
          qParams.set('srcFormat', 'ts');
          if (tsStartByte > 0) {
            qParams.set('startByte', String(tsStartByte));
          }
        }
        if (useLowNetFlag) qParams.set('lowNet', '1');
        if (streamReloadNonce > 0) qParams.set('retry', String(streamReloadNonce));
        nextSrc = `${effectiveQualityBaseUrl}${sep}${qParams.toString()}`;
      } else if (driveIframeFallback) {
        nextSrc = '';
      } else if (isMpegTsDetected) {
        const useWorkerForTs = Boolean(
          hasActiveWorkerUrl && workerStream && (tsProxyFailed || !backendResolved?.streamUrl)
        );
        const baseDriveStream = useWorkerForTs
          ? workerStream
          : backendResolved?.streamUrl || workerStream;
        if (!baseDriveStream) {
          if (driveDirectBlobUrl) {
            nextSrc = driveDirectBlobUrl;
          } else if (!stillResolvingBackend && !driveDirectLoading) {
            nextSrc = '';
            shouldTriggerDriveIframe = true;
          } else {
            nextSrc = '';
          }
        } else {
          const sep = baseDriveStream.includes('?') ? '&' : '?';
          if (canUseMpegTsMse && !tsMseFailed) {
            const tsParams = new URLSearchParams({ ts: '1' });
            if (!useWorkerForTs && tsTargetSeek && tsTargetSeek.targetSec > 1.5) {
              tsParams.set('targetSec', tsTargetSeek.targetSec.toFixed(2));
              tsParams.set('seekId', tsTargetSeek.seekId);
              if (lastKnownDurationRef.current > 1) {
                tsParams.set('durSec', lastKnownDurationRef.current.toFixed(1));
              }
            } else {
              tsParams.set('startByte', String(tsStartByte));
            }
            if (!useWorkerForTs && useLowNetFlag) tsParams.set('lowNet', '1');
            if (streamReloadNonce > 0) tsParams.set('retry', String(streamReloadNonce));
            nextSrc = `${baseDriveStream}${sep}${tsParams.toString()}`;
          } else if (backendResolved?.supportsTranscode === true && backendResolved?.streamUrl) {
            const tmSep = backendResolved.streamUrl.includes('?') ? '&' : '?';
            const ss = Math.max(0, Math.floor(tsSeekOffsetRef.current || 0));
            const tmParams = new URLSearchParams({ transmux: 'mp4', ss: String(ss) });
            if (useLowNetFlag) tmParams.set('lowNet', '1');
            if (streamReloadNonce > 0) tmParams.set('retry', String(streamReloadNonce));
            nextSrc = `${backendResolved.streamUrl}${tmSep}${tmParams.toString()}`;
          } else {
            nextSrc = '';
            shouldTriggerDriveIframe = true;
          }
        }
      } else if (workerStream) {
        nextSrc =
          streamReloadNonce > 0 ? `${workerStream}&retry=${streamReloadNonce}` : workerStream;
      } else if (backendResolved?.streamUrl) {
        const baseBackendUrl = withLowNet(backendResolved.streamUrl);
        const retrySep = baseBackendUrl.includes('?') ? '&' : '?';
        nextSrc =
          streamReloadNonce > 0
            ? `${baseBackendUrl}${retrySep}retry=${streamReloadNonce}`
            : baseBackendUrl;
      } else if (
        (stillResolvingBackend || !directDriveHtml5Failed) &&
        canOptimisticSameOrigin
      ) {
        // Use same-origin /api/drive/stream both optimistically AND if /api/drive/resolve timed out transiently,
        // avoiding unnecessary fallback to drive.usercontent.google.com or Google Drive iframe!
        const optimisticProxy = withLowNet(
          buildDriveProxyStreamUrl(
            extractedDriveFileId,
            media.resourceKey,
            activeDriveTicket || undefined
          )
        );
        nextSrc =
          streamReloadNonce > 0
            ? `${optimisticProxy}&retry=${streamReloadNonce}`
            : optimisticProxy;
      } else if (stillResolvingBackend) {
        nextSrc = '';
      } else if (driveDirectBlobUrl) {
        nextSrc = driveDirectBlobUrl;
      } else if (!driveDirectLoading && !directDriveHtml5Failed) {
        nextSrc = buildDirectDriveDownloadUrl(extractedDriveFileId, media.resourceKey);
      } else if (!driveDirectLoading) {
        nextSrc = '';
        shouldTriggerDriveIframe = true;
      } else {
        nextSrc = '';
      }
    } else if (
      media.type === 'external' &&
      /^https?:\/\//i.test(effectiveMaterialUrl) &&
      !externalIframeFallback
    ) {
      // Wait briefly for /api/url/inspect before attempting raw <video> playback on an unknown external URL
      if (engineMode === 'proxy') {
        nextSrc =
          hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable()
            ? buildHybridProxyUrl(effectiveMaterialUrl, 'video', {
                adminWorkerBaseUrl: streamWorkerBaseUrl
              })
            : effectiveMaterialUrl;
      } else if (isInspectingUrl) {
        nextSrc = '';
      } else if (inspectedUrlMeta?.detectedKind === 'html' && !inspectedUrlMeta?.mediaUrl) {
        nextSrc = '';
      } else {
        // External direct CDN/video URLs without literal .mp4 extension (do not send unverified webpages to ffmpeg)
        nextSrc =
          useExternalMediaProxy && (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable())
            ? buildHybridProxyUrl(effectiveMaterialUrl, 'video', {
                adminWorkerBaseUrl: streamWorkerBaseUrl
              })
            : effectiveMaterialUrl;
      }
    }

    if (shouldTriggerDriveIframe) {
      setDriveIframeFallback(true);
      setIsBuffering(false);
    }

    // Prevent unnecessary mid-playback resets when backendResolved settles on the exact same stream URL already buffering!
    // However, if the optimistic mount failed while /api/drive/resolve was in flight, recover cleanly instead of stranding in error state.
    if (nextSrc === lastResolvedDirectSrcRef.current) {
      if (
        nextSrc &&
        backendResolveSettled &&
        (optimisticMountErrorRef.current || Boolean(videoRef.current?.error))
      ) {
        optimisticMountErrorRef.current = false;
        lastResolvedDirectSrcRef.current = '';
        setStreamReloadNonce((n) => n + 1);
      }
      return;
    }
    optimisticMountErrorRef.current = false;

    // If commitVideoSeek already synchronously mounted this exact MPEG-TS MSE URL, adopt it cleanly without clobbering playback/buffering state!
    if (
      nextSrc &&
      useMpegTsMseMode &&
      mpegtsPlayerRef.current &&
      lastMountedMpegTsUrlRef.current === nextSrc &&
      !destroyedMpegTsPlayersRef.current.has(mpegtsPlayerRef.current)
    ) {
      lastResolvedDirectSrcRef.current = nextSrc;
      setDirectVideoSrc(nextSrc);
      return;
    }

    // Preserve active playback timestamp across stream reloads/fallbacks so video never jumps back to 0:00
    const activeVid = videoRef.current;
    if (
      activeVid &&
      !isAnchoredStream &&
      activeVid.currentTime > 0.5 &&
      resumeTimeRef.current <= 0
    ) {
      resumeTimeRef.current = activeVid.currentTime;
    }
    lastResolvedDirectSrcRef.current = nextSrc;

    setIsPlaying(false);
    if (!isMpegTsDetected && videoQuality === 'auto') {
      setCurrentTime(resumeTimeRef.current || 0);
      if (lastKnownDurationRef.current === 0) {
        setDuration(0);
      }
    }
    setBufferedPct(0);
    setBufferPhase('idle');
    setIsScrubbing(false);
    isScrubbingRef.current = false;
    setScrubPreviewTime(null);
    scrubberPointerIdRef.current = null;
    setVideoError(false);
    setShowSpeedMenu(false);
    setShowQualityMenu(false);
    playerInitializedRef.current = false;
    setDirectVideoSrc(nextSrc);
  }, [
    isVideoLecture,
    isCloudUrl,
    resolvedCloudObjectUrl,
    rawMaterialUrl,
    effectiveMaterialUrl,
    useHlsProxyFallback,
    useExternalMediaProxy,
    media.type,
    extractedDriveFileId,
    media.resourceKey,
    media.directStreamUrl,
    workerProbeDone,
    hasActiveWorkerUrl,
    streamWorkerBaseUrl,
    backendResolved?.streamUrl,
    backendResolved?.supportsTranscode,
    isResolvingBackend,
    backendResolveSettled,
    driveAccessToken,
    driveDirectBlobUrl,
    driveDirectLoading,
    directDriveHtml5Failed,
    driveIframeFallback,
    externalIframeFallback,
    engineMode,
    isDashMedia,
    unifiedEmbedUrl,
    hasConfiguredProxy,
    isInspectingUrl,
    inspectedUrlMeta?.detectedKind,
    inspectedUrlMeta?.mediaUrl,
    material.id,
    streamReloadNonce,
    isMpegTsDetected,
    isAnchoredStream,
    canUseMpegTsMse,
    tsProxyFailed,
    tsMseFailed,
    tsStartByte,
    tsTargetSeek,
    videoQuality,
    qualitySeekSec,
    qualitySwitchGen
  ]);

  mpegtsRuntimeRef.current = {
    sizeBytes: backendResolved?.sizeBytes,
    durationSec: backendResolved?.durationSec,
    tsTotalDurationSec,
    tsStartByte,
    hasActiveWorkerUrl,
    streamWorkerBaseUrl,
    tsProxyFailed,
    tsMseFailed,
    backendStreamUrl: backendResolved?.streamUrl,
    backendSupportsTranscode: backendResolved?.supportsTranscode,
    isDriveVideo,
    extractedDriveFileId,
    videoQuality,
    qualitySeekSec
  };

  const destroyMpegTsPlayerInstance = useCallback((player: mpegts.Player | null) => {
    if (!player || destroyedMpegTsPlayersRef.current.has(player)) return;
    destroyedMpegTsPlayersRef.current.add(player);
    if (mpegtsPlayerRef.current === player) {
      mpegtsPlayerRef.current = null;
    }
    isResettingVideoRef.current = true;
    try {
      player.pause();
      player.unload();
      player.detachMediaElement();
      player.destroy();
    } catch {}
    window.setTimeout(() => {
      isResettingVideoRef.current = false;
    }, 50);
  }, []);

  const mountMpegTsPlayerForUrl = useCallback(
    (streamUrl: string, seekEpoch?: number): mpegts.Player | null => {
      const vid = videoRef.current;
      if (!vid || !streamUrl || !useMpegTsMseMode) return null;

      if (mpegtsPlayerRef.current) {
        destroyMpegTsPlayerInstance(mpegtsPlayerRef.current);
      }

      const rt = mpegtsRuntimeRef.current;
      setBufferPhase('metadata');
      setIsBuffering(true);
      setVideoError(false);

      isResettingVideoRef.current = true;
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {}
      window.setTimeout(() => {
        isResettingVideoRef.current = false;
      }, 100);

      const isQualityTranscodeStream = streamUrl.includes('quality=');
      const isOffsetTsStream =
        isQualityTranscodeStream ||
        rt.tsStartByte > 0 ||
        streamUrl.includes('targetSec=') ||
        tsSeekOffsetRef.current > 0;
      const initialDurationMs =
        rt.tsTotalDurationSec > 0
          ? Math.round(rt.tsTotalDurationSec * 1000)
          : rt.durationSec
          ? Math.round(rt.durationSec * 1000)
          : undefined;

      const slowNet = getNetworkAdaptationState().isSlowNetwork;
      const player = mpegts.createPlayer(
        {
          type: 'mpegts',
          isLive: false,
          cors: true,
          url: streamUrl,
          filesize: isOffsetTsStream ? undefined : rt.sizeBytes,
          duration: initialDurationMs
        },
        {
          enableWorker: false,
          // Larger steady-state stash & lazyLoad windows prevent mid-lecture Drive connection churn and rebuffering
          enableStashBuffer: true,
          stashInitialSize: isQualityTranscodeStream
            ? 64 * 1024
            : slowNet
            ? 96 * 1024
            : 192 * 1024,
          // Never enable lazyLoad on live transcoded quality streams or offset seeks (non-rangeable continuous TS)
          lazyLoad: !isOffsetTsStream && !isQualityTranscodeStream,
          lazyLoadMaxDuration: slowNet ? 120 : 240,
          lazyLoadRecoverDuration: slowNet ? 40 : 80,
          autoCleanupSourceBuffer: true,
          autoCleanupMaxBackwardDuration: slowNet ? 60 : 120,
          autoCleanupMinBackwardDuration: slowNet ? 20 : 45,
          fixAudioTimestampGap: true,
          rangeLoadZeroStart: false
        }
      );

      mpegtsPlayerRef.current = player;
      lastMountedMpegTsUrlRef.current = streamUrl;

      player.on(mpegts.Events.MEDIA_INFO, (mediaInfo?: { duration?: number }) => {
        if (mpegtsPlayerRef.current !== player) return;
        setBufferPhase((prev) => (prev === 'ready' ? prev : 'initializing'));
        const rawInfoDuration = Number(mediaInfo?.duration || 0);
        if (Number.isFinite(rawInfoDuration) && rawInfoDuration > 0) {
          const infoDurSec = rawInfoDuration / 1000;
          if (infoDurSec > 0) {
            setTsTotalDurationSec((prev) => (prev > 0 ? prev : infoDurSec));
            setDuration((prev) => (prev > 0 ? prev : infoDurSec));
            if (lastKnownDurationRef.current <= 0) {
              lastKnownDurationRef.current = infoDurSec;
            }
          }
        }
        const activeReconcile = seekReconcileRef.current;
        if (
          activeReconcile &&
          activeReconcile.mode === 'mpegts' &&
          activeReconcile.seekId &&
          !activeReconcile.metaReconciled &&
          (seekEpoch === undefined || activeReconcile.epoch === seekEpoch)
        ) {
          const targetEpoch = activeReconcile.epoch;
          void fetchTsSeekResultMeta(activeReconcile.seekId).then((meta) => {
            const curRec = seekReconcileRef.current;
            if (!meta || !curRec || curRec.epoch !== targetEpoch || mpegtsPlayerRef.current !== player) {
              return;
            }
            curRec.metaReconciled = true;
            curRec.anchorSec = meta.actualStartSec;
            tsSeekOffsetRef.current = meta.actualStartSec;
            pendingSeekTargetRef.current = null;
            setTsSeekOffsetSec(meta.actualStartSec);
            if (meta.durationSec > 0) {
              setTsTotalDurationSec(meta.durationSec);
              lastKnownDurationRef.current = meta.durationSec;
            }
            const liveRaw = videoRef.current?.currentTime || 0;
            const reconciledTime = meta.actualStartSec + liveRaw;
            if (!isScrubbingRef.current) {
              setCurrentTime(reconciledTime);
            }
            lastPlaybackTimeRef.current = liveRaw;
          });
        }
      });

      player.on(mpegts.Events.STATISTICS_INFO, () => {
        if (mpegtsPlayerRef.current !== player || !videoRef.current) return;
        const v = videoRef.current;
        const latestDur = mpegtsRuntimeRef.current.tsTotalDurationSec;
        const totalDur =
          latestDur > 0
            ? latestDur
            : Number.isFinite(v.duration)
            ? v.duration
            : lastKnownDurationRef.current;
        if (totalDur > 0 && v.buffered.length > 0) {
          const rawEnd = v.buffered.end(v.buffered.length - 1);
          const logicalEnd = tsSeekOffsetRef.current + rawEnd;
          const nextPct = Math.min(100, Math.round(((logicalEnd / totalDur) * 100) * 2) / 2);
          if (Math.abs(nextPct - lastBufferedPctRef.current) >= 0.5 || (nextPct >= 99.5 && lastBufferedPctRef.current < 99.5)) {
            lastBufferedPctRef.current = nextPct;
            setBufferedPct(nextPct);
          }
        }
      });

      player.on(
        mpegts.Events.ERROR,
        (errType: unknown, errDetail: unknown, errInfo?: { code?: number; msg?: string }) => {
          if (
            mpegtsPlayerRef.current !== player ||
            isResettingVideoRef.current ||
            isScrubbingRef.current
          ) {
            return;
          }
          const typeStr = String(errType || '');
          const detailStr = String(errDetail || '');
          const statusCode = Number(errInfo?.code || 0);
          const cur = mpegtsRuntimeRef.current;
          if (
            detailStr === 'HttpStatusCodeInvalid' ||
            detailStr === 'NetworkException' ||
            detailStr === 'UnrecoverableEarlyEof' ||
            typeStr === mpegts.ErrorTypes.NETWORK_ERROR ||
            typeStr === mpegts.ErrorTypes.MEDIA_ERROR
          ) {
            setIsBuffering(false);
            setBufferPhase('idle');
            if (isQualityTranscodeStream || cur.videoQuality !== 'auto') {
              const liveRaw = videoRef.current?.currentTime || 0;
              const preserveSec = Math.max(
                0,
                pendingSeekTargetRef.current ??
                  (tsSeekOffsetRef.current + liveRaw > 0
                    ? tsSeekOffsetRef.current + liveRaw
                    : cur.qualitySeekSec)
              );
              const retryFloor = Math.floor(preserveSec);
              if (qualityRetryCountRef.current < 1) {
                qualityRetryCountRef.current += 1;
                wasPlayingBeforeSwitchRef.current = true;
                pendingPlayAfterSeekRef.current = true;
                hasAttemptedInitialAutoPlayRef.current = false;
                tsSeekOffsetRef.current = retryFloor;
                pendingSeekTargetRef.current = retryFloor;
                pendingSeekSetAtRef.current = Date.now();
                lastMountedMpegTsUrlRef.current = '';
                lastResolvedDirectSrcRef.current = '';
                setDirectVideoSrc('');
                setTsSeekOffsetSec(retryFloor);
                setQualitySeekSec(retryFloor);
                setQualitySwitchGen((g) => g + 1);
                setStreamReloadNonce((n) => n + 1);
                setIsBuffering(true);
                setBufferPhase('buffering');
                return;
              }
              // Fall back cleanly from TS-MSE quality stream to fMP4 quality stream at exact timestamp
              if (!cur.tsMseFailed) {
                qualityRetryCountRef.current = 0;
                wasPlayingBeforeSwitchRef.current = true;
                pendingPlayAfterSeekRef.current = true;
                hasAttemptedInitialAutoPlayRef.current = false;
                tsSeekOffsetRef.current = retryFloor;
                pendingSeekTargetRef.current = retryFloor;
                pendingSeekSetAtRef.current = Date.now();
                lastMountedMpegTsUrlRef.current = '';
                lastResolvedDirectSrcRef.current = '';
                setDirectVideoSrc('');
                setTsSeekOffsetSec(retryFloor);
                setQualitySeekSec(retryFloor);
                setQualitySwitchGen((g) => g + 1);
                setTsMseFailed(true);
                setIsBuffering(true);
                setBufferPhase('buffering');
                return;
              }
            }
            if (statusCode === 403) {
              setDriveAuthNeeded(true);
              setVideoError(true);
              return;
            }
            if (statusCode === 429 && cur.isDriveVideo && cur.extractedDriveFileId) {
              setDirectDriveHtml5Failed(true);
              setDriveIframeFallback(true);
              setDirectVideoSrc('');
              setIsBuffering(false);
              setVideoError(false);
              return;
            }
            if (
              cur.hasActiveWorkerUrl &&
              cur.streamWorkerBaseUrl &&
              streamUrl.startsWith(cur.streamWorkerBaseUrl)
            ) {
              setWorkerStreamFailed(true);
              return;
            }
            if (
              cur.hasActiveWorkerUrl &&
              !cur.tsProxyFailed &&
              cur.backendStreamUrl &&
              streamUrl.includes(cur.backendStreamUrl)
            ) {
              setTsProxyFailed(true);
              return;
            }
            if (stallRecoveryCountRef.current < 3) {
              stallRecoveryCountRef.current += 1;
              if (stallRecoveryCountRef.current >= 2) {
                streamLowNetRef.current = true;
              }
              const liveRaw = videoRef.current?.currentTime || 0;
              const currentLogical = tsSeekOffsetRef.current + liveRaw;
              wasPlayingBeforeSwitchRef.current = true;
              pendingPlayAfterSeekRef.current = true;
              if (currentLogical > 2 && cur.backendStreamUrl && !(cur.hasActiveWorkerUrl && cur.tsProxyFailed)) {
                const retryEpoch = ++tsSeekSeqRef.current;
                const retrySeekId = `${retryEpoch}-${Date.now().toString(36)}`;
                tsSeekOffsetRef.current = currentLogical;
                pendingSeekTargetRef.current = currentLogical;
                pendingSeekSetAtRef.current = Date.now();
                seekReconcileRef.current = {
                  epoch: retryEpoch,
                  targetSec: currentLogical,
                  anchorSec: currentLogical,
                  issuedAt: Date.now(),
                  mode: 'mpegts',
                  seekId: retrySeekId,
                  metaReconciled: false,
                  frameCommitted: false
                };
                setTsSeekOffsetSec(currentLogical);
                setTsStartByte(0);
                setTsTargetSeek({ targetSec: currentLogical, seekId: retrySeekId });
              }
              lastMountedMpegTsUrlRef.current = '';
              setIsBuffering(true);
              setBufferPhase('buffering');
              window.setTimeout(() => {
                setStreamReloadNonce((n) => n + 1);
              }, 600);
              return;
            }
            if (cur.backendSupportsTranscode === true && cur.backendStreamUrl && !cur.tsMseFailed) {
              setTsMseFailed(true);
              return;
            }
            if (cur.isDriveVideo && cur.extractedDriveFileId) {
              setDirectDriveHtml5Failed(true);
              setDriveIframeFallback(true);
              setDirectVideoSrc('');
              setIsBuffering(false);
              setVideoError(false);
              return;
            }
            setVideoError(true);
          }
        }
      );

      player.attachMediaElement(vid);
      player.load();
      const shouldAutoStartTs =
        pendingPlayAfterSeekRef.current ||
        wasPlayingBeforeSwitchRef.current ||
        !hasAttemptedInitialAutoPlayRef.current;
      if (shouldAutoStartTs) {
        hasAttemptedInitialAutoPlayRef.current = true;
        const playPromise = player.play();
        if (playPromise && typeof (playPromise as Promise<void>).catch === 'function') {
          (playPromise as Promise<void>).catch((err: unknown) => {
            const errName = (err as { name?: string })?.name || '';
            if (errName === 'NotAllowedError' && vid) {
              vid.muted = true;
              setIsMuted(true);
              const mutedPromise = player.play();
              if (mutedPromise && typeof (mutedPromise as Promise<void>).catch === 'function') {
                (mutedPromise as Promise<void>).catch(() => {
                  setIsPlaying(false);
                  setIsBuffering(false);
                  setBufferPhase('paused-ready');
                  setControlsVisible(true);
                });
              }
              return;
            }
            if (errName !== 'AbortError') {
              setIsPlaying(false);
              setIsBuffering(false);
              setBufferPhase('paused-ready');
              setControlsVisible(true);
            }
          });
        }
      } else {
        setIsPlaying(false);
      }

      return player;
    },
    [destroyMpegTsPlayerInstance, useMpegTsMseMode]
  );

  // Attach mpegts.js MSE Transmuxer whenever an Aarambh MPEG-TS lecture is in Auto mode
  useEffect(() => {
    const vid = videoRef.current;
    if (!useMpegTsMseMode || !directVideoSrc || !vid) {
      if (mpegtsPlayerRef.current) {
        destroyMpegTsPlayerInstance(mpegtsPlayerRef.current);
      }
      lastMountedMpegTsUrlRef.current = '';
      if (!useMpegTsMseMode && directVideoSrc && vid) {
        vid.preload = 'auto';
      }
      return;
    }

    // If commitVideoSeek already synchronously mounted this exact stream URL, adopt it without teardown delay
    if (
      mpegtsPlayerRef.current &&
      lastMountedMpegTsUrlRef.current === directVideoSrc &&
      !destroyedMpegTsPlayersRef.current.has(mpegtsPlayerRef.current)
    ) {
      const adoptedPlayer = mpegtsPlayerRef.current;
      return () => {
        if (!destroyedMpegTsPlayersRef.current.has(adoptedPlayer)) {
          destroyMpegTsPlayerInstance(adoptedPlayer);
        }
      };
    }

    const player = mountMpegTsPlayerForUrl(directVideoSrc);
    return () => {
      if (player && !destroyedMpegTsPlayersRef.current.has(player)) {
        destroyMpegTsPlayerInstance(player);
      }
    };
  }, [
    destroyMpegTsPlayerInstance,
    directVideoSrc,
    mountMpegTsPlayerForUrl,
    useMpegTsMseMode
  ]);

  // HLS (.m3u8) adaptive streaming player via hls.js (quality switching, audio tracks & automatic Proxy -> Iframe fallback)
  useEffect(() => {
    if (!useHlsMode || !directVideoSrc) {
      if (hlsPlayerRef.current) {
        try {
          hlsPlayerRef.current.destroy();
        } catch {}
        hlsPlayerRef.current = null;
      }
      return;
    }

    const vid = videoRef.current;
    if (!vid) return;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 60,
        maxMaxBufferLength: 180,
        maxBufferHole: 0.8,
        backBufferLength: 45,
        fragLoadingTimeOut: 20000,
        manifestLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 4,
        levelLoadingMaxRetry: 4
      });
      hlsPlayerRef.current = hls;
      hls.loadSource(directVideoSrc);
      hls.attachMedia(vid);

      const syncHlsTracks = () => {
        const levels: HybridQualityOption[] = (hls.levels || []).map((lvl, idx) => ({
          id: idx,
          height: lvl.height,
          bitrate: lvl.bitrate,
          label: lvl.height
            ? `${lvl.height}p`
            : `${Math.max(1, Math.round((lvl.bitrate || 0) / 1000))} kbps`
        }));
        const uniqueLevels = levels.filter(
          (lvl, idx, arr) => arr.findIndex((x) => x.label === lvl.label) === idx
        );
        uniqueLevels.sort((a, b) => (b.height || 0) - (a.height || 0));
        setAdaptiveQualities([{ id: -1, label: 'Auto' }, ...uniqueLevels]);
        setSelectedAdaptiveQuality(hls.currentLevel >= 0 ? hls.currentLevel : -1);

        const aTracks: HybridAudioTrackOption[] = (hls.audioTracks || []).map((tr, idx) => ({
          id: idx,
          label: tr.name || tr.lang || `Track ${idx + 1}`,
          lang: tr.lang
        }));
        setAudioTracks(aTracks);
        setSelectedAudioTrack(hls.audioTrack >= 0 ? hls.audioTrack : 0);
      };

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        syncHlsTracks();
        setVideoError(false);
        setIsBuffering(false);
        void vid.play().catch(() => {});
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncHlsTracks);

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          engineMode === 'auto' &&
          !useHlsProxyFallback &&
          (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable())
        ) {
          hls.destroy();
          if (hlsPlayerRef.current === hls) hlsPlayerRef.current = null;
          setUseHlsProxyFallback(true);
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }
        hls.destroy();
        if (hlsPlayerRef.current === hls) hlsPlayerRef.current = null;
        if (engineMode === 'auto' && /^https?:\/\//i.test(effectiveMaterialUrl)) {
          setExternalIframeFallback(true);
          setDirectVideoSrc('');
          setIsBuffering(false);
          setVideoError(false);
          return;
        }
        setVideoError(true);
        setIsBuffering(false);
      });

      return () => {
        try {
          hls.destroy();
        } catch {}
        if (hlsPlayerRef.current === hls) hlsPlayerRef.current = null;
      };
    }

    // Native HLS fallback (Safari / iOS)
    if (vid.canPlayType('application/vnd.apple.mpegurl')) {
      vid.src = directVideoSrc;
      void vid.play().catch(() => {});
    }
  }, [useHlsMode, directVideoSrc, useHlsProxyFallback, engineMode, hasConfiguredProxy, effectiveMaterialUrl]);

  // MPEG-DASH (.mpd) adaptive streaming player via lazy-loaded dash.js CDN
  useEffect(() => {
    if (!useDashMode || !directVideoSrc) {
      if (dashPlayerRef.current) {
        try {
          dashPlayerRef.current.reset();
          dashPlayerRef.current.destroy?.();
        } catch {}
        dashPlayerRef.current = null;
        dashRawTracksRef.current = [];
      }
      return;
    }

    const vid = videoRef.current;
    if (!vid) return;
    let cancelled = false;
    setIsBuffering(true);

    void loadDashJs().then((dashjs) => {
      if (cancelled) return;
      if (!dashjs?.MediaPlayer) {
        setIsBuffering(false);
        setVideoError(true);
        return;
      }

      const player = dashjs.MediaPlayer().create();
      dashPlayerRef.current = player;
      try {
        player.updateSettings({
          streaming: {
            abr: { autoSwitchBitrate: { video: true, audio: true } },
            buffer: { fastSwitchEnabled: true }
          }
        });
      } catch {}

      const events = dashjs.MediaPlayerEvents;
      const onInitialized = () => {
        if (cancelled) return;
        try {
          const infos = player.getBitrateInfoListFor('video') || [];
          const quals: HybridQualityOption[] = infos.map((info) => ({
            id: info.qualityIndex,
            height: info.height,
            bitrate: info.bitrate,
            label: info.height
              ? `${info.height}p`
              : `${Math.max(1, Math.round((info.bitrate || 0) / 1000))} kbps`
          }));
          quals.sort((a, b) => (b.height || 0) - (a.height || 0));
          setAdaptiveQualities([{ id: -1, label: 'Auto' }, ...quals]);
          setSelectedAdaptiveQuality(-1);

          const rawAudio = player.getTracksFor('audio') || [];
          dashRawTracksRef.current = rawAudio;
          const aTracks: HybridAudioTrackOption[] = rawAudio.map((tr, idx) => ({
            id: idx,
            label: tr.labels?.[0]?.text || tr.lang || `Track ${idx + 1}`,
            lang: tr.lang
          }));
          setAudioTracks(aTracks);
          setSelectedAudioTrack(0);
        } catch {}
        setVideoError(false);
        setIsBuffering(false);
        void vid.play().catch(() => {});
      };

      const onError = () => {
        if (cancelled) return;
        if (
          engineMode === 'auto' &&
          !useExternalMediaProxy &&
          (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable())
        ) {
          setUseExternalMediaProxy(true);
          return;
        }
        setIsBuffering(false);
        setVideoError(true);
      };

      if (events?.STREAM_INITIALIZED) player.on(events.STREAM_INITIALIZED, onInitialized);
      if (events?.ERROR) player.on(events.ERROR, onError);

      try {
        player.initialize(vid, directVideoSrc, true);
      } catch {
        setIsBuffering(false);
        setVideoError(true);
      }
    });

    return () => {
      cancelled = true;
      if (dashPlayerRef.current) {
        try {
          dashPlayerRef.current.reset();
          dashPlayerRef.current.destroy?.();
        } catch {}
        dashPlayerRef.current = null;
        dashRawTracksRef.current = [];
      }
    };
  }, [useDashMode, directVideoSrc, engineMode, useExternalMediaProxy, hasConfiguredProxy]);

  const handleSelectAdaptiveQuality = useCallback((qualityId: number) => {
    setSelectedAdaptiveQuality(qualityId);
    setShowQualityMenu(false);
    if (hlsPlayerRef.current) {
      hlsPlayerRef.current.currentLevel = qualityId;
      return;
    }
    if (dashPlayerRef.current) {
      if (qualityId < 0) {
        dashPlayerRef.current.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: true } } }
        });
      } else {
        dashPlayerRef.current.updateSettings({
          streaming: { abr: { autoSwitchBitrate: { video: false } } }
        });
        dashPlayerRef.current.setQualityFor('video', qualityId, true);
      }
    }
  }, []);

  const handleSelectAudioTrack = useCallback((trackIdx: number) => {
    setSelectedAudioTrack(trackIdx);
    setShowAudioMenu(false);
    if (hlsPlayerRef.current) {
      hlsPlayerRef.current.audioTrack = trackIdx;
      return;
    }
    if (dashPlayerRef.current && dashRawTracksRef.current[trackIdx]) {
      dashPlayerRef.current.setCurrentTrack(dashRawTracksRef.current[trackIdx]);
    }
  }, []);

  // Explicit <video> teardown strictly scoped to modal/lecture unmount so source swaps never wipe newly mounted videoRef.current
  useEffect(() => {
    const vid = videoRef.current;
    return () => {
      if (tsSeekAbortCtrlRef.current) {
        try {
          tsSeekAbortCtrlRef.current.abort();
        } catch {}
        tsSeekAbortCtrlRef.current = null;
      }
      if (stallWatchdogRef.current) {
        window.clearTimeout(stallWatchdogRef.current);
        stallWatchdogRef.current = null;
      }
      if (mpegtsPlayerRef.current) {
        try {
          mpegtsPlayerRef.current.pause();
          mpegtsPlayerRef.current.unload();
          mpegtsPlayerRef.current.detachMediaElement();
          mpegtsPlayerRef.current.destroy();
        } catch {}
        mpegtsPlayerRef.current = null;
      }
      if (vid) {
        try {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch {}
      }
    };
  }, [material.id]);

  // One-Tap External VLC Media Player Launcher (Android Intent + Desktop vlc:// Protocol + Clipboard Copy)
  const handleStreamInVlc = useCallback(async () => {
    const directUrl = extractedDriveFileId
      ? buildDirectDriveDownloadUrl(extractedDriveFileId, media.resourceKey)
      : directVideoSrc || rawMaterialUrl;

    if (!directUrl) {
      showToast('Direct video stream URL is unavailable.', 'error');
      return;
    }

    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    const isAndroid =
      typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');

    // Always copy direct URL to clipboard so desktop/mobile students can also paste into VLC Network Stream
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(directUrl);
      }
    } catch {
      // Clipboard may be blocked in restricted contexts; proceed cleanly with protocol launch
    }

    const launchUrl = isAndroid && extractedDriveFileId
      ? buildAndroidVlcIntentUrl(extractedDriveFileId, media.resourceKey)
      : extractedDriveFileId
      ? buildDesktopVlcProtocolUrl(extractedDriveFileId, media.resourceKey)
      : `vlc://${directUrl}`;

    // Trigger protocol / Android intent safely via hidden anchor click (works cleanly inside iframes)
    try {
      const a = document.createElement('a');
      a.href = launchUrl;
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // Ignore unsupported protocol handler errors cleanly
    }

    showToast('Direct stream URL copied for VLC Network Stream', 'success');
  }, [
    directVideoSrc,
    extractedDriveFileId,
    hapticsEnabled,
    media.resourceKey,
    rawMaterialUrl,
    showToast,
    soundEnabled
  ]);

  // Notify AmbientSmokeBackground & FloatingNotepad about fullscreen video & active playback state
  useEffect(() => {
    const isVideoFs = isVideoLecture && (isFullscreen || isRotatedLandscape);
    document.body.classList.toggle('video-fullscreen-active', isVideoFs);
    window.dispatchEvent(
      new CustomEvent('sapro:video-fullscreen', { detail: { active: isVideoFs } })
    );
    return () => {
      document.body.classList.remove('video-fullscreen-active');
      window.dispatchEvent(
        new CustomEvent('sapro:video-fullscreen', { detail: { active: false } })
      );
    };
  }, [isVideoLecture, isFullscreen, isRotatedLandscape]);

  useEffect(() => {
    const activelyPlaying = isVideoLecture && isPlaying;
    document.body.classList.toggle('video-playing-active', activelyPlaying);
    window.dispatchEvent(
      new CustomEvent('sapro:video-playing', { detail: { playing: activelyPlaying } })
    );
    return () => {
      document.body.classList.remove('video-playing-active');
      window.dispatchEvent(
        new CustomEvent('sapro:video-playing', { detail: { playing: false } })
      );
    };
  }, [isVideoLecture, isPlaying]);

  // Bind webkit-playsinline & PiP attributes cleanly on native <video>
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', 'true');
    vid.disablePictureInPicture = false;
    vid.playbackRate = playbackRate;
  }, [directVideoSrc, playbackRate]);

  // Mobile first-click playback fix: synchronously compute Standard Fit dimensions BEFORE first click
  const ensurePlayerDimensionsAndStandardFit = useCallback(() => {
    const wrapper = videoWrapperRef.current;
    const vid = videoRef.current;
    if (wrapper) {
      void wrapper.getBoundingClientRect();
    }
    if (vid) {
      vid.style.width = '100%';
      vid.style.height = '100%';
      vid.style.objectFit = 'contain';
      vid.style.transform = 'translate3d(0,0,0)';
      vid.setAttribute('playsinline', '');
      vid.setAttribute('webkit-playsinline', 'true');
    }
    playerInitializedRef.current = true;
  }, []);

  // Synchronously initialize Standard Fit dimensions on mount / source change so mobile works on first tap
  useLayoutEffect(() => {
    if (!isVideoLecture) return;
    ensurePlayerDimensionsAndStandardFit();
  }, [isVideoLecture, directVideoSrc, ensurePlayerDimensionsAndStandardFit]);

  useEffect(() => {
    controlsVisibleRef.current = controlsVisible;
    if (controlsVisible && videoRef.current && !isScrubbingRef.current) {
      const vid = videoRef.current;
      const rawCur = vid.currentTime || 0;
      const logicalCur = isAnchoredStream ? tsSeekOffsetRef.current + rawCur : rawCur;
      if (Number.isFinite(logicalCur) && logicalCur >= 0 && pendingSeekTargetRef.current === null) {
        lastTimeStateUpdateAtRef.current = Date.now();
        setCurrentTime(logicalCur);
      }
      const totalDur =
        (isMpegTsDetected && tsTotalDurationSec > 0
          ? tsTotalDurationSec
          : duration > 0
          ? duration
          : lastKnownDurationRef.current) ||
        (Number.isFinite(vid.duration) ? vid.duration : 0);
      if (totalDur > 0 && vid.buffered.length > 0) {
        const rawEnd = vid.buffered.end(vid.buffered.length - 1);
        const logicalEnd = isAnchoredStream ? tsSeekOffsetRef.current + rawEnd : rawEnd;
        const nextPct = Math.min(100, Math.round(((logicalEnd / totalDur) * 100) * 2) / 2);
        lastBufferedPctRef.current = nextPct;
        setBufferedPct(nextPct);
      }
    }
  }, [controlsVisible, duration, isAnchoredStream, isMpegTsDetected, tsTotalDurationSec]);

  const menuOpenRef = useRef<boolean>(false);
  menuOpenRef.current =
    showSpeedMenu || showQualityMenu || showAudioMenu || moreMenuView !== null || commentsDrawerOpen;

  const scheduleHideControls = useCallback(() => {
    const now = Date.now();
    if (controlsVisibleRef.current && now - lastMouseWakeAtRef.current < 160) {
      return;
    }
    lastMouseWakeAtRef.current = now;
    if (controlsTimeoutRef.current) {
      window.clearTimeout(controlsTimeoutRef.current);
      controlsTimeoutRef.current = null;
    }
    if (!controlsVisibleRef.current) {
      controlsVisibleRef.current = true;
      setControlsVisible(true);
    }
    if (menuOpenRef.current) {
      return;
    }
    controlsTimeoutRef.current = window.setTimeout(() => {
      if (
        videoRef.current &&
        !videoRef.current.paused &&
        !isScrubbingRef.current &&
        !menuOpenRef.current
      ) {
        controlsVisibleRef.current = false;
        setControlsVisible(false);
        setShowSpeedMenu(false);
        setShowQualityMenu(false);
      }
    }, 3200);
  }, []);

  // Keep player controls locked visible while any menu (Settings/Speed/Quality/Audio/Comments) is open
  useEffect(() => {
    const isAnyMenuOpen =
      showSpeedMenu || showQualityMenu || showAudioMenu || moreMenuView !== null || commentsDrawerOpen;
    if (isAnyMenuOpen) {
      if (controlsTimeoutRef.current) {
        window.clearTimeout(controlsTimeoutRef.current);
        controlsTimeoutRef.current = null;
      }
      controlsVisibleRef.current = true;
      setControlsVisible(true);
    } else if (videoRef.current && !videoRef.current.paused) {
      scheduleHideControls();
    }
  }, [showSpeedMenu, showQualityMenu, showAudioMenu, moreMenuView, commentsDrawerOpen, scheduleHideControls]);

  const clearStallWatchdog = useCallback(() => {
    if (stallWatchdogRef.current) {
      window.clearTimeout(stallWatchdogRef.current);
      stallWatchdogRef.current = null;
    }
  }, []);

  const stopPlaybackImmediatelyForSeek = useCallback(
    (destroyMpegTs: boolean) => {
      clearStallWatchdog();
      const vid = videoRef.current;
      if (vid) {
        try {
          if (!vid.paused) vid.pause();
        } catch {}
      }
      if (mpegtsPlayerRef.current) {
        const activePlayer = mpegtsPlayerRef.current;
        if (destroyMpegTs) {
          lastMountedMpegTsUrlRef.current = '';
          destroyMpegTsPlayerInstance(activePlayer);
        } else {
          try {
            activePlayer.pause();
          } catch {}
        }
      }
      if (destroyMpegTs && vid) {
        isResettingVideoRef.current = true;
        try {
          vid.removeAttribute('src');
          vid.load();
        } catch {}
        window.setTimeout(() => {
          isResettingVideoRef.current = false;
        }, 50);
      }
    },
    [clearStallWatchdog, destroyMpegTsPlayerInstance]
  );

  const armStallWatchdog = useCallback(() => {
    clearStallWatchdog();
    if (isScrubbingRef.current) return;
    const vidInit = videoRef.current;
    const armedAtTime = vidInit?.currentTime ?? lastPlaybackTimeRef.current;
    const currentReadyState = vidInit?.readyState ?? 0;
    let armedBufferedEnd = 0;
    try {
      if (vidInit && vidInit.buffered.length > 0) {
        armedBufferedEnd = vidInit.buffered.end(vidInit.buffered.length - 1);
      }
    } catch {}
    const slowBonus = getNetworkAdaptationState().isSlowNetwork ? 6000 : 0;
    const watchdogMs =
      (videoQuality !== 'auto' ? 16000 : currentReadyState < 2 ? 22000 : 16000) + slowBonus;
    stallWatchdogRef.current = window.setTimeout(() => {
      const vid = videoRef.current;
      const isInitialQualityLoadPaused =
        Boolean(vid) && videoQuality !== 'auto' && (vid?.readyState ?? 0) < 2;
      if (
        !vid ||
        (vid.paused && !isInitialQualityLoadPaused) ||
        vid.ended ||
        !directVideoSrc ||
        isScrubbingRef.current ||
        tsSeekInflightRef.current !== 0
      ) {
        return;
      }
      let currentBufferedEnd = 0;
      let hasForwardBuffer = false;
      try {
        if (vid.buffered.length > 0) {
          currentBufferedEnd = vid.buffered.end(vid.buffered.length - 1);
          hasForwardBuffer = currentBufferedEnd > (vid.currentTime || 0) + 0.5;
        }
      } catch {}
      if (vid.readyState >= 3 || (vid.currentTime || 0) > armedAtTime + 0.1 || hasForwardBuffer) {
        if (vid.paused && (pendingPlayAfterSeekRef.current || wasPlayingBeforeSwitchRef.current || videoQuality !== 'auto')) {
          void vid.play().catch(() => {});
        }
        watchdogPatienceCountRef.current = 0;
        setIsBuffering(false);
        return;
      }
      // Allow up to 3 patience extensions while buffer is actively downloading so brief dips don't nuke the stream
      if (currentBufferedEnd > armedBufferedEnd + 0.25 && watchdogPatienceCountRef.current < 3) {
        watchdogPatienceCountRef.current += 1;
        armStallWatchdog();
        return;
      }
      watchdogPatienceCountRef.current = 0;

      // If a transcoded quality preset genuinely stalled, retry once (or switch format=ts -> mp4) before falling back to Auto at the EXACT timestamp
      if (videoQuality !== 'auto') {
        const currentLogical = Math.max(
          0,
          pendingSeekTargetRef.current ??
            (isAnchoredStream ? tsSeekOffsetRef.current + (vid.currentTime || 0) : vid.currentTime || 0)
        );
        const retryFloor = Math.floor(currentLogical);
        if (qualityRetryCountRef.current < 1) {
          qualityRetryCountRef.current += 1;
          wasPlayingBeforeSwitchRef.current = true;
          pendingPlayAfterSeekRef.current = true;
          hasAttemptedInitialAutoPlayRef.current = false;
          qualitySeekGraceUntilRef.current = Date.now() + 1200;
          tsSeekOffsetRef.current = retryFloor;
          lastMountedMpegTsUrlRef.current = '';
          lastResolvedDirectSrcRef.current = '';
          setDirectVideoSrc('');
          setTsSeekOffsetSec(retryFloor);
          setQualitySeekSec(retryFloor);
          setQualitySwitchGen((g) => g + 1);
          setStreamReloadNonce((n) => n + 1);
          setIsBuffering(true);
          return;
        }
        if (directVideoSrc.includes('format=ts') && !tsMseFailed) {
          qualityRetryCountRef.current = 0;
          wasPlayingBeforeSwitchRef.current = true;
          pendingPlayAfterSeekRef.current = true;
          hasAttemptedInitialAutoPlayRef.current = false;
          tsSeekOffsetRef.current = retryFloor;
          lastMountedMpegTsUrlRef.current = '';
          lastResolvedDirectSrcRef.current = '';
          setDirectVideoSrc('');
          setTsSeekOffsetSec(retryFloor);
          setQualitySeekSec(retryFloor);
          setQualitySwitchGen((g) => g + 1);
          setTsMseFailed(true);
          setIsBuffering(true);
          return;
        }
        wasPlayingBeforeSwitchRef.current = true;
        pendingPlayAfterSeekRef.current = true;
        manualQualityOverrideRef.current = true;
        if (isMpegTsDetected && extractedDriveFileId && currentLogical > 1.5) {
          const seekId = `${++tsSeekSeqRef.current}-${Date.now().toString(36)}`;
          tsSeekOffsetRef.current = currentLogical;
          setTsSeekOffsetSec(currentLogical);
          setTsStartByte(0);
          setTsTargetSeek({ targetSec: currentLogical, seekId });
        } else {
          resumeTimeRef.current = currentLogical;
          tsSeekOffsetRef.current = 0;
          setTsSeekOffsetSec(0);
        }
        setQualitySeekSec(0);
        setVideoQuality('auto');
        setIsBuffering(true);
        showToast('Switched to Auto quality for smoother playback', 'info');
        return;
      }

      if (stallRecoveryCountRef.current === 0) {
        stallRecoveryCountRef.current = 1;
        markRuntimeSlowConnection();
        try {
          if (vid.readyState >= 1) {
            const maxDur =
              Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration - 0.1 : Infinity;
            vid.currentTime = Math.min(maxDur, (vid.currentTime || 0) + 0.05);
          }
          void vid.play().catch(() => {});
        } catch {}
        armStallWatchdog();
        return;
      }

      if (stallRecoveryCountRef.current < 3) {
        stallRecoveryCountRef.current += 1;
        const currentLogical = isAnchoredStream
          ? tsSeekOffsetRef.current + (vid.currentTime || 0)
          : vid.currentTime || 0;
        resumeTimeRef.current = currentLogical;
        wasPlayingBeforeSwitchRef.current = true;
        pendingPlayAfterSeekRef.current = true;
        streamLowNetRef.current = true;
        if (
          useMpegTsMseMode &&
          currentLogical > 2 &&
          backendResolved?.streamUrl &&
          !(hasActiveWorkerUrl && tsProxyFailed)
        ) {
          const retryEpoch = ++tsSeekSeqRef.current;
          const retrySeekId = `${retryEpoch}-${Date.now().toString(36)}`;
          tsSeekOffsetRef.current = currentLogical;
          pendingSeekTargetRef.current = currentLogical;
          pendingSeekSetAtRef.current = Date.now();
          seekReconcileRef.current = {
            epoch: retryEpoch,
            targetSec: currentLogical,
            anchorSec: currentLogical,
            issuedAt: Date.now(),
            mode: 'mpegts',
            seekId: retrySeekId,
            metaReconciled: false,
            frameCommitted: false
          };
          setTsSeekOffsetSec(currentLogical);
          setTsStartByte(0);
          setTsTargetSeek({ targetSec: currentLogical, seekId: retrySeekId });
          lastMountedMpegTsUrlRef.current = '';
        }
        setStreamReloadNonce((n) => n + 1);
        return;
      }

      if (useMpegTsMseMode && backendResolved?.supportsTranscode === true && backendResolved?.streamUrl && !tsMseFailed) {
        setTsMseFailed(true);
        return;
      }

      if (isDriveVideo && extractedDriveFileId && !driveIframeFallback) {
        setDirectDriveHtml5Failed(true);
        setDriveIframeFallback(true);
        setDirectVideoSrc('');
        setVideoError(false);
        setIsBuffering(false);
      }
    }, watchdogMs);
  }, [
    backendResolved?.streamUrl,
    backendResolved?.supportsTranscode,
    clearStallWatchdog,
    directVideoSrc,
    driveIframeFallback,
    extractedDriveFileId,
    hasActiveWorkerUrl,
    isAnchoredStream,
    isDriveVideo,
    showToast,
    tsMseFailed,
    tsProxyFailed,
    useMpegTsMseMode,
    videoQuality
  ]);

  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);
  const upNextTimerRef = useRef<number | null>(null);

  const cancelUpNextCountdown = useCallback(() => {
    if (upNextTimerRef.current !== null) {
      window.clearInterval(upNextTimerRef.current);
      upNextTimerRef.current = null;
    }
    setUpNextCountdown(null);
  }, []);

  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) window.clearTimeout(controlsTimeoutRef.current);
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
      if (verticalOsdTimerRef.current) window.clearTimeout(verticalOsdTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (stallWatchdogRef.current) window.clearTimeout(stallWatchdogRef.current);
      if (upNextTimerRef.current !== null) window.clearInterval(upNextTimerRef.current);
      cancelActiveAheadPrefetch();
    };
  }, []);

  const handleTogglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;

    cancelUpNextCountdown();
    if (!playerInitializedRef.current) {
      ensurePlayerDimensionsAndStandardFit();
    }

    if (vid.paused || vid.ended) {
      setVideoError(false);
      stallRecoveryCountRef.current = 0;
      if (vid.error) {
        wasPlayingBeforeSwitchRef.current = true;
        pendingPlayAfterSeekRef.current = true;
        setIsBuffering(true);
        setBufferPhase('initializing');
        setStreamReloadNonce((n) => n + 1);
        scheduleHideControls();
        return;
      }
      pendingPlayAfterSeekRef.current = true;
      wasPlayingBeforeSwitchRef.current = true;
      if (vid.readyState < 3) {
        setIsBuffering(true);
        setBufferPhase(vid.readyState < 1 ? 'metadata' : 'initializing');
      }
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          const errName = (err as { name?: string })?.name || '';
          if (errName === 'NotAllowedError') {
            vid.muted = true;
            setIsMuted(true);
            vid.play().catch(() => {
              pendingPlayAfterSeekRef.current = false;
              setIsBuffering(false);
              setBufferPhase('paused-ready');
            });
          } else if (errName === 'AbortError') {
            // Stream is still loading/seeking — keep audio UNMUTED and let onLoadedData/onCanPlay start playback
            pendingPlayAfterSeekRef.current = true;
          } else {
            pendingPlayAfterSeekRef.current = false;
            setIsBuffering(false);
            setBufferPhase('paused-ready');
          }
        });
      }
    } else {
      pendingPlayAfterSeekRef.current = false;
      wasPlayingBeforeSwitchRef.current = false;
      pendingSeekTargetRef.current = null;
      clearStallWatchdog();
      if (mpegtsPlayerRef.current) {
        try {
          mpegtsPlayerRef.current.pause();
        } catch {}
      }
      vid.pause();
      setIsPlaying(false);
      setIsBuffering(false);
      setBufferPhase('paused-ready');
    }
    scheduleHideControls();
  }, [cancelUpNextCountdown, clearStallWatchdog, ensurePlayerDimensionsAndStandardFit, scheduleHideControls]);

  const effectiveTotalDuration =
    isMpegTsDetected && tsTotalDurationSec > 0
      ? tsTotalDurationSec
      : duration > 0
      ? duration
      : lastKnownDurationRef.current;

  const getLiveTotalDuration = useCallback((): number => {
    if (Number.isFinite(effectiveTotalDuration) && effectiveTotalDuration > 0) {
      return effectiveTotalDuration;
    }
    if (Number.isFinite(lastKnownDurationRef.current) && lastKnownDurationRef.current > 0) {
      return lastKnownDurationRef.current;
    }
    const vid = videoRef.current;
    if (vid) {
      if (Number.isFinite(vid.duration) && vid.duration > 0) {
        lastKnownDurationRef.current = vid.duration;
        return vid.duration;
      }
      try {
        if (vid.seekable && vid.seekable.length > 0) {
          const seekEnd = vid.seekable.end(vid.seekable.length - 1);
          if (Number.isFinite(seekEnd) && seekEnd > 0) {
            return isAnchoredStream ? tsSeekOffsetRef.current + seekEnd : seekEnd;
          }
        }
      } catch {}
    }
    return 0;
  }, [effectiveTotalDuration, isAnchoredStream]);

  const videoPersistenceKey = material.id || extractedDriveFileId || rawMaterialUrl;
  const {
    savePlaybackTime,
    markManualCloseAndSave,
    updatePlaybackProgress,
    clearSavedPlaybackTime
  } = useVideoPlaybackPersistence({
    enabled: isVaromPlayerActive && isVideoLecture && media.type !== 'youtube',
    videoKey: videoPersistenceKey,
    videoRef,
    isAnchoredStream,
    tsSeekOffsetRef,
    effectiveTotalDuration,
    resumeTimeRef,
    onRestoreTime: setCurrentTime
  });

  // Bandwidth yield: keep heavy background thumbnail/blob fetchers paused for the entire duration
  // an active video lecture is open, and pause predictive preloading while buffering/scrubbing/resolving
  useEffect(() => {
    if (!isVideoLecture) return;
    pauseBackgroundMidframes();
    return () => {
      resumeBackgroundMidframes();
    };
  }, [isVideoLecture]);

  useEffect(() => {
    if (!isVideoLecture) return;
    if (isBuffering || isScrubbing || isResolvingBackend || networkState.isSlowNetwork) {
      pausePredictivePreloading();
    } else {
      resumePredictivePreloading();
    }
    return () => {
      resumePredictivePreloading();
    };
  }, [
    isVideoLecture,
    isBuffering,
    isScrubbing,
    isResolvingBackend,
    networkState.isSlowNetwork
  ]);

  // Course progress tracking + intelligent rolling +60s active-video & next-lecture pre-fetcher
  const lastCourseProgressSyncAtRef = useRef<number>(0);
  const lastAheadPrefetchAtRef = useRef<number>(0);
  const predictiveStageRef = useRef<number>(0);

  const nextLecture = useMemo(
    () => (isVideoLecture && onSelectMaterial ? getNextLectureInSequence(studyMaterials, material) : null),
    [isVideoLecture, onSelectMaterial, studyMaterials, material]
  );

  const handleTransitionToNextLecture = useCallback(() => {
    if (!nextLecture || !onSelectMaterial) return;
    cancelUpNextCountdown();
    cancelActiveAheadPrefetch();
    const vid = videoRef.current;
    if (vid && !vid.ended) {
      savePlaybackTime();
    }
    triggerHaptic('light', hapticsEnabled);
    playSound('click', soundEnabled);
    onSelectMaterial(nextLecture, isFullscreen || isRotatedLandscape);
  }, [
    cancelUpNextCountdown,
    hapticsEnabled,
    isFullscreen,
    isRotatedLandscape,
    nextLecture,
    onSelectMaterial,
    savePlaybackTime,
    soundEnabled
  ]);

  const startUpNextCountdown = useCallback(() => {
    if (!nextLecture || !onSelectMaterial) return;
    cancelUpNextCountdown();
    let remaining = 5;
    setUpNextCountdown(remaining);
    upNextTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (upNextTimerRef.current !== null) {
          window.clearInterval(upNextTimerRef.current);
          upNextTimerRef.current = null;
        }
        setUpNextCountdown(null);
        handleTransitionToNextLecture();
      } else {
        setUpNextCountdown(remaining);
      }
    }, 1000);
  }, [cancelUpNextCountdown, handleTransitionToNextLecture, nextLecture, onSelectMaterial]);

  useEffect(() => {
    predictiveStageRef.current = 0;
    lastCourseProgressSyncAtRef.current = 0;
    lastAheadPrefetchAtRef.current = 0;
    cancelUpNextCountdown();
    cancelActiveAheadPrefetch();
  }, [cancelUpNextCountdown, material.id]);

  const syncCourseProgressAndPredictive = useCallback(
    (logicalCur: number) => {
      if (!isVideoLecture || isScrubbingRef.current) return;
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended || vid.readyState < 3) return;

      const now = Date.now();
      if (now - lastCourseProgressSyncAtRef.current >= 5000 && logicalCur > 1) {
        lastCourseProgressSyncAtRef.current = now;
        recordCourseVideoProgress({
          material,
          currentTimeSec: logicalCur,
          durationSec: effectiveTotalDuration
        });
      }

      // Rolling +60s active-video pre-fetcher: while playing smoothly, buffer the next 60s ahead of the playhead in RAM
      if (
        effectiveTotalDuration > 15 &&
        now - lastAheadPrefetchAtRef.current >= 6000 &&
        !networkState.isSlowNetwork
      ) {
        lastAheadPrefetchAtRef.current = now;
        let bufferedAheadSec = 0;
        try {
          const curRaw = vid.currentTime || 0;
          for (let i = 0; i < vid.buffered.length; i++) {
            const bStart = vid.buffered.start(i);
            const bEnd = vid.buffered.end(i);
            if (curRaw >= bStart - 0.5 && curRaw <= bEnd + 0.5) {
              bufferedAheadSec = Math.max(0, bEnd - curRaw);
              break;
            }
          }
        } catch {}

        prefetchActiveVideoAhead({
          rawUrl: rawMaterialUrl,
          currentTimeSec: logicalCur,
          durationSec: effectiveTotalDuration,
          bufferedAheadSec,
          isMpegTs: isMpegTsDetected,
          isAuthenticated: Boolean(backendResolved?.authenticated || driveAccessToken)
        });
      }

      const ratio =
        effectiveTotalDuration > 0
          ? Math.max(0, Math.min(1, logicalCur / effectiveTotalDuration))
          : 0;

      // Stage 1: Once current lecture plays smoothly past 6s (or 8%), pre-load the next 60s of high-probability next video(s)
      if (predictiveStageRef.current < 1 && (logicalCur >= 6 || ratio >= 0.08)) {
        predictiveStageRef.current = 1;
        schedulePredictiveVideoPreload(
          {
            allMaterials: studyMaterials,
            currentMaterial: material,
            currentTimeSec: logicalCur,
            currentDurationSec: effectiveTotalDuration,
            maxCandidates: 2
          },
          450
        );
      } else if (
        // Stage 2: Approaching end (>= 65% or last 3 minutes) -> re-verify & refresh next lecture's 60s buffer in RAM
        predictiveStageRef.current < 2 &&
        (ratio >= 0.65 || (effectiveTotalDuration > 180 && effectiveTotalDuration - logicalCur <= 180))
      ) {
        predictiveStageRef.current = 2;
        schedulePredictiveVideoPreload(
          {
            allMaterials: studyMaterials,
            currentMaterial: material,
            currentTimeSec: logicalCur,
            currentDurationSec: effectiveTotalDuration,
            maxCandidates: 2
          },
          200
        );
      }
    },
    [
      backendResolved?.authenticated,
      driveAccessToken,
      effectiveTotalDuration,
      isMpegTsDetected,
      isVideoLecture,
      material,
      networkState.isSlowNetwork,
      rawMaterialUrl,
      studyMaterials
    ]
  );

  // Restore saved timestamp on anchored MPEG-TS lectures by anchoring initial stream offset
  useEffect(() => {
    if (
      !isVaromPlayerActive ||
      !isVideoLecture ||
      !isMpegTsDetected ||
      !canUseMpegTsMse ||
      !extractedDriveFileId ||
      videoQuality !== 'auto' ||
      resumeTimeRef.current <= 1 ||
      tsStartByte > 0 ||
      tsSeekOffsetRef.current > 0 ||
      tsInitialResumeRequestedRef.current === videoPersistenceKey
    ) {
      return;
    }

    tsInitialResumeRequestedRef.current = videoPersistenceKey;
    const targetResume = resumeTimeRef.current;
    resumeTimeRef.current = 0;
    const reqId = ++tsSeekSeqRef.current;
    tsSeekInflightRef.current = reqId;
    pendingSeekTargetRef.current = targetResume;
    pendingSeekSetAtRef.current = Date.now();
    setIsBuffering(true);
    setCurrentTime(targetResume);

    void resolveTsSeekPoint(extractedDriveFileId, targetResume, {
      resourceKey: media.resourceKey,
      ticket: backendResolved?.ticket,
      workerBaseUrl: hasActiveWorkerUrl ? streamWorkerBaseUrl : undefined
    })
      .then((seekRes) => {
        if (tsSeekInflightRef.current !== reqId) return;
        tsSeekInflightRef.current = 0;
        if (!seekRes) {
          pendingSeekTargetRef.current = null;
          return;
        }
        const nextOffset = seekRes.actualStartSec ?? targetResume;
        const nextByte = seekRes.startByte ?? 0;
        tsSeekOffsetRef.current = nextOffset;
        pendingSeekTargetRef.current = nextOffset;
        pendingSeekSetAtRef.current = Date.now();
        setTsSeekOffsetSec(nextOffset);
        if (seekRes.durationSec && seekRes.durationSec > 0) {
          setTsTotalDurationSec(seekRes.durationSec);
          lastKnownDurationRef.current = seekRes.durationSec;
        }
        setCurrentTime(nextOffset);
        updatePlaybackProgress(nextOffset, seekRes.durationSec);
        if (nextByte > 0) {
          setTsStartByte(nextByte);
        }
      })
      .catch(() => {
        if (tsSeekInflightRef.current === reqId) {
          tsSeekInflightRef.current = 0;
          pendingSeekTargetRef.current = null;
        }
      });
  }, [
    backendResolved?.ticket,
    canUseMpegTsMse,
    extractedDriveFileId,
    hasActiveWorkerUrl,
    isMpegTsDetected,
    isVaromPlayerActive,
    isVideoLecture,
    media.resourceKey,
    streamWorkerBaseUrl,
    tsStartByte,
    updatePlaybackProgress,
    videoPersistenceKey,
    videoQuality
  ]);

  const updateBufferedFromElement = useCallback(
    (vid: HTMLVideoElement | null) => {
      if (!vid) return;
      const totalDur =
        effectiveTotalDuration || (Number.isFinite(vid.duration) ? vid.duration : 0);
      if (totalDur > 0 && vid.buffered.length > 0) {
        const rawEnd = vid.buffered.end(vid.buffered.length - 1);
        const logicalEnd = isAnchoredStream ? tsSeekOffsetRef.current + rawEnd : rawEnd;
        const nextPct = Math.min(100, Math.round(((logicalEnd / totalDur) * 100) * 2) / 2);
        if (
          Math.abs(nextPct - lastBufferedPctRef.current) >= 0.5 ||
          (nextPct >= 99.5 && lastBufferedPctRef.current < 99.5)
        ) {
          lastBufferedPctRef.current = nextPct;
          setBufferedPct(nextPct);
        }
      }
    },
    [effectiveTotalDuration, isAnchoredStream]
  );

  const commitVideoSeek = useCallback(
    (targetTime: number, explicitShouldPlay?: boolean) => {
      const vid = videoRef.current;
      if (!vid || !Number.isFinite(targetTime)) return;
      const liveDur = getLiveTotalDuration();
      const maxDur = liveDur > 0 ? liveDur : Infinity;
      const clamped = Math.max(0, Math.min(maxDur, targetTime));

      const shouldPlay =
        explicitShouldPlay !== undefined
          ? explicitShouldPlay
          : Boolean(
              (!vid.paused && !vid.ended) ||
                pendingPlayAfterSeekRef.current ||
                wasPlayingBeforeSwitchRef.current
            );

      cancelUpNextCountdown();
      cancelActiveAheadPrefetch();
      const reqId = ++tsSeekSeqRef.current;
      resumeTimeRef.current = 0;
      tsInitialResumeRequestedRef.current = videoPersistenceKey;
      pendingSeekTargetRef.current = clamped;
      pendingSeekSetAtRef.current = Date.now();
      setCurrentTime(clamped);
      updatePlaybackProgress(clamped, effectiveTotalDuration);

      if (isAnchoredStream) {
        const currentAnchor = tsSeekOffsetRef.current;
        const localTarget = clamped - currentAnchor;
        let inBuffered = false;
        try {
          for (let i = 0; i < vid.buffered.length; i++) {
            const bStart = vid.buffered.start(i);
            const bEnd = vid.buffered.end(i);
            if (localTarget >= bStart && localTarget <= Math.max(bStart, bEnd - 0.25)) {
              // For piped quality streams (Accept-Ranges: none), verify localTarget is also within seekable bounds
              if (videoQuality !== 'auto') {
                let isLocallySeekable = false;
                for (let s = 0; s < vid.seekable.length; s++) {
                  if (localTarget >= vid.seekable.start(s) && localTarget <= vid.seekable.end(s) - 0.2) {
                    isLocallySeekable = true;
                    break;
                  }
                }
                inBuffered = isLocallySeekable;
              } else {
                inBuffered = true;
              }
              break;
            }
          }
        } catch {}

        if (inBuffered && localTarget >= 0) {
          tsSeekInflightRef.current = 0;
          if (tsSeekAbortCtrlRef.current) {
            try {
              tsSeekAbortCtrlRef.current.abort();
            } catch {}
            tsSeekAbortCtrlRef.current = null;
          }
          seekReconcileRef.current = {
            epoch: reqId,
            targetSec: clamped,
            anchorSec: currentAnchor,
            issuedAt: Date.now(),
            mode: videoQuality !== 'auto' ? 'quality' : 'mpegts',
            seekId: '',
            metaReconciled: true,
            frameCommitted: false
          };
          try {
            vid.currentTime = localTarget;
          } catch {}
          if (vid.seeking) {
            pendingPlayAfterSeekRef.current = shouldPlay;
            wasPlayingBeforeSwitchRef.current = shouldPlay;
          } else {
            pendingSeekTargetRef.current = null;
            pendingPlayAfterSeekRef.current = false;
            wasPlayingBeforeSwitchRef.current = false;
            seekReconcileRef.current.frameCommitted = true;
            setIsBuffering(false);
            setBufferPhase(shouldPlay ? 'ready' : 'paused-ready');
            if (shouldPlay) {
              void vid.play().catch(() => {});
            }
          }
          return;
        }

        // Synchronously halt old audio/video & abort any competing seek request immediately at 0ms
        if (tsSeekAbortCtrlRef.current) {
          try {
            tsSeekAbortCtrlRef.current.abort();
          } catch {}
        }
        const seekCtrl = new AbortController();
        tsSeekAbortCtrlRef.current = seekCtrl;

        wasPlayingBeforeSwitchRef.current = shouldPlay;
        pendingPlayAfterSeekRef.current = shouldPlay;
        setIsPlaying(false);

        if (videoQuality !== 'auto') {
          // Single-hop quality seek: tear down any active MSE quality stream cleanly without synthetic code-4 error
          stopPlaybackImmediatelyForSeek(false);
          if (mpegtsPlayerRef.current) {
            lastMountedMpegTsUrlRef.current = '';
            destroyMpegTsPlayerInstance(mpegtsPlayerRef.current);
          }
          setIsBuffering(true);
          setBufferPhase('buffering');
          setVideoError(false);

          const seekSecFloor = Math.max(0, Math.floor(clamped));
          qualitySeekGraceUntilRef.current = Date.now() + 1400;
          qualityRetryCountRef.current = 0;
          watchdogPatienceCountRef.current = 0;
          seekReconcileRef.current = {
            epoch: reqId,
            targetSec: seekSecFloor,
            anchorSec: seekSecFloor,
            issuedAt: Date.now(),
            mode: 'quality',
            seekId: '',
            metaReconciled: true,
            frameCommitted: false
          };
          tsSeekInflightRef.current = 0;
          tsSeekOffsetRef.current = seekSecFloor;
          pendingSeekTargetRef.current = seekSecFloor;
          pendingSeekSetAtRef.current = Date.now();
          hasAttemptedInitialAutoPlayRef.current = false;
          lastResolvedDirectSrcRef.current = '';
          setDirectVideoSrc('');
          setTsTargetSeek(null);
          setTsStartByte(0);
          setTsSeekOffsetSec(seekSecFloor);
          setQualitySeekSec(seekSecFloor);
          setQualitySwitchGen((g) => g + 1);
          setCurrentTime(seekSecFloor);
          updatePlaybackProgress(seekSecFloor, effectiveTotalDuration);
          return;
        }

        stopPlaybackImmediatelyForSeek(true);
        setIsBuffering(true);
        setBufferPhase('buffering');

        if (!canUseMpegTsMse || tsMseFailed) {
          seekReconcileRef.current = {
            epoch: reqId,
            targetSec: clamped,
            anchorSec: clamped,
            issuedAt: Date.now(),
            mode: 'quality',
            seekId: '',
            metaReconciled: true,
            frameCommitted: false
          };
          tsSeekOffsetRef.current = clamped;
          setTsSeekOffsetSec(clamped);
          setStreamReloadNonce((n) => n + 1);
          return;
        }

        // Single-Hop Instant TS Seek via backend /api/drive/stream?ts=1&targetSec=...&seekId=...:
        // Works even before /api/drive/resolve settles (optimistic same-origin URL) — 0ms waterfall delay!
        const activeSeekTicket = driveAccessToken
          ? pdfStreamTicket || getCachedBackendDriveStreamTicketSync()
          : '';
        const optimisticSingleHopBase =
          extractedDriveFileId &&
          isSameOriginDriveBackendLikelyAvailable() &&
          (!driveAccessToken || activeSeekTicket)
            ? buildDriveProxyStreamUrl(
                extractedDriveFileId,
                media.resourceKey,
                activeSeekTicket || undefined
              )
            : '';
        const effectiveSingleHopStream = backendResolved?.streamUrl || optimisticSingleHopBase;
        const useBackendSingleHop =
          Boolean(effectiveSingleHopStream) && !(hasActiveWorkerUrl && tsProxyFailed);
        if (useBackendSingleHop && effectiveSingleHopStream) {
          const baseDriveStream = effectiveSingleHopStream;
          const sep = baseDriveStream.includes('?') ? '&' : '?';
          const seekId = `${reqId}-${Date.now().toString(36)}`;
          tsSeekInflightRef.current = 0;
          tsSeekOffsetRef.current = clamped <= 1.5 ? 0 : clamped;
          pendingSeekTargetRef.current = clamped <= 1.5 ? 0 : clamped;
          pendingSeekSetAtRef.current = Date.now();
          seekReconcileRef.current = {
            epoch: reqId,
            targetSec: clamped <= 1.5 ? 0 : clamped,
            anchorSec: clamped <= 1.5 ? 0 : clamped,
            issuedAt: Date.now(),
            mode: 'mpegts',
            seekId: clamped <= 1.5 ? '' : seekId,
            metaReconciled: clamped <= 1.5,
            frameCommitted: false
          };

          const tsParams = new URLSearchParams({ ts: '1' });
          if (clamped <= 1.5) {
            tsParams.set('startByte', '0');
            setTsTargetSeek(null);
            setTsStartByte(0);
            setTsSeekOffsetSec(0);
            setCurrentTime(0);
          } else {
            tsParams.set('targetSec', clamped.toFixed(2));
            tsParams.set('seekId', seekId);
            if (liveDur > 1) {
              lastKnownDurationRef.current = liveDur;
              tsParams.set('durSec', liveDur.toFixed(1));
            }
            setTsStartByte(0);
            setTsTargetSeek({ targetSec: clamped, seekId });
            setTsSeekOffsetSec(clamped);
            setCurrentTime(clamped);
          }
          if (streamLowNetRef.current) {
            tsParams.set('lowNet', '1');
          }
          if (streamReloadNonce > 0) {
            tsParams.set('retry', String(streamReloadNonce));
          }

          const nextUrl = `${baseDriveStream}${sep}${tsParams.toString()}`;
          mountMpegTsPlayerForUrl(nextUrl, reqId);
          return;
        }

        if (extractedDriveFileId) {
          tsSeekInflightRef.current = reqId;
          seekReconcileRef.current = {
            epoch: reqId,
            targetSec: clamped,
            anchorSec: clamped,
            issuedAt: Date.now(),
            mode: 'mpegts',
            seekId: '',
            metaReconciled: false,
            frameCommitted: false
          };
          void resolveTsSeekPoint(extractedDriveFileId, clamped, {
            resourceKey: media.resourceKey,
            ticket: backendResolved?.ticket,
            workerBaseUrl: hasActiveWorkerUrl ? streamWorkerBaseUrl : undefined,
            signal: seekCtrl.signal
          })
            .then((seekRes) => {
              if (seekCtrl.signal.aborted || tsSeekInflightRef.current !== reqId) return;
              tsSeekInflightRef.current = 0;

              let nextOffset = clamped;
              let nextByte = tsStartByte;
              const invalidZeroReset =
                seekRes?.ok &&
                clamped > 2 &&
                (seekRes.startByte ?? 0) === 0 &&
                (seekRes.actualStartSec ?? 0) === 0;
              if (seekRes?.ok && !invalidZeroReset) {
                nextOffset = seekRes.actualStartSec ?? clamped;
                nextByte = seekRes.startByte ?? 0;
              } else if (backendResolved?.sizeBytes && effectiveTotalDuration > 0) {
                const rawEst = Math.floor(
                  (clamped / effectiveTotalDuration) * backendResolved.sizeBytes
                );
                nextByte = Math.max(0, rawEst - (rawEst % 188));
              } else {
                pendingSeekTargetRef.current = null;
                setIsBuffering(false);
                return;
              }

              tsSeekOffsetRef.current = nextOffset;
              pendingSeekTargetRef.current = nextOffset;
              pendingSeekSetAtRef.current = Date.now();
              if (seekReconcileRef.current?.epoch === reqId) {
                seekReconcileRef.current.anchorSec = nextOffset;
                seekReconcileRef.current.metaReconciled = true;
              }
              setTsTargetSeek(null);
              setTsSeekOffsetSec(nextOffset);
              if (seekRes?.durationSec && seekRes.durationSec > 0) {
                setTsTotalDurationSec(seekRes.durationSec);
                lastKnownDurationRef.current = seekRes.durationSec;
              }
              setCurrentTime(nextOffset);
              updatePlaybackProgress(nextOffset, seekRes?.durationSec || effectiveTotalDuration);
              if (nextByte === tsStartByte) {
                setStreamReloadNonce((n) => n + 1);
              } else {
                setTsStartByte(nextByte);
              }
            })
            .catch(() => {
              if (!seekCtrl.signal.aborted && tsSeekInflightRef.current === reqId) {
                tsSeekInflightRef.current = 0;
                pendingSeekTargetRef.current = null;
                setIsBuffering(false);
              }
            });
        }
        return;
      }

      // Standard MP4 / WebM / Cloud stream: immediate native seek & real-time frame reconciliation
      clearStallWatchdog();
      seekReconcileRef.current = {
        epoch: reqId,
        targetSec: clamped,
        anchorSec: 0,
        issuedAt: Date.now(),
        mode: 'native',
        seekId: '',
        metaReconciled: true,
        frameCommitted: false
      };

      if (vid.readyState < 1) {
        resumeTimeRef.current = clamped;
        pendingPlayAfterSeekRef.current = shouldPlay;
        wasPlayingBeforeSwitchRef.current = shouldPlay;
        try {
          if (!vid.paused) vid.pause();
        } catch {}
        setIsPlaying(false);
        setIsBuffering(true);
        setBufferPhase('metadata');
        return;
      }

      let isTargetBuffered = false;
      try {
        for (let i = 0; i < vid.buffered.length; i++) {
          if (clamped >= vid.buffered.start(i) && clamped <= vid.buffered.end(i)) {
            isTargetBuffered = true;
            break;
          }
        }
      } catch {}

      pendingPlayAfterSeekRef.current = shouldPlay;
      wasPlayingBeforeSwitchRef.current = shouldPlay;

      if (!isTargetBuffered) {
        // Pause stale audio only when target frame needs a fresh network range fetch
        try {
          if (!vid.paused) vid.pause();
        } catch {}
        setIsBuffering(true);
        setBufferPhase('buffering');
      }

      const jumpDistance = Math.abs((vid.currentTime || 0) - clamped);
      if (jumpDistance >= 0.04) {
        try {
          const fastSeekFn = (vid as HTMLVideoElement & { fastSeek?: (time: number) => void })
            .fastSeek;
          if (!isTargetBuffered && jumpDistance >= 12 && typeof fastSeekFn === 'function') {
            fastSeekFn.call(vid, clamped);
          } else {
            vid.currentTime = clamped;
          }
        } catch {}
      }

      if (!vid.seeking) {
        const settledTime = vid.currentTime || clamped;
        pendingSeekTargetRef.current = null;
        seekReconcileRef.current.frameCommitted = true;
        setCurrentTime(settledTime);
        updatePlaybackProgress(settledTime, effectiveTotalDuration);
        setIsBuffering(false);
        setBufferPhase(shouldPlay ? 'ready' : 'paused-ready');
        if (shouldPlay) {
          pendingPlayAfterSeekRef.current = false;
          wasPlayingBeforeSwitchRef.current = false;
          void vid.play().catch(() => {});
        }
      }
    },
    [
      backendResolved?.sizeBytes,
      backendResolved?.streamUrl,
      backendResolved?.ticket,
      canUseMpegTsMse,
      cancelUpNextCountdown,
      clearStallWatchdog,
      driveAccessToken,
      effectiveTotalDuration,
      extractedDriveFileId,
      getLiveTotalDuration,
      hasActiveWorkerUrl,
      isAnchoredStream,
      isMpegTsDetected,
      media.resourceKey,
      mountMpegTsPlayerForUrl,
      pdfStreamTicket,
      qualitySeekSec,
      stopPlaybackImmediatelyForSeek,
      streamReloadNonce,
      streamWorkerBaseUrl,
      tsMseFailed,
      tsProxyFailed,
      tsStartByte,
      updatePlaybackProgress,
      videoPersistenceKey,
      videoQuality
    ]
  );

  const handleSeekBy = useCallback(
    (deltaSeconds: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const shouldPlay = Boolean(
        (!vid.paused && !vid.ended) ||
          pendingPlayAfterSeekRef.current ||
          wasPlayingBeforeSwitchRef.current
      );
      const activeRec = seekReconcileRef.current;
      const baseCur =
        activeRec && !activeRec.frameCommitted
          ? activeRec.targetSec
          : pendingSeekTargetRef.current !== null
          ? pendingSeekTargetRef.current
          : isAnchoredStream
          ? tsSeekOffsetRef.current + (vid.currentTime || 0)
          : vid.currentTime || 0;
      const maxDur =
        Number.isFinite(effectiveTotalDuration) && effectiveTotalDuration > 0
          ? effectiveTotalDuration
          : Infinity;
      const target = Math.max(0, Math.min(maxDur, baseCur + deltaSeconds));
      commitVideoSeek(target, shouldPlay);

      const side: 'left' | 'right' = deltaSeconds < 0 ? 'left' : 'right';
      setSeekFeedback((prev) => ({
        side,
        amount: prev && prev.side === side ? prev.amount + Math.abs(deltaSeconds) : Math.abs(deltaSeconds),
        key: Date.now()
      }));
      if (seekFeedbackTimerRef.current) {
        window.clearTimeout(seekFeedbackTimerRef.current);
      }
      seekFeedbackTimerRef.current = window.setTimeout(() => {
        setSeekFeedback(null);
      }, 680);

      triggerHaptic('light', hapticsEnabled);
      scheduleHideControls();
    },
    [commitVideoSeek, effectiveTotalDuration, hapticsEnabled, isAnchoredStream, scheduleHideControls]
  );

  const handleSelectQuality = useCallback(
    (nextQuality: VideoQuality) => {
      manualQualityOverrideRef.current = true;
      setShowQualityMenu(false);
      setShowSpeedMenu(false);
      if (nextQuality === videoQuality) {
        scheduleHideControls();
        return;
      }

      const canSameOriginTranscode = isSameOriginDriveBackendLikelyAvailable();
      const canTranscodeDrive =
        media.type === 'gdrive' &&
        Boolean(extractedDriveFileId) &&
        (Boolean(backendResolved?.streamUrl) || canSameOriginTranscode);
      const canTranscodeDirectExternal =
        ((media.type === 'video' &&
          Boolean(media.directStreamUrl) &&
          /^https?:\/\//i.test(media.directStreamUrl || '')) ||
          (media.type === 'external' && /^https?:\/\//i.test(rawMaterialUrl))) &&
        canSameOriginTranscode;
      const supportsServerTranscode = canTranscodeDrive || canTranscodeDirectExternal;

      if (!supportsServerTranscode) {
        setVideoQuality(nextQuality);
        showToast(
          nextQuality === 'auto'
            ? 'Quality set to Auto (Original)'
            : `Original local stream (${VIDEO_QUALITY_LABELS[nextQuality]} transcoding requires online video)`,
          'info'
        );
        triggerHaptic('light', hapticsEnabled);
        scheduleHideControls();
        return;
      }

      const vid = videoRef.current;
      const currentLogical = vid
        ? isAnchoredStream
          ? tsSeekOffsetRef.current + (vid.currentTime || 0)
          : vid.currentTime || 0
        : currentTime;
      const clampedLogical =
        effectiveTotalDuration > 0
          ? Math.max(0, Math.min(effectiveTotalDuration - 0.5, currentLogical))
          : Math.max(0, currentLogical);

      const wasExplicitlyPaused = Boolean(
        vid && vid.paused && !vid.ended && vid.readyState >= 2 && !isBuffering && !isPlaying
      );
      wasPlayingBeforeSwitchRef.current = !wasExplicitlyPaused;
      pendingPlayAfterSeekRef.current = !wasExplicitlyPaused;
      hasAttemptedInitialAutoPlayRef.current = false;
      stallRecoveryCountRef.current = 0;
      watchdogPatienceCountRef.current = 0;
      qualityRetryCountRef.current = 0;
      qualitySeekGraceUntilRef.current = 0;
      lastMountedMpegTsUrlRef.current = '';
      seekReconcileRef.current = null;
      setTsTargetSeek(null);
      setTsMseFailed(false);

      if (vid) {
        try {
          if (!vid.paused) vid.pause();
        } catch {}
      }
      if (mpegtsPlayerRef.current) {
        destroyMpegTsPlayerInstance(mpegtsPlayerRef.current);
      }
      if (tsSeekAbortCtrlRef.current) {
        try {
          tsSeekAbortCtrlRef.current.abort();
        } catch {}
        tsSeekAbortCtrlRef.current = null;
      }

      // Unmount the previous <video> immediately BEFORE updating videoQuality so Render #1 NEVER fires a ghost request for the old quality URL!
      lastResolvedDirectSrcRef.current = '';
      setDirectVideoSrc('');
      setQualitySwitchGen((g) => g + 1);
      setIsBuffering(true);
      setBufferPhase('buffering');
      setVideoError(false);

      showToast(
        nextQuality === 'auto'
          ? 'Switching to Auto (Original)...'
          : `Switching to ${VIDEO_QUALITY_LABELS[nextQuality]}...`,
        'info'
      );

      if (nextQuality === 'auto') {
        if (isMpegTsDetected && extractedDriveFileId) {
          tsSeekInflightRef.current = 0;
          if (clampedLogical <= 1.5) {
            tsSeekOffsetRef.current = 0;
            setTsSeekOffsetSec(0);
            setTsStartByte(0);
            setQualitySeekSec(0);
            setCurrentTime(0);
            setVideoQuality('auto');
          } else {
            const seekId = `${++tsSeekSeqRef.current}-${Date.now().toString(36)}`;
            tsSeekOffsetRef.current = clampedLogical;
            setTsSeekOffsetSec(clampedLogical);
            setTsStartByte(0);
            setTsTargetSeek({ targetSec: clampedLogical, seekId });
            setQualitySeekSec(0);
            setCurrentTime(clampedLogical);
            setVideoQuality('auto');
          }
        } else {
          tsSeekInflightRef.current = 0;
          resumeTimeRef.current = clampedLogical;
          tsSeekOffsetRef.current = 0;
          setTsSeekOffsetSec(0);
          setQualitySeekSec(0);
          setCurrentTime(clampedLogical);
          setVideoQuality('auto');
        }
      } else {
        // Single-hop real server FFmpeg transcoding at exact playback timestamp
        tsSeekInflightRef.current = 0;
        const seekFloor = Math.floor(clampedLogical);
        tsSeekOffsetRef.current = seekFloor;
        pendingSeekTargetRef.current = seekFloor;
        pendingSeekSetAtRef.current = Date.now();
        setTsSeekOffsetSec(seekFloor);
        setTsStartByte(0);
        setQualitySeekSec(seekFloor);
        setCurrentTime(seekFloor);
        setVideoQuality(nextQuality);
      }

      triggerHaptic('light', hapticsEnabled);
      scheduleHideControls();
    },
    [
      backendResolved?.streamUrl,
      currentTime,
      destroyMpegTsPlayerInstance,
      effectiveTotalDuration,
      extractedDriveFileId,
      hapticsEnabled,
      isAnchoredStream,
      isBuffering,
      isMpegTsDetected,
      isPlaying,
      media.directStreamUrl,
      media.type,
      rawMaterialUrl,
      scheduleHideControls,
      showToast,
      videoQuality
    ]
  );

  const showTransientVerticalOsd = useCallback((kind: 'brightness' | 'volume', percent: number) => {
    setVerticalOsd({ kind, percent });
    if (verticalOsdTimerRef.current) {
      window.clearTimeout(verticalOsdTimerRef.current);
    }
    verticalOsdTimerRef.current = window.setTimeout(() => {
      setVerticalOsd(null);
    }, 950);
  }, []);

  // Unified pointer gesture layer: double-tap ±10s, single-tap middle play/pause, vertical swipe brightness/volume (orientation-aware)
  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement)?.closest('[data-hud-control="true"]')) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const rect = e.currentTarget.getBoundingClientRect();
      const relX = isRotatedLandscape
        ? rect.height > 0
          ? (e.clientY - rect.top) / rect.height
          : 0.5
        : rect.width > 0
        ? (e.clientX - rect.left) / rect.width
        : 0.5;
      const relY = isRotatedLandscape
        ? rect.width > 0
          ? 1 - (e.clientX - rect.left) / rect.width
          : 0.5
        : rect.height > 0
        ? (e.clientY - rect.top) / rect.height
        : 0.5;
      const half: 'left' | 'right' = relX < 0.5 ? 'left' : 'right';
      const zone35: 'left' | 'right' | 'center' =
        relX < 0.35 ? 'left' : relX > 0.65 ? 'right' : 'center';
      const isMiddle = relX >= 0.3 && relX <= 0.7 && relY >= 0.2 && relY <= 0.8;

      gestureRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        height: rect.height || 360,
        width: rect.width || 640,
        rotated: isRotatedLandscape,
        half,
        zone35,
        isMiddle,
        verticalMode: null,
        startBrightness: videoBrightness,
        startVolume: isMuted ? 0 : volume,
        moved: false
      };
    },
    [isMuted, isRotatedLandscape, videoBrightness, volume]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Only real mouse hover wakes controls on move; touch synthetic mousemove must never fight tap-to-toggle!
      if (e.pointerType === 'mouse' && !gestureRef.current?.active) {
        scheduleHideControls();
      }
      const g = gestureRef.current;
      if (!g || !g.active || g.pointerId !== e.pointerId) return;

      const dx = g.rotated ? e.clientY - g.startY : e.clientX - g.startX;
      const dy = g.rotated ? -(e.clientX - g.startX) : e.clientY - g.startY;
      const moveTolerance = e.pointerType === 'mouse' ? 10 : 18;
      if (Math.abs(dx) > moveTolerance || Math.abs(dy) > moveTolerance) {
        g.moved = true;
      }

      if (!g.verticalMode && Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.25) {
        g.verticalMode = g.half === 'left' ? 'brightness' : 'volume';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      }

      const axisHeight = g.rotated ? g.width : g.height;
      if (g.verticalMode === 'brightness') {
        const deltaRatio = -dy / Math.max(180, axisHeight * 0.65);
        const nextBrightness = Math.max(0.25, Math.min(1.25, g.startBrightness + deltaRatio));
        setVideoBrightness(nextBrightness);
        const pct = Math.round(((nextBrightness - 0.25) / 1.0) * 100);
        setVerticalOsd({ kind: 'brightness', percent: Math.max(0, Math.min(100, pct)) });
      } else if (g.verticalMode === 'volume') {
        const deltaRatio = -dy / Math.max(180, axisHeight * 0.65);
        const nextVol = Math.max(0, Math.min(1, g.startVolume + deltaRatio));
        setVolume(nextVol);
        const nextMuted = nextVol === 0;
        setIsMuted(nextMuted);
        if (videoRef.current) {
          videoRef.current.volume = nextVol;
          videoRef.current.muted = nextMuted;
        }
        setVerticalOsd({ kind: 'volume', percent: Math.round(nextVol * 100) });
      }
    },
    [scheduleHideControls]
  );

  const handleStagePointerCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gestureRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    if (g.verticalMode) {
      setVerticalOsd(null);
    }
  }, []);

  const handleStagePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      gestureRef.current = null;

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}

      if (g.verticalMode) {
        if (verticalOsdTimerRef.current) {
          window.clearTimeout(verticalOsdTimerRef.current);
        }
        verticalOsdTimerRef.current = window.setTimeout(() => {
          setVerticalOsd(null);
        }, 700);
        scheduleHideControls();
        return;
      }

      if (g.moved) {
        scheduleHideControls();
        return;
      }

      const now = Date.now();
      const isDoubleTap =
        g.zone35 !== 'center' &&
        lastTapRef.current.side === g.zone35 &&
        now - lastTapRef.current.time < 300;

      if (isDoubleTap) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = { time: 0, side: 'center' };
        handleSeekBy(g.zone35 === 'left' ? -10 : 10);
        return;
      }

      lastTapRef.current = { time: now, side: g.zone35 };
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }

      if (g.isMiddle) {
        handleTogglePlay();
      } else {
        // Off-center single taps close open menus first (keeping controls visible), otherwise toggle controls visibility
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          if (menuOpenRef.current) {
            setShowSpeedMenu(false);
            setShowQualityMenu(false);
            setShowAudioMenu(false);
            setMoreMenuView(null);
            controlsVisibleRef.current = true;
            setControlsVisible(true);
            return;
          }
          if (
            controlsVisibleRef.current &&
            videoRef.current &&
            !videoRef.current.paused &&
            !videoRef.current.ended
          ) {
            controlsVisibleRef.current = false;
            setControlsVisible(false);
          } else {
            scheduleHideControls();
          }
        }, 210);
      }
    },
    [handleSeekBy, handleTogglePlay, scheduleHideControls]
  );

  // Window-locked pointer scrubber (smooth 60fps forward/backward drag without mid-drag stream aborts or lost-capture resets)
  const getTimeFromScrubberPointer = useCallback(
    (clientX: number, clientY: number) => {
      const track = scrubberTrackRef.current;
      const totalDur = getLiveTotalDuration();
      if (!track || totalDur <= 0) return 0;
      const rect = track.getBoundingClientRect();
      const ratio = isRotatedLandscape
        ? rect.height > 0
          ? (clientY - rect.top) / rect.height
          : 0
        : rect.width > 0
        ? (clientX - rect.left) / rect.width
        : 0;
      const clamped = Math.max(0, Math.min(1, ratio));
      return clamped * totalDur;
    },
    [getLiveTotalDuration, isRotatedLandscape]
  );

  const finishScrubbing = useCallback(
    (commit: boolean) => {
      if (scrubberPointerIdRef.current === null && !isScrubbingRef.current) return;
      scrubberPointerIdRef.current = null;
      const finalTarget = scrubTargetRef.current;
      const shouldResumePlay = wasPlayingBeforeScrubRef.current;
      wasPlayingBeforeScrubRef.current = false;
      isScrubbingRef.current = false;
      setIsScrubbing(false);
      setScrubPreviewTime(null);
      const totalDur = getLiveTotalDuration();
      if (commit && totalDur > 0) {
        commitVideoSeek(finalTarget, shouldResumePlay);
      }
      scheduleHideControls();
    },
    [commitVideoSeek, getLiveTotalDuration, scheduleHideControls]
  );

  const handleScrubberPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const totalDur = getLiveTotalDuration();
      if (totalDur <= 0) return;

      const vid = videoRef.current;
      if (scrubberPointerIdRef.current === null && !isScrubbingRef.current) {
        wasPlayingBeforeScrubRef.current = Boolean(
          (vid && !vid.paused && !vid.ended) ||
            pendingPlayAfterSeekRef.current ||
            wasPlayingBeforeSwitchRef.current
        );
      }
      // Pause smoothly while dragging so audio/video stays quiet and no mid-drag HTTP range aborts fire
      stopPlaybackImmediatelyForSeek(false);
      scrubberPointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      const val = getTimeFromScrubberPointer(e.clientX, e.clientY);
      scrubTargetRef.current = val;
      isScrubbingRef.current = true;
      setIsScrubbing(true);
      setScrubPreviewTime(val);
      setCurrentTime(val);
      scheduleHideControls();
    },
    [getLiveTotalDuration, getTimeFromScrubberPointer, scheduleHideControls, stopPlaybackImmediatelyForSeek]
  );

  const handleScrubberPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (scrubberPointerIdRef.current === e.pointerId) {
        const val = getTimeFromScrubberPointer(e.clientX, e.clientY);
        scrubTargetRef.current = val;
        setScrubPreviewTime(val);
        setCurrentTime(val);
        scheduleHideControls();
        return;
      }
      if (e.pointerType === 'mouse' && getLiveTotalDuration() > 0) {
        const hoverSec = Math.floor(getTimeFromScrubberPointer(e.clientX, e.clientY));
        setHoverScrubTime((prev) => (prev === hoverSec ? prev : hoverSec));
      }
    },
    [getLiveTotalDuration, getTimeFromScrubberPointer, scheduleHideControls]
  );

  const handleScrubberPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (scrubberPointerIdRef.current !== e.pointerId) return;
      const finalVal = getTimeFromScrubberPointer(e.clientX, e.clientY);
      scrubTargetRef.current = finalVal;
      setCurrentTime(finalVal);
      finishScrubbing(true);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
    },
    [finishScrubbing, getTimeFromScrubberPointer]
  );

  const handleScrubberPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (scrubberPointerIdRef.current !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
      // Commit the latest dragged timestamp rather than reverting on touch drift
      finishScrubbing(true);
    },
    [finishScrubbing]
  );

  // Window-level pointer tracking during active drag so dragging stays 100% locked even if finger/mouse leaves the thin bar
  useEffect(() => {
    if (!isScrubbing) return;
    const onGlobalMove = (ev: PointerEvent) => {
      if (scrubberPointerIdRef.current !== null && ev.pointerId !== scrubberPointerIdRef.current) {
        return;
      }
      const val = getTimeFromScrubberPointer(ev.clientX, ev.clientY);
      scrubTargetRef.current = val;
      setScrubPreviewTime(val);
      setCurrentTime(val);
    };
    const onGlobalUp = (ev: PointerEvent) => {
      if (scrubberPointerIdRef.current !== null && ev.pointerId !== scrubberPointerIdRef.current) {
        return;
      }
      const finalVal = getTimeFromScrubberPointer(ev.clientX, ev.clientY);
      scrubTargetRef.current = finalVal;
      setCurrentTime(finalVal);
      finishScrubbing(true);
    };
    const onGlobalCancel = () => finishScrubbing(true);
    window.addEventListener('pointermove', onGlobalMove, { passive: true });
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalCancel);
    window.addEventListener('blur', onGlobalCancel);
    return () => {
      window.removeEventListener('pointermove', onGlobalMove);
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalCancel);
      window.removeEventListener('blur', onGlobalCancel);
    };
  }, [finishScrubbing, getTimeFromScrubberPointer, isScrubbing]);

  // Pointer-capture custom volume bar (orientation-aware in rotated landscape)
  const applyVolumeFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const track = volumeTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const ratio = isRotatedLandscape
        ? rect.height > 0
          ? (clientY - rect.top) / rect.height
          : 0
        : rect.width > 0
        ? (clientX - rect.left) / rect.width
        : 0;
      const nextVol = Math.max(0, Math.min(1, Math.round(ratio * 50) / 50));
      setVolume(nextVol);
      const nextMuted = nextVol === 0;
      setIsMuted(nextMuted);
      if (videoRef.current) {
        videoRef.current.volume = nextVol;
        videoRef.current.muted = nextMuted;
      }
      showTransientVerticalOsd('volume', Math.round(nextVol * 100));
      scheduleHideControls();
    },
    [isRotatedLandscape, scheduleHideControls, showTransientVerticalOsd]
  );

  const handleVolumePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      volumePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      applyVolumeFromPointer(e.clientX, e.clientY);
    },
    [applyVolumeFromPointer]
  );

  const handleVolumePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (volumePointerIdRef.current !== e.pointerId) return;
      applyVolumeFromPointer(e.clientX, e.clientY);
    },
    [applyVolumeFromPointer]
  );

  const handleVolumePointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (volumePointerIdRef.current !== e.pointerId) return;
    volumePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
  }, []);

  const handleAdjustVolumeBy = useCallback(
    (delta: number) => {
      const vid = videoRef.current;
      const currentVol = isMuted ? 0 : volume;
      const nextVol = Math.max(0, Math.min(1, Math.round((currentVol + delta) * 100) / 100));
      setVolume(nextVol);
      const nextMuted = nextVol === 0;
      setIsMuted(nextMuted);
      if (vid) {
        vid.volume = nextVol;
        vid.muted = nextMuted;
      }
      showTransientVerticalOsd('volume', Math.round(nextVol * 100));
      scheduleHideControls();
    },
    [isMuted, scheduleHideControls, showTransientVerticalOsd, volume]
  );

  const handleToggleMute = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const nextMuted = !vid.muted;
    vid.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted && vid.volume === 0) {
      vid.volume = 0.85;
      setVolume(0.85);
    }
    showTransientVerticalOsd('volume', nextMuted ? 0 : Math.round((vid.volume || 0.85) * 100));
    scheduleHideControls();
  }, [scheduleHideControls, showTransientVerticalOsd]);

  const handleSelectRate = useCallback(
    (nextRate: number) => {
      const vid = videoRef.current as
        | (HTMLVideoElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean })
        | null;
      setPlaybackRate(nextRate);
      if (vid) {
        try {
          vid.preservesPitch = true;
          vid.webkitPreservesPitch = true;
        } catch {}
        vid.playbackRate = nextRate;
      }
      setShowSpeedMenu(false);
      setShowQualityMenu(false);
      setMoreMenuView(null);
      triggerHaptic('light', hapticsEnabled);
      scheduleHideControls();
    },
    [hapticsEnabled, scheduleHideControls]
  );

  const handleToggleAmbientMode = useCallback(() => {
    setAmbientModeEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('sapro_player_ambient_v1', next ? '1' : '0');
      } catch {}
      showToast?.(next ? 'Ambient mode on' : 'Ambient mode off', 'info');
      return next;
    });
    triggerHaptic('light', hapticsEnabled);
    scheduleHideControls();
  }, [hapticsEnabled, scheduleHideControls, showToast]);

  const handleCastOrShareScreen = useCallback(async () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const vid = videoRef.current as
      | (HTMLVideoElement & {
          remote?: { prompt?: () => Promise<void> };
          requestPictureInPicture?: () => Promise<unknown>;
        })
      | null;
    try {
      if (vid?.remote && typeof vid.remote.prompt === 'function') {
        await vid.remote.prompt();
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
        await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        return;
      }
      if (vid && typeof vid.requestPictureInPicture === 'function') {
        await vid.requestPictureInPicture();
        return;
      }
      showToast?.('Screen sharing is not supported on this browser.', 'info');
    } catch {
      // User cancelled prompt cleanly
    }
  }, [hapticsEnabled, showToast, soundEnabled]);

  const handleTogglePiP = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof vid.requestPictureInPicture === 'function') {
        await vid.requestPictureInPicture();
      }
    } catch {
      // Ignore unsupported PiP cleanly
    }
  }, []);

  // Force Landscape Orientation when toggling Video Fullscreen (Native Orientation Lock + CSS 90° Portrait Rotation)
  const handleToggleFullscreen = useCallback(async () => {
    const fsHost = fullscreenOverlayRef.current || modalBoxRef.current;
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;

    const docAny = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const isCurrentlyNativeFs = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);

    if (isFullscreen || isCurrentlyNativeFs || isRotatedLandscape) {
      setIsFullscreen(false);
      setIsRotatedLandscape(false);
      try {
        const ori = screen.orientation as ScreenOrientation & { unlock?: () => void };
        ori?.unlock?.();
      } catch {}
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (docAny.webkitFullscreenElement && docAny.webkitExitFullscreen) {
          await docAny.webkitExitFullscreen();
        }
      } catch {}
      return;
    }

    ensurePlayerDimensionsAndStandardFit();
    setIsFullscreen(true);

    const syncLandscapeFallback = () => {
      if (!isVideoLecture) {
        setIsRotatedLandscape(false);
        return;
      }
      if (window.innerHeight >= window.innerWidth) {
        setIsRotatedLandscape(true);
      } else {
        setIsRotatedLandscape(false);
      }
    };

    if (fsHost) {
      const elAny = fsHost as HTMLDivElement & {
        requestFullscreen?: (options?: { navigationUI?: 'auto' | 'show' | 'hide' }) => Promise<void>;
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      try {
        if (typeof elAny.requestFullscreen === 'function') {
          await elAny.requestFullscreen({ navigationUI: 'hide' });
          if (isVideoLecture) {
            try {
              const ori = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
              if (ori?.lock) {
                await ori.lock('landscape');
              }
            } catch {}
            window.setTimeout(syncLandscapeFallback, 60);
            syncLandscapeFallback();
          }
          return;
        }
        if (typeof elAny.webkitRequestFullscreen === 'function') {
          await elAny.webkitRequestFullscreen();
          if (isVideoLecture) {
            try {
              const ori = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
              if (ori?.lock) {
                await ori.lock('landscape');
              }
            } catch {}
            window.setTimeout(syncLandscapeFallback, 60);
            syncLandscapeFallback();
          }
          return;
        }
      } catch {
        // Fall through to forced CSS landscape or iOS native video fullscreen
      }
    }

    // Portrait viewports without Fullscreen API (e.g., iOS Safari / restricted webview): force CSS 90° landscape strictly for video lectures
    if (isVideoLecture && window.innerHeight >= window.innerWidth) {
      setIsRotatedLandscape(true);
      return;
    }

    if (vid && directVideoSrc && typeof vid.webkitEnterFullscreen === 'function') {
      try {
        vid.webkitEnterFullscreen();
      } catch {}
    }
  }, [directVideoSrc, ensurePlayerDimensionsAndStandardFit, isFullscreen, isRotatedLandscape, isVideoLecture]);

  // Keep forced landscape synced dynamically if device orientation changes while video fullscreen is active
  useEffect(() => {
    if (!isFullscreen || !isVideoLecture) return;
    const syncOrientation = () => {
      if (window.innerHeight >= window.innerWidth) {
        setIsRotatedLandscape(true);
      } else {
        setIsRotatedLandscape(false);
      }
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation, { passive: true });
    window.addEventListener('orientationchange', syncOrientation, { passive: true });
    return () => {
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
    };
  }, [isFullscreen, isVideoLecture]);

  // Sync native fullscreen exit (e.g., Esc or hardware back button)
  useEffect(() => {
    const onFsChange = () => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      const activeFs = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);
      if (!activeFs) {
        setIsFullscreen(false);
        setIsRotatedLandscape(false);
        try {
          const ori = screen.orientation as ScreenOrientation & { unlock?: () => void };
          ori?.unlock?.();
        } catch {}
      } else {
        setIsFullscreen(true);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
    };
  }, []);

  const normalizedDocumentSourceUrl =
    media.type === 'gdrive'
      ? effectiveMaterialUrl
      : media.directStreamUrl || effectiveMaterialUrl;
  const isOfficeDoc =
    !isCloudUrl && /\.(docx?|pptx?|xlsx?|rtf|odt|ods|odp)(?:$|[?#&%])/i.test(normalizedDocumentSourceUrl);

  const embeddableDocumentUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : (media.type === 'gdrive' || media.type === 'document') && media.viewerUrl
    ? media.viewerUrl
    : toEmbeddableDriveUrl(effectiveMaterialUrl, true);

  const isGoogleDrivePdfDocument =
    isDocumentMaterial && !isCloudUrl && media.type === 'gdrive' && Boolean(embeddableDocumentUrl);

  const drivePdfProxyUrl =
    isGoogleDrivePdfDocument &&
    !isOfficeDoc &&
    (!driveAccessToken || pdfTicketReady) &&
    isBackendPdfProxyAvailable() !== false
      ? buildPdfStreamProxyUrl(normalizedDocumentSourceUrl, {
          fileId: media.fileId,
          resourceKey: media.resourceKey,
          ticket: pdfStreamTicket || undefined
        })
      : '';

  // Open Google Drive PDFs directly in Google Drive's official preview embed (with optional Reader switch);
  // use MobilePdfCanvasViewer for local cloudfile:// blobs and direct non-Drive PDF URLs.
  const canvasPdfSourceUrl =
    !isDocumentMaterial || isOfficeDoc || (isGoogleDrivePdfDocument && !preferCanvasForDrivePdf)
      ? ''
      : isCloudUrl
      ? resolvedCloudObjectUrl
      : !pdfAutoFallbackToDrive &&
        (!driveAccessToken || pdfTicketReady) &&
        isBackendPdfProxyAvailable() !== false
      ? buildPdfStreamProxyUrl(normalizedDocumentSourceUrl, {
          fileId: media.fileId,
          resourceKey: media.resourceKey,
          ticket: pdfStreamTicket || undefined
        })
      : '';

  useEffect(() => {
    setPdfAutoFallbackToDrive(false);
    setPreferCanvasForDrivePdf(false);
    setPdfIframeLoaded(false);
    setLargePdfAutoInfo(null);
    setPdfMetaSettled(true);
  }, [material.id, rawMaterialUrl, isCloudUrl]);

  // Keep pdfMetaSettled immediately true so progressive byte-range PDF rendering starts at 0ms without blocking
  useEffect(() => {
    setPdfMetaSettled(true);
  }, [material.id, rawMaterialUrl]);

  useEffect(() => {
    if (
      !isDocumentMaterial ||
      !embeddableDocumentUrl ||
      pdfIframeLoaded ||
      (!pdfAutoFallbackToDrive && Boolean(canvasPdfSourceUrl))
    ) {
      return;
    }
    // Never keep the iframe obscured behind an opaque spinner if cross-origin onLoad fires late on mobile browsers
    const revealTimer = window.setTimeout(() => {
      setPdfIframeLoaded(true);
    }, 1800);
    return () => {
      window.clearTimeout(revealTimer);
    };
  }, [
    canvasPdfSourceUrl,
    embeddableDocumentUrl,
    isDocumentMaterial,
    pdfAutoFallbackToDrive,
    pdfIframeLoaded
  ]);

  const handlePdfCanvasFailure = useCallback(() => {
    if (embeddableDocumentUrl) {
      setPreferCanvasForDrivePdf(false);
      setPdfAutoFallbackToDrive(true);
    }
  }, [embeddableDocumentUrl]);

  const handleDirectDownloadInViewer = useCallback(() => {
    if (largePdfAutoInfo) {
      const res = triggerRealtimeStreamDownload(material, {
        ticket: pdfStreamTicket || undefined,
        sizeBytes: largePdfAutoInfo.totalBytes
      });
      showToast(
        res.message || `Downloading "${res.filename}" directly to your device...`,
        res.ok ? 'success' : 'error'
      );
      return;
    }
    showToast(`Preparing "${material.title}" download...`, 'info');
    void triggerDirectMaterialDownload(material, {
      ticket: pdfStreamTicket || undefined
    }).then((result) => {
      if (result.ok) {
        showToast(result.message || `Saved "${result.filename}"`, 'success');
      } else {
        showToast(result.message || `Could not download "${material.title}".`, 'error');
      }
    });
  }, [largePdfAutoInfo, material, pdfStreamTicket, showToast]);

  useModalScrollLock(true);

  const historyTokenRef = useRef<string>('');
  const historyPushedRef = useRef<boolean>(false);
  const closingFromPopstateRef = useRef<boolean>(false);

  const releaseAllActiveMedia = useCallback(() => {
    if (mpegtsPlayerRef.current) {
      try {
        mpegtsPlayerRef.current.pause();
        mpegtsPlayerRef.current.unload();
        mpegtsPlayerRef.current.detachMediaElement();
        mpegtsPlayerRef.current.destroy();
      } catch {}
      mpegtsPlayerRef.current = null;
    }
    if (hlsPlayerRef.current) {
      try {
        hlsPlayerRef.current.destroy();
      } catch {}
      hlsPlayerRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
      } catch {}
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      } catch {}
    }
    if (pdfIframeRef.current) {
      try {
        pdfIframeRef.current.src = 'about:blank';
      } catch {}
    }
  }, []);

  useEffect(() => {
    return () => {
      releaseAllActiveMedia();
    };
  }, [releaseAllActiveMedia]);

  const handleClose = useCallback(() => {
    markManualCloseAndSave();
    try {
      const ori = screen.orientation as ScreenOrientation & { unlock?: () => void };
      ori?.unlock?.();
    } catch {}
    const docAny = document as Document & { webkitExitFullscreen?: () => void };
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (docAny.webkitExitFullscreen) {
      try {
        docAny.webkitExitFullscreen();
      } catch {}
    }
    releaseAllActiveMedia();
    if (
      typeof window !== 'undefined' &&
      historyPushedRef.current &&
      !closingFromPopstateRef.current &&
      historyTokenRef.current &&
      (window.history.state as { __studyModalOpen?: string } | null)?.__studyModalOpen ===
        historyTokenRef.current
    ) {
      historyPushedRef.current = false;
      try {
        window.history.back();
      } catch {}
    }
    closingFromPopstateRef.current = false;
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    onClose();
  }, [hapticsEnabled, markManualCloseAndSave, onClose, releaseAllActiveMedia, soundEnabled]);

  const handleCloseRef = useRef(handleClose);
  useEffect(() => {
    handleCloseRef.current = handleClose;
  }, [handleClose]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!historyTokenRef.current) {
      historyTokenRef.current = `modal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }
    const token = historyTokenRef.current;
    if (!historyPushedRef.current) {
      try {
        const currentState =
          window.history.state && typeof window.history.state === 'object'
            ? (window.history.state as Record<string, unknown>)
            : {};
        if (currentState.__studyModalOpen !== token) {
          window.history.pushState({ ...currentState, __studyModalOpen: token }, '');
        }
        historyPushedRef.current = true;
      } catch {}
    }
    const onPopState = (event: PopStateEvent) => {
      if (!historyPushedRef.current) return;
      const stateToken = (event.state as { __studyModalOpen?: string } | null)?.__studyModalOpen;
      if (stateToken !== token) {
        historyPushedRef.current = false;
        closingFromPopstateRef.current = true;
        handleCloseRef.current();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreen || isRotatedLandscape) {
          void handleToggleFullscreen();
        } else {
          handleClose();
        }
      } else if (isVideoLecture && Boolean(directVideoSrc)) {
        const lowerKey = e.key.toLowerCase();
        if (e.key === ' ' || lowerKey === 'k') {
          e.preventDefault();
          handleTogglePlay();
        } else if (e.key === 'ArrowRight' || lowerKey === 'l') {
          e.preventDefault();
          handleSeekBy(10);
        } else if (e.key === 'ArrowLeft' || lowerKey === 'j') {
          e.preventDefault();
          handleSeekBy(-10);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleAdjustVolumeBy(0.1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleAdjustVolumeBy(-0.1);
        } else if (lowerKey === 'f') {
          e.preventDefault();
          void handleToggleFullscreen();
        } else if (lowerKey === 'm') {
          e.preventDefault();
          handleToggleMute();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    directVideoSrc,
    handleAdjustVolumeBy,
    handleClose,
    handleSeekBy,
    handleToggleFullscreen,
    handleToggleMute,
    handleTogglePlay,
    isFullscreen,
    isRotatedLandscape,
    isVideoLecture
  ]);

  const rotatedBoxStyle: React.CSSProperties = isRotatedLandscape
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: `${viewportDims.h}px`,
        height: `${viewportDims.w}px`,
        transform: 'translate3d(-50%, -50%, 0) rotate(90deg)',
        transformOrigin: 'center center',
        borderRadius: 0,
        border: 'none',
        boxShadow: 'none',
        margin: 0,
        zIndex: 2147483647,
        backgroundColor: '#000000'
      }
    : isFullscreen
    ? {
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: '100vw',
        height: '100dvh',
        maxWidth: 'none',
        maxHeight: 'none',
        borderRadius: 0,
        border: 'none',
        boxShadow: 'none',
        margin: 0,
        zIndex: 2147483647,
        backgroundColor: '#000000'
      }
    : isVideoLecture
    ? {
        position: 'relative',
        width: viewportDims.w < 640 ? '100vw' : 'min(96vw, calc(94dvh * 16 / 9), 1840px)',
        maxWidth: viewportDims.w < 640 ? '100vw' : '1840px',
        height: 'auto',
        maxHeight: viewportDims.w < 640 ? '100dvh' : '94dvh',
        margin: viewportDims.w < 640 ? '0' : 'auto',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: viewportDims.w < 640 ? '0px' : '12px',
        overflow: 'hidden',
        backgroundColor: '#0f0f0f',
        border: viewportDims.w < 640 ? 'none' : '1px solid #272727',
        boxShadow: viewportDims.w < 640 ? 'none' : '0 20px 56px rgba(0, 0, 0, 0.78)',
        color: '#ffffff'
      }
    : {
        position: 'relative',
        width: '96vw',
        maxWidth: '1180px',
        height: '90dvh',
        maxHeight: '94dvh',
        margin: 'auto',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '22px',
        overflow: 'hidden',
        backgroundColor: '#0D111B',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
        color: '#ffffff'
      };

  const effectiveTime = isScrubbing && scrubPreviewTime !== null ? scrubPreviewTime : currentTime;
  const progressPct =
    effectiveTotalDuration > 0 ? Math.min(100, (effectiveTime / effectiveTotalDuration) * 100) : 0;

  const modalContent = (
    <div
      ref={fullscreenOverlayRef}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen && !isRotatedLandscape) {
          handleClose();
        }
      }}
      className="study-modal-overlay modal-backdrop"
      data-modal="true"
      data-modal-root="true"
      data-old-ui={isOldUi ? 'true' : 'false'}
      data-video-modal={isVideoLecture ? 'true' : 'false'}
      data-fullscreen={isFullscreen || isRotatedLandscape ? 'true' : 'false'}
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex:
          isFullscreen || isRotatedLandscape
            ? 2147483647
            : 2147483645,
        display: 'flex',
        alignItems:
          isVideoLecture && !isFullscreen && !isRotatedLandscape && viewportDims.w < 640
            ? 'flex-start'
            : 'center',
        justifyContent: 'center',
        padding:
          isFullscreen || isRotatedLandscape
            ? '0px'
            : isVideoLecture
            ? viewportDims.w < 640
              ? '0px'
              : '10px'
            : '12px',
        boxSizing: 'border-box',
        backgroundColor: isVideoLecture
          ? isFullscreen || isRotatedLandscape || viewportDims.w < 640
            ? '#0f0f0f'
            : 'rgba(0, 0, 0, 0.88)'
          : isOldUi
          ? 'rgba(11, 15, 23, 0.88)'
          : 'rgba(13, 16, 23, 0.88)',
        overflow: 'hidden'
      }}
    >
      <div
        ref={modalBoxRef}
        className="study-modal-box"
        data-modal-box="true"
        data-modal-card="true"
        data-old-ui={isOldUi ? 'true' : 'false'}
        data-mode={isVideoLecture ? 'video' : 'pdf'}
        data-yt={youtubeEmbedUrl ? 'true' : 'false'}
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        data-rotated-landscape={isRotatedLandscape ? 'true' : 'false'}
        style={rotatedBoxStyle}
      >
        {isOnlineMcqPurePage ? (
          /* CLEAN ONLINE MCQ VIEWER — Target webpage only + minimal floating Fullscreen & Close buttons */
          <div className="relative flex-1 min-h-0 w-full h-full flex flex-col bg-white dark:bg-[#0B0F19]">
            <div className="absolute top-3 right-3 z-40 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleToggleFullscreen();
                }}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="no-liquid w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/20 flex items-center justify-center cursor-pointer transition shadow-md"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                title="Close"
                className="no-liquid w-9 h-9 rounded-full bg-black/55 hover:bg-rose-600 text-white border border-white/20 flex items-center justify-center cursor-pointer transition shadow-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              key={`online-mcq-${onlineMcqTargetUrl}`}
              src={onlineMcqTargetUrl}
              title={material.title}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-presentation"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full flex-1 min-h-0 border-none block bg-white"
            />
          </div>
        ) : isProtonDriveMaterial ? (
          /* PROTON DRIVE DIRECT AUTO-DOWNLOAD — Decrypts via backend API and downloads directly to device (no external links!) */
          <ProtonDriveDirectPanel
            material={material}
            protonUrl={openDirectLinkUrl}
            onClose={handleClose}
            onShowToast={showToast}
          />
        ) : isPlatformEmbed && media.viewerUrl ? (
          /* UNIVERSAL PLATFORM EMBED STAGE (Vimeo, Dailymotion, Loom, Streamable, Wistia, Twitch, Bunny, Mega, Box, Canva, Figma, Google Forms, Microsoft Forms, Wordwall, Typeform, Jotform, Archive.org, Spotify, etc.) */
          <div className="flex-1 min-h-0 w-full h-full flex flex-col bg-white dark:bg-[#0B0F19]">
            <div className="h-12 px-3.5 sm:px-4 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0B0F1A]/95 border-b border-black/[0.08] dark:border-white/10 shrink-0 z-30">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h2 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-white truncate">
                  {material.title}
                </h2>
                {media.providerLabel &&
                  !/^(web link|shortened link|online mcq link|mcq link|external link)$/i.test(media.providerLabel) && (
                    <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-teal-500/15 border border-teal-500/30 text-[10px] font-bold text-teal-700 dark:text-teal-300 shrink-0">
                      {media.providerLabel}
                    </span>
                  )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {openDirectLinkUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        void navigator.clipboard.writeText(openDirectLinkUrl).then(() => {
                          setCopiedExternalLink(true);
                          window.setTimeout(() => setCopiedExternalLink(false), 1800);
                        }).catch(() => {});
                      }
                    }}
                    title="Copy link"
                    className="no-liquid h-8 px-2.5 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-teal-500 text-[#14171F] dark:text-slate-200 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    {copiedExternalLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="hidden md:inline">{copiedExternalLink ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
                {openDirectLinkUrl && (
                  <a
                    href={openDirectLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in new tab"
                    className="no-liquid h-8 px-2.5 rounded-full bg-teal-500/15 hover:bg-teal-500 text-teal-700 dark:text-teal-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Open in Tab</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleToggleFullscreen();
                  }}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  className="no-liquid w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-sky-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="no-liquid w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="relative flex-1 min-h-0 w-full bg-white dark:bg-[#0B0F19]">
              <iframe
                key={`platform-embed-${media.viewerUrl}`}
                src={media.viewerUrl}
                title={material.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-none block bg-white dark:bg-black"
              />
            </div>
          </div>
        ) : isAudioMaterial ? (
          /* UNIVERSAL AUDIO LECTURE PLAYER (.mp3, .wav, .m4a, .aac, .ogg, .flac, .opus) */
          <div className="flex-1 w-full bg-[#F4F7FC] dark:bg-[#0D111B] flex flex-col">
            <div className="h-14 px-4 sm:px-5 flex items-center justify-between border-b border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#0B0F1A]/95 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <h2 className="text-sm font-bold text-[#14171F] dark:text-white truncate">
                  {material.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="no-liquid w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Volume2 className="w-8 h-8" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="text-base font-bold text-[#14171F] dark:text-white">
                  {material.title}
                </h3>
                <p className="text-xs text-[#5A6275] dark:text-slate-400">
                  Audio Lecture Stream
                </p>
              </div>
              <div className="w-full max-w-md rounded-2xl bg-white dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 p-4 shadow-sm">
                <audio
                  ref={audioRef}
                  key={`audio-${material.id}-${useAudioProxyFallback ? 'proxy' : 'direct'}`}
                  controls
                  autoPlay
                  preload="metadata"
                  src={
                    useAudioProxyFallback && isSafeHttpUrl(media.directStreamUrl || effectiveMaterialUrl)
                      ? `/api/media/proxy?url=${encodeURIComponent(media.directStreamUrl || effectiveMaterialUrl)}`
                      : media.directStreamUrl || effectiveMaterialUrl
                  }
                  onError={() => {
                    if (
                      !useAudioProxyFallback &&
                      isSameOriginDriveBackendLikelyAvailable() &&
                      isSafeHttpUrl(media.directStreamUrl || effectiveMaterialUrl)
                    ) {
                      setUseAudioProxyFallback(true);
                    }
                  }}
                  className="w-full"
                />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {openDirectLinkUrl && (
                  <a
                    href={openDirectLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs cursor-pointer transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Audio Link</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        ) : media.isFolder || isExternalLinkMaterial ? (
          <div className="flex-1 min-h-0 w-full h-full bg-[#F4F7FC] dark:bg-[#0D111B] flex flex-col">
            <div className="h-12 px-3.5 sm:px-4 flex items-center justify-between gap-2 border-b border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#0B0F1A]/95 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {media.isFolder ? (
                  <FolderOpen className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                ) : (
                  <Link2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                )}
                <h2 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-white truncate">
                  {inspectedUrlMeta?.title || material.title}
                </h2>
                {media.providerLabel &&
                  !/^(web link|shortened link|online mcq link|mcq link|external link)$/i.test(media.providerLabel) && (
                    <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-teal-500/15 border border-teal-500/30 text-[10px] font-bold text-teal-700 dark:text-teal-300 shrink-0">
                      {media.providerLabel}
                    </span>
                  )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {openDirectLinkUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        void navigator.clipboard.writeText(openDirectLinkUrl).then(() => {
                          setCopiedExternalLink(true);
                          window.setTimeout(() => setCopiedExternalLink(false), 1800);
                        }).catch(() => {});
                      }
                    }}
                    title="Copy link"
                    className="no-liquid h-8 px-2.5 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-teal-500 text-[#14171F] dark:text-slate-200 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    {copiedExternalLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="hidden md:inline">{copiedExternalLink ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
                {!media.isFolder && openDirectLinkUrl && inspectedUrlMeta?.canEmbed !== false && (
                  <button
                    type="button"
                    onClick={() => setExternalViewMode((m) => (m === 'embed' ? 'card' : 'embed'))}
                    className="no-liquid h-8 px-2.5 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-sky-500 text-[#14171F] dark:text-slate-200 hover:text-white text-[11px] font-semibold cursor-pointer transition"
                  >
                    {externalViewMode === 'embed' ? 'Link Card' : 'In-App View'}
                  </button>
                )}
                {openDirectLinkUrl && (
                  <a
                    href={openDirectLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="no-liquid h-8 px-2.5 rounded-full bg-teal-500/15 hover:bg-teal-500 text-teal-700 dark:text-teal-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Open in Tab</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleToggleFullscreen();
                  }}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  className="no-liquid w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-sky-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="no-liquid w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isInspectingUrl ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 gap-3 text-center">
                <div className="w-8 h-8 rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
                <p className="text-xs font-medium text-[#5A6275] dark:text-slate-300">
                  Resolving link...
                </p>
              </div>
            ) : !media.isFolder &&
              openDirectLinkUrl &&
              externalViewMode === 'embed' &&
              inspectedUrlMeta?.canEmbed !== false ? (
              <div className="relative flex-1 min-h-0 w-full flex flex-col bg-white dark:bg-[#0D111B]">
                <div className="px-3.5 py-1.5 bg-teal-500/10 border-b border-teal-500/20 flex items-center justify-between gap-2 text-[11px] text-teal-800 dark:text-teal-200 shrink-0">
                  <span className="truncate">
                    If this quiz or page appears blank inside the viewer, tap Open in Tab to launch it directly.
                  </span>
                  <a
                    href={openDirectLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold underline underline-offset-2 shrink-0 inline-flex items-center gap-1 hover:text-teal-600 dark:hover:text-white"
                  >
                    <span>Open in Tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <iframe
                  key={`web-embed-${openDirectLinkUrl}`}
                  src={openDirectLinkUrl}
                  title={inspectedUrlMeta?.title || material.title}
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-presentation"
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="w-full flex-1 min-h-0 border-none block bg-white"
                />
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
                {inspectedUrlMeta?.thumbnailUrl ? (
                  <img
                    src={inspectedUrlMeta.thumbnailUrl}
                    alt={material.title}
                    referrerPolicy="no-referrer"
                    className="w-44 h-28 object-cover rounded-xl border border-black/[0.08] dark:border-white/10 shadow-md"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-500/30 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                    {media.isFolder ? (
                      <FolderOpen className="w-6 h-6" />
                    ) : (
                      <ExternalLink className="w-6 h-6" />
                    )}
                  </div>
                )}
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-base font-bold text-[#14171F] dark:text-white">
                    {inspectedUrlMeta?.title || material.title}
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-slate-300 leading-relaxed">
                    {media.isFolder
                      ? 'This item links to an external folder. Open it to browse all files.'
                      : inspectedUrlMeta?.canEmbed === false
                        ? 'This website blocks embedded playback inside other apps. Tap Open Link to watch or view it directly in your browser.'
                        : 'Tap below to launch this Online MCQ or external portal directly in your browser.'}
                  </p>
                  {openDirectLinkUrl && (
                    <p className="text-[11px] font-mono text-[#5A6275] dark:text-slate-400 truncate max-w-xs sm:max-w-sm mx-auto pt-0.5">
                      {openDirectLinkUrl}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {openDirectLinkUrl ? (
                    <a
                      href={openDirectLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-teal-500 hover:bg-teal-400 text-white font-bold text-xs cursor-pointer transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{media.isFolder ? 'Open Folder' : 'Open Link'}</span>
                    </a>
                  ) : (
                    <span className="text-xs text-rose-500 dark:text-rose-400 font-semibold">
                      Invalid or missing URL.
                    </span>
                  )}
                  {openDirectLinkUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard?.writeText) {
                          navigator.clipboard
                            .writeText(openDirectLinkUrl)
                            .then(() => showToast('Link copied to clipboard', 'success'))
                            .catch(() => showToast('Could not copy link', 'error'));
                        }
                      }}
                      className="no-liquid inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-black/[0.1] dark:hover:bg-white/15 text-[#14171F] dark:text-slate-200 font-semibold text-xs cursor-pointer transition"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : isVideoLecture ? (
          /* SLEEK CINEMA VIDEO STAGE + REAL YOUTUBE-STYLE ENGAGEMENT */
          <div
            data-split-comments={
              (isFullscreen || isRotatedLandscape) && commentsDrawerOpen ? 'true' : 'false'
            }
            className={`relative flex-1 min-h-0 w-full h-full flex bg-[#0f0f0f] text-white ${
              isFullscreen || isRotatedLandscape
                ? commentsDrawerOpen
                  ? 'flex-row overflow-hidden bg-black'
                  : 'flex-col overflow-hidden bg-black'
                : 'flex-col overflow-y-auto overscroll-contain'
            }`}
          >
            {youtubeEmbedUrl && !isFullscreen && !isRotatedLandscape && (
              <div
                data-hud-control="true"
                onPointerDown={(e) => e.stopPropagation()}
                className="shrink-0 h-11 px-3.5 sm:px-4 bg-[#0B0F19] border-b border-white/10 flex items-center justify-between gap-3 z-40"
              >
                <h2 className="text-xs sm:text-sm font-semibold tracking-tight text-white/95 truncate min-w-0">
                  {material.title}
                </h2>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="no-liquid w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white/90 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            <div
              ref={videoWrapperRef}
              data-video-wrapper="true"
              onPointerDown={directVideoSrc ? handleStagePointerDown : undefined}
              onPointerMove={directVideoSrc ? handleStagePointerMove : undefined}
              onPointerUp={directVideoSrc ? handleStagePointerUp : undefined}
              onPointerCancel={directVideoSrc ? handleStagePointerCancel : undefined}
              className="study-video-wrapper relative w-full shrink-0 bg-black overflow-hidden select-none flex items-center justify-center"
              style={
                isFullscreen || isRotatedLandscape
                  ? {
                      width: commentsDrawerOpen ? 'auto' : '100%',
                      minWidth: 0,
                      height: '100%',
                      flex: '1 1 0%',
                      backgroundColor: '#000000',
                      touchAction: directVideoSrc ? 'none' : 'auto'
                    }
                  : {
                      width: '100%',
                      aspectRatio: '16 / 9',
                      maxHeight: 'min(62dvh, 580px)',
                      backgroundColor: '#000000',
                      touchAction: directVideoSrc ? 'none' : 'auto'
                    }
              }
            >
              <>
                {/* Clean AMOLED Top Scrim */}
                {!unifiedEmbedUrl && (
                  <div
                    className={`video-player-scrim-top pointer-events-none absolute inset-x-0 top-0 h-16 z-20 transition-opacity duration-150 ${
                      controlsVisible || !directVideoSrc || !isPlaying || videoError ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                )}

                {/* Soft Ambient Mode Glow Halo behind video frame */}
                {ambientModeEnabled && !isFullscreen && !isRotatedLandscape && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-x-6 -bottom-10 top-6 z-0 opacity-55 transition-opacity duration-500"
                    style={{
                      background:
                        'radial-gradient(65% 85% at 25% 60%, rgba(56, 189, 248, 0.28) 0%, transparent 65%), radial-gradient(65% 85% at 75% 60%, rgba(16, 185, 129, 0.24) 0%, transparent 65%), radial-gradient(80% 60% at 50% 95%, rgba(244, 114, 182, 0.16) 0%, transparent 72%)',
                      filter: 'blur(34px)'
                    }}
                  />
                )}

                {/* Unified Top Bar (clean title + close, zero engine/HLS pills) */}
                <div
                  data-hud-control="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute top-2.5 sm:top-3 inset-x-3 sm:inset-x-4 z-40 flex items-center justify-between gap-2.5 transition-opacity duration-150 ${
                    unifiedEmbedUrl || controlsVisible || !directVideoSrc || !isPlaying || videoError
                      ? 'opacity-100 pointer-events-auto'
                      : 'opacity-0 pointer-events-none'
                  }`}
                >
                  {unifiedEmbedUrl ? (
                    <div className="min-w-0" />
                  ) : (
                    <h2 className="text-sm sm:text-base font-medium text-white truncate min-w-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                      {material.title}
                    </h2>
                  )}

                  <div className="flex items-center gap-1.5 shrink-0">
                    {extractedDriveFileId && (
                      <button
                        type="button"
                        onClick={handleStreamInVlc}
                        aria-label="Stream in VLC"
                        title="Stream in VLC"
                        className="no-liquid inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 text-white/90 hover:text-white text-xs font-medium cursor-pointer transition-colors"
                        style={{
                          backdropFilter: 'blur(16px)',
                          WebkitBackdropFilter: 'blur(16px)'
                        }}
                      >
                        <Tv className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden sm:inline">VLC</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClose}
                      aria-label="Close"
                      title="Close"
                      className="no-liquid w-8 h-8 rounded-full bg-black/55 hover:bg-rose-500/80 border border-white/15 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                      style={{
                        backdropFilter: 'blur(16px)',
                        WebkitBackdropFilter: 'blur(16px)'
                      }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>

              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-black gap-2.5">
                  <div className="w-10 h-10 rounded-full border-[2.5px] border-white/25 border-t-white animate-spin" />
                  {cloudLoadProgressPct > 0 && (
                    <span className="text-xs font-mono font-semibold text-white/80 tabular-nums">
                      {cloudLoadProgressPct}%
                    </span>
                  )}
                </div>
              ) : cloudLoadError ? (
                <div className="flex flex-col items-center justify-center h-full w-full bg-black px-4 text-center">
                  <div className="bg-[#111520] border border-white/15 rounded-2xl px-6 py-5 flex flex-col items-center gap-3.5 max-w-xs">
                    <AlertCircle className="w-7 h-7 text-rose-400" />
                    <p className="text-xs font-medium text-white/85 leading-relaxed">
                      {cloudLoadError}
                    </p>
                    <button
                      type="button"
                      data-hud-control="true"
                      onClick={() => {
                        setCloudLoadError('');
                        setCloudLoadProgressPct(0);
                        setCloudRetryNonce((n) => n + 1);
                      }}
                      className="no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                </div>
              ) : (isInspectingUrl ||
                  isResolvingBackend ||
                  !backendResolveSettled ||
                  !workerProbeDone ||
                  isBuffering) &&
                !directVideoSrc &&
                !driveIframeFallback &&
                !externalIframeFallback ? (
                <div className="pointer-events-none w-full h-full flex items-center justify-center bg-black">
                  <div className="w-10 h-10 rounded-full border-[2.5px] border-white/25 border-t-white animate-spin" />
                </div>
              ) : driveDirectLoading && !directVideoSrc && !driveIframeFallback && !externalIframeFallback ? (
                <div className="pointer-events-none w-full h-full flex items-center justify-center bg-black">
                  <div className="w-10 h-10 rounded-full border-[2.5px] border-white/25 border-t-white animate-spin" />
                </div>
              ) : driveIframeFallback && extractedDriveFileId ? (
                <div className="relative w-full h-full bg-black overflow-hidden">
                  <iframe
                    key={`gdrive-preview-${extractedDriveFileId}-${streamReloadNonce}`}
                    src={`https://drive.google.com/file/d/${encodeURIComponent(
                      extractedDriveFileId
                    )}/preview${
                      media.resourceKey ? `?resourcekey=${encodeURIComponent(media.resourceKey)}` : ''
                    }`}
                    title={material.title}
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                    className="w-full h-full border-none block bg-black"
                  />
                  <div
                    data-hud-control="true"
                    className="absolute bottom-3 left-3 z-30 flex items-center gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setDriveIframeFallback(false);
                        setDirectDriveHtml5Failed(false);
                        setVideoError(false);
                        setDriveDirectError(false);
                        stallRecoveryCountRef.current = 0;
                        setIsBuffering(true);
                        setStreamReloadNonce((n) => n + 1);
                      }}
                      aria-label="Retry direct stream"
                      title="Retry direct stream"
                      className="no-liquid w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-white/90 hover:text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleStreamInVlc}
                      aria-label="Open in VLC"
                      title="Open in VLC"
                      className="no-liquid w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-amber-300 hover:text-amber-200 flex items-center justify-center cursor-pointer transition"
                    >
                      <Tv className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (driveDirectError || videoError) && !directVideoSrc ? (
                <div className="flex flex-col items-center justify-center w-full h-full bg-black p-4">
                  <div
                    className="bg-[#0a0d14]/88 border border-white/15 rounded-2xl px-6 py-5 flex flex-col items-center gap-4 max-w-sm text-center shadow-[0_18px_40px_rgba(0,0,0,0.8)]"
                    style={{
                      backdropFilter: 'blur(16px) saturate(140%)',
                      WebkitBackdropFilter: 'blur(16px) saturate(140%)'
                    }}
                  >
                    <AlertCircle className="w-7 h-7 text-amber-400" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">Playback interrupted</p>
                      <p className="text-xs text-white/70 leading-relaxed">
                        Try again, route through the CORS proxy, or switch to Iframe mode.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        data-hud-control="true"
                        onClick={() => {
                          setVideoError(false);
                          setDriveDirectError(false);
                          setDriveAuthNeeded(false);
                          setWorkerStreamFailed(false);
                          setDirectDriveHtml5Failed(false);
                          setDriveIframeFallback(false);
                          stallRecoveryCountRef.current = 0;
                          setIsBuffering(true);
                          setStreamReloadNonce((n) => n + 1);
                        }}
                        aria-label="Retry"
                        className="no-liquid h-9 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                      {!isCloudUrl && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={() => handleSelectEngineMode('proxy')}
                          className="no-liquid h-9 px-3.5 rounded-full bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Try Proxy</span>
                        </button>
                      )}
                      {!isCloudUrl && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={() => handleSelectEngineMode('iframe')}
                          className="no-liquid h-9 px-3.5 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-violet-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Try Iframe</span>
                        </button>
                      )}
                      {isDriveVideo && !driveAccessToken && (
                        <button
                          type="button"
                          data-hud-control="true"
                          disabled={isDriveSigningIn}
                          onClick={() => {
                            void connectGoogleDriveAccount().then((ok) => {
                              if (ok) {
                                setVideoError(false);
                                setDriveAuthNeeded(false);
                                setDirectDriveHtml5Failed(false);
                                setDriveIframeFallback(false);
                                setIsBuffering(true);
                                setStreamReloadNonce((n) => n + 1);
                              }
                            });
                          }}
                          aria-label="Connect Google Drive"
                          title="Connect Google Drive"
                          className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-emerald-300 hover:text-emerald-200 flex items-center justify-center cursor-pointer disabled:opacity-50 transition"
                        >
                          <KeyRound className={`w-4 h-4 ${isDriveSigningIn ? 'animate-pulse' : ''}`} />
                        </button>
                      )}
                      {extractedDriveFileId && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={handleStreamInVlc}
                          aria-label="VLC"
                          title="Open in VLC"
                          className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-amber-300 hover:text-amber-200 flex items-center justify-center cursor-pointer transition"
                        >
                          <Tv className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : directVideoSrc ? (
                <>
                  {/* GPU-Accelerated HTML5 <video> Pipeline (Native MP4/WebM/MKV + hls.js + dash.js + mpegts.js MSE) */}
                  <video
                    key={
                      useMpegTsMseMode
                        ? `${material.id}-mse-${streamReloadNonce}-${videoQuality}-${qualitySwitchGen}`
                        : useDashMode
                        ? `${material.id}-dash-${streamReloadNonce}-${engineMode}-${useExternalMediaProxy ? 'proxy' : 'direct'}`
                        : useHlsMode
                        ? `${material.id}-hls-${streamReloadNonce}-${engineMode}-${useHlsProxyFallback ? 'proxy' : 'direct'}`
                        : `${material.id}-${directVideoSrc}`
                    }
                    ref={videoRef}
                    src={useMpegTsMseMode || useHlsMode || useDashMode ? undefined : directVideoSrc}
                    crossOrigin={
                      hasActiveWorkerUrl &&
                      streamWorkerBaseUrl &&
                      directVideoSrc.startsWith(streamWorkerBaseUrl)
                        ? 'anonymous'
                        : undefined
                    }
                    playsInline
                    preload={useMpegTsMseMode ? 'metadata' : 'auto'}
                    disablePictureInPicture={false}
                    onLoadStart={() => {
                      isResettingVideoRef.current = false;
                      setVideoError(false);
                      setIsBuffering(true);
                      setBufferPhase('metadata');
                      setBufferedPct(0);
                      if (videoQuality !== 'auto') {
                        armStallWatchdog();
                      }
                    }}
                    onDurationChange={(e) => {
                      const vid = e.currentTarget;
                      const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                      // Never overwrite full lecture duration with a partial transcoded fMP4 fragment duration when anchored
                      if (dur > 0) {
                        const isPartialQualitySegment =
                          videoQuality !== 'auto' &&
                          (tsSeekOffsetRef.current > 0 || lastKnownDurationRef.current > 0);
                        if (!isPartialQualitySegment) {
                          if (!isMpegTsDetected || tsTotalDurationSec <= 0) {
                            setDuration(dur);
                          }
                          if (isMpegTsDetected && tsTotalDurationSec <= 0 && tsSeekOffsetRef.current <= 0) {
                            setTsTotalDurationSec(dur);
                          }
                          if (lastKnownDurationRef.current <= 0) {
                            lastKnownDurationRef.current = dur;
                          }
                        } else if (tsSeekOffsetRef.current + dur > lastKnownDurationRef.current + 2) {
                          const mergedDur = tsSeekOffsetRef.current + dur;
                          lastKnownDurationRef.current = mergedDur;
                          setDuration(mergedDur);
                        }
                      }
                    }}
                    onProgress={(e) => {
                      const vid = e.currentTarget;
                      updateBufferedFromElement(vid);
                      if (vid.readyState >= 1 && vid.readyState < 3 && isBuffering) {
                        setBufferPhase((prev) => (prev === 'stalled' ? 'stalled' : 'initializing'));
                      }
                    }}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      ensurePlayerDimensionsAndStandardFit();
                      vid.playbackRate = playbackRate;
                      vid.volume = volume;
                      vid.muted = isMuted;
                      const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                      if (dur > 0) {
                        const isPartialQualitySegment =
                          videoQuality !== 'auto' &&
                          (tsSeekOffsetRef.current > 0 || lastKnownDurationRef.current > 0);
                        if (!isPartialQualitySegment) {
                          if (!isMpegTsDetected || tsTotalDurationSec <= 0) {
                            setDuration(dur);
                          }
                          if (isMpegTsDetected && tsTotalDurationSec <= 0 && tsSeekOffsetRef.current <= 0) {
                            setTsTotalDurationSec(dur);
                          }
                          if (lastKnownDurationRef.current <= 0) {
                            lastKnownDurationRef.current = dur;
                          }
                        }
                      }
                      if (
                        !isAnchoredStream &&
                        resumeTimeRef.current > 0.5 &&
                        (dur === 0 || resumeTimeRef.current < dur - 0.3)
                      ) {
                        const targetResume = resumeTimeRef.current;
                        resumeTimeRef.current = 0;
                        pendingSeekTargetRef.current = targetResume;
                        pendingSeekSetAtRef.current = Date.now();
                        try {
                          vid.currentTime = targetResume;
                        } catch {}
                      }
                      updateBufferedFromElement(vid);
                      setVideoError(false);

                      // Wait for onSeeked whenever a seek is active so 0:00 never plays before the seek target
                      const shouldAutoResume =
                        pendingPlayAfterSeekRef.current ||
                        wasPlayingBeforeSwitchRef.current ||
                        !hasAttemptedInitialAutoPlayRef.current;
                      if (!useMpegTsMseMode && vid.seeking) {
                        pendingPlayAfterSeekRef.current = shouldAutoResume;
                        setBufferPhase('buffering');
                        setIsBuffering(true);
                      } else if (!useMpegTsMseMode && shouldAutoResume && vid.paused) {
                        hasAttemptedInitialAutoPlayRef.current = true;
                        wasPlayingBeforeSwitchRef.current = false;
                        pendingPlayAfterSeekRef.current = false;
                        setBufferPhase('initializing');
                        setIsBuffering(true);
                        void vid.play().catch((err: unknown) => {
                          const errName = (err as { name?: string })?.name || '';
                          if (errName === 'NotAllowedError') {
                            vid.muted = true;
                            setIsMuted(true);
                            vid.play().catch(() => {
                              setIsPlaying(false);
                              setIsBuffering(false);
                              setBufferPhase('paused-ready');
                              setControlsVisible(true);
                            });
                          } else if (errName === 'AbortError') {
                            pendingPlayAfterSeekRef.current = true;
                          } else {
                            setIsPlaying(false);
                            setIsBuffering(false);
                            setBufferPhase('paused-ready');
                            setControlsVisible(true);
                          }
                        });
                      } else if (useMpegTsMseMode && vid.readyState < 3) {
                        setBufferPhase('initializing');
                        setIsBuffering(true);
                      } else {
                        setIsBuffering(false);
                        setBufferPhase(vid.paused ? 'paused-ready' : 'ready');
                      }
                    }}
                    onLoadedData={(e) => {
                      const vid = e.currentTarget;
                      clearStallWatchdog();
                      updateBufferedFromElement(vid);
                      setVideoError(false);

                      // Ensure paused seek on MSE immediately renders the decoded keyframe instead of sitting black at 0.000
                      if (
                        useMpegTsMseMode &&
                        vid.paused &&
                        !pendingPlayAfterSeekRef.current &&
                        !wasPlayingBeforeSwitchRef.current &&
                        (vid.currentTime || 0) === 0 &&
                        vid.buffered.length > 0
                      ) {
                        try {
                          const firstFrameTime = Math.max(vid.buffered.start(0), 0.01);
                          if (firstFrameTime < vid.buffered.end(0)) {
                            vid.currentTime = firstFrameTime;
                          }
                        } catch {}
                      }

                      if (vid.readyState >= 2 && !vid.seeking) {
                        setIsBuffering(false);
                        setBufferPhase(vid.paused ? 'paused-ready' : 'ready');
                        if (seekReconcileRef.current) {
                          seekReconcileRef.current.frameCommitted = true;
                        }
                        if (tsSeekInflightRef.current === 0 && !isScrubbing) {
                          const logicalLoaded = isAnchoredStream
                            ? tsSeekOffsetRef.current + (vid.currentTime || 0)
                            : vid.currentTime || 0;
                          if (logicalLoaded > 0 || !pendingSeekTargetRef.current) {
                            pendingSeekTargetRef.current = null;
                            setCurrentTime(logicalLoaded);
                            updatePlaybackProgress(logicalLoaded, effectiveTotalDuration);
                          }
                        }
                        // Start playback on the very first decoded frame instead of waiting for extra canplay buffer fill
                        const shouldAutoStartNow =
                          pendingPlayAfterSeekRef.current ||
                          wasPlayingBeforeSwitchRef.current ||
                          !hasAttemptedInitialAutoPlayRef.current;
                        if (!useMpegTsMseMode && shouldAutoStartNow && vid.paused) {
                          hasAttemptedInitialAutoPlayRef.current = true;
                          pendingPlayAfterSeekRef.current = false;
                          wasPlayingBeforeSwitchRef.current = false;
                          void vid.play().catch((err: unknown) => {
                            const errName = (err as { name?: string })?.name || '';
                            if (errName === 'NotAllowedError') {
                              vid.muted = true;
                              setIsMuted(true);
                              vid.play().catch(() => {
                                setIsPlaying(false);
                                setIsBuffering(false);
                                setBufferPhase('paused-ready');
                                setControlsVisible(true);
                              });
                            } else if (errName === 'AbortError') {
                              pendingPlayAfterSeekRef.current = true;
                            } else {
                              setIsPlaying(false);
                              setIsBuffering(false);
                              setBufferPhase('paused-ready');
                              setControlsVisible(true);
                            }
                          });
                        }
                      }
                    }}
                    onCanPlay={(e) => {
                      const vid = e.currentTarget;
                      clearStallWatchdog();
                      updateBufferedFromElement(vid);
                      setVideoError(false);
                      if (vid.seeking) {
                        return;
                      }
                      setIsBuffering(false);
                      setBufferPhase(vid.paused ? 'paused-ready' : 'ready');
                      if (seekReconcileRef.current) {
                        seekReconcileRef.current.frameCommitted = true;
                      }
                      const shouldAutoResume =
                        pendingPlayAfterSeekRef.current ||
                        wasPlayingBeforeSwitchRef.current ||
                        !hasAttemptedInitialAutoPlayRef.current;
                      if (!useMpegTsMseMode && shouldAutoResume && vid.paused) {
                        hasAttemptedInitialAutoPlayRef.current = true;
                        pendingPlayAfterSeekRef.current = false;
                        wasPlayingBeforeSwitchRef.current = false;
                        void vid.play().catch((err: unknown) => {
                          const errName = (err as { name?: string })?.name || '';
                          if (errName === 'NotAllowedError') {
                            vid.muted = true;
                            setIsMuted(true);
                            vid.play().catch(() => {
                              setIsPlaying(false);
                              setIsBuffering(false);
                              setBufferPhase('paused-ready');
                              setControlsVisible(true);
                            });
                          } else if (errName === 'AbortError') {
                            pendingPlayAfterSeekRef.current = true;
                          } else {
                            setIsPlaying(false);
                            setIsBuffering(false);
                            setBufferPhase('paused-ready');
                            setControlsVisible(true);
                          }
                        });
                      } else if (!pendingPlayAfterSeekRef.current) {
                        wasPlayingBeforeSwitchRef.current = false;
                      }
                    }}
                    onCanPlayThrough={(e) => {
                      clearStallWatchdog();
                      updateBufferedFromElement(e.currentTarget);
                      setVideoError(false);
                      if (!e.currentTarget.seeking) {
                        setIsBuffering(false);
                        setBufferPhase(e.currentTarget.paused ? 'paused-ready' : 'ready');
                      }
                    }}
                    onSeeked={(e) => {
                      const vid = e.currentTarget;
                      clearStallWatchdog();
                      updateBufferedFromElement(vid);
                      const logicalSeeked = isAnchoredStream
                        ? tsSeekOffsetRef.current + (vid.currentTime || 0)
                        : vid.currentTime || 0;
                      if (seekReconcileRef.current) {
                        seekReconcileRef.current.frameCommitted = true;
                      }
                      if (tsSeekInflightRef.current === 0) {
                        pendingSeekTargetRef.current = null;
                        lastPlaybackTimeRef.current = vid.currentTime || 0;
                        updatePlaybackProgress(logicalSeeked, effectiveTotalDuration);
                        if (!isScrubbingRef.current) {
                          setCurrentTime(logicalSeeked);
                        }
                      }
                      const resumeAfterSeek =
                        pendingPlayAfterSeekRef.current || wasPlayingBeforeSwitchRef.current;
                      pendingPlayAfterSeekRef.current = false;
                      wasPlayingBeforeSwitchRef.current = false;
                      if (resumeAfterSeek && vid.paused) {
                        hasAttemptedInitialAutoPlayRef.current = true;
                        void vid.play().catch((err: unknown) => {
                          const errName = (err as { name?: string })?.name || '';
                          if (errName === 'AbortError') {
                            pendingPlayAfterSeekRef.current = true;
                          } else {
                            setIsPlaying(false);
                            setIsBuffering(false);
                            setBufferPhase('paused-ready');
                          }
                        });
                      } else if (vid.readyState >= 2) {
                        setIsBuffering(false);
                        setBufferPhase(vid.paused ? 'paused-ready' : 'ready');
                      }
                    }}
                    onWaiting={() => {
                      if (isScrubbingRef.current) return;
                      if (videoRef.current && videoRef.current.readyState < 3) {
                        setBufferPhase(videoRef.current.readyState <= 1 ? 'initializing' : 'buffering');
                        setIsBuffering(true);
                        if (!videoRef.current.paused) {
                          armStallWatchdog();
                        }
                      }
                    }}
                    onStalled={() => {
                      if (isScrubbingRef.current) return;
                      if (videoRef.current && videoRef.current.readyState < 3) {
                        setBufferPhase('stalled');
                        setIsBuffering(true);
                        if (!videoRef.current.paused) {
                          armStallWatchdog();
                        }
                      }
                    }}
                    onPlay={() => {
                      if (videoRef.current && videoRef.current.readyState < 3) {
                        setIsBuffering(true);
                        armStallWatchdog();
                      }
                    }}
                    onPlaying={() => {
                      clearStallWatchdog();
                      stallRecoveryCountRef.current = 0;
                      watchdogPatienceCountRef.current = 0;
                      qualityRetryCountRef.current = 0;
                      pendingPlayAfterSeekRef.current = false;
                      wasPlayingBeforeSwitchRef.current = false;
                      if (tsSeekInflightRef.current === 0 && !videoRef.current?.seeking) {
                        pendingSeekTargetRef.current = null;
                        if (seekReconcileRef.current) {
                          seekReconcileRef.current.frameCommitted = true;
                        }
                      }
                      setIsPlaying(true);
                      setVideoError(false);
                      setIsBuffering(false);
                      setBufferPhase('ready');
                      scheduleHideControls();
                    }}
                    onPause={(e) => {
                      const vid = e.currentTarget;
                      clearStallWatchdog();
                      const seekPending =
                        isScrubbing ||
                        tsSeekInflightRef.current !== 0 ||
                        vid.seeking ||
                        pendingPlayAfterSeekRef.current ||
                        pendingSeekTargetRef.current !== null;
                      const hasMountedStream = Boolean(vid.getAttribute('src') || mpegtsPlayerRef.current);
                      if (hasMountedStream && !seekPending) {
                        const logicalPaused = isAnchoredStream
                          ? tsSeekOffsetRef.current + (vid.currentTime || 0)
                          : vid.currentTime || 0;
                        updatePlaybackProgress(logicalPaused, effectiveTotalDuration);
                        savePlaybackTime();
                        recordCourseVideoProgress({
                          material,
                          currentTimeSec: logicalPaused,
                          durationSec: effectiveTotalDuration
                        });
                      }
                      setIsPlaying(false);
                      if (!seekPending) {
                        setIsBuffering(false);
                        setBufferPhase(vid.readyState >= 1 ? 'paused-ready' : 'idle');
                      }
                      setControlsVisible(true);
                    }}
                    onEnded={() => {
                      clearStallWatchdog();
                      pendingSeekTargetRef.current = null;
                      pendingPlayAfterSeekRef.current = false;
                      wasPlayingBeforeSwitchRef.current = false;
                      seekReconcileRef.current = null;
                      clearSavedPlaybackTime();
                      recordCourseVideoProgress({
                        material,
                        currentTimeSec: effectiveTotalDuration,
                        durationSec: effectiveTotalDuration,
                        completed: true
                      });
                      schedulePredictiveVideoPreload(
                        {
                          allMaterials: studyMaterials,
                          currentMaterial: material,
                          currentTimeSec: effectiveTotalDuration,
                          currentDurationSec: effectiveTotalDuration,
                          maxCandidates: 2
                        },
                        50
                      );
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setBufferPhase('paused-ready');
                      setControlsVisible(true);
                      if (nextLecture && onSelectMaterial) {
                        startUpNextCountdown();
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      const rawCur = vid.currentTime || 0;
                      const logicalCur = isAnchoredStream ? tsSeekOffsetRef.current + rawCur : rawCur;
                      if (
                        effectiveTotalDuration <= 0 &&
                        Number.isFinite(vid.duration) &&
                        vid.duration > 0
                      ) {
                        setDuration(vid.duration);
                        lastKnownDurationRef.current = vid.duration;
                        if (isMpegTsDetected && tsSeekOffsetRef.current <= 0) {
                          setTsTotalDurationSec(vid.duration);
                        }
                      }
                      clearStallWatchdog();
                      stallRecoveryCountRef.current = 0;
                      const nowMs = Date.now();
                      const elapsedSinceSeek = nowMs - pendingSeekSetAtRef.current;
                      const isNativeInitialResetLag =
                        !isAnchoredStream &&
                        pendingSeekTargetRef.current !== null &&
                        pendingSeekTargetRef.current > 2 &&
                        rawCur < 0.25 &&
                        elapsedSinceSeek < 1200;
                      const seekGraceActive =
                        tsSeekInflightRef.current !== 0 ||
                        vid.seeking ||
                        (pendingPlayAfterSeekRef.current && elapsedSinceSeek < 2500) ||
                        isNativeInitialResetLag;
                      if (vid.readyState >= 2 && !seekGraceActive) {
                        setIsBuffering((prev) => (prev ? false : prev));
                        const nextPhase: MediaBufferPhase = vid.paused ? 'paused-ready' : 'ready';
                        setBufferPhase((prev) => (prev === nextPhase ? prev : nextPhase));
                      }
                      if (!seekGraceActive) {
                        pendingSeekTargetRef.current = null;
                        if (elapsedSinceSeek >= 2500 && !vid.paused) {
                          pendingPlayAfterSeekRef.current = false;
                        }
                        if (seekReconcileRef.current) {
                          seekReconcileRef.current.frameCommitted = true;
                        }
                        lastPlaybackTimeRef.current = rawCur;
                        updatePlaybackProgress(logicalCur, effectiveTotalDuration);
                        syncCourseProgressAndPredictive(logicalCur);
                        if (!isScrubbingRef.current) {
                          // Throttle full modal re-renders during playback: 250ms while HUD is visible, 1000ms while watching cleanly
                          const minIntervalMs = controlsVisibleRef.current ? 250 : 1000;
                          if (nowMs - lastTimeStateUpdateAtRef.current >= minIntervalMs) {
                            lastTimeStateUpdateAtRef.current = nowMs;
                            setCurrentTime(logicalCur);
                          }
                        }
                      }
                      if (controlsVisibleRef.current) {
                        updateBufferedFromElement(vid);
                      }
                    }}
                    onError={(e) => {
                      const vid = e.currentTarget;
                      const rawErrCode = vid.error?.code || 0;
                      // Ignore synthetic errors caused by MEDIA_ERR_ABORTED, active scrubbing, intentional src resets, active anchored seeks, or active MSE management
                      if (
                        rawErrCode === 1 ||
                        isScrubbingRef.current ||
                        isResettingVideoRef.current ||
                        tsSeekInflightRef.current !== 0 ||
                        (useMpegTsMseMode && Boolean(mpegtsPlayerRef.current)) ||
                        (!vid.getAttribute('src') && !vid.src && !mpegtsPlayerRef.current)
                      ) {
                        return;
                      }
                      clearStallWatchdog();
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setControlsVisible(true);
                      if (vid && vid.currentTime > 0.5 && !isAnchoredStream) {
                        resumeTimeRef.current = vid.currentTime;
                      }

                      // If live ffmpeg quality transcode failed during seek or playback:
                      // 1) Retry ONCE at the exact same quality & timestamp (prevents transient seek preemption aborts from dropping quality!)
                      // 2) Only if retry fails, cleanly fall back to Auto WHILE PRESERVING the exact playback timestamp!
                      if (videoQuality !== 'auto') {
                        const computedAnchorSec = tsSeekOffsetRef.current + (vid.currentTime || 0);
                        const preserveSec = Math.max(
                          0,
                          pendingSeekTargetRef.current ??
                            (computedAnchorSec > 0 ? computedAnchorSec : qualitySeekSec)
                        );
                        if (qualityRetryCountRef.current < 1) {
                          qualityRetryCountRef.current += 1;
                          const retryFloor = Math.floor(preserveSec);
                          wasPlayingBeforeSwitchRef.current = true;
                          pendingPlayAfterSeekRef.current = true;
                          hasAttemptedInitialAutoPlayRef.current = false;
                          qualitySeekGraceUntilRef.current = Date.now() + 1400;
                          tsSeekOffsetRef.current = retryFloor;
                          pendingSeekTargetRef.current = retryFloor;
                          pendingSeekSetAtRef.current = Date.now();
                          lastResolvedDirectSrcRef.current = '';
                          setDirectVideoSrc('');
                          setTsSeekOffsetSec(retryFloor);
                          setQualitySeekSec(retryFloor);
                          setQualitySwitchGen((g) => g + 1);
                          setStreamReloadNonce((n) => n + 1);
                          setVideoError(false);
                          setIsBuffering(true);
                          setBufferPhase('buffering');
                          return;
                        }

                        manualQualityOverrideRef.current = true;
                        wasPlayingBeforeSwitchRef.current = true;
                        pendingPlayAfterSeekRef.current = true;
                        if (isMpegTsDetected && extractedDriveFileId && preserveSec > 1.5) {
                          const seekId = `${++tsSeekSeqRef.current}-${Date.now().toString(36)}`;
                          tsSeekOffsetRef.current = preserveSec;
                          setTsSeekOffsetSec(preserveSec);
                          setTsStartByte(0);
                          setTsTargetSeek({ targetSec: preserveSec, seekId });
                        } else {
                          resumeTimeRef.current = preserveSec;
                          tsSeekOffsetRef.current = 0;
                          setTsSeekOffsetSec(0);
                        }
                        setQualitySeekSec(0);
                        setCurrentTime(preserveSec);
                        setVideoQuality('auto');
                        if (codecTranscodeFallbackAttemptedRef.current && isDriveVideo && extractedDriveFileId) {
                          setDirectDriveHtml5Failed(true);
                          setDriveIframeFallback(true);
                          setDirectVideoSrc('');
                          setVideoError(false);
                          setIsBuffering(false);
                        } else {
                          setVideoError(false);
                          setIsBuffering(true);
                        }
                        return;
                      }

                      // Ignore transient error from optimistic same-origin mount while /api/drive/resolve is still settling,
                      // but flag optimisticMountErrorRef so we automatically recover once /api/drive/resolve completes
                      if (
                        isDriveVideo &&
                        (isResolvingBackend || !backendResolveSettled) &&
                        !backendResolved?.streamUrl &&
                        directVideoSrc.startsWith('/api/drive/stream')
                      ) {
                        optimisticMountErrorRef.current = true;
                        setIsBuffering(true);
                        return;
                      }

                      // Static-host direct Drive URL failed (e.g. >100MB virus scan, TS format, or permissions) -> clean Drive /preview iframe fallback
                      if (
                        isDriveVideo &&
                        !hasActiveWorkerUrl &&
                        !backendResolved?.streamUrl &&
                        directVideoSrc.startsWith('https://drive.usercontent.google.com/')
                      ) {
                        setDirectDriveHtml5Failed(true);
                        setDriveIframeFallback(true);
                        setDirectVideoSrc('');
                        setIsBuffering(false);
                        setVideoError(false);
                        return;
                      }

                      const mediaErrorCode = vid.error?.code || 0;
                      const isDecodeOrCodecError = mediaErrorCode === 3 || mediaErrorCode === 4;

                      // Client-side MPEG-TS signature fallback on CORS-readable origins (same-origin /api/*, blob:, verified Worker, or CORS fallback API)
                      const canProbeDirectBytes =
                        directVideoSrc.startsWith('/') ||
                        directVideoSrc.startsWith('blob:') ||
                        Boolean(
                          hasActiveWorkerUrl &&
                            streamWorkerBaseUrl &&
                            directVideoSrc.startsWith(streamWorkerBaseUrl)
                        ) ||
                        Boolean(
                          backendResolved?.streamUrl &&
                            directVideoSrc.startsWith(backendResolved.streamUrl)
                        );
                      if (
                        isDriveVideo &&
                        !isMpegTsDetected &&
                        !tsProbeAttemptedRef.current &&
                        directVideoSrc &&
                        canProbeDirectBytes
                      ) {
                        tsProbeAttemptedRef.current = true;
                        const probedSrc = directVideoSrc;
                        void fetch(probedSrc, { headers: { Range: 'bytes=0-4095' } })
                          .then(async (resp) => {
                            const respCt = (resp.headers.get('content-type') || '').toLowerCase();
                            if (
                              respCt.includes('text/html') ||
                              resp.status === 405 ||
                              resp.status === 404
                            ) {
                              if (probedSrc.startsWith('/api/drive/stream')) {
                                markSameOriginDriveBackendUnavailable();
                              }
                              return { status: resp.status, detectedTs: false, isStaticHtml: true };
                            }
                            if (resp.status === 403) {
                              return { status: 403, detectedTs: false, isStaticHtml: false };
                            }
                            if (resp.status === 429 || resp.status === 422) {
                              return { status: resp.status, detectedTs: false, isStaticHtml: false };
                            }
                            if (!resp.ok) {
                              return { status: resp.status, detectedTs: false, isStaticHtml: false };
                            }
                            const buf = new Uint8Array(await resp.arrayBuffer());
                            const maxOffset = Math.min(2048, buf.length - 377);
                            let detectedTs = false;
                            for (let off = 0; off <= maxOffset; off++) {
                              if (
                                buf[off] === 0x47 &&
                                buf[off + 188] === 0x47 &&
                                buf[off + 376] === 0x47
                              ) {
                                detectedTs = true;
                                break;
                              }
                            }
                            if (detectedTs) {
                              setIsMpegTsDetected(true);
                              setVideoError(false);
                              setIsBuffering(true);
                              return { status: resp.status, detectedTs: true, isStaticHtml: false };
                            }
                            return { status: resp.status, detectedTs: false, isStaticHtml: false };
                          })
                          .then(({ status, detectedTs, isStaticHtml }) => {
                            if (detectedTs) return;
                            if (isStaticHtml && extractedDriveFileId) {
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                              return;
                            }
                            if (status === 403) {
                              setDriveAuthNeeded(true);
                              setIsBuffering(false);
                              setVideoError(true);
                              if (!driveAccessToken) {
                                showToast(
                                  'Private Google Drive file — tap the Key icon to sign in',
                                  'info'
                                );
                              }
                              return;
                            }
                            if ((status === 429 || status === 422) && extractedDriveFileId) {
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                              return;
                            }
                            // Valid 200/206 bytes that browser couldn't decode (e.g. MKV/HEVC/AVI/MOV) -> auto H.264 fMP4 transcode!
                            if (
                              (status === 200 || status === 206) &&
                              isDecodeOrCodecError &&
                              backendResolved?.supportsTranscode === true &&
                              backendResolved?.streamUrl &&
                              !codecTranscodeFallbackAttemptedRef.current
                            ) {
                              codecTranscodeFallbackAttemptedRef.current = true;
                              manualQualityOverrideRef.current = true;
                              wasPlayingBeforeSwitchRef.current = true;
                              setVideoError(false);
                              setIsBuffering(true);
                              setVideoQuality(getNetworkAdaptationState().isSlowNetwork ? '480p' : '720p');
                              return;
                            }
                            if (hasActiveWorkerUrl && backendResolved?.streamUrl) {
                              setWorkerStreamFailed(true);
                            } else if (stallRecoveryCountRef.current < 3) {
                              stallRecoveryCountRef.current += 1;
                              setIsBuffering(true);
                              window.setTimeout(() => {
                                setStreamReloadNonce((n) => n + 1);
                              }, 700);
                            } else if (extractedDriveFileId) {
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                            } else {
                              setIsBuffering(false);
                              setVideoError(true);
                            }
                          })
                          .catch(() => {
                            if (hasActiveWorkerUrl && backendResolved?.streamUrl) {
                              setWorkerStreamFailed(true);
                            } else if (stallRecoveryCountRef.current < 3) {
                              stallRecoveryCountRef.current += 1;
                              setIsBuffering(true);
                              window.setTimeout(() => {
                                setStreamReloadNonce((n) => n + 1);
                              }, 800);
                            } else if (extractedDriveFileId) {
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                            } else {
                              setIsBuffering(false);
                              setVideoError(true);
                            }
                          });
                        return;
                      }

                      // If Worker failed, fall back cleanly to same-origin /api/drive/stream proxy before surfacing error
                      if (isDriveVideo && hasActiveWorkerUrl && backendResolved?.streamUrl) {
                        setWorkerStreamFailed(true);
                        return;
                      }
                      // Diagnose HTTP 403/404/405/429/422 from /api/drive/stream before retrying
                      if (isDriveVideo && backendResolved?.streamUrl && !hasActiveWorkerUrl) {
                        const checkedStreamUrl = backendResolved.streamUrl;
                        void fetch(checkedStreamUrl, { method: 'HEAD' })
                          .then((resp) => {
                            const headCt = (resp.headers.get('content-type') || '').toLowerCase();
                            if (resp.status === 403) {
                              setDriveAuthNeeded(true);
                              setIsBuffering(false);
                              setVideoError(true);
                              if (!driveAccessToken) {
                                showToast(
                                  'Private Google Drive file — tap the Key icon to sign in',
                                  'info'
                                );
                              }
                              return;
                            }
                            if (
                              (resp.status === 404 ||
                                resp.status === 405 ||
                                resp.status === 429 ||
                                resp.status === 422 ||
                                headCt.includes('text/html')) &&
                              extractedDriveFileId
                            ) {
                              if (checkedStreamUrl.startsWith('/api/drive/stream')) {
                                markSameOriginDriveBackendUnavailable();
                              }
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                              return;
                            }
                            if (
                              resp.ok &&
                              isDecodeOrCodecError &&
                              backendResolved?.supportsTranscode === true &&
                              !codecTranscodeFallbackAttemptedRef.current
                            ) {
                              codecTranscodeFallbackAttemptedRef.current = true;
                              manualQualityOverrideRef.current = true;
                              wasPlayingBeforeSwitchRef.current = true;
                              setVideoError(false);
                              setIsBuffering(true);
                              setVideoQuality(getNetworkAdaptationState().isSlowNetwork ? '480p' : '720p');
                              return;
                            }
                            if (stallRecoveryCountRef.current < 3) {
                              stallRecoveryCountRef.current += 1;
                              setIsBuffering(true);
                              window.setTimeout(() => {
                                setStreamReloadNonce((n) => n + 1);
                              }, 700);
                              return;
                            }
                            if (extractedDriveFileId) {
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                              return;
                            }
                            setIsBuffering(false);
                            setVideoError(true);
                          })
                          .catch(() => {
                            if (stallRecoveryCountRef.current < 3) {
                              stallRecoveryCountRef.current += 1;
                              setIsBuffering(true);
                              window.setTimeout(() => {
                                setStreamReloadNonce((n) => n + 1);
                              }, 800);
                            } else if (extractedDriveFileId) {
                              setDirectDriveHtml5Failed(true);
                              setDriveIframeFallback(true);
                              setDirectVideoSrc('');
                              setIsBuffering(false);
                              setVideoError(false);
                            } else {
                              setIsBuffering(false);
                              setVideoError(true);
                            }
                          });
                        return;
                      }
                      // External HTML webpage confirmed -> switch directly to embedded iframe player without wasting proxy retry
                      if (
                        !isDriveVideo &&
                        !isCloudUrl &&
                        engineMode === 'auto' &&
                        inspectedUrlMeta?.detectedKind === 'html' &&
                        !inspectedUrlMeta?.mediaUrl &&
                        /^https?:\/\//i.test(effectiveMaterialUrl) &&
                        !externalIframeFallback
                      ) {
                        setExternalIframeFallback(true);
                        setDirectVideoSrc('');
                        setIsBuffering(false);
                        setVideoError(false);
                        return;
                      }
                      // Direct external video URL blocked by CORS/hotlink -> retry once cleanly via Proxy (Cloudflare Worker / backend)
                      if (
                        !isDriveVideo &&
                        !isCloudUrl &&
                        engineMode === 'auto' &&
                        !useExternalMediaProxy &&
                        (media.type === 'video' || media.type === 'external' || isDashMedia) &&
                        isSafeHttpUrl(media.directStreamUrl || effectiveMaterialUrl) &&
                        (hasConfiguredProxy || isSameOriginDriveBackendLikelyAvailable())
                      ) {
                        setUseExternalMediaProxy(true);
                        setVideoError(false);
                        setIsBuffering(true);
                        return;
                      }
                      // External non-Drive link failed in <video> & proxy -> seamlessly switch to universal sandboxed iframe player
                      if (
                        !isDriveVideo &&
                        !isCloudUrl &&
                        engineMode === 'auto' &&
                        (media.type === 'external' || isDashMedia || isHlsMedia) &&
                        /^https?:\/\//i.test(effectiveMaterialUrl) &&
                        !externalIframeFallback
                      ) {
                        setExternalIframeFallback(true);
                        setDirectVideoSrc('');
                        setIsBuffering(false);
                        setVideoError(false);
                        return;
                      }
                      // Soft range-retry up to 3 times cleanly before falling back
                      if (stallRecoveryCountRef.current < 3) {
                        stallRecoveryCountRef.current += 1;
                        setIsBuffering(true);
                        window.setTimeout(() => {
                          setStreamReloadNonce((n) => n + 1);
                        }, 700);
                        return;
                      }
                      if (isDriveVideo && extractedDriveFileId) {
                        setDirectDriveHtml5Failed(true);
                        setDriveIframeFallback(true);
                        setDirectVideoSrc('');
                        setIsBuffering(false);
                        setVideoError(false);
                        return;
                      }
                      setIsBuffering(false);
                      setVideoError(true);
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      filter: `brightness(${videoBrightness})`,
                      transform: 'translate3d(0,0,0)',
                      willChange: 'transform',
                      contain: 'layout style',
                      backgroundColor: '#000000'
                    }}
                  />

                  {/* CLEAN MINIMAL YOUTUBE-STYLE VIDEO PLAYER HUD */}
                  <>
                    {/* Authentic YouTube Double-Tap Seek Ripple + Triple-Chevron Arrow Wave */}
                    {seekFeedback && (
                      <div
                        key={seekFeedback.key}
                        className={`yt-seek-ripple pointer-events-none absolute inset-y-0 z-25 w-[44%] flex flex-col items-center justify-center overflow-hidden ${
                          seekFeedback.side === 'left' ? 'left-0' : 'right-0'
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className={`absolute inset-y-[-18%] w-[125%] bg-white/[0.16] backdrop-blur-[2px] ${
                            seekFeedback.side === 'left'
                              ? 'right-[8%] rounded-r-[999px]'
                              : 'left-[8%] rounded-l-[999px]'
                          }`}
                        />
                        <div className="relative z-10 flex flex-col items-center gap-1.5 text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
                          <div className="flex items-center -space-x-2.5">
                            {seekFeedback.side === 'left' ? (
                              <>
                                <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.8] yt-chevron-wave-3" />
                                <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.8] yt-chevron-wave-2" />
                                <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.8] yt-chevron-wave-1" />
                              </>
                            ) : (
                              <>
                                <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.8] yt-chevron-wave-1" />
                                <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.8] yt-chevron-wave-2" />
                                <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.8] yt-chevron-wave-3" />
                              </>
                            )}
                          </div>
                          <span className="text-xs sm:text-[13px] font-semibold tabular-nums tracking-tight">
                            {seekFeedback.amount} seconds
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Vertical Swipe Brightness / Volume Indicator */}
                    {verticalOsd && (
                      <div
                        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 bg-[#0f0f0f]/90 rounded-xl px-2.5 py-3 flex flex-col items-center gap-2 ${
                          verticalOsd.kind === 'brightness' ? 'left-3.5 sm:left-6' : 'right-3.5 sm:right-6'
                        }`}
                      >
                        {verticalOsd.kind === 'brightness' ? (
                          <Sun className="w-4 h-4 text-white shrink-0" />
                        ) : verticalOsd.percent === 0 ? (
                          <VolumeX className="w-4 h-4 text-white/75 shrink-0" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-white shrink-0" />
                        )}
                        <div className="relative w-1 h-24 rounded-full bg-white/25 overflow-hidden">
                          <div
                            className="absolute inset-x-0 bottom-0 rounded-full bg-white"
                            style={{
                              height: '100%',
                              transformOrigin: 'bottom center',
                              transform: `scaleY(${Math.max(0.04, verticalOsd.percent / 100)})`
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-white tabular-nums">
                          {verticalOsd.percent}%
                        </span>
                      </div>
                    )}

                    {/* Clean Buffering Spinner */}
                    {isBuffering && !videoError && (
                      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                        <div className="w-11 h-11 rounded-full border-[3px] border-white/25 border-t-white animate-spin" />
                      </div>
                    )}

                    {/* Playback Error Recovery Card */}
                    {videoError && (
                      <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4">
                        <div className="bg-[#212121] rounded-xl px-6 py-5 flex flex-col items-center gap-4 max-w-xs text-center shadow-2xl">
                          <AlertCircle className="w-7 h-7 text-amber-400" />
                          <p className="text-xs font-medium text-white/90 leading-relaxed">
                            Playback interrupted. Retry or switch stream source.
                          </p>
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              data-hud-control="true"
                              onClick={() => {
                                setVideoError(false);
                                setDriveAuthNeeded(false);
                                setDirectDriveHtml5Failed(false);
                                setDriveIframeFallback(false);
                                setIsBuffering(true);
                                tsProbeAttemptedRef.current = false;
                                codecTranscodeFallbackAttemptedRef.current = false;
                                stallRecoveryCountRef.current = 0;
                                setStreamReloadNonce((n) => n + 1);
                                if (!isDriveVideo && videoRef.current) {
                                  try {
                                    videoRef.current.load();
                                  } catch {}
                                }
                              }}
                              aria-label="Retry"
                              title="Retry"
                              className="no-liquid px-3.5 h-9 rounded-full bg-white text-[#0f0f0f] hover:bg-white/90 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Retry</span>
                            </button>
                            {isDriveVideo && extractedDriveFileId && (
                              <button
                                type="button"
                                data-hud-control="true"
                                onClick={() => {
                                  setVideoError(false);
                                  setDriveIframeFallback(true);
                                }}
                                aria-label="Play in Drive Player"
                                title="Play in Drive Player"
                                className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                            )}
                            {isDriveVideo && !driveAccessToken && (
                              <button
                                type="button"
                                data-hud-control="true"
                                disabled={isDriveSigningIn}
                                onClick={() => {
                                  void connectGoogleDriveAccount().then((ok) => {
                                    if (ok) {
                                      setVideoError(false);
                                      setDriveAuthNeeded(false);
                                      setDirectDriveHtml5Failed(false);
                                      setDriveIframeFallback(false);
                                      setIsBuffering(true);
                                      stallRecoveryCountRef.current = 0;
                                      setStreamReloadNonce((n) => n + 1);
                                    }
                                  });
                                }}
                                aria-label="Connect Google Drive"
                                title="Connect Google Drive"
                                className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer disabled:opacity-50 transition-colors"
                              >
                                <KeyRound className={`w-4 h-4 ${isDriveSigningIn ? 'animate-pulse' : ''}`} />
                              </button>
                            )}
                            {extractedDriveFileId && (
                              <button
                                type="button"
                                data-hud-control="true"
                                onClick={handleStreamInVlc}
                                aria-label="VLC"
                                title="Open in VLC"
                                className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <Tv className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Clean Borderless Center YouTube Play/Pause Button (larger, zero circle) */}
                    {!videoError && upNextCountdown === null && (
                      <div
                        data-hud-control="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className={`absolute inset-0 z-20 flex items-center justify-center pointer-events-none transition-opacity duration-150 ${
                          (controlsVisible || !isPlaying) && !isBuffering ? 'opacity-100' : 'opacity-0'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={handleTogglePlay}
                          aria-label={isPlaying ? 'Pause' : 'Play'}
                          className={`no-liquid p-4 text-white flex items-center justify-center cursor-pointer transition-transform duration-150 hover:scale-110 active:scale-95 drop-shadow-[0_4px_16px_rgba(0,0,0,0.75)] ${
                            (controlsVisible || !isPlaying) && !isBuffering
                              ? 'pointer-events-auto'
                              : 'pointer-events-none'
                          }`}
                        >
                          {isPlaying ? (
                            <Pause className="w-12 h-12 sm:w-14 sm:h-14 fill-current" />
                          ) : (
                            <Play className="w-12 h-12 sm:w-14 sm:h-14 fill-current ml-1" />
                          )}
                        </button>
                      </div>
                    )}

                    {/* Simple Up Next Card */}
                    {!videoError && upNextCountdown !== null && nextLecture && (
                      <div
                        data-hud-control="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className="absolute inset-0 z-30 flex items-center justify-center px-4 bg-black/75"
                      >
                        <div className="bg-[#212121] w-full max-w-sm rounded-xl p-5 space-y-3.5 shadow-2xl">
                          <span className="text-xs font-medium text-white/70">
                            Up next in {upNextCountdown}s
                          </span>
                          <p className="text-sm sm:text-base font-semibold text-white line-clamp-2 leading-snug">
                            {nextLecture.title}
                          </p>
                          <div className="flex items-center gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={handleTransitionToNextLecture}
                              className="no-liquid flex-1 py-2 px-4 rounded-full bg-white hover:bg-white/90 font-semibold text-xs sm:text-sm text-[#0f0f0f] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <SkipForward className="w-4 h-4" />
                              <span>Play now</span>
                            </button>
                            <button
                              type="button"
                              onClick={cancelUpNextCountdown}
                              className="no-liquid py-2 px-4 rounded-full bg-white/10 hover:bg-white/20 font-medium text-xs sm:text-sm text-white cursor-pointer transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Clean Bottom YouTube Gradient Scrim */}
                    <div
                      className={`video-player-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-24 z-20 transition-opacity duration-150 ${
                        controlsVisible || isScrubbing || !isPlaying ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Clean Minimal YouTube Bottom Bar */}
                    <div
                      data-hud-control="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`absolute bottom-0 inset-x-0 z-30 px-2.5 sm:px-4 pb-1.5 sm:pb-2.5 pt-2 transition-opacity duration-150 ${
                        controlsVisible || isScrubbing || !isPlaying
                          ? 'opacity-100 pointer-events-auto'
                          : 'opacity-0 pointer-events-none'
                      }`}
                    >
                      {/* YouTube Red Progress Scrubber */}
                      {(() => {
                        const activePreviewTime = isScrubbing ? scrubPreviewTime : hoverScrubTime;
                        const scrubDur =
                          effectiveTotalDuration > 0
                            ? effectiveTotalDuration
                            : lastKnownDurationRef.current;
                        const isActiveTrack = isScrubbing || Boolean(seekFeedback);
                        const clampedProgress = Math.max(0, Math.min(100, progressPct));
                        return (
                          <div
                            ref={scrubberTrackRef}
                            role="slider"
                            aria-label="Seek video timeline"
                            aria-valuemin={0}
                            aria-valuemax={Math.round(scrubDur || 0)}
                            aria-valuenow={Math.round(effectiveTime || 0)}
                            onPointerDown={handleScrubberPointerDown}
                            onPointerMove={handleScrubberPointerMove}
                            onPointerUp={handleScrubberPointerUp}
                            onPointerCancel={handleScrubberPointerCancel}
                            onPointerLeave={() => setHoverScrubTime(null)}
                            style={{ touchAction: 'none' }}
                            className="relative w-full h-5 flex items-center cursor-pointer group select-none"
                          >
                            {activePreviewTime !== null && scrubDur > 0 && (
                              <span
                                className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0f0f0f] text-[11px] font-medium text-white tabular-nums whitespace-nowrap"
                                style={{
                                  left: `${Math.max(
                                    5,
                                    Math.min(95, ((activePreviewTime || 0) / scrubDur) * 100)
                                  )}%`
                                }}
                              >
                                {formatTime(activePreviewTime || 0)}
                              </span>
                            )}

                            <div
                              className={`relative w-full bg-white/25 overflow-hidden transition-[height] duration-100 ${
                                isActiveTrack ? 'h-[5px]' : 'h-[3px] group-hover:h-[5px]'
                              }`}
                            >
                              <div
                                className="absolute inset-0 bg-white/45"
                                style={{
                                  transformOrigin: 'left center',
                                  transform: `scaleX(${Math.max(0, Math.min(1, bufferedPct / 100))})`
                                }}
                              />
                              <div
                                className="absolute inset-y-0 left-0 bg-[#ff0000]"
                                style={{ width: `${clampedProgress}%` }}
                              />
                            </div>

                            <div
                              aria-hidden="true"
                              className={`pointer-events-none absolute top-1/2 rounded-full bg-[#ff0000] transition-transform duration-100 ${
                                isActiveTrack
                                  ? 'w-3.5 h-3.5 scale-100'
                                  : 'w-3.5 h-3.5 scale-0 group-hover:scale-100'
                              }`}
                              style={{
                                left: `${clampedProgress}%`,
                                transform: 'translate3d(-50%, -50%, 0)'
                              }}
                            />
                          </div>
                        );
                      })()}

                      {/* Fullscreen Floating Minimal Row Menu (Settings / Speed / Quality / Audio) */}
                      {(isFullscreen || isRotatedLandscape) && moreMenuView !== null && (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="mb-2 mx-auto w-full max-w-[min(96vw,520px)] rounded-2xl bg-[#11151d]/95 border border-white/15 shadow-2xl px-2.5 py-2 text-white"
                          style={{
                            backdropFilter: 'blur(20px)',
                            WebkitBackdropFilter: 'blur(20px)'
                          }}
                        >
                          {moreMenuView === 'root' && (
                            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                              <button
                                type="button"
                                onClick={handleToggleAmbientMode}
                                className={`no-liquid h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer border transition-colors ${
                                  ambientModeEnabled
                                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                                    : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/15'
                                }`}
                              >
                                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                <span>Ambient</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setMoreMenuView('speed')}
                                className="no-liquid h-8 px-2.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors tabular-nums"
                              >
                                <Gauge className="w-3.5 h-3.5 shrink-0" />
                                <span>{playbackRate === 1 ? '1x' : `${playbackRate}x`}</span>
                              </button>
                              {canSelectQuality && (
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView('quality')}
                                  className="no-liquid h-8 px-2.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors tabular-nums"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {(useHlsMode || useDashMode) && adaptiveQualities.length > 1
                                      ? adaptiveQualities.find((q) => q.id === selectedAdaptiveQuality)?.label || 'Auto'
                                      : VIDEO_QUALITY_LABELS[videoQuality]}
                                  </span>
                                </button>
                              )}
                              {audioTracks.length > 1 && (useHlsMode || useDashMode) && (
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView('audio')}
                                  className="no-liquid h-8 px-2.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                                >
                                  <Headphones className="w-3.5 h-3.5 shrink-0" />
                                  <span>Audio</span>
                                </button>
                              )}
                              {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleTogglePiP();
                                    setMoreMenuView(null);
                                  }}
                                  className="no-liquid h-8 px-2.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                                >
                                  <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>PiP</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setMoreMenuView(null)}
                                aria-label="Close settings"
                                className="no-liquid ml-auto w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {moreMenuView === 'speed' && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView('root')}
                                  className="no-liquid inline-flex items-center gap-1 text-[11px] font-semibold text-white/90 hover:text-white cursor-pointer"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                  <span>Speed</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView(null)}
                                  aria-label="Close speed menu"
                                  className="no-liquid w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                                {PLAYBACK_RATES.map((rate) => (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => handleSelectRate(rate)}
                                    className={`no-liquid h-8 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer border transition-colors ${
                                      playbackRate === rate
                                        ? 'bg-emerald-500 border-emerald-400 text-white'
                                        : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                                    }`}
                                  >
                                    {rate === 1 ? '1x' : `${rate}x`}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {moreMenuView === 'quality' && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView('root')}
                                  className="no-liquid inline-flex items-center gap-1 text-[11px] font-semibold text-white/90 hover:text-white cursor-pointer"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                  <span>Quality</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView(null)}
                                  aria-label="Close quality menu"
                                  className="no-liquid w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                                {(useHlsMode || useDashMode) && adaptiveQualities.length > 1
                                  ? adaptiveQualities.map((q) => (
                                      <button
                                        key={q.id}
                                        type="button"
                                        onClick={() => {
                                          handleSelectAdaptiveQuality(q.id);
                                          setMoreMenuView(null);
                                        }}
                                        className={`no-liquid h-8 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer border transition-colors ${
                                          selectedAdaptiveQuality === q.id
                                            ? 'bg-emerald-500 border-emerald-400 text-white'
                                            : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                                        }`}
                                      >
                                        {q.label}
                                      </button>
                                    ))
                                  : VIDEO_QUALITIES.map((q) => (
                                      <button
                                        key={q}
                                        type="button"
                                        onClick={() => {
                                          handleSelectQuality(q);
                                          setMoreMenuView(null);
                                        }}
                                        className={`no-liquid h-8 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer border transition-colors ${
                                          videoQuality === q
                                            ? 'bg-emerald-500 border-emerald-400 text-white'
                                            : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                                        }`}
                                      >
                                        {VIDEO_QUALITY_LABELS[q]}
                                      </button>
                                    ))}
                              </div>
                            </div>
                          )}

                          {moreMenuView === 'audio' && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView('root')}
                                  className="no-liquid inline-flex items-center gap-1 text-[11px] font-semibold text-white/90 hover:text-white cursor-pointer"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                  <span>Audio</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMoreMenuView(null)}
                                  aria-label="Close audio menu"
                                  className="no-liquid w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {audioTracks.map((tr) => (
                                  <button
                                    key={tr.id}
                                    type="button"
                                    onClick={() => {
                                      handleSelectAudioTrack(tr.id);
                                      setMoreMenuView(null);
                                    }}
                                    className={`no-liquid h-8 px-3 rounded-full text-[11px] font-semibold cursor-pointer border transition-colors truncate max-w-[160px] ${
                                      selectedAudioTrack === tr.id
                                        ? 'bg-emerald-500 border-emerald-400 text-white'
                                        : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                                    }`}
                                  >
                                    {tr.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* YouTube Glass Pill Control Row (compact & horizontally scrollable on narrow phones so zero buttons hide) */}
                      <div
                        className="flex items-center justify-between gap-1 sm:gap-2 rounded-full bg-black/58 border border-white/15 px-1 sm:px-2.5 py-0.5 sm:py-1 shadow-[0_8px_28px_rgba(0,0,0,0.45)] max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                        style={{
                          backdropFilter: 'blur(18px)',
                          WebkitBackdropFilter: 'blur(18px)'
                        }}
                      >
                        {/* Left Controls: Play, Next, Mute Icon, Time */}
                        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={handleTogglePlay}
                            aria-label={isPlaying ? 'Pause' : 'Play'}
                            className="no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full hover:bg-white/12 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          >
                            {isPlaying ? (
                              <Pause className="w-[15px] h-[15px] sm:w-[18px] sm:h-[18px] fill-current" />
                            ) : (
                              <Play className="w-[15px] h-[15px] sm:w-[18px] sm:h-[18px] fill-current ml-0.5" />
                            )}
                          </button>

                          {nextLecture && (
                            <button
                              type="button"
                              onClick={handleTransitionToNextLecture}
                              aria-label={`Next: ${nextLecture.title}`}
                              title={`Next: ${nextLecture.title}`}
                              className="no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full hover:bg-white/12 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                            >
                              <SkipForward className="w-[15px] h-[15px] sm:w-[18px] sm:h-[18px]" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleToggleMute}
                            aria-label={isMuted ? 'Unmute' : 'Mute'}
                            className="no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full hover:bg-white/12 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          >
                            {isMuted || volume === 0 ? (
                              <VolumeX className="w-[15px] h-[15px] sm:w-[18px] sm:h-[18px]" />
                            ) : (
                              <Volume2 className="w-[15px] h-[15px] sm:w-[18px] sm:h-[18px]" />
                            )}
                          </button>

                          <span className="pl-0.5 sm:pl-1.5 text-[10px] sm:text-xs font-medium text-white tabular-nums whitespace-nowrap shrink-0">
                            {formatTime(effectiveTime)}
                            <span className="text-white/50 mx-0.5 sm:mx-1">/</span>
                            <span className="text-white/80">{formatTime(effectiveTotalDuration)}</span>
                          </span>
                        </div>

                        {/* Right Controls: Fullscreen Reactions, Cast/Screen Share, 3-Dots Settings, PiP, Fullscreen */}
                        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                          {(isFullscreen || isRotatedLandscape) && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  void engagement.handleReact('like');
                                  scheduleHideControls();
                                }}
                                disabled={engagement.isReacting}
                                aria-label="Like lecture"
                                aria-pressed={engagement.myReaction === 'like'}
                                title="Like"
                                className={`no-liquid h-7 sm:h-9 px-2 rounded-full inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors tabular-nums ${
                                  engagement.myReaction === 'like'
                                    ? 'bg-white text-black'
                                    : 'text-white hover:bg-white/12'
                                }`}
                              >
                                <ThumbsUp
                                  className={`w-[14px] h-[14px] sm:w-[16px] sm:h-[16px] shrink-0 ${
                                    engagement.myReaction === 'like' ? 'fill-current' : ''
                                  }`}
                                />
                                {engagement.stats.likeCount > 0 && (
                                  <span className="text-[10.5px] sm:text-[11px] font-semibold">
                                    {formatCompactCount(engagement.stats.likeCount)}
                                  </span>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  void engagement.handleReact('dislike');
                                  scheduleHideControls();
                                }}
                                disabled={engagement.isReacting}
                                aria-label="Dislike lecture"
                                aria-pressed={engagement.myReaction === 'dislike'}
                                title="Dislike"
                                className={`no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                                  engagement.myReaction === 'dislike'
                                    ? 'bg-white text-black'
                                    : 'text-white hover:bg-white/12'
                                }`}
                              >
                                <ThumbsDown
                                  className={`w-[14px] h-[14px] sm:w-[16px] sm:h-[16px] shrink-0 ${
                                    engagement.myReaction === 'dislike' ? 'fill-current' : ''
                                  }`}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  playSound('click', soundEnabled);
                                  triggerHaptic('light', hapticsEnabled);
                                  setMoreMenuView(null);
                                  setCommentsDrawerOpen((prev) => !prev);
                                }}
                                aria-label="Toggle comments panel"
                                aria-expanded={commentsDrawerOpen}
                                title="Comments"
                                className={`no-liquid h-7 sm:h-9 px-2 rounded-full inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors tabular-nums ${
                                  commentsDrawerOpen
                                    ? 'bg-white text-black'
                                    : 'text-white hover:bg-white/12'
                                }`}
                              >
                                <MessageSquare className="w-[14px] h-[14px] sm:w-[16px] sm:h-[16px] shrink-0" />
                                {engagement.stats.commentCount > 0 && (
                                  <span className="text-[10.5px] sm:text-[11px] font-semibold">
                                    {formatCompactCount(engagement.stats.commentCount)}
                                  </span>
                                )}
                              </button>
                            </>
                          )}

                          {/* Cast / Screen Share Button */}
                          <button
                            type="button"
                            onClick={() => void handleCastOrShareScreen()}
                            aria-label="Cast or Share Screen"
                            title="Cast / Share screen"
                            className="no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full hover:bg-white/12 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          >
                            <Cast className="w-[15px] h-[15px] sm:w-[17px] sm:h-[17px]" />
                          </button>

                          {/* 3-Dots Settings Toggle (opens minimal row strip below video in portrait or floating bar in fullscreen) */}
                          <button
                            type="button"
                            onClick={() => {
                              setShowSpeedMenu(false);
                              setShowQualityMenu(false);
                              setShowAudioMenu(false);
                              setMoreMenuView((prev) => (prev === null ? 'root' : null));
                            }}
                            aria-label="More settings"
                            aria-expanded={moreMenuView !== null}
                            title="Settings"
                            className={`no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                              moreMenuView !== null
                                ? 'bg-emerald-500 text-white'
                                : 'hover:bg-white/12 text-white'
                            }`}
                          >
                            <MoreVertical className="w-[15px] h-[15px] sm:w-[17px] sm:h-[17px]" />
                          </button>

                          {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                            <button
                              type="button"
                              onClick={handleTogglePiP}
                              aria-label="Picture in Picture"
                              title="Picture in Picture"
                              className="no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full hover:bg-white/12 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                            >
                              <PictureInPicture2 className="w-[15px] h-[15px] sm:w-[17px] sm:h-[17px]" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleToggleFullscreen}
                            aria-label="Fullscreen"
                            title="Fullscreen"
                            className="no-liquid w-7 h-7 sm:w-9 sm:h-9 rounded-full hover:bg-white/12 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          >
                            {isFullscreen || isRotatedLandscape ? (
                              <Minimize className="w-[15px] h-[15px] sm:w-[17px] sm:h-[17px]" />
                            ) : (
                              <Maximize className="w-[15px] h-[15px] sm:w-[17px] sm:h-[17px]" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                </>
              ) : unifiedEmbedUrl && engineMode !== 'iframe' ? (
                <div className="relative w-full h-full bg-black overflow-hidden">
                  <iframe
                    key={unifiedEmbedUrl}
                    src={unifiedEmbedUrl}
                    title={material.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    loading="eager"
                    className="w-full h-full border-none block bg-black"
                  />
                </div>
              ) : externalIframeFallback && /^https?:\/\//i.test(inspectedUrlMeta?.finalUrl || rawMaterialUrl) ? (
                inspectedUrlMeta?.detectedKind === 'html' &&
                inspectedUrlMeta.canEmbed === false &&
                !forceExternalEmbed ? (
                  <div className="flex flex-col items-center justify-center w-full h-full bg-[#090d16] p-5 text-center">
                    <div className="bg-[#111520] border border-white/15 rounded-2xl px-6 py-5 flex flex-col items-center gap-3.5 max-w-sm">
                      <AlertCircle className="w-7 h-7 text-amber-400" />
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-white">
                          Embedded playback blocked
                        </h3>
                        <p className="text-xs text-white/75 leading-relaxed">
                          This external website blocks playing inside another site&apos;s video player. Open it directly in a new tab to watch, or try embedding anyway.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                        {openDirectLinkUrl && (
                          <a
                            href={openDirectLinkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-hud-control="true"
                            className="no-liquid px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open in Tab</span>
                          </a>
                        )}
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={() => setForceExternalEmbed(true)}
                          className="no-liquid px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer transition"
                        >
                          Try Embed
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative w-full h-full bg-black overflow-hidden">
                    <iframe
                      key={`ext-embed-${material.id}-${streamReloadNonce}-${engineMode}`}
                      src={
                        unifiedEmbedUrl ||
                        (extractedDriveFileId
                          ? `https://drive.google.com/file/d/${encodeURIComponent(extractedDriveFileId)}/preview${
                              media.resourceKey ? `?resourcekey=${encodeURIComponent(media.resourceKey)}` : ''
                            }`
                          : inspectedUrlMeta?.finalUrl || rawMaterialUrl)
                      }
                      title={inspectedUrlMeta?.title || material.title}
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-presentation"
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      referrerPolicy="no-referrer"
                      className="w-full h-full border-none block bg-black"
                    />
                    <div
                      data-hud-control="true"
                      className="absolute bottom-3 left-3 z-30 flex items-center gap-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setExternalIframeFallback(false);
                          setForceExternalEmbed(false);
                          setEngineMode('auto');
                          setVideoError(false);
                          stallRecoveryCountRef.current = 0;
                          setIsBuffering(true);
                          setStreamReloadNonce((n) => n + 1);
                        }}
                        aria-label="Retry native player"
                        title="Retry native player"
                        className="no-liquid p-2 bg-black/65 hover:bg-black/85 rounded-full border border-white/15 text-white/90 hover:text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                      {openDirectLinkUrl && (
                        <a
                          href={openDirectLinkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open link in new tab"
                          title="Open Link"
                          className="no-liquid px-3 py-1.5 bg-black/65 hover:bg-black/85 rounded-full border border-white/15 text-white/95 hover:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Link</span>
                        </a>
                      )}
                    </div>
                  </div>
                )
              ) : (
                <div className="flex flex-col items-center justify-center h-full bg-black gap-4 px-5 text-center">
                  <div
                    className="bg-[#0a0d14]/88 border border-white/15 rounded-2xl px-6 py-5 flex flex-col items-center gap-3.5 max-w-sm shadow-[0_18px_40px_rgba(0,0,0,0.8)]"
                    style={{
                      backdropFilter: 'blur(16px) saturate(140%)',
                      WebkitBackdropFilter: 'blur(16px) saturate(140%)'
                    }}
                  >
                    <AlertCircle className="w-7 h-7 text-amber-400" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">Couldn&apos;t load video</p>
                      <p className="text-xs text-white/70 leading-relaxed">
                        Retry, route through the CORS proxy, or open in Iframe mode.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        data-hud-control="true"
                        onClick={() => {
                          setVideoError(false);
                          setDirectDriveHtml5Failed(false);
                          setDriveIframeFallback(false);
                          setExternalIframeFallback(false);
                          setEngineMode('auto');
                          setIsBuffering(true);
                          setStreamReloadNonce((n) => n + 1);
                        }}
                        aria-label="Retry"
                        className="no-liquid h-9 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                      {!isCloudUrl && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={() => handleSelectEngineMode('proxy')}
                          className="no-liquid h-9 px-3.5 rounded-full bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Try Proxy</span>
                        </button>
                      )}
                      {!isCloudUrl && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={() => handleSelectEngineMode('iframe')}
                          className="no-liquid h-9 px-3.5 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-violet-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Try Iframe</span>
                        </button>
                      )}
                      {openDirectLinkUrl && (
                        <a
                          href={openDirectLinkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-hud-control="true"
                          className="no-liquid h-9 px-3.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Link</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            {/* Portrait Minimal Row Settings Bar (Zero Clipping on Android/Smartphones!) */}
            {!isFullscreen && !isRotatedLandscape && moreMenuView !== null && (
              <div
                data-hud-control="true"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 w-full bg-[#161a22] border-b border-white/10 px-3 py-2.5 text-white"
              >
                {moreMenuView === 'root' && (
                  <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <button
                      type="button"
                      onClick={handleToggleAmbientMode}
                      className={`no-liquid h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer border transition-colors ${
                        ambientModeEnabled
                          ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                          : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/15'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Ambient</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMoreMenuView('speed')}
                      className="no-liquid h-8 px-3 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors tabular-nums"
                    >
                      <Gauge className="w-3.5 h-3.5 shrink-0" />
                      <span>Speed: {playbackRate === 1 ? '1x' : `${playbackRate}x`}</span>
                    </button>
                    {canSelectQuality && (
                      <button
                        type="button"
                        onClick={() => setMoreMenuView('quality')}
                        className="no-liquid h-8 px-3 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors tabular-nums"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Quality:{' '}
                          {(useHlsMode || useDashMode) && adaptiveQualities.length > 1
                            ? adaptiveQualities.find((q) => q.id === selectedAdaptiveQuality)?.label || 'Auto'
                            : VIDEO_QUALITY_LABELS[videoQuality]}
                        </span>
                      </button>
                    )}
                    {audioTracks.length > 1 && (useHlsMode || useDashMode) && (
                      <button
                        type="button"
                        onClick={() => setMoreMenuView('audio')}
                        className="no-liquid h-8 px-3 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                      >
                        <Headphones className="w-3.5 h-3.5 shrink-0" />
                        <span>Audio</span>
                      </button>
                    )}
                    {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleTogglePiP();
                          setMoreMenuView(null);
                        }}
                        className="no-liquid h-8 px-3 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                      >
                        <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
                        <span>PiP</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMoreMenuView(null)}
                      aria-label="Close settings"
                      className="no-liquid ml-auto w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {moreMenuView === 'speed' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setMoreMenuView('root')}
                        className="no-liquid inline-flex items-center gap-1 text-xs font-semibold text-white/90 hover:text-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Playback speed</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMoreMenuView(null)}
                        aria-label="Close speed menu"
                        className="no-liquid w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                      {PLAYBACK_RATES.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => handleSelectRate(rate)}
                          className={`no-liquid h-8 rounded-full text-xs font-semibold tabular-nums cursor-pointer border transition-colors ${
                            playbackRate === rate
                              ? 'bg-emerald-500 border-emerald-400 text-white'
                              : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                          }`}
                        >
                          {rate === 1 ? '1x' : `${rate}x`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {moreMenuView === 'quality' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setMoreMenuView('root')}
                        className="no-liquid inline-flex items-center gap-1 text-xs font-semibold text-white/90 hover:text-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Video quality</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMoreMenuView(null)}
                        aria-label="Close quality menu"
                        className="no-liquid w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {(useHlsMode || useDashMode) && adaptiveQualities.length > 1
                        ? adaptiveQualities.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => {
                                handleSelectAdaptiveQuality(q.id);
                                setMoreMenuView(null);
                              }}
                              className={`no-liquid h-8 rounded-full text-xs font-semibold tabular-nums cursor-pointer border transition-colors ${
                                selectedAdaptiveQuality === q.id
                                  ? 'bg-emerald-500 border-emerald-400 text-white'
                                  : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                              }`}
                            >
                              {q.label}
                            </button>
                          ))
                        : VIDEO_QUALITIES.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => {
                                handleSelectQuality(q);
                                setMoreMenuView(null);
                              }}
                              className={`no-liquid h-8 rounded-full text-xs font-semibold tabular-nums cursor-pointer border transition-colors ${
                                videoQuality === q
                                  ? 'bg-emerald-500 border-emerald-400 text-white'
                                  : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                              }`}
                            >
                              {VIDEO_QUALITY_LABELS[q]}
                            </button>
                          ))}
                    </div>
                  </div>
                )}

                {moreMenuView === 'audio' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setMoreMenuView('root')}
                        className="no-liquid inline-flex items-center gap-1 text-xs font-semibold text-white/90 hover:text-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Audio track</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMoreMenuView(null)}
                        aria-label="Close audio menu"
                        className="no-liquid w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {audioTracks.map((tr) => (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => {
                            handleSelectAudioTrack(tr.id);
                            setMoreMenuView(null);
                          }}
                          className={`no-liquid h-8 px-3 rounded-full text-xs font-semibold cursor-pointer border transition-colors truncate max-w-[180px] ${
                            selectedAudioTrack === tr.id
                              ? 'bg-emerald-500 border-emerald-400 text-white'
                              : 'bg-white/8 border-white/12 text-white/85 hover:bg-white/16 hover:text-white'
                          }`}
                        >
                          {tr.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {(isFullscreen || isRotatedLandscape) && commentsDrawerOpen && (
              <LectureCommentsDrawer
                isOpen={commentsDrawerOpen}
                variant="side"
                commentCount={engagement.stats.commentCount}
                comments={engagement.comments}
                myDeviceId={engagement.myDeviceId}
                isAdmin={isAdmin}
                publicIdentity={engagement.publicIdentity}
                currentVideoTimeSec={effectiveTime}
                canSeekTimestamp={Boolean(directVideoSrc && !youtubeEmbedUrl)}
                isPosting={engagement.isPosting}
                deletingId={engagement.deletingId}
                soundEnabled={soundEnabled}
                hapticsEnabled={hapticsEnabled}
                onPostComment={engagement.handlePostComment}
                onDeleteComment={engagement.handleDeleteComment}
                onSeekToTimestamp={(sec) => {
                  commitVideoSeek(sec, true);
                }}
                onClose={() => setCommentsDrawerOpen(false)}
              />
            )}
            {!isFullscreen && !isRotatedLandscape && (
              <LectureEngagementBar
                title={material.title}
                description={material.description}
                chapter={material.chapter}
                uploadedAt={material.createdAt}
                channelDpUrl={folderDpOverrides?.['next_toppers']}
                stats={engagement.stats}
                myReaction={engagement.myReaction}
                comments={engagement.comments}
                subscriberCount={engagement.subscriberCount}
                isSubscribed={engagement.isSubscribed}
                isReacting={engagement.isReacting}
                isSubscribing={engagement.isSubscribing}
                soundEnabled={soundEnabled}
                hapticsEnabled={hapticsEnabled}
                onReact={engagement.handleReact}
                onToggleSubscribe={engagement.handleToggleSubscribe}
                onOpenComments={() => setCommentsDrawerOpen(true)}
                onShare={() => {
                  const websiteUrl =
                    typeof window !== 'undefined' && window.location.origin
                      ? window.location.origin
                      : '';
                  if (!websiteUrl) return;
                  if (typeof navigator !== 'undefined' && navigator.share) {
                    void navigator
                      .share({ url: websiteUrl })
                      .catch(() => {});
                  } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard
                      .writeText(websiteUrl)
                      .then(() => showToast('Website link copied!', 'success'))
                      .catch(() => showToast('Could not copy website link', 'error'));
                  }
                }}
              />
            )}
          </div>
        ) : (
          /* ULTRA-FAST ZERO-CLUTTER PDF / DOCUMENT READER */
          <div className="relative flex-1 min-h-0 w-full h-full flex flex-col bg-[#111521]">
            {/* Single Minimal Floating Close Button when canvas viewer isn't rendering its own */}
            {(isPhotoMaterial ||
              Boolean(cloudLoadError) ||
              (isCloudUrl && !resolvedCloudObjectUrl) ||
              pdfAutoFallbackToDrive ||
              !canvasPdfSourceUrl) && (
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="no-liquid absolute top-3 right-3 z-40 w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <div
              className="study-pdf-wrapper relative flex-1 min-h-0 w-full overflow-hidden bg-[#111521]"
              data-pdf-wrapper="true"
            >
              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div className="h-full w-full flex items-center justify-center bg-[#111521] select-none">
                  <div className="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin" />
                </div>
              ) : cloudLoadError ? (
                <div className="flex items-center justify-center h-full p-6">
                  <AlertCircle className="w-8 h-8 text-rose-400" />
                </div>
              ) : isPhotoMaterial && (resolvedCloudObjectUrl || effectiveMaterialUrl) ? (
                <div
                  data-photo-viewer="true"
                  className="w-full h-full flex items-center justify-center p-2 overflow-auto bg-[#0B0F19]"
                >
                  <img
                    src={
                      isCloudUrl
                        ? resolvedCloudObjectUrl
                        : usePhotoProxyFallback && isSafeHttpUrl(media.directStreamUrl || effectiveMaterialUrl)
                        ? `/api/media/proxy?url=${encodeURIComponent(media.directStreamUrl || effectiveMaterialUrl)}`
                        : media.directStreamUrl || effectiveMaterialUrl
                    }
                    alt={material.title}
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (
                        !isCloudUrl &&
                        !usePhotoProxyFallback &&
                        isSameOriginDriveBackendLikelyAvailable() &&
                        isSafeHttpUrl(media.directStreamUrl || effectiveMaterialUrl)
                      ) {
                        setUsePhotoProxyFallback(true);
                      }
                    }}
                    className="max-w-full max-h-full object-contain rounded-lg"
                  />
                </div>
              ) : !pdfAutoFallbackToDrive && canvasPdfSourceUrl ? (
                <MobilePdfCanvasViewer
                  key={canvasPdfSourceUrl}
                  src={canvasPdfSourceUrl}
                  cacheKey={pdfCacheKey}
                  isOldUi={isOldUi}
                  isDriveAuthMissing={!driveAccessToken}
                  isDriveSigningIn={isDriveSigningIn}
                  onUnlockDrive={() => {
                    void connectGoogleDriveAccount();
                  }}
                  nativeViewerUrl={embeddableDocumentUrl || undefined}
                  onAutoFallback={embeddableDocumentUrl ? handlePdfCanvasFailure : undefined}
                  onClose={handleClose}
                />
              ) : embeddableDocumentUrl ? (
                <div className="relative w-full h-full bg-[#111521] overflow-hidden">
                  <iframe
                    key={embeddableDocumentUrl}
                    ref={pdfIframeRef}
                    src={embeddableDocumentUrl}
                    title={material.title}
                    onLoad={() => {
                      setPdfIframeLoaded(true);
                    }}
                    className="w-full h-full border-none block bg-[#111521]"
                    allow="autoplay; fullscreen"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                  {!pdfIframeLoaded && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#111521] select-none">
                      <div className="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin" />
                    </div>
                  )}
                  <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-2 py-1.5 rounded-full bg-[#0F1729]/85 backdrop-blur-md border border-white/15 shadow-lg max-w-[calc(100%-24px)]">
                    <button
                      type="button"
                      onClick={handleDirectDownloadInViewer}
                      className="no-liquid h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                    {isGoogleDrivePdfDocument && drivePdfProxyUrl && !pdfAutoFallbackToDrive && (
                      <button
                        type="button"
                        onClick={() => {
                          setPdfAutoFallbackToDrive(false);
                          setPreferCanvasForDrivePdf(true);
                        }}
                        className="no-liquid h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Reader</span>
                      </button>
                    )}
                    {openDirectLinkUrl && (
                      <a
                        href={openDirectLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="no-liquid h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in Tab</span>
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center h-full p-6">
                  <AlertCircle className="w-8 h-8 text-rose-400" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {isVideoLecture && !isFullscreen && !isRotatedLandscape && commentsDrawerOpen && (
        <>
          <div
            onClick={() => setCommentsDrawerOpen(false)}
            className="fixed inset-0 z-[2147483646] bg-black/55 backdrop-blur-[1px]"
          />
          <LectureCommentsDrawer
            isOpen={commentsDrawerOpen}
            variant="sheet"
            commentCount={engagement.stats.commentCount}
            comments={engagement.comments}
            myDeviceId={engagement.myDeviceId}
            isAdmin={isAdmin}
            publicIdentity={engagement.publicIdentity}
            currentVideoTimeSec={effectiveTime}
            canSeekTimestamp={Boolean(directVideoSrc && !youtubeEmbedUrl)}
            isPosting={engagement.isPosting}
            deletingId={engagement.deletingId}
            soundEnabled={soundEnabled}
            hapticsEnabled={hapticsEnabled}
            onPostComment={engagement.handlePostComment}
            onDeleteComment={engagement.handleDeleteComment}
            onSeekToTimestamp={(sec) => {
              commitVideoSeek(sec, true);
              setCommentsDrawerOpen(false);
            }}
            onClose={() => setCommentsDrawerOpen(false)}
          />
        </>
      )}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
