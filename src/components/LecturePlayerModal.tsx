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
  DEFAULT_DRIVE_GMAIL,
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
import {
  getCachedExclusiveVideoBlob,
  getPrewarmedExclusiveVideoUrlSync,
  invalidateExclusiveVideoBlob,
  pauseExclusiveBackgroundPrewarm,
  resumeExclusiveBackgroundPrewarm
} from '../utils/exclusiveVideoBlobCache';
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
  isBackendPdfProxyAvailable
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
  Copy
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  onSelectMaterial?: (material: StudyMaterial, keepFullscreen?: boolean) => void;
  initialFullscreen?: boolean;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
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
    uiMode
  } = useStudy();
  const isOldUi = uiMode === 'old';
  const isVaromPlayerActive = true;
  const [pdfAutoFallbackToDrive, setPdfAutoFallbackToDrive] = useState<boolean>(true);

  const subFolderLower = (material.subFolderId || '').trim().toLowerCase();
  const subjectLower = (material.subjectId || '').trim().toLowerCase();
  const isExclusiveFolderVideo =
    subjectLower.startsWith('exclusive_') ||
    subFolderLower === 'corn' ||
    subFolderLower === 'leaks' ||
    Boolean(material.categoryFolderId);
  const isMpsWorksFolderVideo = subjectLower === 'mps_works' || subjectLower === 'mps';
  const controllerTheme: 'purple' | 'multicolor' = isMpsWorksFolderVideo
    ? 'multicolor'
    : 'purple';
  const isAarambhPurpleTheme = controllerTheme === 'purple';
  const meteorTheme: 'purple' | 'gold' = controllerTheme === 'purple' ? 'purple' : 'gold';

  const ctrlSpinnerClass =
    controllerTheme === 'multicolor'
      ? 'mps-controller-spinner border-t-pink-400'
      : 'border-t-purple-400';
  const ctrlAccentTextClass =
    controllerTheme === 'multicolor' ? 'mps-controller-accent' : 'text-purple-400';
  const ctrlAccentLightTextClass =
    controllerTheme === 'multicolor' ? 'mps-controller-accent' : 'text-purple-300';
  const ctrlButtonHoverClass =
    controllerTheme === 'multicolor'
      ? 'mps-controller-hover'
      : 'text-purple-50 hover:text-purple-300';
  const ctrlButtonActiveClass =
    controllerTheme === 'multicolor'
      ? 'mps-controller-accent'
      : 'text-purple-400 hover:text-purple-300';
  const ctrlVolumeFillClass =
    controllerTheme === 'multicolor'
      ? 'mps-controller-bar'
      : 'bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-300';
  const ctrlVolumeThumbClass =
    controllerTheme === 'multicolor'
      ? 'mps-controller-thumb'
      : 'bg-purple-100 shadow-[0_0_10px_rgba(192,132,252,0.98)]';
  const ctrlCenterPlayShadowClass =
    controllerTheme === 'multicolor'
      ? 'mps-controller-hover drop-shadow-[0_4px_20px_rgba(168,85,247,0.55)]'
      : 'text-purple-50 hover:text-purple-300 drop-shadow-[0_4px_24px_rgba(168,85,247,0.8)]';

  const rawMaterialUrl = sanitizeInputUrl(material.driveUrl || material.pdfUrl || '');
  const initialSyncCloudHit = isCloudFileUrl(rawMaterialUrl)
    ? getCloudFileObjectUrlSync(rawMaterialUrl)
    : null;
  const initialSyncExclusiveBlob =
    isExclusiveFolderVideo && !isCloudFileUrl(rawMaterialUrl) && rawMaterialUrl
      ? getPrewarmedExclusiveVideoUrlSync(rawMaterialUrl)
      : null;

  const [exclusiveCachedBlobUrl, setExclusiveCachedBlobUrl] = useState<string>(
    () => initialSyncExclusiveBlob?.objectUrl || ''
  );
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
  const [pdfIframeSlow, setPdfIframeSlow] = useState<boolean>(false);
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
  const [useHlsProxyFallback, setUseHlsProxyFallback] = useState(false);
  const [useExternalMediaProxy, setUseExternalMediaProxy] = useState(false);
  const [usePhotoProxyFallback, setUsePhotoProxyFallback] = useState(false);
  const [useAudioProxyFallback, setUseAudioProxyFallback] = useState(false);
  const hlsPlayerRef = useRef<Hls | null>(null);

  const isCloudUrl = isCloudFileUrl(rawMaterialUrl);
  const baseMedia = resolveMediaUrl(rawMaterialUrl);

  // Dynamically inspect shortened, redirect, or extensionless external URLs via /api/url/inspect
  useEffect(() => {
    setInspectedUrlMeta(null);
    setExternalViewMode('embed');
    setUseHlsProxyFallback(false);
    setUseExternalMediaProxy(false);
    setUsePhotoProxyFallback(false);
    setUseAudioProxyFallback(false);

    if (
      isCloudUrl ||
      !isSafeHttpUrl(rawMaterialUrl) ||
      baseMedia.type !== 'external' ||
      !isSameOriginDriveBackendLikelyAvailable()
    ) {
      setIsInspectingUrl(false);
      return;
    }

    let cancelled = false;
    const ctrl = new AbortController();
    setIsInspectingUrl(true);

    fetch(`/api/url/inspect?url=${encodeURIComponent(rawMaterialUrl)}`, {
      signal: ctrl.signal
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || !data.ok) return;
        setInspectedUrlMeta({
          finalUrl: typeof data.finalUrl === 'string' ? data.finalUrl : rawMaterialUrl,
          detectedKind: data.detectedKind || 'html',
          canEmbed: data.canEmbed !== false,
          title: typeof data.title === 'string' ? data.title : undefined,
          thumbnailUrl: typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : undefined,
          mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined
        });
        if (data.canEmbed === false) {
          setExternalViewMode('card');
        }
      })
      .catch(() => {
        // fallback cleanly to direct URL
      })
      .finally(() => {
        if (!cancelled) setIsInspectingUrl(false);
      });

    return () => {
      cancelled = true;
      ctrl.abort();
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
          viewerUrl: `https://drive.google.com/viewerng/viewer?embedded=true&url=${encodeURIComponent(effectiveMaterialUrl)}`,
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

  const isPhotoMaterial =
    material.type === 'photo' ||
    subFolderLower === 'photos' ||
    resolvedCloudFileType === 'photo' ||
    resolvedCloudMimeType.startsWith('image/') ||
    media.type === 'image' ||
    isDirectImageFileUrl(effectiveMaterialUrl) ||
    rawMaterialUrl.startsWith('data:image/') ||
    /[?&]type=photo/i.test(rawMaterialUrl);

  const isAudioMaterial =
    !isPhotoMaterial &&
    (media.type === 'audio' || isDirectAudioFileUrl(effectiveMaterialUrl));

  const isPlatformEmbed =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    media.type === 'embed' &&
    Boolean(media.viewerUrl && isSafeHttpUrl(media.viewerUrl));

  const ytVideoId = !isPhotoMaterial && !isAudioMaterial ? extractYouTubeId(effectiveMaterialUrl) : null;
  const isYouTubeMedia = media.type === 'youtube' || Boolean(ytVideoId);
  const isHlsMedia = !isPhotoMaterial && !isAudioMaterial && (media.type === 'hls' || isHlsStreamUrl(effectiveMaterialUrl));

  const openDirectLinkUrl =
    !isCloudUrl && isSafeHttpUrl(media.openInNativeUrl || effectiveMaterialUrl)
      ? media.openInNativeUrl || effectiveMaterialUrl
      : '';

  const isConfirmedNonVideoHtml =
    inspectedUrlMeta?.detectedKind === 'html' && !inspectedUrlMeta?.mediaUrl;

  const isVideoIntentMaterial =
    material.type === 'video' ||
    isExclusiveFolderVideo ||
    subFolderLower === 'lecture' ||
    subFolderLower === 'corn' ||
    subFolderLower === 'leaks' ||
    subjectLower === 'marathon';

  const isExternalLinkMaterial =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isPlatformEmbed &&
    !isCloudUrl &&
    !media.isFolder &&
    !isYouTubeMedia &&
    !isHlsMedia &&
    media.type === 'external' &&
    !isDirectVideoFileUrl(effectiveMaterialUrl) &&
    !isDirectDocumentFileUrl(effectiveMaterialUrl) &&
    (!isVideoIntentMaterial || isConfirmedNonVideoHtml);

  const isDeclaredDocument =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isPlatformEmbed &&
    !isYouTubeMedia &&
    !isHlsMedia &&
    !isExternalLinkMaterial &&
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
      /\.pdf\b/i.test(material.title || '') ||
      media.type === 'document' ||
      /docs\.google\.com\/(document|spreadsheets|presentation)\//i.test(effectiveMaterialUrl));

  const isVideoLecture =
    !isPhotoMaterial &&
    !isAudioMaterial &&
    !isPlatformEmbed &&
    !isDeclaredDocument &&
    !isExternalLinkMaterial &&
    !media.isFolder &&
    (material.type === 'video' ||
      subFolderLower === 'lecture' ||
      subFolderLower === 'corn' ||
      subFolderLower === 'leaks' ||
      subjectLower === 'marathon' ||
      resolvedCloudFileType === 'video' ||
      resolvedCloudMimeType.startsWith('video/') ||
      media.type === 'video' ||
      isHlsMedia ||
      isYouTubeMedia ||
      isDirectVideoFileUrl(effectiveMaterialUrl) ||
      media.type === 'gdrive');

  const isDocumentMaterial =
    !isPhotoMaterial &&
    !isAudioMaterial &&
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

  // Browser Cache-First Lookup for Exclusive Content videos:
  // Checks already-cached Tier 1 RAM / Tier 2 Disk blobs ONLY (never starts a competing full-file download
  // while live playback is running, and skips blob cache whenever MPEG-TS MSE streaming is needed).
  useEffect(() => {
    let active = true;

    if (
      !isExclusiveFolderVideo ||
      !isVideoLecture ||
      isCloudUrl ||
      isMpegTsDetected ||
      !rawMaterialUrl ||
      media.type === 'youtube'
    ) {
      setExclusiveCachedBlobUrl('');
      return;
    }

    const syncHit = getPrewarmedExclusiveVideoUrlSync(rawMaterialUrl);
    if (syncHit?.objectUrl) {
      setExclusiveCachedBlobUrl(syncHit.objectUrl);
      return;
    }

    setExclusiveCachedBlobUrl('');

    void (async () => {
      const diskHit = await getCachedExclusiveVideoBlob(rawMaterialUrl).catch(() => null);
      if (!active) return;

      if (diskHit?.objectUrl) {
        const vid = videoRef.current;
        // Never interrupt a live stream that has already connected, buffered metadata, or begun playing
        const alreadyActiveStream = Boolean(
          vid && (vid.readyState >= 1 || vid.currentTime > 0 || !vid.paused)
        );
        if (!alreadyActiveStream) {
          setExclusiveCachedBlobUrl(diskHit.objectUrl);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isExclusiveFolderVideo, isVideoLecture, isCloudUrl, isMpegTsDetected, rawMaterialUrl, media.type]);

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
      !youtubeEmbedUrl &&
      !driveIframeFallback &&
      !externalIframeFallback &&
      !media.isFolder
  );
  const useHlsMode =
    isVideoLecture &&
    isHlsMedia &&
    videoQuality === 'auto' &&
    Boolean(directVideoSrc) &&
    !directVideoSrc.includes('/api/video/stream');
  const useMpegTsMseMode =
    isVideoLecture &&
    !useHlsMode &&
    canUseMpegTsMse &&
    !tsMseFailed &&
    ((isMpegTsDetected && videoQuality === 'auto') ||
      (videoQuality !== 'auto' && directVideoSrc.includes('format=ts')));
  const isAnchoredStream = isMpegTsDetected || videoQuality !== 'auto';

  // Direct HTML5 <video> Stream Resolution (Worker Proxy -> Backend /api/drive/stream -> Optimistic Stream -> Scaled TS MSE / fMP4 -> HLS -> Drive Blob -> Cloudfile -> Direct/External Video + Proxy Fallback)
  useEffect(() => {
    let nextSrc = '';
    let shouldTriggerDriveIframe = false;
    const useLowNetFlag = streamLowNetRef.current;
    const preferredQualityFormat = canUseMpegTsMse && !tsMseFailed ? 'ts' : 'mp4';

    if (!isVideoLecture || media.type === 'youtube') {
      nextSrc = '';
    } else if (isExclusiveFolderVideo && exclusiveCachedBlobUrl && !isMpegTsDetected && videoQuality === 'auto') {
      // Browser cache-first pre-warmed blob (0ms instant local playback for validated non-TS clips)
      nextSrc = exclusiveCachedBlobUrl;
    } else if (isCloudUrl) {
      nextSrc = resolvedCloudObjectUrl || '';
    } else if (media.type === 'hls' && media.directStreamUrl) {
      if (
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
        nextSrc =
          useHlsProxyFallback && isSameOriginDriveBackendLikelyAvailable()
            ? `/api/hls/proxy?url=${encodeURIComponent(media.directStreamUrl)}`
            : media.directStreamUrl;
      }
    } else if (media.type === 'video' && media.directStreamUrl) {
      if (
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
        nextSrc =
          useExternalMediaProxy &&
          isSameOriginDriveBackendLikelyAvailable() &&
          /^https?:\/\//i.test(media.directStreamUrl)
            ? `/api/media/proxy?url=${encodeURIComponent(media.directStreamUrl)}&hint=video`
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
      // External direct CDN/video URLs without literal .mp4 extension (common in Exclusive Content)
      if (videoQuality !== 'auto' && isSameOriginDriveBackendLikelyAvailable()) {
        const vParams = new URLSearchParams({
          url: effectiveMaterialUrl,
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
        nextSrc =
          useExternalMediaProxy && isSameOriginDriveBackendLikelyAvailable()
            ? `/api/media/proxy?url=${encodeURIComponent(effectiveMaterialUrl)}&hint=video`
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
    isExclusiveFolderVideo,
    exclusiveCachedBlobUrl,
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

  // HLS (.m3u8) adaptive streaming player via hls.js (with automatic /api/hls/proxy CORS fallback & Safari native HLS)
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

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setVideoError(false);
        setIsBuffering(false);
        void vid.play().catch(() => {});
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          !useHlsProxyFallback &&
          isSameOriginDriveBackendLikelyAvailable()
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
  }, [useHlsMode, directVideoSrc, useHlsProxyFallback]);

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
  menuOpenRef.current = showSpeedMenu || showQualityMenu;

  const scheduleHideControls = useCallback(() => {
    const now = Date.now();
    if (controlsVisibleRef.current && now - lastMouseWakeAtRef.current < 160) {
      return;
    }
    lastMouseWakeAtRef.current = now;
    if (controlsTimeoutRef.current) {
      window.clearTimeout(controlsTimeoutRef.current);
    }
    if (!controlsVisibleRef.current) {
      controlsVisibleRef.current = true;
      setControlsVisible(true);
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
    pauseExclusiveBackgroundPrewarm();
    return () => {
      resumeBackgroundMidframes();
      resumeExclusiveBackgroundPrewarm();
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
      setSeekFeedback({ side, amount: Math.abs(deltaSeconds), key: Date.now() });
      if (seekFeedbackTimerRef.current) {
        window.clearTimeout(seekFeedbackTimerRef.current);
      }
      seekFeedbackTimerRef.current = window.setTimeout(() => {
        setSeekFeedback(null);
      }, 650);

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
        // Off-center single taps cleanly toggle controls visibility & close menus without pausing playback
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          setShowSpeedMenu(false);
          setShowQualityMenu(false);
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
      const vid = videoRef.current;
      setPlaybackRate(nextRate);
      if (vid) vid.playbackRate = nextRate;
      setShowSpeedMenu(false);
      setShowQualityMenu(false);
      triggerHaptic('light', hapticsEnabled);
      scheduleHideControls();
    },
    [hapticsEnabled, scheduleHideControls]
  );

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

  const normalizedDocumentSourceUrl = media.directStreamUrl || effectiveMaterialUrl;
  const isOfficeDoc =
    !isCloudUrl && /\.(docx?|pptx?|xlsx?|rtf|odt|ods|odp)(?:$|[?#&%])/i.test(normalizedDocumentSourceUrl);

  const embeddableDocumentUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : media.type === 'document' && media.viewerUrl
    ? media.viewerUrl
    : toEmbeddableDriveUrl(normalizedDocumentSourceUrl, true);

  const isGoogleDrivePdfDocument =
    isDocumentMaterial && !isCloudUrl && media.type === 'gdrive' && Boolean(embeddableDocumentUrl);

  const canvasPdfSourceUrl =
    !isDocumentMaterial || isOfficeDoc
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
    setPdfAutoFallbackToDrive(!isCloudUrl);
    setPdfIframeLoaded(false);
    setPdfIframeSlow(false);
    setLargePdfAutoInfo(null);
    setPdfMetaSettled(false);
  }, [material.id, rawMaterialUrl, isCloudUrl]);

  // Real-time automatic download for PDFs too large to preview (> 24 MB)
  useEffect(() => {
    if (!isDocumentMaterial || isCloudUrl || !rawMaterialUrl || media.isFolder) {
      setPdfMetaSettled(true);
      return;
    }
    if (driveAccessToken && !pdfTicketReady) {
      const waitFallback = window.setTimeout(() => {
        setPdfMetaSettled(true);
      }, 450);
      return () => window.clearTimeout(waitFallback);
    }

    let active = true;
    const pdfKey = `${material.id}:${rawMaterialUrl}`;

    const applyMetaResult = (meta: { totalBytes: number; tooLargeForPreview: boolean } | null) => {
      if (!active) return;
      setPdfMetaSettled(true);
      if (meta?.tooLargeForPreview) {
        const shouldTriggerNow = autoDownloadedPdfKeyRef.current !== pdfKey;
        if (shouldTriggerNow) {
          autoDownloadedPdfKeyRef.current = pdfKey;
        }
        const dlRes = shouldTriggerNow
          ? triggerRealtimeStreamDownload(material, {
              ticket: pdfStreamTicket || undefined,
              sizeBytes: meta.totalBytes
            })
          : null;
        const displayFilename = dlRes?.filename || `${material.title}.pdf`;
        setLargePdfAutoInfo({
          totalBytes: meta.totalBytes,
          filename: displayFilename,
          allowPreviewOverride: false
        });
        if (shouldTriggerNow && dlRes?.ok) {
          showToast(
            dlRes.message || `PDF too large to preview — downloading "${displayFilename}"...`,
            'success'
          );
        }
      }
    };

    const syncMeta = getCachedPdfMetaSync(rawMaterialUrl);
    if (syncMeta) {
      applyMetaResult(syncMeta);
      return;
    }

    // Allow a brief 450ms head-start so ultra-fast /api/pdf/meta catches oversized PDFs before mounting Drive iframe
    const graceTimer = window.setTimeout(() => {
      if (active) setPdfMetaSettled(true);
    }, 450);

    void fetchPdfMeta(rawMaterialUrl, {
      fileId: media.fileId,
      resourceKey: media.resourceKey,
      ticket: pdfStreamTicket || undefined
    }).then((meta) => {
      window.clearTimeout(graceTimer);
      applyMetaResult(meta);
    });

    return () => {
      active = false;
      window.clearTimeout(graceTimer);
    };
  }, [
    driveAccessToken,
    isCloudUrl,
    isDocumentMaterial,
    material,
    media.fileId,
    media.isFolder,
    media.resourceKey,
    pdfStreamTicket,
    pdfTicketReady,
    rawMaterialUrl,
    showToast
  ]);

  useEffect(() => {
    if (
      !isDocumentMaterial ||
      !embeddableDocumentUrl ||
      pdfIframeLoaded ||
      (largePdfAutoInfo && !largePdfAutoInfo.allowPreviewOverride)
    ) {
      setPdfIframeSlow(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPdfIframeSlow(true);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [
    embeddableDocumentUrl,
    isDocumentMaterial,
    largePdfAutoInfo,
    pdfAutoFallbackToDrive,
    pdfIframeLoaded
  ]);

  const handlePdfCanvasFailure = useCallback(() => {
    if (embeddableDocumentUrl) {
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
    if (mpegtsPlayerRef.current) {
      try {
        mpegtsPlayerRef.current.pause();
        mpegtsPlayerRef.current.unload();
        mpegtsPlayerRef.current.detachMediaElement();
        mpegtsPlayerRef.current.destroy();
      } catch {}
      mpegtsPlayerRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
      } catch {}
    }
    if (pdfIframeRef.current) {
      try {
        pdfIframeRef.current.src = 'about:blank';
      } catch {}
    }
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    onClose();
  }, [hapticsEnabled, markManualCloseAndSave, onClose, soundEnabled]);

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
    : !isVideoLecture && isOldUi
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
        margin: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 0,
        overflow: 'hidden',
        backgroundColor: '#090d16',
        border: 'none',
        boxShadow: 'none',
        zIndex: 2147483647,
        color: '#ffffff'
      }
    : isVideoLecture
    ? {
        position: 'relative',
        width: 'min(98vw, calc(94dvh * 16 / 9), 1840px)',
        maxWidth: '1840px',
        height: 'auto',
        maxHeight: '94dvh',
        margin: 'auto',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: isOldUi ? '18px' : 0,
        overflow: 'hidden',
        backgroundColor: isOldUi ? '#06070a' : '#000000',
        border: isOldUi ? '1px solid rgba(255, 255, 255, 0.14)' : 'none',
        boxShadow: isOldUi ? '0 28px 72px rgba(0, 0, 0, 0.88)' : 'none',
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
        if (e.target === e.currentTarget && !isFullscreen && !isRotatedLandscape && !(isOldUi && !isVideoLecture)) {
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
          isFullscreen || isRotatedLandscape || (isOldUi && !isVideoLecture)
            ? 2147483647
            : 2147483645,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding:
          isFullscreen || isRotatedLandscape || (isOldUi && !isVideoLecture)
            ? '0px'
            : isVideoLecture
            ? '10px'
            : '12px',
        boxSizing: 'border-box',
        backgroundColor: isVideoLecture
          ? isFullscreen || isRotatedLandscape
            ? '#000000'
            : isOldUi
            ? 'rgba(4, 6, 10, 0.86)'
            : 'rgba(5, 6, 9, 0.82)'
          : isOldUi
          ? '#090d16'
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
        {isPlatformEmbed && media.viewerUrl ? (
          /* UNIVERSAL PLATFORM EMBED STAGE (Vimeo, Dailymotion, Loom, Streamable, Wistia, Twitch, Bunny, Mega, Box, Canva, Figma, Google Forms, Archive.org, Spotify, etc.) */
          <div className="flex-1 min-h-0 w-full h-full flex flex-col bg-white dark:bg-[#0B0F19]">
            <div className="h-12 px-3.5 sm:px-4 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0B0F1A]/95 border-b border-black/[0.08] dark:border-white/10 shrink-0 z-30">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <h2 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-white truncate">
                  {material.title}
                </h2>
                {media.providerLabel && (
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-[10px] font-bold text-sky-700 dark:text-sky-300 shrink-0">
                    {media.providerLabel}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {openDirectLinkUrl && (
                  <a
                    href={openDirectLinkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in new tab"
                    className="no-liquid h-8 px-2.5 rounded-full bg-sky-500/15 hover:bg-sky-500 text-sky-700 dark:text-sky-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Open</span>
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
            <div className="relative flex-1 min-h-0 w-full bg-black">
              <iframe
                key={`platform-embed-${media.viewerUrl}`}
                src={media.viewerUrl}
                title={material.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-none block bg-black"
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
          <div className="flex-1 w-full bg-[#F4F7FC] dark:bg-[#0D111B] flex flex-col">
            <div className="h-12 px-3.5 sm:px-4 flex items-center justify-between gap-2 border-b border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#0B0F1A]/95 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                {media.isFolder ? (
                  <FolderOpen className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                ) : (
                  <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                )}
                <h2 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-white truncate">
                  {inspectedUrlMeta?.title || material.title}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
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
                    className="no-liquid h-8 px-2.5 rounded-full bg-sky-500/15 hover:bg-sky-500 text-sky-700 dark:text-sky-300 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Open</span>
                  </a>
                )}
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
              <div className="relative flex-1 min-h-0 w-full bg-white dark:bg-[#0D111B]">
                <iframe
                  key={`web-embed-${openDirectLinkUrl}`}
                  src={openDirectLinkUrl}
                  title={inspectedUrlMeta?.title || material.title}
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-none block bg-white"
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
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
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
                      : 'This website restricts in-app framing. Tap below to open it directly in a new tab.'}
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
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs cursor-pointer transition"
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
          /* VIDEO STAGE: Old UI = YouTube Frosted Glass Player; Varom UI = Box-Free Floating ColorOS HUD */
          <div
            className={
              isOldUi
                ? 'old-ui-yt-stage-enter relative flex-1 min-h-0 w-full h-full flex flex-col bg-[#06070a] text-white'
                : 'relative flex-1 min-h-0 w-full h-full flex flex-col bg-black text-white'
            }
          >
            {youtubeEmbedUrl && (
              <div
                data-hud-control="true"
                onPointerDown={(e) => e.stopPropagation()}
                className="shrink-0 h-10 px-3 sm:px-4 bg-[#090d16] border-b border-white/10 flex items-center justify-between gap-2 z-40"
              >
                <h2 className="text-xs sm:text-sm font-semibold text-white truncate min-w-0">
                  {material.title}
                </h2>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="no-liquid w-7 h-7 rounded-full bg-white/10 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer transition shrink-0"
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
              className="study-video-wrapper relative w-full bg-black overflow-hidden select-none flex items-center justify-center"
              style={
                isFullscreen || isRotatedLandscape
                  ? {
                      width: '100%',
                      height: '100%',
                      flex: '1 1 0%',
                      backgroundColor: '#000000',
                      touchAction: directVideoSrc ? 'none' : 'auto'
                    }
                  : {
                      width: '100%',
                      aspectRatio: '16 / 9',
                      maxHeight: youtubeEmbedUrl ? 'calc(94dvh - 46px)' : '94dvh',
                      backgroundColor: '#000000',
                      touchAction: directVideoSrc ? 'none' : 'auto'
                    }
              }
            >
              {!youtubeEmbedUrl &&
                (isOldUi ? (
                  /* OLD UI: Frosted Glass Top Header (Clean — No YouTube Logo) */
                  <div
                    data-hud-control="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    className={`old-ui-yt-glass-top absolute top-0 inset-x-0 z-40 px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-3 transition-[opacity,transform] duration-200 ease-out ${
                      controlsVisible || !directVideoSrc || !isPlaying || videoError
                        ? 'opacity-100 translate-y-0 pointer-events-auto'
                        : 'opacity-0 -translate-y-2 pointer-events-none'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                        {material.title}
                      </h2>
                      {videoQuality !== 'auto' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono font-bold text-emerald-300 shrink-0">
                          {VIDEO_QUALITY_LABELS[videoQuality]}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {extractedDriveFileId && (
                        <button
                          type="button"
                          onClick={handleStreamInVlc}
                          aria-label="Stream in VLC"
                          title="Stream in VLC"
                          className="no-liquid inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full bg-orange-500/20 hover:bg-orange-500/35 border border-orange-400/40 text-orange-200 hover:text-white text-[11px] font-bold flex items-center justify-center cursor-pointer active:scale-90 transition"
                        >
                          <Tv className="w-3.5 h-3.5 text-orange-300 shrink-0" />
                          <span>Stream in VLC</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleClose}
                        aria-label="Close"
                        className="no-liquid w-8 h-8 rounded-full bg-white/12 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Black-Accent Feathered Blur Top Scrim (Improves readability without purple tint) */}
                    <div
                      className={`video-player-scrim-top pointer-events-none absolute inset-x-0 top-0 h-24 z-20 transition-opacity duration-300 ${
                        controlsVisible || !directVideoSrc || !isPlaying || videoError ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Freely Floating Top Header: Lecture Title + Stream in VLC + Close Icon */}
                    <div
                      data-hud-control="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`absolute top-3 inset-x-3.5 sm:inset-x-5 z-40 flex items-center justify-between gap-3 transition-[opacity,transform] duration-200 ease-out ${
                        controlsVisible || !directVideoSrc || !isPlaying || videoError
                          ? 'opacity-100 translate-y-0 pointer-events-auto'
                          : 'opacity-0 -translate-y-2 pointer-events-none'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                        <h2 className="text-xs sm:text-sm font-bold text-white/95 truncate">
                          {material.title}
                        </h2>
                        {videoQuality !== 'auto' && (
                          <span className={`text-[11px] font-mono font-bold shrink-0 ${ctrlAccentTextClass}`}>
                            {VIDEO_QUALITY_LABELS[videoQuality]}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {extractedDriveFileId && (
                          <button
                            type="button"
                            onClick={handleStreamInVlc}
                            aria-label="Stream in VLC"
                            title="Stream in VLC"
                            className="no-liquid inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-500/20 hover:bg-orange-500/35 border border-orange-400/40 text-orange-200 hover:text-white text-[11px] font-bold drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] cursor-pointer active:scale-90 transition"
                          >
                            <Tv className="w-3.5 h-3.5 text-orange-300 shrink-0" />
                            <span>Stream in VLC</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleClose}
                          aria-label="Close"
                          className="no-liquid p-1.5 bg-transparent border-none shadow-none text-white hover:text-rose-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                        >
                          <X className="w-6 h-6" />
                        </button>
                      </div>
                    </div>
                  </>
                ))}

              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-black gap-2.5">
                  <div
                    className={`w-11 h-11 rounded-full border-2 border-white/25 ${
                      isOldUi ? 'border-t-emerald-400' : ctrlSpinnerClass
                    } animate-spin`}
                  />
                  <span className="text-xs font-mono font-bold text-white/85 tabular-nums">
                    {cloudLoadProgressPct > 0 ? `Loading ${cloudLoadProgressPct}%` : 'Loading...'}
                  </span>
                </div>
              ) : cloudLoadError ? (
                <div className="flex flex-col items-center justify-center h-full bg-black gap-3 px-4 text-center">
                  <AlertCircle className="w-8 h-8 text-rose-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]" />
                  <p className="text-xs font-medium text-white/85 max-w-xs">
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
                    className="no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer active:scale-95 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : (isResolvingBackend || !backendResolveSettled || !workerProbeDone || isBuffering) &&
                !directVideoSrc &&
                !driveIframeFallback &&
                !externalIframeFallback ? (
                <div className="pointer-events-none w-full h-full flex flex-col items-center justify-center bg-black gap-3 px-4">
                  <div className={`w-11 h-11 rounded-full border-2 border-white/20 ${ctrlSpinnerClass} animate-spin`} />
                  <span className="text-[11px] font-mono font-medium tracking-wide text-white/75 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                    Loading...
                  </span>
                </div>
              ) : driveDirectLoading && !directVideoSrc && !driveIframeFallback && !externalIframeFallback ? (
                <div className="pointer-events-none w-full h-full flex flex-col items-center justify-center bg-black gap-2.5 px-4">
                  <div className={`w-11 h-11 rounded-full border-2 border-white/20 ${ctrlSpinnerClass} animate-spin`} />
                  <span className="text-xs font-mono font-bold text-white/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                    Loading...
                  </span>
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
                    className="absolute bottom-3 left-3 z-30 flex items-center gap-2.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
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
                      className="no-liquid p-2 bg-black/60 hover:bg-black/85 rounded-full border border-white/15 text-white/90 hover:text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleStreamInVlc}
                      aria-label="Open in VLC"
                      title="Open in VLC"
                      className="no-liquid p-2 bg-black/60 hover:bg-black/85 rounded-full border border-white/15 text-orange-300 hover:text-orange-200 flex items-center justify-center cursor-pointer active:scale-90 transition"
                    >
                      <Tv className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (driveDirectError || videoError) && !directVideoSrc ? (
                isOldUi ? (
                  <div className="flex flex-col items-center justify-center w-full h-full bg-[#06070a] p-4">
                    <div className="old-ui-yt-glass-pill rounded-2xl px-6 py-5 flex flex-col items-center gap-4 max-w-xs text-center">
                      <AlertCircle className="w-8 h-8 text-amber-400" />
                      <p className="text-xs font-medium text-white/85">
                        Stream paused or blocked. Retry or switch player.
                      </p>
                      <div className="flex items-center justify-center gap-3">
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
                          title="Retry"
                          className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer active:scale-90 transition"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        {isDriveVideo && extractedDriveFileId && (
                          <button
                            type="button"
                            data-hud-control="true"
                            onClick={() => {
                              setVideoError(false);
                              setDriveDirectError(false);
                              setDriveIframeFallback(true);
                            }}
                            aria-label="Play in Drive Player"
                            title="Play in Drive Player"
                            className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-sky-500/40 text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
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
                              void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL).then((ok) => {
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
                            className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-emerald-500/40 text-emerald-300 flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-50 transition"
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
                            className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-orange-500/40 text-orange-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
                          >
                            <Tv className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center w-full h-full bg-black gap-5">
                    <AlertCircle className="w-8 h-8 text-amber-400 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]" />
                    <div className="flex items-center gap-6">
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
                        className="no-liquid p-2 bg-transparent border-none shadow-none text-white hover:text-sky-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                      >
                        <RefreshCw className="w-6 h-6" />
                      </button>
                      {isDriveVideo && extractedDriveFileId && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={() => {
                            setVideoError(false);
                            setDriveDirectError(false);
                            setDriveIframeFallback(true);
                          }}
                          aria-label="Play in Drive Player"
                          title="Play in Drive Player"
                          className="no-liquid p-2 bg-transparent border-none shadow-none text-sky-300 hover:text-sky-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                        >
                          <ExternalLink className="w-6 h-6" />
                        </button>
                      )}
                      {isDriveVideo && !driveAccessToken && (
                        <button
                          type="button"
                          data-hud-control="true"
                          disabled={isDriveSigningIn}
                          onClick={() => {
                            void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL).then((ok) => {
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
                          className="no-liquid p-2 bg-transparent border-none shadow-none text-emerald-300 hover:text-emerald-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-50 transition"
                        >
                          <KeyRound className={`w-6 h-6 ${isDriveSigningIn ? 'animate-pulse' : ''}`} />
                        </button>
                      )}
                      {extractedDriveFileId && (
                        <button
                          type="button"
                          data-hud-control="true"
                          onClick={handleStreamInVlc}
                          aria-label="VLC"
                          className="no-liquid p-2 bg-transparent border-none shadow-none text-orange-300 hover:text-orange-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                        >
                          <Tv className="w-6 h-6" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              ) : directVideoSrc ? (
                <>
                  {/* GPU-Accelerated HTML5 <video> Pipeline (Native MP4/WebM + mpegts.js MSE for MPEG-TS) */}
                  <video
                    key={
                      useMpegTsMseMode
                        ? `${material.id}-mse-${streamReloadNonce}-${videoQuality}-${qualitySwitchGen}`
                        : useHlsMode
                        ? `${material.id}-hls-${streamReloadNonce}-${useHlsProxyFallback ? 'proxy' : 'direct'}`
                        : `${material.id}-${directVideoSrc}`
                    }
                    ref={videoRef}
                    src={useMpegTsMseMode || useHlsMode ? undefined : directVideoSrc}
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

                      // If a cached Exclusive Content blob failed (e.g. partial/unsupported container),
                      // evict it permanently and fall straight back to live HTTP 206 streaming!
                      if (exclusiveCachedBlobUrl && directVideoSrc === exclusiveCachedBlobUrl) {
                        void invalidateExclusiveVideoBlob(rawMaterialUrl);
                        setExclusiveCachedBlobUrl('');
                        setVideoError(false);
                        setIsBuffering(true);
                        return;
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
                                  `Private Google Drive file — tap the Key icon to sign in (${DEFAULT_DRIVE_GMAIL})`,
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
                                  `Private Google Drive file — tap the Key icon to sign in (${DEFAULT_DRIVE_GMAIL})`,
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
                      // Direct external video URL blocked by CORS/hotlink -> retry once cleanly via /api/media/proxy
                      if (
                        !isDriveVideo &&
                        !isCloudUrl &&
                        !useExternalMediaProxy &&
                        (media.type === 'video' || media.type === 'external') &&
                        isSafeHttpUrl(media.directStreamUrl || effectiveMaterialUrl) &&
                        isSameOriginDriveBackendLikelyAvailable()
                      ) {
                        setUseExternalMediaProxy(true);
                        setVideoError(false);
                        setIsBuffering(true);
                        return;
                      }
                      // External non-Drive video webpage/embed link failed in <video> -> seamlessly switch to embedded iframe player
                      if (
                        !isDriveVideo &&
                        !isCloudUrl &&
                        media.type === 'external' &&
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

                  {isOldUi ? (
                    <>
                      {/* OLD UI ONLY: YouTube Frosted Glass Skip Ripple */}
                      {seekFeedback && (
                        <div
                          key={seekFeedback.key}
                          className={`old-ui-yt-skip-ripple pointer-events-none absolute inset-y-0 z-20 w-[42%] flex flex-col items-center justify-center gap-1.5 ${
                            seekFeedback.side === 'left'
                              ? 'left-0 rounded-r-[999px]'
                              : 'right-0 rounded-l-[999px]'
                          }`}
                        >
                          {seekFeedback.side === 'left' ? (
                            <RotateCcw className="w-7 h-7 text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]" />
                          ) : (
                            <RotateCw className="w-7 h-7 text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]" />
                          )}
                          <span className="text-xs font-semibold text-white tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                            {seekFeedback.side === 'left'
                              ? `-${seekFeedback.amount} seconds`
                              : `+${seekFeedback.amount} seconds`}
                          </span>
                        </div>
                      )}

                      {/* OLD UI ONLY: Frosted Glass Vertical Brightness / Volume OSD */}
                      {verticalOsd && (
                        <div
                          className={`old-ui-yt-glass-pill pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 rounded-2xl px-2.5 py-3 flex flex-col items-center gap-2 ${
                            verticalOsd.kind === 'brightness' ? 'left-4 sm:left-6' : 'right-4 sm:right-6'
                          }`}
                        >
                          {verticalOsd.kind === 'brightness' ? (
                            <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                          ) : verticalOsd.percent === 0 ? (
                            <VolumeX
                              className={`w-4 h-4 shrink-0 ${
                                isAarambhPurpleTheme ? 'text-purple-400' : 'text-emerald-400'
                              }`}
                            />
                          ) : (
                            <Volume2 className="w-4 h-4 text-white shrink-0" />
                          )}
                          <div className="relative w-1.5 h-24 rounded-full bg-white/20 overflow-hidden">
                            <div
                              className={`absolute inset-x-0 bottom-0 rounded-full ${
                                verticalOsd.kind === 'brightness'
                                  ? 'bg-amber-300'
                                  : isAarambhPurpleTheme
                                  ? 'bg-gradient-to-t from-purple-500 to-fuchsia-300'
                                  : 'bg-white'
                              }`}
                              style={{
                                height: '100%',
                                transformOrigin: 'bottom center',
                                transform: `scaleY(${Math.max(0.04, verticalOsd.percent / 100)})`,
                                willChange: 'transform'
                              }}
                            />
                          </div>
                          <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                            {verticalOsd.percent}%
                          </span>
                        </div>
                      )}

                      {/* OLD UI ONLY: Buffering Spinner inside subtle glass ring */}
                      {isBuffering && !videoError && (
                        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 px-4">
                          <div className="old-ui-yt-glass-disc w-14 h-14 rounded-full flex items-center justify-center">
                            <div
                              className={`w-8 h-8 rounded-full border-2 border-white/25 animate-spin ${
                                isAarambhPurpleTheme ? 'border-t-purple-400' : 'border-t-emerald-400'
                              }`}
                            />
                          </div>
                          <span className="old-ui-yt-glass-pill px-3 py-1 rounded-full text-[11px] font-mono font-medium text-white/90">
                            {BUFFER_PHASE_LABELS[bufferPhase] || 'Loading...'}
                          </span>
                        </div>
                      )}

                      {/* OLD UI ONLY: Glass Error Card */}
                      {videoError && (
                        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
                          <div className="old-ui-yt-glass-pill rounded-2xl px-6 py-5 flex flex-col items-center gap-4 max-w-xs text-center">
                            <AlertCircle className="w-8 h-8 text-amber-400" />
                            <p className="text-xs font-medium text-white/85">
                              Playback interrupted. Retry or switch stream source.
                            </p>
                            <div className="flex items-center justify-center gap-3">
                              <button
                                type="button"
                                data-hud-control="true"
                                onClick={() => {
                                  if (exclusiveCachedBlobUrl) {
                                    void invalidateExclusiveVideoBlob(rawMaterialUrl);
                                    setExclusiveCachedBlobUrl('');
                                  }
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
                                className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer active:scale-90 transition"
                              >
                                <RefreshCw className="w-4 h-4" />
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
                                  className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-sky-500/40 text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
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
                                    void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL).then((ok) => {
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
                                  className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-emerald-500/40 text-emerald-300 flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-50 transition"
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
                                  className="no-liquid w-10 h-10 rounded-full bg-white/12 hover:bg-orange-500/40 text-orange-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
                                >
                                  <Tv className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* OLD UI ONLY: Center Frosted Glass YouTube Play/Pause Disc */}
                      {!videoError && upNextCountdown === null && (
                        <div
                          data-hud-control="true"
                          onPointerDown={(e) => e.stopPropagation()}
                          className={`absolute inset-0 z-20 flex items-center justify-center pointer-events-none transition-opacity duration-200 ${
                            controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={handleTogglePlay}
                            aria-label={isPlaying ? 'Pause' : 'Play'}
                            className={`old-ui-yt-glass-disc no-liquid w-14 h-14 sm:w-16 sm:h-16 rounded-full text-white hover:scale-110 active:scale-95 flex items-center justify-center cursor-pointer transition-transform ${
                              controlsVisible || !isPlaying
                                ? isBuffering
                                  ? 'opacity-0 pointer-events-none'
                                  : 'pointer-events-auto'
                                : 'pointer-events-none'
                            }`}
                          >
                            {isPlaying ? (
                              <Pause className="w-6 h-6 sm:w-7 sm:h-7 fill-current" />
                            ) : (
                              <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current ml-0.5" />
                            )}
                          </button>
                        </div>
                      )}

                      {/* OLD UI ONLY: Seamless Up Next Transition Card */}
                      {!videoError && upNextCountdown !== null && nextLecture && (
                        <div
                          data-hud-control="true"
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute inset-0 z-30 flex items-center justify-center px-4 bg-black/55 backdrop-blur-sm"
                        >
                          <div
                            className={`w-full max-w-sm rounded-2xl p-4 sm:p-5 bg-neutral-950/95 border shadow-2xl space-y-3 ${
                              isAarambhPurpleTheme ? 'border-purple-400/35' : 'border-white/15'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-bold uppercase tracking-wider ${
                                  isAarambhPurpleTheme ? 'text-purple-300' : 'text-emerald-300'
                                }`}
                              >
                                Up Next in {upNextCountdown}s
                              </span>
                            </div>
                            <p className="text-sm sm:text-base font-bold text-white line-clamp-2 leading-snug">
                              {nextLecture.title}
                            </p>
                            <div className="flex items-center gap-2.5 pt-1">
                              <button
                                type="button"
                                onClick={handleTransitionToNextLecture}
                                className={`no-liquid flex-1 py-2 px-3.5 rounded-xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition ${
                                  isAarambhPurpleTheme
                                    ? 'bg-purple-600 hover:bg-purple-500'
                                    : 'bg-emerald-600 hover:bg-emerald-500'
                                }`}
                              >
                                <SkipForward className="w-4 h-4" />
                                <span>Play Now</span>
                              </button>
                              <button
                                type="button"
                                onClick={cancelUpNextCountdown}
                                className="no-liquid py-2 px-3.5 rounded-xl font-semibold text-xs sm:text-sm text-white/85 hover:text-white bg-white/10 hover:bg-white/15 cursor-pointer active:scale-95 transition"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* OLD UI ONLY: YouTube Floating Frosted Glass Bottom Dock */}
                      <div
                        data-hud-control="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className={`absolute bottom-2 sm:bottom-3.5 inset-x-2.5 sm:inset-x-4 z-30 transition-[opacity,transform] duration-200 ease-out ${
                          controlsVisible || isScrubbing || !isPlaying
                            ? 'opacity-100 translate-y-0 pointer-events-auto'
                            : 'opacity-0 translate-y-3 pointer-events-none'
                        }`}
                      >
                        <div
                          className={`old-ui-yt-glass-dock rounded-2xl px-3 sm:px-4 pt-1.5 pb-2 space-y-1 ${
                            isAarambhPurpleTheme
                              ? 'border border-purple-400/25 shadow-[0_12px_36px_rgba(88,28,135,0.32)]'
                              : ''
                          }`}
                        >
                          {/* Full-Width Interactive Scrubber */}
                          {(() => {
                            const activePreviewTime = isScrubbing ? scrubPreviewTime : hoverScrubTime;
                            const scrubDur = effectiveTotalDuration > 0 ? effectiveTotalDuration : lastKnownDurationRef.current;
                            return (
                              <div
                                ref={scrubberTrackRef}
                                role="slider"
                                aria-label="Timeline"
                                aria-valuemin={0}
                                aria-valuemax={Math.round(scrubDur || 0)}
                                aria-valuenow={Math.round(effectiveTime || 0)}
                                onPointerDown={handleScrubberPointerDown}
                                onPointerMove={handleScrubberPointerMove}
                                onPointerUp={handleScrubberPointerUp}
                                onPointerCancel={handleScrubberPointerCancel}
                                onPointerLeave={() => setHoverScrubTime(null)}
                                style={{ touchAction: 'none' }}
                                className="relative w-full h-8 flex items-center cursor-pointer group select-none"
                              >
                                {activePreviewTime !== null && scrubDur > 0 && (
                                  <span
                                    className="old-ui-yt-glass-pill pointer-events-none absolute -top-8 -translate-x-1/2 px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold text-white tabular-nums whitespace-nowrap shadow-lg"
                                    style={{
                                      left: `${Math.max(
                                        6,
                                        Math.min(94, ((activePreviewTime || 0) / scrubDur) * 100)
                                      )}%`
                                    }}
                                  >
                                    {formatTime(activePreviewTime || 0)}
                                  </span>
                                )}

                                <div
                                  className={`relative w-full rounded-full bg-white/25 overflow-hidden transition-[height] duration-150 ${
                                    isScrubbing ? 'h-[6px]' : 'h-[3.5px] group-hover:h-[5px]'
                                  }`}
                                >
                                  <div
                                    className="absolute inset-0 bg-white/35"
                                    style={{
                                      transformOrigin: 'left center',
                                      transform: `scaleX(${Math.max(0, Math.min(1, bufferedPct / 100))})`,
                                      willChange: 'transform'
                                    }}
                                  />
                                  <div
                                    className={`absolute inset-y-0 left-0 rounded-full ${
                                      isAarambhPurpleTheme
                                        ? 'bg-gradient-to-r from-purple-600 via-purple-400 to-fuchsia-300'
                                        : 'bg-emerald-400'
                                    }`}
                                    style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
                                  />
                                </div>

                                <div
                                  aria-hidden="true"
                                  className={`pointer-events-none absolute top-1/2 rounded-full transition-transform duration-150 ${
                                    isAarambhPurpleTheme
                                      ? 'bg-purple-200 shadow-[0_0_12px_rgba(192,132,252,0.95)]'
                                      : 'bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.85)]'
                                  } ${
                                    isScrubbing
                                      ? 'w-3.5 h-3.5 scale-110'
                                      : 'w-2.5 h-2.5 scale-90 group-hover:scale-125'
                                  }`}
                                  style={{
                                    left: `${Math.max(0, Math.min(100, progressPct))}%`,
                                    transform: 'translate3d(-50%, -50%, 0)'
                                  }}
                                />
                              </div>
                            );
                          })()}

                          {/* YouTube Controls Row */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
                              <button
                                type="button"
                                onClick={handleTogglePlay}
                                aria-label={isPlaying ? 'Pause' : 'Play'}
                                className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                              >
                                {isPlaying ? (
                                  <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                                ) : (
                                  <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current ml-0.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleSeekBy(-10)}
                                aria-label="Rewind 10 seconds"
                                title="Rewind 10s"
                                className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white/90 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleSeekBy(10)}
                                aria-label="Forward 10 seconds"
                                title="Forward 10s"
                                className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white/90 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                              >
                                <RotateCw className="w-4 h-4" />
                              </button>

                              {nextLecture && (
                                <button
                                  type="button"
                                  onClick={handleTransitionToNextLecture}
                                  aria-label={`Next lecture: ${nextLecture.title}`}
                                  title={`Next: ${nextLecture.title}`}
                                  className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white/90 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                                >
                                  <SkipForward className="w-4 h-4" />
                                </button>
                              )}

                              {/* Mute + Pointer-Capture Volume Track */}
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={handleToggleMute}
                                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                                  className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                                >
                                  {isMuted || volume === 0 ? (
                                    <VolumeX
                                      className={`w-4 h-4 ${
                                        isAarambhPurpleTheme ? 'text-purple-400' : 'text-emerald-400'
                                      }`}
                                    />
                                  ) : (
                                    <Volume2 className="w-4 h-4" />
                                  )}
                                </button>

                                <div
                                  ref={volumeTrackRef}
                                  role="slider"
                                  aria-label="Volume"
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={Math.round((isMuted ? 0 : volume) * 100)}
                                  onPointerDown={handleVolumePointerDown}
                                  onPointerMove={handleVolumePointerMove}
                                  onPointerUp={handleVolumePointerEnd}
                                  onPointerCancel={handleVolumePointerEnd}
                                  onLostPointerCapture={handleVolumePointerEnd}
                                  style={{ touchAction: 'none' }}
                                  className="hidden min-[400px]:flex relative w-14 sm:w-20 h-6 items-center cursor-pointer select-none"
                                >
                                  <div className="relative w-full h-1 rounded-full bg-white/25 overflow-hidden">
                                    <div
                                      className={`absolute inset-0 ${
                                        isAarambhPurpleTheme
                                          ? 'bg-gradient-to-r from-purple-500 via-purple-400 to-fuchsia-300'
                                          : 'bg-white'
                                      }`}
                                      style={{
                                        transformOrigin: 'left center',
                                        transform: `scaleX(${isMuted ? 0 : volume})`,
                                        willChange: 'transform'
                                      }}
                                    />
                                  </div>
                                  <div
                                    className={`pointer-events-none absolute top-1/2 w-2.5 h-2.5 rounded-full ${
                                      isAarambhPurpleTheme
                                        ? 'bg-purple-100 shadow-[0_0_8px_rgba(192,132,252,0.95)]'
                                        : 'bg-white shadow'
                                    }`}
                                    style={{
                                      left: `${(isMuted ? 0 : volume) * 100}%`,
                                      transform: 'translate3d(-50%, -50%, 0)'
                                    }}
                                  />
                                </div>
                              </div>

                              <span className="text-[11px] sm:text-xs font-mono font-medium text-white/90 tabular-nums whitespace-nowrap pl-1">
                                {formatTime(effectiveTime)} <span className="text-white/45">/</span>{' '}
                                {formatTime(effectiveTotalDuration)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                              {canSelectQuality && (
                                <div className="relative">
                                  {showQualityMenu && (
                                    <div className="old-ui-yt-glass-popover absolute bottom-10 right-0 z-40 flex flex-col gap-1 px-2.5 py-2 min-w-[84px] rounded-xl">
                                      {VIDEO_QUALITIES.map((q) => (
                                        <button
                                          key={q}
                                          type="button"
                                          onClick={() => handleSelectQuality(q)}
                                          className={`no-liquid px-2 py-1 rounded-lg text-[11px] font-mono tabular-nums flex items-center justify-between gap-2 cursor-pointer transition ${
                                            videoQuality === q
                                              ? 'bg-white/15 text-white font-bold'
                                              : 'text-white/80 hover:bg-white/10 hover:text-white'
                                          }`}
                                        >
                                          <span>{VIDEO_QUALITY_LABELS[q]}</span>
                                          {videoQuality === q && (
                                            <Check
                                              className={`w-3 h-3 ${
                                                isAarambhPurpleTheme
                                                  ? 'text-purple-400'
                                                  : 'text-emerald-400'
                                              }`}
                                            />
                                          )}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowQualityMenu((prev) => !prev);
                                      setShowSpeedMenu(false);
                                      scheduleHideControls();
                                    }}
                                    aria-label="Video Quality"
                                    className={`no-liquid px-2 py-1 rounded-lg bg-transparent hover:bg-white/12 flex items-center gap-1 cursor-pointer active:scale-90 transition ${
                                      videoQuality !== 'auto' ? 'text-white font-bold' : 'text-white/85'
                                    }`}
                                  >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                    <span className="text-[11px] font-mono font-semibold tabular-nums hidden sm:inline">
                                      {VIDEO_QUALITY_LABELS[videoQuality]}
                                    </span>
                                  </button>
                                </div>
                              )}

                              <div className="relative">
                                {showSpeedMenu && (
                                  <div className="old-ui-yt-glass-popover absolute bottom-10 right-0 z-40 flex flex-col gap-1 px-2.5 py-2 min-w-[74px] rounded-xl">
                                    {PLAYBACK_RATES.map((rate) => (
                                      <button
                                        key={rate}
                                        type="button"
                                        onClick={() => handleSelectRate(rate)}
                                        className={`no-liquid px-2 py-1 rounded-lg text-[11px] font-mono tabular-nums flex items-center justify-between gap-2 cursor-pointer transition ${
                                          playbackRate === rate
                                            ? 'bg-white/15 text-white font-bold'
                                            : 'text-white/80 hover:bg-white/10 hover:text-white'
                                        }`}
                                      >
                                        <span>{rate}x</span>
                                        {playbackRate === rate && (
                                          <Check
                                            className={`w-3 h-3 ${
                                              isAarambhPurpleTheme
                                                ? 'text-purple-400'
                                                : 'text-emerald-400'
                                            }`}
                                          />
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowSpeedMenu((prev) => !prev);
                                    setShowQualityMenu(false);
                                    scheduleHideControls();
                                  }}
                                  aria-label="Playback Speed"
                                  className={`no-liquid px-2 py-1 rounded-lg bg-transparent hover:bg-white/12 flex items-center gap-1 cursor-pointer active:scale-90 transition ${
                                    playbackRate !== 1 ? 'text-white font-bold' : 'text-white/85'
                                  }`}
                                >
                                  <Gauge className="w-3.5 h-3.5" />
                                  <span className="text-[11px] font-mono font-semibold tabular-nums">
                                    {playbackRate}x
                                  </span>
                                </button>
                              </div>

                              {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                                <button
                                  type="button"
                                  onClick={handleTogglePiP}
                                  aria-label="Picture in Picture"
                                  className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white/85 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition"
                                >
                                  <PictureInPicture2 className="w-4 h-4" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={handleToggleFullscreen}
                                aria-label="Fullscreen"
                                className="no-liquid p-1.5 rounded-lg bg-transparent hover:bg-white/12 text-white flex items-center justify-center cursor-pointer active:scale-90 transition"
                              >
                                {isFullscreen || isRotatedLandscape ? (
                                  <Minimize className="w-4 h-4 sm:w-5 sm:h-5" />
                                ) : (
                                  <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* VAROM UI: ColorOS 17 Luminous Double-Tap / ±10s Skip Feedback */}
                      {seekFeedback && (
                        <div
                          key={seekFeedback.key}
                          data-meteor-theme={meteorTheme}
                          className={`coloros17-skip-burst pointer-events-none absolute inset-y-0 z-20 w-[44%] flex flex-col items-center justify-center drop-shadow-[0_3px_16px_rgba(0,0,0,0.95)] ${
                            seekFeedback.side === 'left' ? 'left-0' : 'right-0'
                          }`}
                        >
                          <div className="relative flex items-center justify-center mb-1">
                            {seekFeedback.side === 'left' ? (
                              <RotateCcw
                                className={`w-8 h-8 ${
                                  isAarambhPurpleTheme
                                    ? 'text-purple-100 drop-shadow-[0_0_14px_rgba(192,132,252,0.95)]'
                                    : 'text-[#fffaf0] drop-shadow-[0_0_12px_rgba(255,232,190,0.85)]'
                                }`}
                              />
                            ) : (
                              <RotateCw
                                className={`w-8 h-8 ${
                                  isAarambhPurpleTheme
                                    ? 'text-purple-100 drop-shadow-[0_0_14px_rgba(192,132,252,0.95)]'
                                    : 'text-[#fffaf0] drop-shadow-[0_0_12px_rgba(255,232,190,0.85)]'
                                }`}
                              />
                            )}
                          </div>
                          <span
                            className={`text-xs font-mono font-bold tabular-nums ${
                              isAarambhPurpleTheme
                                ? 'text-purple-100 drop-shadow-[0_0_12px_rgba(192,132,252,0.92)]'
                                : 'text-[#fffaf0] drop-shadow-[0_0_10px_rgba(255,230,185,0.8)]'
                            }`}
                          >
                            {seekFeedback.side === 'left' ? `-${seekFeedback.amount}s` : `+${seekFeedback.amount}s`}
                          </span>
                        </div>
                      )}

                      {/* Freely Floating Vertical Brightness / Volume Indicator (Zero Pill Box) */}
                      {verticalOsd && (
                        <div
                          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 flex flex-col items-center justify-between gap-2 py-2 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] ${
                            verticalOsd.kind === 'brightness' ? 'left-5 sm:left-7' : 'right-5 sm:right-7'
                          }`}
                        >
                          {verticalOsd.kind === 'brightness' ? (
                            <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                          ) : verticalOsd.percent === 0 ? (
                            <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : (
                            <Volume2 className={`w-4 h-4 shrink-0 ${ctrlAccentLightTextClass}`} />
                          )}
                          <div className="relative w-1 h-24 rounded-full bg-white/25 overflow-hidden">
                            <div
                              className={`absolute inset-x-0 bottom-0 rounded-full ${
                                verticalOsd.kind === 'brightness' ? 'bg-amber-300' : ctrlVolumeFillClass
                              }`}
                              style={{
                                height: '100%',
                                transformOrigin: 'bottom center',
                                transform: `scaleY(${Math.max(0.04, verticalOsd.percent / 100)})`,
                                willChange: 'transform'
                              }}
                            />
                          </div>
                          <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                            {verticalOsd.percent}%
                          </span>
                        </div>
                      )}

                      {/* Pure SVG Buffering Ring + Buffer Initialization Status */}
                      {isBuffering && !videoError && (
                        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 px-4">
                          <div className={`w-11 h-11 rounded-full border-2 border-white/20 ${ctrlSpinnerClass} animate-spin`} />
                          <div className="flex items-center gap-1.5 text-[11px] font-mono font-medium tracking-wide text-white/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                            <span>{BUFFER_PHASE_LABELS[bufferPhase] || 'Loading...'}</span>
                          </div>
                        </div>
                      )}

                      {/* Freely Floating Recovery Icons (Zero Boxes) */}
                      {videoError && (
                        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/75 gap-5">
                          <AlertCircle className="w-8 h-8 text-amber-400 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]" />
                          <div className="flex items-center gap-6">
                            <button
                              type="button"
                              data-hud-control="true"
                              onClick={() => {
                                if (exclusiveCachedBlobUrl) {
                                  void invalidateExclusiveVideoBlob(rawMaterialUrl);
                                  setExclusiveCachedBlobUrl('');
                                }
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
                              className="no-liquid p-2 bg-transparent border-none shadow-none text-white hover:text-sky-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                            >
                              <RefreshCw className="w-6 h-6" />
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
                                className="no-liquid p-2 bg-transparent border-none shadow-none text-sky-300 hover:text-sky-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                              >
                                <ExternalLink className="w-6 h-6" />
                              </button>
                            )}
                            {isDriveVideo && !driveAccessToken && (
                              <button
                                type="button"
                                data-hud-control="true"
                                disabled={isDriveSigningIn}
                                onClick={() => {
                                  void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL).then((ok) => {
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
                                className="no-liquid p-2 bg-transparent border-none shadow-none text-emerald-300 hover:text-emerald-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 disabled:opacity-50 transition"
                              >
                                <KeyRound className={`w-6 h-6 ${isDriveSigningIn ? 'animate-pulse' : ''}`} />
                              </button>
                            )}
                            {extractedDriveFileId && (
                              <button
                                type="button"
                                data-hud-control="true"
                                onClick={handleStreamInVlc}
                                aria-label="VLC"
                                className="no-liquid p-2 bg-transparent border-none shadow-none text-orange-300 hover:text-orange-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                              >
                                <Tv className="w-6 h-6" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Freely Floating Center Play/Pause Button (Zero Boxes) */}
                      {!videoError && upNextCountdown === null && (
                        <div
                          data-hud-control="true"
                          onPointerDown={(e) => e.stopPropagation()}
                          className={`absolute inset-0 z-20 flex items-center justify-center pointer-events-none transition-opacity duration-200 ${
                            controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={handleTogglePlay}
                            aria-label={isPlaying ? 'Pause' : 'Play'}
                            className={`no-liquid p-3.5 bg-transparent border-none shadow-none ${ctrlCenterPlayShadowClass} hover:scale-110 flex items-center justify-center cursor-pointer active:scale-90 transition-transform ${
                              controlsVisible || !isPlaying
                                ? isBuffering
                                  ? 'opacity-0 pointer-events-none'
                                  : 'pointer-events-auto'
                                : 'pointer-events-none'
                            }`}
                          >
                            {isPlaying ? (
                              <Pause className="w-11 h-11 sm:w-12 sm:h-12 fill-current" />
                            ) : (
                              <Play className="w-11 h-11 sm:w-12 sm:h-12 fill-current ml-1" />
                            )}
                          </button>
                        </div>
                      )}

                      {/* Seamless Up Next Auto-Transition Card */}
                      {!videoError && upNextCountdown !== null && nextLecture && (
                        <div
                          data-hud-control="true"
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute inset-0 z-30 flex items-center justify-center px-4 bg-black/55 backdrop-blur-sm"
                        >
                          <div
                            className={`w-full max-w-sm rounded-2xl p-4 sm:p-5 bg-neutral-950/95 border shadow-2xl space-y-3 ${
                              isAarambhPurpleTheme ? 'border-purple-400/35' : 'border-white/15'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-bold uppercase tracking-wider ${
                                  isAarambhPurpleTheme ? 'text-purple-300' : 'text-sky-300'
                                }`}
                              >
                                Up Next in {upNextCountdown}s
                              </span>
                            </div>
                            <p className="text-sm sm:text-base font-bold text-white line-clamp-2 leading-snug">
                              {nextLecture.title}
                            </p>
                            <div className="flex items-center gap-2.5 pt-1">
                              <button
                                type="button"
                                onClick={handleTransitionToNextLecture}
                                className={`no-liquid flex-1 py-2 px-3.5 rounded-xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition ${
                                  isAarambhPurpleTheme
                                    ? 'bg-purple-600 hover:bg-purple-500'
                                    : 'bg-sky-600 hover:bg-sky-500'
                                }`}
                              >
                                <SkipForward className="w-4 h-4" />
                                <span>Play Now</span>
                              </button>
                              <button
                                type="button"
                                onClick={cancelUpNextCountdown}
                                className="no-liquid py-2 px-3.5 rounded-xl font-semibold text-xs sm:text-sm text-white/85 hover:text-white bg-white/10 hover:bg-white/15 cursor-pointer active:scale-95 transition"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Black-Accent Feathered Blur Bottom Scrim (Locks Scrubber Visibility Over Bright Slides) */}
                      <div
                        className={`video-player-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-32 z-20 transition-opacity duration-300 ${
                          controlsVisible || isScrubbing || !isPlaying ? 'opacity-100' : 'opacity-0'
                        }`}
                      />

                      {/* Box-Free Floating Bottom Playback Bar & Controls */}
                      <div
                        data-hud-control="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        className={`absolute bottom-2.5 sm:bottom-3.5 inset-x-3 sm:inset-x-6 z-30 flex justify-center pointer-events-none ${
                          controlsVisible || isScrubbing || !isPlaying
                            ? 'opacity-100 translate-y-0'
                            : 'opacity-0 translate-y-3'
                        }`}
                        style={{
                          transition:
                            'opacity 0.25s cubic-bezier(0.22, 1, 0.36, 1), transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)'
                        }}
                      >
                        <div
                          className={`w-full px-1 sm:px-3 py-0.5 ${
                            controlsVisible || isScrubbing || !isPlaying ? 'pointer-events-auto' : 'pointer-events-none'
                          }`}
                        >
                          {/* ColorOS 17 Living Flow — Slim Long Foggy Timeline Scrubber (Zero Effect at Start; Ignites When Video Plays) */}
                          {(() => {
                            const isLightSurging = isScrubbing || Boolean(seekFeedback);
                            const isEffectIgnited =
                              (isPlaying || isLightSurging) && effectiveTime > 0.08 && progressPct > 0.08;
                            const isEffectVisible =
                              isEffectIgnited || (effectiveTime > 0.25 && progressPct > 0.2);
                            const fogIgnitionOpacity = isEffectVisible
                              ? Math.min(1, progressPct / 2.2) * (isPlaying || isLightSurging ? 1 : 0.45)
                              : 0;
                            const activePreviewTime = isScrubbing ? scrubPreviewTime : hoverScrubTime;
                            const previewTextClass =
                              meteorTheme === 'purple' ? 'text-purple-100' : 'text-[#fffaf0]';
                            return (
                              <div className="flex items-center gap-2.5 sm:gap-3.5 w-full select-none">
                                <span
                                  className={`text-[11px] sm:text-xs font-mono font-semibold tabular-nums whitespace-nowrap drop-shadow-[0_1px_8px_rgba(0,0,0,1)] min-w-[38px] sm:min-w-[44px] text-left ${
                                    isAarambhPurpleTheme ? 'text-purple-100/95' : 'text-white/90'
                                  }`}
                                >
                                  {formatTime(effectiveTime)}
                                </span>

                                <div
                                  ref={scrubberTrackRef}
                                  role="slider"
                                  aria-label="Timeline"
                                  aria-valuemin={0}
                                  aria-valuemax={Math.round(effectiveTotalDuration || lastKnownDurationRef.current || 0)}
                                  aria-valuenow={Math.round(effectiveTime || 0)}
                                  onPointerDown={handleScrubberPointerDown}
                                  onPointerMove={handleScrubberPointerMove}
                                  onPointerUp={handleScrubberPointerUp}
                                  onPointerCancel={handleScrubberPointerCancel}
                                  onPointerLeave={() => setHoverScrubTime(null)}
                                  style={{ touchAction: 'none' }}
                                  className="relative flex-1 h-8 flex items-center cursor-pointer group select-none"
                                >
                                  {/* Live Drag / Hover Floating Timestamp Tooltip */}
                                  {activePreviewTime !== null &&
                                    (effectiveTotalDuration > 0 || lastKnownDurationRef.current > 0) && (
                                      <span
                                        className={`pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-black/80 border border-white/15 text-[11px] font-mono font-bold tabular-nums whitespace-nowrap shadow-lg ${previewTextClass}`}
                                        style={{
                                          left: `${Math.max(
                                            6,
                                            Math.min(
                                              94,
                                              ((activePreviewTime || 0) /
                                                (effectiveTotalDuration || lastKnownDurationRef.current)) *
                                                100
                                            )
                                          )}%`
                                        }}
                                      >
                                        {formatTime(activePreviewTime || 0)}
                                      </span>
                                    )}

                                  {/* Slim, Long Flowing Light-Fog Wake (Zero Effect at Starting Point; Ignites When Playback Starts) */}
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-8 overflow-hidden"
                                  >
                                    <div
                                      className="absolute top-1/2 w-0 h-0 transition-opacity duration-300"
                                      style={{
                                        left: `${progressPct}%`,
                                        opacity: fogIgnitionOpacity
                                      }}
                                    >
                                      {/* Subtle dark contrast veil behind the long fog */}
                                      <div className="coloros17-fog-shadow" />

                                      {/* Long, slim dispersed light-fog comet wake */}
                                      <div
                                        className="coloros17-long-fog"
                                        data-meteor-theme={meteorTheme}
                                        data-flowing={isEffectIgnited ? 'true' : 'false'}
                                        data-active={isLightSurging ? 'true' : 'false'}
                                      />

                                      {/* Continuous one-way gliding mist ribbons flowing smoothly off the lit tip */}
                                      <div
                                        className="coloros17-mist-ribbon"
                                        data-meteor-theme={meteorTheme}
                                        data-flowing={isEffectIgnited ? 'true' : 'false'}
                                      />
                                      <div
                                        className="coloros17-mist-ribbon"
                                        data-phase="b"
                                        data-meteor-theme={meteorTheme}
                                        data-flowing={isEffectIgnited ? 'true' : 'false'}
                                      />
                                    </div>
                                  </div>

                                  {/* Clean Outline-Free Slim Capsule Track */}
                                  <div
                                    data-meteor-theme={meteorTheme}
                                    className={`coloros17-scrubber-bar relative w-full rounded-full overflow-hidden transition-[height] duration-150 ${
                                      isLightSurging ? 'h-[7px]' : 'h-[5px] group-hover:h-[6px]'
                                    }`}
                                  >
                                    <div
                                      className="absolute inset-0 bg-white/25"
                                      style={{
                                        transformOrigin: 'left center',
                                        transform: `scaleX(${Math.max(0, Math.min(1, bufferedPct / 100))})`,
                                        willChange: 'transform'
                                      }}
                                    />
                                    <div
                                      className="coloros17-played-fill absolute inset-y-0 left-0 rounded-full"
                                      data-ignited={isEffectVisible ? 'true' : 'false'}
                                      data-active={isLightSurging && isEffectVisible ? 'true' : 'false'}
                                      data-meteor-theme={meteorTheme}
                                      style={{
                                        width: `${Math.max(0, Math.min(100, progressPct))}%`
                                      }}
                                    />
                                  </div>

                                  {/* Incandescent White Leading Tip (Zero Effect at Starting Point; Ignites on Play) */}
                                  <div
                                    aria-hidden="true"
                                    className="coloros17-meteor-nose"
                                    data-active={isLightSurging ? 'true' : 'false'}
                                    data-meteor-theme={meteorTheme}
                                    style={{
                                      left: `${progressPct}%`,
                                      opacity: fogIgnitionOpacity
                                    }}
                                  />
                                </div>

                                <span
                                  className={`text-[11px] sm:text-xs font-mono font-semibold tabular-nums whitespace-nowrap drop-shadow-[0_1px_8px_rgba(0,0,0,1)] min-w-[38px] sm:min-w-[44px] text-right ${
                                    isAarambhPurpleTheme ? 'text-purple-200/85' : 'text-white/80'
                                  }`}
                                >
                                  {formatTime(effectiveTotalDuration)}
                                </span>
                              </div>
                            );
                          })()}

                          {/* Clean & Intuitive Floating Controls Row (Zero Boxes / Pills) */}
                          <div className="flex items-center justify-between gap-2 pt-0.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.98)]">
                            {/* Left Group: -10s, Play/Pause, +10s, Mute + Pointer Volume Bar */}
                            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={() => handleSeekBy(-10)}
                                aria-label="Rewind 10 seconds"
                                title="Rewind 10s"
                                className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0`}
                              >
                                <RotateCcw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                              </button>

                              <button
                                type="button"
                                onClick={handleTogglePlay}
                                aria-label={isPlaying ? 'Pause' : 'Play'}
                                className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0`}
                              >
                                {isPlaying ? (
                                  <Pause className="w-5 h-5 fill-current" />
                                ) : (
                                  <Play className="w-5 h-5 fill-current ml-0.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleSeekBy(10)}
                                aria-label="Forward 10 seconds"
                                title="Forward 10s"
                                className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0`}
                              >
                                <RotateCw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                              </button>

                              {nextLecture && (
                                <button
                                  type="button"
                                  onClick={handleTransitionToNextLecture}
                                  aria-label={`Next lecture: ${nextLecture.title}`}
                                  title={`Next: ${nextLecture.title}`}
                                  className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0`}
                                >
                                  <SkipForward className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                </button>
                              )}

                              {/* Mute Button + Custom Pointer-Capture Volume Track */}
                              <div className="flex items-center gap-1.5 shrink-0 ml-0.5 sm:ml-1">
                                <button
                                  type="button"
                                  onClick={handleToggleMute}
                                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                                  className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0`}
                                >
                                  {isMuted || volume === 0 ? (
                                    <VolumeX className="w-4 h-4 text-rose-400" />
                                  ) : (
                                    <Volume2 className="w-4 h-4" />
                                  )}
                                </button>

                                <div
                                  ref={volumeTrackRef}
                                  role="slider"
                                  aria-label="Volume"
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={Math.round((isMuted ? 0 : volume) * 100)}
                                  onPointerDown={handleVolumePointerDown}
                                  onPointerMove={handleVolumePointerMove}
                                  onPointerUp={handleVolumePointerEnd}
                                  onPointerCancel={handleVolumePointerEnd}
                                  onLostPointerCapture={handleVolumePointerEnd}
                                  style={{ touchAction: 'none' }}
                                  className="relative w-12 sm:w-20 h-6 flex items-center cursor-pointer select-none"
                                >
                                  <div className="relative w-full h-1 rounded-full bg-white/30 overflow-hidden">
                                    <div
                                      className={`absolute inset-0 ${ctrlVolumeFillClass}`}
                                      style={{
                                        transformOrigin: 'left center',
                                        transform: `scaleX(${isMuted ? 0 : volume})`,
                                        willChange: 'transform'
                                      }}
                                    />
                                  </div>
                                  <div
                                    className={`pointer-events-none absolute top-1/2 w-2.5 h-2.5 rounded-full ${ctrlVolumeThumbClass}`}
                                    style={{
                                      left: `${(isMuted ? 0 : volume) * 100}%`,
                                      transform: 'translate3d(-50%, -50%, 0)'
                                    }}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Right Group: Quality, Speed, PiP, Fullscreen */}
                            <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                              {/* Video Quality Selector (Auto, 1080p, 720p, 480p, 360p, 240p) */}
                              {canSelectQuality && (
                                <div className="relative">
                                  {showQualityMenu && (
                                    <div className="absolute bottom-10 right-0 z-40 flex flex-col items-end gap-1.5 px-3 py-2 min-w-[78px] rounded-xl bg-black/75 backdrop-blur-xl border border-white/10 shadow-[0_12px_32px_rgba(0,0,0,0.8)]">
                                      {VIDEO_QUALITIES.map((q) => (
                                        <button
                                          key={q}
                                          type="button"
                                          onClick={() => handleSelectQuality(q)}
                                          className={`no-liquid py-0.5 bg-transparent border-none shadow-none text-[12px] font-mono tabular-nums flex items-center gap-1 cursor-pointer transition ${
                                            videoQuality === q
                                              ? `${ctrlAccentTextClass} font-black scale-105`
                                              : 'text-white/85 font-semibold hover:text-white'
                                          }`}
                                        >
                                          {videoQuality === q && <Check className="w-3 h-3" />}
                                          <span>{VIDEO_QUALITY_LABELS[q]}</span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowQualityMenu((prev) => !prev);
                                      setShowSpeedMenu(false);
                                      scheduleHideControls();
                                    }}
                                    aria-label="Video Quality"
                                    className={`no-liquid p-1 bg-transparent border-none shadow-none flex items-center gap-1 cursor-pointer active:scale-90 transition ${
                                      videoQuality !== 'auto'
                                        ? ctrlButtonActiveClass
                                        : ctrlButtonHoverClass
                                    }`}
                                  >
                                    <SlidersHorizontal className="w-4 h-4" />
                                    <span className="text-[11px] font-mono font-bold tabular-nums">
                                      {VIDEO_QUALITY_LABELS[videoQuality]}
                                    </span>
                                  </button>
                                </div>
                              )}

                              {/* Floating Speed Selector */}
                              <div className="relative">
                                {showSpeedMenu && (
                                  <div className="absolute bottom-10 right-0 z-40 flex flex-col items-end gap-1.5 px-3 py-2 min-w-[68px] rounded-xl bg-black/75 backdrop-blur-xl border border-white/10 shadow-[0_12px_32px_rgba(0,0,0,0.8)]">
                                    {PLAYBACK_RATES.map((rate) => (
                                      <button
                                        key={rate}
                                        type="button"
                                        onClick={() => handleSelectRate(rate)}
                                        className={`no-liquid py-0.5 bg-transparent border-none shadow-none text-[12px] font-mono tabular-nums flex items-center gap-1 cursor-pointer transition ${
                                          playbackRate === rate
                                            ? `${ctrlAccentTextClass} font-black scale-105`
                                            : 'text-white/85 font-semibold hover:text-white'
                                        }`}
                                      >
                                        {playbackRate === rate && <Check className="w-3 h-3" />}
                                        <span>{rate}x</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowSpeedMenu((prev) => !prev);
                                    setShowQualityMenu(false);
                                    scheduleHideControls();
                                  }}
                                  aria-label="Playback Speed"
                                  className={`no-liquid p-1 bg-transparent border-none shadow-none flex items-center gap-1 cursor-pointer active:scale-90 transition ${
                                    playbackRate !== 1
                                      ? ctrlButtonActiveClass
                                      : ctrlButtonHoverClass
                                  }`}
                                >
                                  <Gauge className="w-4 h-4" />
                                  <span className="text-[11px] font-mono font-bold tabular-nums">
                                    {playbackRate}x
                                  </span>
                                </button>
                              </div>

                              {/* Picture-in-Picture */}
                              {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                                <button
                                  type="button"
                                  onClick={handleTogglePiP}
                                  aria-label="Picture in Picture"
                                  className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition`}
                                >
                                  <PictureInPicture2 className="w-4 h-4" />
                                </button>
                              )}

                              {/* Fullscreen (Forces Landscape Mode) */}
                              <button
                                type="button"
                                onClick={handleToggleFullscreen}
                                aria-label="Fullscreen"
                                className={`no-liquid p-1 bg-transparent border-none shadow-none ${ctrlButtonHoverClass} flex items-center justify-center cursor-pointer active:scale-90 transition`}
                              >
                                {isFullscreen || isRotatedLandscape ? (
                                  <Minimize className="w-5 h-5" />
                                ) : (
                                  <Maximize className="w-5 h-5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </>
              ) : youtubeEmbedUrl ? (
                <div className="relative w-full h-full bg-black overflow-hidden">
                  <iframe
                    key={youtubeEmbedUrl}
                    src={youtubeEmbedUrl}
                    title={material.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    loading="eager"
                    className="w-full h-full border-none block bg-black"
                  />
                </div>
              ) : externalIframeFallback && /^https?:\/\//i.test(rawMaterialUrl) ? (
                <div className="relative w-full h-full bg-black overflow-hidden">
                  <iframe
                    key={`ext-embed-${material.id}-${streamReloadNonce}`}
                    src={rawMaterialUrl}
                    title={material.title}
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
              ) : (
                <div className="flex flex-col items-center justify-center h-full bg-black gap-4 px-6 text-center">
                  <AlertCircle className="w-8 h-8 text-amber-400 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]" />
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      data-hud-control="true"
                      onClick={() => {
                        setVideoError(false);
                        setDirectDriveHtml5Failed(false);
                        setDriveIframeFallback(false);
                        setExternalIframeFallback(false);
                        setIsBuffering(true);
                        setStreamReloadNonce((n) => n + 1);
                      }}
                      aria-label="Retry"
                      className="no-liquid px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Retry</span>
                    </button>
                    {openDirectLinkUrl && (
                      <a
                        href={openDirectLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-hud-control="true"
                        className="no-liquid px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Open Link</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* PDF / DOCUMENT READER */
          <div
            className={`relative flex-1 min-h-0 w-full h-full flex flex-col ${
              isOldUi ? 'bg-[#090d16]' : 'bg-[#F4F7FC] dark:bg-[#111623]'
            }`}
          >
            {(isPhotoMaterial ||
              Boolean(cloudLoadError) ||
              (isCloudUrl && !resolvedCloudObjectUrl) ||
              (!isCloudUrl && pdfAutoFallbackToDrive) ||
              !canvasPdfSourceUrl) && (
              <div
                className={
                  isOldUi
                    ? 'h-12 px-3.5 sm:px-5 flex items-center justify-between gap-2 bg-[#090d16] border-b border-zinc-800/90 shrink-0 text-xs text-slate-100 z-30'
                    : 'h-12 px-3.5 sm:px-4 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0B0F1A]/95 border-b border-black/[0.08] dark:border-white/10 shrink-0 text-xs text-[#14171F] dark:text-slate-200 z-30'
                }
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText
                    className={`w-4 h-4 shrink-0 ${
                      isOldUi ? 'text-emerald-400' : 'text-sky-600 dark:text-sky-400'
                    }`}
                  />
                  <h2
                    className={`font-bold truncate ${
                      isOldUi ? 'text-white' : 'text-[#14171F] dark:text-white'
                    }`}
                  >
                    {material.title}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {openDirectLinkUrl && (
                    <a
                      href={openDirectLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open link in new tab"
                      title="Open Link"
                      className={
                        isOldUi
                          ? 'no-liquid h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-sky-300 hover:text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors'
                          : 'no-liquid h-8 px-2.5 rounded-full bg-sky-500/15 hover:bg-sky-500 text-sky-700 dark:text-sky-300 hover:text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer transition'
                      }
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline text-[11px]">Open Link</span>
                    </a>
                  )}

                  {!isPhotoMaterial && (
                    <button
                      type="button"
                      onClick={handleDirectDownloadInViewer}
                      aria-label="Download PDF directly"
                      title="Direct Download PDF"
                      className={
                        isOldUi
                          ? 'no-liquid h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/35 text-emerald-300 hover:text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors'
                          : 'no-liquid w-8 h-8 rounded-full bg-emerald-500/15 hover:bg-emerald-500 text-emerald-700 dark:text-emerald-300 hover:text-white flex items-center justify-center cursor-pointer transition'
                      }
                    >
                      <Download className="w-4 h-4" />
                      {isOldUi && <span className="hidden sm:inline text-[11px]">Download</span>}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      void handleToggleFullscreen();
                    }}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen document'}
                    title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen'}
                    className={
                      isOldUi
                        ? 'no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors'
                        : 'no-liquid w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-sky-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition'
                    }
                  >
                    {isFullscreen ? (
                      <Minimize className="w-4 h-4" />
                    ) : (
                      <Maximize className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close document"
                    title="Close PDF (Esc)"
                    className={
                      isOldUi
                        ? 'no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-rose-600 border border-zinc-700/80 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors'
                        : 'no-liquid w-8 h-8 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition'
                    }
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div
              className={`study-pdf-wrapper relative flex-1 min-h-0 w-full overflow-hidden ${
                isOldUi ? 'bg-[#0f1420]' : 'bg-[#F4F7FC] dark:bg-[#141926]'
              }`}
              data-pdf-wrapper="true"
            >
              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div
                  className={`h-full w-full flex flex-col items-center justify-center px-6 text-center select-none ${
                    isOldUi ? 'bg-[#0D121E]' : 'bg-[#F4F7FC] dark:bg-[#0D121E]'
                  }`}
                >
                  <div className="flex flex-col items-center gap-3">
                    <div
                      className={`w-8 h-8 rounded-full border-2 border-t-transparent animate-spin ${
                        isOldUi ? 'border-emerald-400' : 'border-sky-500 dark:border-sky-400'
                      }`}
                    />
                    <p
                      className={`text-xs font-medium ${
                        isOldUi ? 'text-slate-300' : 'text-[#5A6275] dark:text-slate-300'
                      }`}
                    >
                      {cloudLoadProgressPct > 0
                        ? `Loading PDF... ${cloudLoadProgressPct}%`
                        : 'Loading PDF...'}
                    </p>
                  </div>
                </div>
              ) : cloudLoadError ? (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-rose-500 dark:text-rose-400" />
                  <p
                    className={`text-sm font-bold ${
                      isOldUi ? 'text-white' : 'text-[#14171F] dark:text-white'
                    }`}
                  >
                    {cloudLoadError}
                  </p>
                </div>
              ) : isPhotoMaterial && (resolvedCloudObjectUrl || effectiveMaterialUrl) ? (
                <div
                  className={`w-full h-full flex items-center justify-center p-3 overflow-auto ${
                    isOldUi ? 'bg-[#0B0F19]' : 'bg-[#EEF2F9] dark:bg-[#0B0F19]'
                  }`}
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
              ) : isCloudUrl && canvasPdfSourceUrl ? (
                <MobilePdfCanvasViewer
                  key={canvasPdfSourceUrl}
                  src={canvasPdfSourceUrl}
                  cacheKey={pdfCacheKey}
                  title={material.title}
                  isOldUi={isOldUi}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={() => {
                    void handleToggleFullscreen();
                  }}
                  onDownload={handleDirectDownloadInViewer}
                  isDriveAuthMissing={!driveAccessToken}
                  isDriveSigningIn={isDriveSigningIn}
                  onUnlockDrive={() => {
                    void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                  }}
                  nativeViewerUrl={embeddableDocumentUrl || undefined}
                  onAutoFallback={embeddableDocumentUrl ? handlePdfCanvasFailure : undefined}
                  onClose={handleClose}
                />
              ) : largePdfAutoInfo && !largePdfAutoInfo.allowPreviewOverride ? (
                <div className="relative w-full h-full bg-[#0D121E] flex flex-col items-center justify-center px-6 text-center select-none">
                  <div className="max-w-sm w-full rounded-2xl border border-white/10 bg-white/[0.04] p-6 flex flex-col items-center gap-3.5 shadow-2xl">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                        isOldUi
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                          : 'bg-sky-500/15 text-sky-400 border border-sky-500/25'
                      }`}
                    >
                      <Download className="w-6 h-6 animate-bounce" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-white">
                        Large PDF ({(largePdfAutoInfo.totalBytes / (1024 * 1024)).toFixed(1)} MB)
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        This PDF is too large for browser preview, so it is downloading directly to
                        your device in real time.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleDirectDownloadInViewer}
                        className={`no-liquid px-4 py-2 rounded-full text-xs font-semibold text-white cursor-pointer transition inline-flex items-center gap-1.5 ${
                          isOldUi
                            ? 'bg-emerald-500 hover:bg-emerald-400'
                            : 'bg-sky-500 hover:bg-sky-400'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Again</span>
                      </button>
                      {embeddableDocumentUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLargePdfAutoInfo((prev) =>
                              prev ? { ...prev, allowPreviewOverride: true } : prev
                            )
                          }
                          className="no-liquid px-3.5 py-2 rounded-full text-xs font-medium text-slate-200 bg-white/10 hover:bg-white/15 cursor-pointer transition"
                        >
                          Try Preview Anyway
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : embeddableDocumentUrl && !pdfMetaSettled ? (
                <div className="relative w-full h-full bg-[#0D121E] flex flex-col items-center justify-center px-6 text-center select-none">
                  <div className="flex flex-col items-center gap-3">
                    <div
                      className={`w-8 h-8 rounded-full border-2 border-t-transparent animate-spin ${
                        isOldUi ? 'border-emerald-400' : 'border-sky-400'
                      }`}
                    />
                    <p className="text-xs font-medium text-slate-300">Loading PDF...</p>
                  </div>
                </div>
              ) : embeddableDocumentUrl ? (
                <div className="relative w-full h-full bg-[#141926] overflow-hidden">
                  <iframe
                    key={embeddableDocumentUrl}
                    ref={pdfIframeRef}
                    src={embeddableDocumentUrl}
                    title={material.title}
                    onLoad={() => {
                      setPdfIframeLoaded(true);
                      setPdfIframeSlow(false);
                    }}
                    className="w-full h-full border-none block bg-[#141926]"
                    allow="autoplay; fullscreen"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                  {!pdfIframeLoaded && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0D121E] px-6 text-center select-none">
                      <div className="flex flex-col items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-full border-2 border-t-transparent animate-spin ${
                            isOldUi ? 'border-emerald-400' : 'border-sky-400'
                          }`}
                        />
                        <p className="text-xs font-medium text-slate-300">Loading PDF...</p>
                        {pdfIframeSlow && (
                          <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                            {openDirectLinkUrl && (
                              <a
                                href={openDirectLinkUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="no-liquid px-3.5 py-1.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer transition inline-flex items-center gap-1.5"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Open Link</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={handleDirectDownloadInViewer}
                              className="no-liquid px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-medium text-xs cursor-pointer transition inline-flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download PDF</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : !pdfAutoFallbackToDrive && canvasPdfSourceUrl ? (
                <MobilePdfCanvasViewer
                  key={canvasPdfSourceUrl}
                  src={canvasPdfSourceUrl}
                  cacheKey={pdfCacheKey}
                  title={material.title}
                  isOldUi={isOldUi}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={() => {
                    void handleToggleFullscreen();
                  }}
                  onDownload={handleDirectDownloadInViewer}
                  isDriveAuthMissing={!driveAccessToken}
                  isDriveSigningIn={isDriveSigningIn}
                  onUnlockDrive={() => {
                    void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                  }}
                  nativeViewerUrl={embeddableDocumentUrl || undefined}
                  onAutoFallback={embeddableDocumentUrl ? handlePdfCanvasFailure : undefined}
                  onClose={handleClose}
                />
              ) : (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3.5">
                  <AlertCircle className="w-9 h-9 text-rose-400" />
                  <p className="text-sm font-bold text-white">Document preview unavailable.</p>
                  {openDirectLinkUrl && (
                    <a
                      href={openDirectLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-liquid inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Open Link Directly</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
