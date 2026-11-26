import React, { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import {
  resolveMediaUrl,
  toEmbeddableDriveUrl,
  isDirectVideoFileUrl,
  extractDriveFileId,
  buildWorkerStreamUrl,
  buildDirectDriveDownloadUrl,
  buildAndroidVlcIntentUrl,
  buildDesktopVlcProtocolUrl
} from '../utils/driveUtils';
import mpegts from 'mpegts.js';
import {
  DEFAULT_DRIVE_GMAIL,
  GoogleDriveVideoFile,
  BackendDriveResolveResult,
  fetchGoogleDriveFileMeta,
  fetchGoogleDriveVideoBlobUrl,
  resolveDriveVideoViaBackend,
  resolveTsSeekPoint,
  ensureBackendDriveStreamTicket,
  getCachedBackendDriveStreamTicketSync
} from '../services/googleWorkspaceService';
import { probeWorkerHealth } from '../services/streamingConfigService';
import {
  getCloudFileObjectUrlSync,
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from '../utils/cloudFileStorage';
import {
  buildPdfCacheKey,
  buildPdfStreamProxyUrl,
  getCachedPdfObjectUrl,
  getCachedPdfObjectUrlSync,
  isBackendPdfProxyAvailable
} from '../utils/pdfCacheService';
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
  ZoomIn,
  ZoomOut,
  Tv,
  SlidersHorizontal,
  Gauge,
  Check,
  Sun,
  KeyRound
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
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

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose,
  initialFullscreen = false
}) => {
  const {
    soundEnabled,
    hapticsEnabled,
    showToast,
    streamWorkerBaseUrl,
    driveAccessToken,
    connectGoogleDriveAccount,
    isDriveSigningIn
  } = useStudy();
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [pdfAutoFallbackToDrive, setPdfAutoFallbackToDrive] = useState<boolean>(false);
  const [pdfZoom, setPdfZoom] = useState<number>(1);

  const subFolderLower = (material.subFolderId || '').trim().toLowerCase();
  const subjectLower = (material.subjectId || '').trim().toLowerCase();
  const rawMaterialUrl = (material.driveUrl || material.pdfUrl || '').trim();
  const initialSyncCloudHit = isCloudFileUrl(rawMaterialUrl)
    ? getCloudFileObjectUrlSync(rawMaterialUrl)
    : null;
  const initialPdfCacheKey = !isCloudFileUrl(rawMaterialUrl)
    ? buildPdfCacheKey(rawMaterialUrl)
    : '';
  const initialSyncPdfBlobUrl = initialPdfCacheKey
    ? getCachedPdfObjectUrlSync(initialPdfCacheKey)
    : '';

  const [resolvedCloudObjectUrl, setResolvedCloudObjectUrl] = useState<string>(
    () => initialSyncCloudHit?.objectUrl || ''
  );
  const [resolvedCloudMimeType, setResolvedCloudMimeType] = useState<string>(
    () => initialSyncCloudHit?.mimeType || ''
  );
  const [resolvedCloudFileType, setResolvedCloudFileType] = useState<
    'video' | 'photo' | 'pdf' | ''
  >(() => initialSyncCloudHit?.fileType || '');
  const [cloudLoadPct, setCloudLoadPct] = useState<number>(() =>
    initialSyncCloudHit ? 100 : 0
  );
  const [cloudLoadError, setCloudLoadError] = useState<string>('');
  const [cachedPdfObjectUrl, setCachedPdfObjectUrl] = useState<string>(
    () => initialSyncPdfBlobUrl
  );
  const [pdfCacheLookupDone, setPdfCacheLookupDone] = useState<boolean>(
    () => Boolean(initialSyncPdfBlobUrl) || !initialPdfCacheKey
  );
  const [pdfStreamTicket, setPdfStreamTicket] = useState<string>(
    () => getCachedBackendDriveStreamTicketSync()
  );
  const [pdfTicketReady, setPdfTicketReady] = useState<boolean>(
    () => !driveAccessToken || Boolean(getCachedBackendDriveStreamTicketSync())
  );

  // Backend Drive extraction & direct HTML5 streaming state (zero Google iframe fallback)
  const [backendResolved, setBackendResolved] = useState<BackendDriveResolveResult | null>(null);
  const [isResolvingBackend, setIsResolvingBackend] = useState<boolean>(false);
  const [verifiedWorkerUrl, setVerifiedWorkerUrl] = useState<string>('');
  const [workerProbeDone, setWorkerProbeDone] = useState<boolean>(() => !streamWorkerBaseUrl);
  const [driveFileMeta, setDriveFileMeta] = useState<GoogleDriveVideoFile | null>(null);
  const [driveDirectBlobUrl, setDriveDirectBlobUrl] = useState<string>('');
  const [driveDirectPct, setDriveDirectPct] = useState<number>(0);
  const [driveDirectLoading, setDriveDirectLoading] = useState<boolean>(false);
  const [driveDirectError, setDriveDirectError] = useState<boolean>(false);
  const [driveAuthNeeded, setDriveAuthNeeded] = useState<boolean>(false);

  // Native HTML5 <video> streaming state + MPEG-TS MSE support + Quality scaling
  const [directVideoSrc, setDirectVideoSrc] = useState<string>('');
  const [isMpegTsDetected, setIsMpegTsDetected] = useState<boolean>(false);
  const [tsStartByte, setTsStartByte] = useState<number>(0);
  const [tsSeekOffsetSec, setTsSeekOffsetSec] = useState<number>(0);
  const [tsTotalDurationSec, setTsTotalDurationSec] = useState<number>(0);
  const [videoQuality, setVideoQuality] = useState<VideoQuality>('auto');
  const [qualitySeekSec, setQualitySeekSec] = useState<number>(0);
  const [showQualityMenu, setShowQualityMenu] = useState<boolean>(false);
  const [workerStreamFailed, setWorkerStreamFailed] = useState<boolean>(false);
  const [directDriveHtml5Failed, setDirectDriveHtml5Failed] = useState<boolean>(false);
  const [driveIframeFallback, setDriveIframeFallback] = useState<boolean>(false);
  const [videoError, setVideoError] = useState<boolean>(false);
  const [streamReloadNonce, setStreamReloadNonce] = useState<number>(0);

  // Native HTML5 <video> controls & floating HUD state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedPct, setBufferedPct] = useState<number>(0);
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
  const tsProbeAttemptedRef = useRef<boolean>(false);
  const lastKnownDurationRef = useRef<number>(0);
  const wasPlayingBeforeSwitchRef = useRef<boolean>(false);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const controlsTimeoutRef = useRef<number | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const verticalOsdTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const scrubTargetRef = useRef<number>(0);
  const stallWatchdogRef = useRef<number | null>(null);
  const stallRecoveryCountRef = useRef<number>(0);
  const resumeTimeRef = useRef<number>(0);
  const lastPlaybackTimeRef = useRef<number>(0);
  const hasAttemptedInitialAutoPlayRef = useRef<boolean>(false);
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

  const isCloudUrl = isCloudFileUrl(rawMaterialUrl);
  const media = resolveMediaUrl(rawMaterialUrl);

  const isPhotoMaterial =
    material.type === 'photo' ||
    subFolderLower === 'photos' ||
    resolvedCloudFileType === 'photo' ||
    resolvedCloudMimeType.startsWith('image/') ||
    rawMaterialUrl.startsWith('data:image/') ||
    /[?&]type=photo/i.test(rawMaterialUrl);

  const isDeclaredDocument =
    !isPhotoMaterial &&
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
      /\.pdf(?:$|[?#&%])/i.test(rawMaterialUrl) ||
      /\.pdf\b/i.test(material.title || '') ||
      /docs\.google\.com\/(document|spreadsheets|presentation)\//i.test(rawMaterialUrl));

  const isVideoLecture =
    !isPhotoMaterial &&
    !isDeclaredDocument &&
    !media.isFolder &&
    (material.type === 'video' ||
      subFolderLower === 'lecture' ||
      subFolderLower === 'corn' ||
      subFolderLower === 'leaks' ||
      subjectLower === 'marathon' ||
      resolvedCloudFileType === 'video' ||
      resolvedCloudMimeType.startsWith('video/') ||
      media.type === 'video' ||
      media.type === 'youtube' ||
      isDirectVideoFileUrl(rawMaterialUrl) ||
      media.type === 'gdrive');

  const isDocumentMaterial =
    !isPhotoMaterial &&
    !isVideoLecture &&
    (isDeclaredDocument ||
      resolvedCloudFileType === 'pdf' ||
      resolvedCloudMimeType === 'application/pdf' ||
      media.type === 'gdrive' ||
      media.type === 'document');

  const youtubeEmbedUrl = media.type === 'youtube' ? media.viewerUrl || '' : '';

  // Track viewport dimensions cleanly for rotated mobile landscape fullscreen
  useEffect(() => {
    const syncDims = () => {
      setViewportDims({ w: window.innerWidth, h: window.innerHeight });
    };
    syncDims();
    window.addEventListener('resize', syncDims, { passive: true });
    window.addEventListener('orientationchange', syncDims, { passive: true });
    return () => {
      window.removeEventListener('resize', syncDims);
      window.removeEventListener('orientationchange', syncDims);
    };
  }, []);

  // Resolve cloudfile:// blobs cleanly (instant 0ms hit when already cached in RAM)
  useEffect(() => {
    let active = true;
    if (!isCloudUrl) {
      setResolvedCloudObjectUrl('');
      setResolvedCloudMimeType('');
      setResolvedCloudFileType('');
      setCloudLoadError('');
      return;
    }

    const syncHit = getCloudFileObjectUrlSync(rawMaterialUrl);
    if (syncHit) {
      setResolvedCloudObjectUrl(syncHit.objectUrl);
      setResolvedCloudMimeType(syncHit.mimeType || '');
      setResolvedCloudFileType(syncHit.fileType || '');
      setCloudLoadPct(100);
      setCloudLoadError('');
      setIframeLoaded(true);
      return;
    }

    setIframeLoaded(false);
    setCloudLoadPct(5);
    setCloudLoadError('');

    resolveCloudFileToObjectUrl(rawMaterialUrl, (pct) => {
      if (active) setCloudLoadPct(pct);
    })
      .then((res) => {
        if (!active) return;
        setResolvedCloudObjectUrl(res.objectUrl);
        setResolvedCloudMimeType(res.mimeType || '');
        setResolvedCloudFileType(res.fileType || '');
        setIframeLoaded(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setCloudLoadError((err as { message?: string })?.message || 'Could not load cloud file');
        setIframeLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [isCloudUrl, rawMaterialUrl]);

  const pdfCacheKey =
    isDocumentMaterial && !isCloudUrl ? buildPdfCacheKey(rawMaterialUrl) : '';

  // Ultra-fast client RAM + IndexedDB lookup & optional Drive stream ticket check in parallel
  useEffect(() => {
    let active = true;
    if (!isDocumentMaterial || isCloudUrl || !pdfCacheKey) {
      setCachedPdfObjectUrl('');
      setPdfCacheLookupDone(true);
      return;
    }

    const syncBlob = getCachedPdfObjectUrlSync(pdfCacheKey);
    if (syncBlob) {
      setCachedPdfObjectUrl(syncBlob);
      setPdfCacheLookupDone(true);
      return;
    }

    setCachedPdfObjectUrl('');
    setPdfCacheLookupDone(false);

    const existingTicket = getCachedBackendDriveStreamTicketSync();
    if (!driveAccessToken || existingTicket) {
      setPdfStreamTicket(existingTicket);
      setPdfTicketReady(true);
    } else {
      setPdfTicketReady(false);
    }

    const idbPromise = getCachedPdfObjectUrl(pdfCacheKey).catch(() => '');
    const ticketPromise =
      driveAccessToken && !existingTicket
        ? ensureBackendDriveStreamTicket().catch(() => null)
        : Promise.resolve(existingTicket || null);

    Promise.all([idbPromise, ticketPromise]).then(([idbBlobUrl, ticket]) => {
      if (!active) return;
      if (idbBlobUrl) setCachedPdfObjectUrl(idbBlobUrl);
      if (ticket) setPdfStreamTicket(ticket);
      setPdfTicketReady(true);
      setPdfCacheLookupDone(true);
    });

    return () => {
      active = false;
    };
  }, [driveAccessToken, isCloudUrl, isDocumentMaterial, pdfCacheKey]);

  const extractedDriveFileId =
    backendResolved?.fileId || extractDriveFileId(rawMaterialUrl) || media.fileId || '';
  const isDriveVideo =
    isVideoLecture && !isCloudUrl && media.type === 'gdrive' && Boolean(extractedDriveFileId);
  const hasBackendStream = Boolean(backendResolved?.streamUrl);
  const hasActiveWorkerUrl = Boolean(
    streamWorkerBaseUrl && verifiedWorkerUrl === streamWorkerBaseUrl && !workerStreamFailed
  );

  // Verify any configured Cloudflare Worker base URL via CORS JSON health check (prevents routing <video> to HTML sites like moviplayer.com)
  useEffect(() => {
    let active = true;
    if (!isDriveVideo || !streamWorkerBaseUrl) {
      setVerifiedWorkerUrl('');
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
  }, [isDriveVideo, streamWorkerBaseUrl]);

  useEffect(() => {
    setWorkerStreamFailed(false);
    setDirectDriveHtml5Failed(false);
    setDriveIframeFallback(false);
    setDriveAuthNeeded(false);
    setIsMpegTsDetected(false);
    setTsStartByte(0);
    setTsSeekOffsetSec(0);
    setTsTotalDurationSec(0);
    setVideoQuality('auto');
    setQualitySeekSec(0);
    setShowQualityMenu(false);
    setShowSpeedMenu(false);
    tsSeekOffsetRef.current = 0;
    tsProbeAttemptedRef.current = false;
    lastKnownDurationRef.current = 0;
    wasPlayingBeforeSwitchRef.current = false;
    stallRecoveryCountRef.current = 0;
    resumeTimeRef.current = 0;
    lastPlaybackTimeRef.current = 0;
    hasAttemptedInitialAutoPlayRef.current = false;
  }, [material.id, driveAccessToken, streamWorkerBaseUrl]);

  // Step 1-2 Backend API Pipeline: Extract Drive link -> Verify on Google Drive -> Mint HTTP 206 streamUrl & probe TS container
  useEffect(() => {
    let active = true;
    setBackendResolved(null);
    setDriveFileMeta(null);

    if (!isDriveVideo || !rawMaterialUrl) {
      setIsResolvingBackend(false);
      return;
    }

    setIsResolvingBackend(true);

    resolveDriveVideoViaBackend(rawMaterialUrl, {
      workerBaseUrl: streamWorkerBaseUrl || undefined
    })
      .then((res) => {
        if (!active) return;
        setBackendResolved(res);
        if (res?.containerFormat === 'mpegts') {
          setIsMpegTsDetected(true);
        }
        if (res?.durationSec && res.durationSec > 0) {
          setTsTotalDurationSec(res.durationSec);
          lastKnownDurationRef.current = res.durationSec;
        }
        if (res?.file) {
          setDriveFileMeta({
            id: res.file.id,
            name: res.file.name,
            mimeType: res.file.mimeType,
            size: res.file.size,
            thumbnailLink: res.file.thumbnailLink
          });
        }
      })
      .catch(() => {
        if (!active) return;
        setBackendResolved(null);
      })
      .finally(() => {
        if (active) setIsResolvingBackend(false);
      });

    return () => {
      active = false;
    };
  }, [isDriveVideo, rawMaterialUrl, driveAccessToken]);

  // Fallback client-side Google Drive metadata check when backend resolver is unavailable (static host)
  useEffect(() => {
    let active = true;

    if (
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
    isDriveVideo,
    extractedDriveFileId,
    media.resourceKey,
    driveAccessToken,
    isResolvingBackend,
    backendResolved?.file
  ]);

  // Client-side Google Drive Blob fallback ONLY when Worker AND backend range streamer are both unavailable
  useEffect(() => {
    let active = true;
    let createdObjectUrl = '';
    const abortCtrl = new AbortController();

    setDriveDirectError(false);
    setDriveDirectPct(0);

    if (
      !isDriveVideo ||
      !workerProbeDone ||
      hasActiveWorkerUrl ||
      isResolvingBackend ||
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
    isDriveVideo,
    workerProbeDone,
    hasActiveWorkerUrl,
    isResolvingBackend,
    hasBackendStream,
    driveAccessToken,
    extractedDriveFileId,
    media.resourceKey,
    driveFileMeta?.size,
    streamReloadNonce
  ]);

  const canUseMpegTsMse = typeof window !== 'undefined' && mpegts.isSupported();
  const canSelectQuality =
    isDriveVideo &&
    Boolean(backendResolved?.streamUrl) &&
    backendResolved?.supportsTranscode === true;
  const useMpegTsMseMode =
    isVideoLecture && isMpegTsDetected && videoQuality === 'auto' && canUseMpegTsMse;
  const isAnchoredStream = isMpegTsDetected || videoQuality !== 'auto';

  // Direct HTML5 <video> Stream Resolution (Worker Proxy -> Backend /api/drive/stream -> Scaled fMP4 / TS MSE -> Drive Blob -> Cloudfile -> Direct MP4)
  useEffect(() => {
    setIsPlaying(false);
    if (!isMpegTsDetected && videoQuality === 'auto') {
      setCurrentTime(resumeTimeRef.current || 0);
      if (lastKnownDurationRef.current === 0) {
        setDuration(0);
      }
    }
    setBufferedPct(0);
    setIsScrubbing(false);
    setScrubPreviewTime(null);
    scrubberPointerIdRef.current = null;
    setVideoError(false);
    setShowSpeedMenu(false);
    setShowQualityMenu(false);
    playerInitializedRef.current = false;

    if (!isVideoLecture) {
      setDirectVideoSrc('');
      return;
    }

    // 1. Non-Drive YouTube embeds
    if (media.type === 'youtube') {
      setDirectVideoSrc('');
      return;
    }

    // 2. Cloud-uploaded video blob -> native HTML5 <video>
    if (isCloudUrl) {
      setDirectVideoSrc(resolvedCloudObjectUrl || '');
      return;
    }

    // 3. Direct MP4 / WebM / MOV / Blob URL -> native HTML5 <video>
    if (media.type === 'video' && media.directStreamUrl) {
      setDirectVideoSrc(media.directStreamUrl);
      return;
    }

    // 4. Google Drive Video -> Quality Transcode fMP4 -> Verified Worker Proxy -> Backend /api/drive/stream -> TS MSE/Transmux -> Drive Blob
    if (media.type === 'gdrive' && extractedDriveFileId) {
      if (!workerProbeDone && !backendResolved?.streamUrl) {
        setDirectVideoSrc('');
        return;
      }

      const workerStream = hasActiveWorkerUrl
        ? buildWorkerStreamUrl(streamWorkerBaseUrl, extractedDriveFileId, media.resourceKey)
        : '';

      // Server-side Multi-Resolution Quality Stream (1080p / 720p / 480p / 360p / 240p -> fragmented MP4)
      if (
        videoQuality !== 'auto' &&
        backendResolved?.streamUrl &&
        backendResolved?.supportsTranscode === true
      ) {
        const sep = backendResolved.streamUrl.includes('?') ? '&' : '?';
        const qParams = new URLSearchParams({
          quality: videoQuality,
          ss: String(Math.max(0, Math.floor(qualitySeekSec)))
        });
        if (isMpegTsDetected) {
          qParams.set('srcFormat', 'ts');
          if (tsStartByte > 0) {
            qParams.set('startByte', String(tsStartByte));
          }
        }
        if (streamReloadNonce > 0) qParams.set('retry', String(streamReloadNonce));
        setDirectVideoSrc(`${backendResolved.streamUrl}${sep}${qParams.toString()}`);
        return;
      }

      if (driveIframeFallback) {
        setDirectVideoSrc('');
        return;
      }

      if (isMpegTsDetected) {
        const baseDriveStream = backendResolved?.streamUrl || workerStream;
        if (!baseDriveStream) {
          if (driveDirectBlobUrl) {
            setDirectVideoSrc(driveDirectBlobUrl);
          } else if (!isResolvingBackend && !driveDirectLoading) {
            setDirectVideoSrc('');
            setDriveIframeFallback(true);
          } else {
            setDirectVideoSrc('');
          }
          return;
        }
        const sep = baseDriveStream.includes('?') ? '&' : '?';
        if (canUseMpegTsMse) {
          const tsParams = new URLSearchParams({ ts: '1', startByte: String(tsStartByte) });
          if (streamReloadNonce > 0) tsParams.set('retry', String(streamReloadNonce));
          setDirectVideoSrc(`${baseDriveStream}${sep}${tsParams.toString()}`);
        } else if (backendResolved?.supportsTranscode === true) {
          // Older iOS Safari without MSE: pipe ffmpeg fast copy fMP4 transmux cleanly
          const ss = Math.max(0, Math.floor(tsSeekOffsetRef.current || 0));
          const tmParams = new URLSearchParams({ transmux: 'mp4', ss: String(ss) });
          if (streamReloadNonce > 0) tmParams.set('retry', String(streamReloadNonce));
          setDirectVideoSrc(`${baseDriveStream}${sep}${tmParams.toString()}`);
        } else {
          // Non-MSE browser without server ffmpeg transcoding -> native Drive embed player
          setDirectVideoSrc('');
          setDriveIframeFallback(true);
        }
        return;
      }

      if (workerStream) {
        setDirectVideoSrc(
          streamReloadNonce > 0 ? `${workerStream}&retry=${streamReloadNonce}` : workerStream
        );
        return;
      }

      if (backendResolved?.streamUrl) {
        const sep = backendResolved.streamUrl.includes('?') ? '&' : '?';
        setDirectVideoSrc(
          streamReloadNonce > 0
            ? `${backendResolved.streamUrl}${sep}retry=${streamReloadNonce}`
            : backendResolved.streamUrl
        );
        return;
      }

      if (isResolvingBackend) {
        setDirectVideoSrc('');
        return;
      }

      if (driveDirectBlobUrl) {
        setDirectVideoSrc(driveDirectBlobUrl);
      } else if (!driveDirectLoading && !directDriveHtml5Failed) {
        setDirectVideoSrc(
          buildDirectDriveDownloadUrl(extractedDriveFileId, media.resourceKey)
        );
      } else if (!driveDirectLoading) {
        setDirectVideoSrc('');
        setDriveIframeFallback(true);
      } else {
        setDirectVideoSrc('');
      }
      return;
    }

    setDirectVideoSrc('');
  }, [
    isVideoLecture,
    isCloudUrl,
    resolvedCloudObjectUrl,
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
    driveDirectBlobUrl,
    driveDirectLoading,
    directDriveHtml5Failed,
    driveIframeFallback,
    material.id,
    streamReloadNonce,
    isMpegTsDetected,
    canUseMpegTsMse,
    tsStartByte,
    videoQuality,
    qualitySeekSec
  ]);

  // Attach mpegts.js MSE Transmuxer whenever an Aarambh MPEG-TS lecture is in Auto mode
  useEffect(() => {
    const vid = videoRef.current;
    if (!useMpegTsMseMode || !directVideoSrc || !vid) {
      if (mpegtsPlayerRef.current) {
        try {
          mpegtsPlayerRef.current.pause();
          mpegtsPlayerRef.current.unload();
          mpegtsPlayerRef.current.detachMediaElement();
          mpegtsPlayerRef.current.destroy();
        } catch {}
        mpegtsPlayerRef.current = null;
      }
      if (!useMpegTsMseMode && directVideoSrc && vid && vid.getAttribute('src') !== directVideoSrc) {
        try {
          vid.src = directVideoSrc;
          vid.load();
        } catch {}
      }
      return;
    }

    setIsBuffering(true);
    setVideoError(false);

    try {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    } catch {}

    const player = mpegts.createPlayer(
      {
        type: 'mpegts',
        isLive: false,
        cors: true,
        url: directVideoSrc,
        filesize: tsStartByte === 0 ? backendResolved?.sizeBytes : undefined,
        duration:
          tsTotalDurationSec > 0
            ? Math.round(tsTotalDurationSec * 1000)
            : backendResolved?.durationSec
            ? Math.round(backendResolved.durationSec * 1000)
            : undefined
      },
      {
        enableWorker: false,
        enableStashBuffer: true,
        stashInitialSize: 256 * 1024,
        lazyLoad: true,
        lazyLoadMaxDuration: 90,
        lazyLoadRecoverDuration: 25,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 60,
        autoCleanupMinBackwardDuration: 20,
        fixAudioTimestampGap: true,
        rangeLoadZeroStart: false
      }
    );

    mpegtsPlayerRef.current = player;

    player.on(mpegts.Events.ERROR, (_errType: unknown, errDetail: unknown) => {
      if (mpegtsPlayerRef.current !== player) return;
      const detailStr = String(errDetail || '');
      if (detailStr === 'HttpStatusCodeInvalid' || detailStr === 'NetworkException') {
        setIsBuffering(false);
        if (hasActiveWorkerUrl && backendResolved?.streamUrl && !directVideoSrc.includes(backendResolved.streamUrl)) {
          setWorkerStreamFailed(true);
        } else {
          setVideoError(true);
        }
      }
    });

    player.attachMediaElement(vid);
    player.load();
    const playPromise = player.play();
    if (playPromise && typeof (playPromise as Promise<void>).catch === 'function') {
      (playPromise as Promise<void>).catch(() => {
        setIsBuffering(false);
      });
    }

    return () => {
      if (mpegtsPlayerRef.current === player) {
        mpegtsPlayerRef.current = null;
      }
      try {
        player.pause();
        player.unload();
        player.detachMediaElement();
        player.destroy();
      } catch {}
    };
  }, [
    useMpegTsMseMode,
    directVideoSrc,
    tsStartByte,
    backendResolved?.sizeBytes,
    backendResolved?.durationSec,
    tsTotalDurationSec
  ]);

  // Explicit <video> teardown strictly scoped to modal/lecture unmount so source swaps never wipe newly mounted videoRef.current
  useEffect(() => {
    const vid = videoRef.current;
    return () => {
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

  const scheduleHideControls = useCallback(() => {
    if (controlsTimeoutRef.current) {
      window.clearTimeout(controlsTimeoutRef.current);
    }
    setControlsVisible(true);
    controlsTimeoutRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !isScrubbing) {
        setControlsVisible(false);
        setShowSpeedMenu(false);
        setShowQualityMenu(false);
      }
    }, 2800);
  }, [isScrubbing]);

  const clearStallWatchdog = useCallback(() => {
    if (stallWatchdogRef.current) {
      window.clearTimeout(stallWatchdogRef.current);
      stallWatchdogRef.current = null;
    }
  }, []);

  const armStallWatchdog = useCallback(() => {
    clearStallWatchdog();
    const armedAtTime = lastPlaybackTimeRef.current;
    stallWatchdogRef.current = window.setTimeout(() => {
      const vid = videoRef.current;
      if (!vid || vid.paused || vid.ended || !directVideoSrc) return;
      if (vid.readyState >= 3 || (vid.currentTime || 0) > armedAtTime + 0.1) {
        setIsBuffering(false);
        return;
      }

      if (stallRecoveryCountRef.current === 0) {
        stallRecoveryCountRef.current = 1;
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
        resumeTimeRef.current = vid.currentTime || 0;
        setStreamReloadNonce((n) => n + 1);
      }
    }, 6500);
  }, [clearStallWatchdog, directVideoSrc]);

  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) window.clearTimeout(controlsTimeoutRef.current);
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
      if (verticalOsdTimerRef.current) window.clearTimeout(verticalOsdTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (stallWatchdogRef.current) window.clearTimeout(stallWatchdogRef.current);
    };
  }, []);

  const handleTogglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (!playerInitializedRef.current) {
      ensurePlayerDimensionsAndStandardFit();
    }

    if (vid.paused || vid.ended) {
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          vid.muted = true;
          setIsMuted(true);
          vid.play().catch(() => {});
        });
      }
    } else {
      vid.pause();
    }
    scheduleHideControls();
  }, [ensurePlayerDimensionsAndStandardFit, scheduleHideControls]);

  const effectiveTotalDuration =
    isMpegTsDetected && tsTotalDurationSec > 0
      ? tsTotalDurationSec
      : duration > 0
      ? duration
      : lastKnownDurationRef.current;

  const commitVideoSeek = useCallback(
    (targetTime: number) => {
      const vid = videoRef.current;
      if (!vid || !Number.isFinite(targetTime)) return;
      const maxDur =
        Number.isFinite(effectiveTotalDuration) && effectiveTotalDuration > 0
          ? effectiveTotalDuration
          : Infinity;
      const clamped = Math.max(0, Math.min(maxDur, targetTime));

      if (isAnchoredStream) {
        const currentAnchor = tsSeekOffsetRef.current;
        const localTarget = clamped - currentAnchor;
        let inBuffered = false;
        try {
          for (let i = 0; i < vid.buffered.length; i++) {
            const bStart = vid.buffered.start(i);
            const bEnd = vid.buffered.end(i);
            if (localTarget >= bStart - 0.5 && localTarget <= bEnd + 0.5) {
              inBuffered = true;
              break;
            }
          }
        } catch {}

        if (inBuffered && localTarget >= 0) {
          try {
            vid.currentTime = localTarget;
          } catch {}
          setCurrentTime(clamped);
          return;
        }

        wasPlayingBeforeSwitchRef.current = !vid.paused && !vid.ended;

        if (videoQuality !== 'auto') {
          if (isMpegTsDetected && extractedDriveFileId) {
            const reqId = Date.now();
            tsSeekInflightRef.current = reqId;
            setIsBuffering(true);
            setCurrentTime(clamped);
            void resolveTsSeekPoint(extractedDriveFileId, clamped, {
              resourceKey: media.resourceKey,
              ticket: backendResolved?.ticket,
              workerBaseUrl: hasActiveWorkerUrl ? streamWorkerBaseUrl : undefined
            }).then((seekRes) => {
              if (tsSeekInflightRef.current !== reqId) return;
              const nextOffset = seekRes?.actualStartSec ?? clamped;
              const nextByte = seekRes?.startByte ?? 0;
              tsSeekOffsetRef.current = nextOffset;
              setTsSeekOffsetSec(nextOffset);
              if (seekRes?.durationSec && seekRes.durationSec > 0) {
                setTsTotalDurationSec(seekRes.durationSec);
                lastKnownDurationRef.current = seekRes.durationSec;
              }
              setTsStartByte(nextByte);
              setQualitySeekSec(nextOffset);
              setCurrentTime(nextOffset);
              setStreamReloadNonce((n) => n + 1);
            });
            return;
          }

          const seekSecFloor = Math.floor(clamped);
          tsSeekOffsetRef.current = seekSecFloor;
          setTsSeekOffsetSec(seekSecFloor);
          setQualitySeekSec(seekSecFloor);
          setCurrentTime(seekSecFloor);
          setIsBuffering(true);
          setStreamReloadNonce((n) => n + 1);
          return;
        }

        if (!canUseMpegTsMse) {
          tsSeekOffsetRef.current = clamped;
          setTsSeekOffsetSec(clamped);
          setCurrentTime(clamped);
          setStreamReloadNonce((n) => n + 1);
          return;
        }

        if (extractedDriveFileId) {
          const reqId = Date.now();
          tsSeekInflightRef.current = reqId;
          setIsBuffering(true);
          setCurrentTime(clamped);
          void resolveTsSeekPoint(extractedDriveFileId, clamped, {
            resourceKey: media.resourceKey,
            ticket: backendResolved?.ticket,
            workerBaseUrl: hasActiveWorkerUrl ? streamWorkerBaseUrl : undefined
          }).then((seekRes) => {
            if (tsSeekInflightRef.current !== reqId) return;
            const nextOffset = seekRes?.actualStartSec ?? clamped;
            const nextByte = seekRes?.startByte ?? 0;
            tsSeekOffsetRef.current = nextOffset;
            setTsSeekOffsetSec(nextOffset);
            if (seekRes?.durationSec && seekRes.durationSec > 0) {
              setTsTotalDurationSec(seekRes.durationSec);
              lastKnownDurationRef.current = seekRes.durationSec;
            }
            setCurrentTime(nextOffset);
            if (nextByte === tsStartByte) {
              setStreamReloadNonce((n) => n + 1);
            } else {
              setTsStartByte(nextByte);
            }
          });
        }
        return;
      }

      try {
        vid.currentTime = clamped;
      } catch {}
      setCurrentTime(clamped);
    },
    [
      backendResolved?.ticket,
      canUseMpegTsMse,
      effectiveTotalDuration,
      extractedDriveFileId,
      hasActiveWorkerUrl,
      isAnchoredStream,
      isMpegTsDetected,
      media.resourceKey,
      streamWorkerBaseUrl,
      tsStartByte,
      videoQuality
    ]
  );

  const handleSeekBy = useCallback(
    (deltaSeconds: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const baseCur = isAnchoredStream
        ? tsSeekOffsetRef.current + (vid.currentTime || 0)
        : vid.currentTime || 0;
      const maxDur =
        Number.isFinite(effectiveTotalDuration) && effectiveTotalDuration > 0
          ? effectiveTotalDuration
          : Infinity;
      const target = Math.max(0, Math.min(maxDur, baseCur + deltaSeconds));
      commitVideoSeek(target);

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
      setShowQualityMenu(false);
      setShowSpeedMenu(false);
      if (nextQuality === videoQuality) {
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

      wasPlayingBeforeSwitchRef.current = vid ? !vid.paused && !vid.ended : isPlaying;
      hasAttemptedInitialAutoPlayRef.current = false;
      stallRecoveryCountRef.current = 0;

      if (mpegtsPlayerRef.current) {
        try {
          mpegtsPlayerRef.current.pause();
          mpegtsPlayerRef.current.unload();
          mpegtsPlayerRef.current.detachMediaElement();
          mpegtsPlayerRef.current.destroy();
        } catch {}
        mpegtsPlayerRef.current = null;
      }

      setIsBuffering(true);
      setVideoError(false);

      if (nextQuality === 'auto') {
        if (isMpegTsDetected && extractedDriveFileId) {
          if (clampedLogical <= 1) {
            tsSeekOffsetRef.current = 0;
            setTsSeekOffsetSec(0);
            setTsStartByte(0);
            setQualitySeekSec(0);
            setCurrentTime(0);
            setVideoQuality('auto');
          } else {
            const reqId = Date.now();
            tsSeekInflightRef.current = reqId;
            setCurrentTime(clampedLogical);
            void resolveTsSeekPoint(extractedDriveFileId, clampedLogical, {
              resourceKey: media.resourceKey,
              ticket: backendResolved?.ticket,
              workerBaseUrl: hasActiveWorkerUrl ? streamWorkerBaseUrl : undefined
            }).then((seekRes) => {
              if (tsSeekInflightRef.current !== reqId) return;
              const nextOffset = seekRes?.actualStartSec ?? clampedLogical;
              const nextByte = seekRes?.startByte ?? 0;
              tsSeekOffsetRef.current = nextOffset;
              setTsSeekOffsetSec(nextOffset);
              setTsStartByte(nextByte);
              setQualitySeekSec(0);
              setCurrentTime(nextOffset);
              setVideoQuality('auto');
            });
          }
        } else {
          resumeTimeRef.current = clampedLogical;
          tsSeekOffsetRef.current = 0;
          setTsSeekOffsetSec(0);
          setQualitySeekSec(0);
          setCurrentTime(clampedLogical);
          setVideoQuality('auto');
        }
      } else {
        if (isMpegTsDetected && extractedDriveFileId) {
          if (clampedLogical <= 1) {
            tsSeekOffsetRef.current = 0;
            setTsSeekOffsetSec(0);
            setTsStartByte(0);
            setQualitySeekSec(0);
            setCurrentTime(0);
            setVideoQuality(nextQuality);
          } else {
            const reqId = Date.now();
            tsSeekInflightRef.current = reqId;
            setCurrentTime(clampedLogical);
            void resolveTsSeekPoint(extractedDriveFileId, clampedLogical, {
              resourceKey: media.resourceKey,
              ticket: backendResolved?.ticket,
              workerBaseUrl: hasActiveWorkerUrl ? streamWorkerBaseUrl : undefined
            }).then((seekRes) => {
              if (tsSeekInflightRef.current !== reqId) return;
              const nextOffset = seekRes?.actualStartSec ?? clampedLogical;
              const nextByte = seekRes?.startByte ?? 0;
              tsSeekOffsetRef.current = nextOffset;
              setTsSeekOffsetSec(nextOffset);
              setTsStartByte(nextByte);
              setQualitySeekSec(nextOffset);
              setCurrentTime(nextOffset);
              setVideoQuality(nextQuality);
            });
          }
        } else {
          const seekFloor = Math.floor(clampedLogical);
          tsSeekOffsetRef.current = seekFloor;
          setTsSeekOffsetSec(seekFloor);
          setQualitySeekSec(seekFloor);
          setCurrentTime(seekFloor);
          setVideoQuality(nextQuality);
        }
      }

      triggerHaptic('light', hapticsEnabled);
      scheduleHideControls();
    },
    [
      backendResolved?.ticket,
      currentTime,
      effectiveTotalDuration,
      extractedDriveFileId,
      hapticsEnabled,
      hasActiveWorkerUrl,
      isAnchoredStream,
      isMpegTsDetected,
      isPlaying,
      media.resourceKey,
      scheduleHideControls,
      streamWorkerBaseUrl,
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
      const g = gestureRef.current;
      if (!g || !g.active || g.pointerId !== e.pointerId) return;

      const dx = g.rotated ? e.clientY - g.startY : e.clientX - g.startX;
      const dy = g.rotated ? -(e.clientX - g.startX) : e.clientY - g.startY;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        g.moved = true;
      }

      if (!g.verticalMode && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.25) {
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
    []
  );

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
        // Off-center single taps only show/hide controls & close menus so playing video never pauses outside the middle or Pause button
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          setShowSpeedMenu(false);
          setShowQualityMenu(false);
          if (controlsVisible && videoRef.current && !videoRef.current.paused && !videoRef.current.ended) {
            setControlsVisible(false);
          } else {
            scheduleHideControls();
          }
        }, 230);
      }
    },
    [controlsVisible, handleSeekBy, handleTogglePlay, scheduleHideControls]
  );

  // Pointer-capture custom scrubber (never sticks on finger slide-off, cancel, or rotated landscape)
  const getTimeFromScrubberPointer = useCallback(
    (clientX: number, clientY: number) => {
      const track = scrubberTrackRef.current;
      if (!track || effectiveTotalDuration <= 0) return 0;
      const rect = track.getBoundingClientRect();
      const ratio = isRotatedLandscape
        ? rect.height > 0
          ? (clientY - rect.top) / rect.height
          : 0
        : rect.width > 0
        ? (clientX - rect.left) / rect.width
        : 0;
      const clamped = Math.max(0, Math.min(1, ratio));
      return clamped * effectiveTotalDuration;
    },
    [effectiveTotalDuration, isRotatedLandscape]
  );

  const finishScrubbing = useCallback(
    (commit: boolean) => {
      if (scrubberPointerIdRef.current === null && !isScrubbing) return;
      scrubberPointerIdRef.current = null;
      const finalTarget = scrubTargetRef.current;
      setIsScrubbing(false);
      setScrubPreviewTime(null);
      if (commit && effectiveTotalDuration > 0) {
        commitVideoSeek(finalTarget);
      }
      scheduleHideControls();
    },
    [commitVideoSeek, effectiveTotalDuration, isScrubbing, scheduleHideControls]
  );

  const handleScrubberPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      scrubberPointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      const val = getTimeFromScrubberPointer(e.clientX, e.clientY);
      scrubTargetRef.current = val;
      setIsScrubbing(true);
      setScrubPreviewTime(val);
      scheduleHideControls();
    },
    [getTimeFromScrubberPointer, scheduleHideControls]
  );

  const handleScrubberPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (scrubberPointerIdRef.current === e.pointerId) {
        const val = getTimeFromScrubberPointer(e.clientX, e.clientY);
        scrubTargetRef.current = val;
        setScrubPreviewTime(val);
        scheduleHideControls();
        return;
      }
      if (e.pointerType === 'mouse' && effectiveTotalDuration > 0) {
        setHoverScrubTime(getTimeFromScrubberPointer(e.clientX, e.clientY));
      }
    },
    [effectiveTotalDuration, getTimeFromScrubberPointer, scheduleHideControls]
  );

  const handleScrubberPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (scrubberPointerIdRef.current !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}
      const finalVal = getTimeFromScrubberPointer(e.clientX, e.clientY);
      scrubTargetRef.current = finalVal;
      finishScrubbing(true);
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
      finishScrubbing(false);
    },
    [finishScrubbing]
  );

  // Global failsafe so timeline scrubber can NEVER remain stuck in scrubbing state
  useEffect(() => {
    if (!isScrubbing) return;
    const onGlobalEnd = () => finishScrubbing(true);
    const onGlobalCancel = () => finishScrubbing(false);
    window.addEventListener('pointerup', onGlobalEnd);
    window.addEventListener('pointercancel', onGlobalCancel);
    window.addEventListener('blur', onGlobalCancel);
    return () => {
      window.removeEventListener('pointerup', onGlobalEnd);
      window.removeEventListener('pointercancel', onGlobalCancel);
      window.removeEventListener('blur', onGlobalCancel);
    };
  }, [finishScrubbing, isScrubbing]);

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
          try {
            const ori = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
            if (ori?.lock) {
              await ori.lock('landscape');
            }
          } catch {}
          // Verify actual viewport orientation after attempting OS lock; force CSS landscape if still portrait
          window.setTimeout(syncLandscapeFallback, 60);
          syncLandscapeFallback();
          return;
        }
        if (typeof elAny.webkitRequestFullscreen === 'function') {
          await elAny.webkitRequestFullscreen();
          try {
            const ori = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
            if (ori?.lock) {
              await ori.lock('landscape');
            }
          } catch {}
          window.setTimeout(syncLandscapeFallback, 60);
          syncLandscapeFallback();
          return;
        }
      } catch {
        // Fall through to forced CSS landscape or iOS native video fullscreen
      }
    }

    // Portrait viewports without Fullscreen API (e.g., iOS Safari / restricted webview): force CSS 90° landscape cleanly
    if (window.innerHeight >= window.innerWidth) {
      setIsRotatedLandscape(true);
      return;
    }

    if (vid && directVideoSrc && typeof vid.webkitEnterFullscreen === 'function') {
      try {
        vid.webkitEnterFullscreen();
      } catch {}
    }
  }, [directVideoSrc, ensurePlayerDimensionsAndStandardFit, isFullscreen, isRotatedLandscape]);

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

  const embeddableDocumentUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : toEmbeddableDriveUrl(rawMaterialUrl, true);

  // Route ALL PDF documents through local RAM/IDB Blob cache first, else ultra-fast /api/pdf/stream byte-range canvas renderer
  const canvasPdfSourceUrl = !isDocumentMaterial
    ? ''
    : isCloudUrl
    ? resolvedCloudObjectUrl
    : cachedPdfObjectUrl
    ? cachedPdfObjectUrl
    : !pdfAutoFallbackToDrive &&
      pdfCacheLookupDone &&
      (!driveAccessToken || pdfTicketReady) &&
      isBackendPdfProxyAvailable() !== false
    ? buildPdfStreamProxyUrl(rawMaterialUrl, {
        fileId: media.fileId,
        resourceKey: media.resourceKey,
        ticket: pdfStreamTicket || undefined
      })
    : '';

  useEffect(() => {
    setPdfAutoFallbackToDrive(false);
    setPdfZoom(1);
  }, [material.id, rawMaterialUrl]);

  const handlePdfZoomIn = useCallback(() => {
    setPdfZoom((prev) => {
      const next = Math.min(2.6, Math.round((prev + 0.2) * 100) / 100);
      return next;
    });
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  }, [hapticsEnabled, soundEnabled]);

  const handlePdfZoomOut = useCallback(() => {
    setPdfZoom((prev) => {
      const next = Math.max(0.6, Math.round((prev - 0.2) * 100) / 100);
      return next;
    });
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  }, [hapticsEnabled, soundEnabled]);

  const handlePdfZoomReset = useCallback(() => {
    setPdfZoom(1);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  }, [hapticsEnabled, soundEnabled]);

  const handlePdfCanvasFailure = useCallback(() => {
    if (embeddableDocumentUrl) {
      setPdfAutoFallbackToDrive(true);
    }
  }, [embeddableDocumentUrl]);

  useEffect(() => {
    const savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    return () => {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = savedBodyOverflow;
    };
  }, []);

  useEffect(() => {
    if (isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError) return;
    setIframeLoaded(false);
    const timer = window.setTimeout(() => setIframeLoaded(true), 3500);
    return () => window.clearTimeout(timer);
  }, [material.id, embeddableDocumentUrl, isCloudUrl, resolvedCloudObjectUrl, cloudLoadError]);

  const handleClose = useCallback(() => {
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
  }, [hapticsEnabled, onClose, soundEnabled]);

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
      } else if (!isVideoLecture && !isPhotoMaterial && !media.isFolder) {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          handlePdfZoomIn();
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          handlePdfZoomOut();
        } else if (e.key === '0') {
          e.preventDefault();
          handlePdfZoomReset();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    directVideoSrc,
    handleAdjustVolumeBy,
    handleClose,
    handlePdfZoomIn,
    handlePdfZoomOut,
    handlePdfZoomReset,
    handleSeekBy,
    handleToggleFullscreen,
    handleToggleMute,
    handleTogglePlay,
    isFullscreen,
    isPhotoMaterial,
    isRotatedLandscape,
    isVideoLecture,
    media.isFolder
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
        width: '96vw',
        maxWidth: '1120px',
        height: 'auto',
        maxHeight: '94dvh',
        margin: 'auto',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 0,
        overflow: 'hidden',
        backgroundColor: '#000000',
        border: 'none',
        boxShadow: 'none',
        color: '#ffffff'
      }
    : {
        position: 'relative',
        width: '96vw',
        maxWidth: '1040px',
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
        if (e.target === e.currentTarget && !isFullscreen && !isRotatedLandscape) handleClose();
      }}
      className="study-modal-overlay modal-backdrop"
      data-modal="true"
      data-video-modal={isVideoLecture ? 'true' : 'false'}
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: isFullscreen || isRotatedLandscape ? 2147483647 : 2147483645,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isFullscreen || isRotatedLandscape ? '0px' : '12px',
        boxSizing: 'border-box',
        backgroundColor: isVideoLecture ? '#000000' : 'rgba(13, 16, 23, 0.88)',
        overflow: 'hidden'
      }}
    >
      <div
        ref={modalBoxRef}
        className="study-modal-box"
        data-modal-box="true"
        data-mode={isVideoLecture ? 'video' : 'pdf'}
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        data-rotated-landscape={isRotatedLandscape ? 'true' : 'false'}
        style={rotatedBoxStyle}
      >
        {media.isFolder ? (
          <div className="flex-1 w-full bg-[#0D111B] flex flex-col">
            <div className="h-14 px-4 sm:px-5 flex items-center justify-between border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <FolderOpen className="w-4 h-4 text-sky-400 shrink-0" />
                <h2 className="text-sm font-bold text-white truncate">{material.title}</h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-rose-500/80 text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
              <p className="text-xs text-slate-300 max-w-md">
                This item links to an external folder. Open it to browse all files.
              </p>
              <a
                href={media.openInNativeUrl || material.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open Folder</span>
              </a>
            </div>
          </div>
        ) : isVideoLecture ? (
          /* BOX-FREE FLOATING ICON VIDEO PLAYER (AMOLED #000000 STAGE, ZERO CONTAINERS) */
          <div className="relative flex-1 min-h-0 w-full h-full flex flex-col bg-black text-white">
            <div
              ref={videoWrapperRef}
              data-video-wrapper="true"
              onMouseMove={scheduleHideControls}
              onPointerDown={directVideoSrc ? handleStagePointerDown : undefined}
              onPointerMove={directVideoSrc ? handleStagePointerMove : undefined}
              onPointerUp={directVideoSrc ? handleStagePointerUp : undefined}
              onPointerCancel={directVideoSrc ? handleStagePointerUp : undefined}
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
                      maxHeight: '82dvh',
                      backgroundColor: '#000000',
                      touchAction: directVideoSrc ? 'none' : 'auto'
                    }
              }
            >
              {/* Subtle Top Scrim Gradient (Not a box, improves readability over bright slides) */}
              <div
                className={`pointer-events-none absolute inset-x-0 top-0 h-20 z-20 bg-gradient-to-b from-black/75 via-black/30 to-transparent transition-opacity duration-300 ${
                  controlsVisible || !directVideoSrc || !isPlaying || videoError ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Freely Floating Top Header: Lecture Title + Close Icon (Zero Boxes) */}
              <div
                data-hud-control="true"
                onPointerDown={(e) => e.stopPropagation()}
                className={`absolute top-3 inset-x-3.5 sm:inset-x-5 z-40 flex items-center justify-between gap-3 transition-all duration-300 ${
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
                    <span className="text-[11px] font-mono font-bold text-sky-400 shrink-0">
                      {VIDEO_QUALITY_LABELS[videoQuality]}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="no-liquid p-1.5 bg-transparent border-none shadow-none text-white hover:text-rose-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-black gap-2">
                  <div className="w-11 h-11 rounded-full border-2 border-white/25 border-t-sky-400 animate-spin" />
                  <span className="text-xs font-mono font-bold text-white/80 tabular-nums">
                    {cloudLoadPct}%
                  </span>
                </div>
              ) : cloudLoadError ? (
                <div className="flex flex-col items-center justify-center h-full bg-black">
                  <AlertCircle className="w-8 h-8 text-rose-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]" />
                </div>
              ) : (isResolvingBackend || !workerProbeDone) && !directVideoSrc ? (
                <div className="pointer-events-none w-full h-full flex items-center justify-center bg-black">
                  <div className="w-11 h-11 rounded-full border-2 border-white/20 border-t-sky-400 animate-spin" />
                </div>
              ) : driveDirectLoading && !directVideoSrc ? (
                <div className="pointer-events-none w-full h-full flex flex-col items-center justify-center bg-black gap-2.5">
                  <div className="w-11 h-11 rounded-full border-2 border-white/20 border-t-emerald-400 animate-spin" />
                  <span className="text-xs font-mono font-bold text-white/85 tabular-nums">
                    {driveDirectPct}%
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
              ) : directVideoSrc ? (
                <>
                  {/* GPU-Accelerated HTML5 <video> Pipeline (Native MP4/WebM + mpegts.js MSE for MPEG-TS) */}
                  <video
                    key={material.id}
                    ref={videoRef}
                    src={useMpegTsMseMode ? undefined : directVideoSrc}
                    crossOrigin={
                      hasActiveWorkerUrl &&
                      streamWorkerBaseUrl &&
                      directVideoSrc.startsWith(streamWorkerBaseUrl)
                        ? 'anonymous'
                        : undefined
                    }
                    playsInline
                    preload="auto"
                    disablePictureInPicture={false}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      ensurePlayerDimensionsAndStandardFit();
                      vid.playbackRate = playbackRate;
                      vid.volume = volume;
                      vid.muted = isMuted;
                      const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                      if (dur > 0 && videoQuality === 'auto') {
                        if (!isMpegTsDetected || tsTotalDurationSec === 0) {
                          setDuration(dur);
                        }
                        if (lastKnownDurationRef.current === 0) {
                          lastKnownDurationRef.current = dur;
                        }
                      }
                      if (
                        !isAnchoredStream &&
                        resumeTimeRef.current > 0.5 &&
                        (dur === 0 || resumeTimeRef.current < dur - 0.3)
                      ) {
                        try {
                          vid.currentTime = resumeTimeRef.current;
                        } catch {}
                        resumeTimeRef.current = 0;
                      }
                      setVideoError(false);
                      setIsBuffering(false);
                    }}
                    onLoadedData={(e) => {
                      const vid = e.currentTarget;
                      clearStallWatchdog();
                      setVideoError(false);
                      if (vid.readyState >= 2) {
                        setIsBuffering(false);
                      }
                    }}
                    onCanPlay={(e) => {
                      const vid = e.currentTarget;
                      clearStallWatchdog();
                      setVideoError(false);
                      setIsBuffering(false);
                      const shouldAutoResume =
                        wasPlayingBeforeSwitchRef.current || !hasAttemptedInitialAutoPlayRef.current;
                      if (shouldAutoResume && vid.paused) {
                        hasAttemptedInitialAutoPlayRef.current = true;
                        wasPlayingBeforeSwitchRef.current = false;
                        void vid.play().catch(() => {
                          setIsPlaying(false);
                          setIsBuffering(false);
                        });
                      } else {
                        wasPlayingBeforeSwitchRef.current = false;
                      }
                    }}
                    onCanPlayThrough={() => {
                      clearStallWatchdog();
                      setVideoError(false);
                      setIsBuffering(false);
                    }}
                    onSeeked={() => {
                      clearStallWatchdog();
                      if (videoRef.current && videoRef.current.readyState >= 2) {
                        setIsBuffering(false);
                      }
                    }}
                    onWaiting={() => {
                      if (videoRef.current && videoRef.current.readyState < 3) {
                        setIsBuffering(true);
                        if (!videoRef.current.paused) {
                          armStallWatchdog();
                        }
                      }
                    }}
                    onStalled={() => {
                      if (videoRef.current && videoRef.current.readyState < 3) {
                        setIsBuffering(true);
                        if (!videoRef.current.paused) {
                          armStallWatchdog();
                        }
                      }
                    }}
                    onPlaying={() => {
                      clearStallWatchdog();
                      stallRecoveryCountRef.current = 0;
                      setIsPlaying(true);
                      setVideoError(false);
                      setIsBuffering(false);
                      scheduleHideControls();
                    }}
                    onPause={() => {
                      clearStallWatchdog();
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setControlsVisible(true);
                    }}
                    onEnded={() => {
                      clearStallWatchdog();
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setControlsVisible(true);
                    }}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      const rawCur = vid.currentTime || 0;
                      const logicalCur = isAnchoredStream ? tsSeekOffsetRef.current + rawCur : rawCur;
                      lastPlaybackTimeRef.current = rawCur;
                      clearStallWatchdog();
                      stallRecoveryCountRef.current = 0;
                      if (vid.readyState >= 2) {
                        setIsBuffering(false);
                      }
                      if (!isScrubbing) {
                        setCurrentTime(logicalCur);
                      }
                      const totalDur = effectiveTotalDuration || (Number.isFinite(vid.duration) ? vid.duration : 0);
                      if (totalDur > 0 && vid.buffered.length > 0) {
                        const rawEnd = vid.buffered.end(vid.buffered.length - 1);
                        const logicalEnd = isAnchoredStream
                          ? tsSeekOffsetRef.current + rawEnd
                          : rawEnd;
                        setBufferedPct(Math.min(100, (logicalEnd / totalDur) * 100));
                      }
                    }}
                    onError={() => {
                      clearStallWatchdog();
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setControlsVisible(true);
                      const vid = videoRef.current;
                      if (vid && vid.currentTime > 0.5 && !isMpegTsDetected) {
                        resumeTimeRef.current = vid.currentTime;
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
                        setVideoError(false);
                        return;
                      }

                      // Client-side MPEG-TS signature fallback ONLY on CORS-readable origins (same-origin /api/*, blob:, or verified Worker)
                      const canProbeDirectBytes =
                        directVideoSrc.startsWith('/') ||
                        directVideoSrc.startsWith('blob:') ||
                        Boolean(
                          hasActiveWorkerUrl &&
                            streamWorkerBaseUrl &&
                            directVideoSrc.startsWith(streamWorkerBaseUrl)
                        );
                      if (
                        isDriveVideo &&
                        !isMpegTsDetected &&
                        !tsProbeAttemptedRef.current &&
                        directVideoSrc &&
                        canProbeDirectBytes
                      ) {
                        tsProbeAttemptedRef.current = true;
                        void fetch(directVideoSrc, { headers: { Range: 'bytes=0-511' } })
                          .then(async (resp) => {
                            if (!resp.ok) return false;
                            const buf = new Uint8Array(await resp.arrayBuffer());
                            if (buf.length >= 377 && buf[0] === 0x47 && buf[188] === 0x47 && buf[376] === 0x47) {
                              setIsMpegTsDetected(true);
                              setVideoError(false);
                              setIsBuffering(true);
                              return true;
                            }
                            return false;
                          })
                          .then((switchedToTs) => {
                            if (switchedToTs) return;
                            if (hasActiveWorkerUrl && backendResolved?.streamUrl) {
                              setWorkerStreamFailed(true);
                            } else if (stallRecoveryCountRef.current < 2) {
                              stallRecoveryCountRef.current += 1;
                              setStreamReloadNonce((n) => n + 1);
                            } else {
                              setVideoError(true);
                            }
                          })
                          .catch(() => {
                            if (hasActiveWorkerUrl && backendResolved?.streamUrl) {
                              setWorkerStreamFailed(true);
                            } else {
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
                      // Diagnose HTTP 403/404 from /api/drive/stream before retrying
                      if (isDriveVideo && backendResolved?.streamUrl && !hasActiveWorkerUrl) {
                        void fetch(backendResolved.streamUrl, { method: 'HEAD' })
                          .then((resp) => {
                            if (resp.status === 403) {
                              setDriveAuthNeeded(true);
                              setVideoError(true);
                              if (!driveAccessToken) {
                                showToast(
                                  `Private Google Drive file — tap the Key icon to sign in (${DEFAULT_DRIVE_GMAIL})`,
                                  'info'
                                );
                              }
                              return;
                            }
                            if (resp.status === 404) {
                              setVideoError(true);
                              return;
                            }
                            if (stallRecoveryCountRef.current < 2) {
                              stallRecoveryCountRef.current += 1;
                              setStreamReloadNonce((n) => n + 1);
                              return;
                            }
                            setVideoError(true);
                          })
                          .catch(() => {
                            if (stallRecoveryCountRef.current < 2) {
                              stallRecoveryCountRef.current += 1;
                              setStreamReloadNonce((n) => n + 1);
                            } else {
                              setVideoError(true);
                            }
                          });
                        return;
                      }
                      // Soft range-retry up to 2 times cleanly
                      if (stallRecoveryCountRef.current < 2) {
                        stallRecoveryCountRef.current += 1;
                        setStreamReloadNonce((n) => n + 1);
                        return;
                      }
                      setVideoError(true);
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      filter: `brightness(${videoBrightness})`,
                      transform: 'translate3d(0,0,0)',
                      willChange: 'transform',
                      contain: 'strict',
                      backgroundColor: '#000000'
                    }}
                  />

                  {/* Freely Floating Double-Tap Seek Feedback (-10s / +10s, Zero Box) */}
                  {seekFeedback && (
                    <div
                      key={seekFeedback.key}
                      className={`originos-seek-arc pointer-events-none absolute inset-y-0 z-20 w-[40%] flex flex-col items-center justify-center drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)] ${
                        seekFeedback.side === 'left' ? 'left-0' : 'right-0'
                      }`}
                    >
                      {seekFeedback.side === 'left' ? (
                        <RotateCcw className="w-8 h-8 text-white mb-1" />
                      ) : (
                        <RotateCw className="w-8 h-8 text-white mb-1" />
                      )}
                      <span className="text-xs font-mono font-bold text-white tabular-nums">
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
                        <Volume2 className="w-4 h-4 text-sky-300 shrink-0" />
                      )}
                      <div className="relative w-1 h-24 rounded-full bg-white/25 overflow-hidden">
                        <div
                          className={`absolute inset-x-0 bottom-0 rounded-full ${
                            verticalOsd.kind === 'brightness' ? 'bg-amber-300' : 'bg-sky-400'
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

                  {/* Pure SVG Buffering Ring */}
                  {isBuffering && !videoError && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full border-2 border-white/20 border-t-sky-400 animate-spin" />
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
                            setVideoError(false);
                            setDriveAuthNeeded(false);
                            setDirectDriveHtml5Failed(false);
                            setDriveIframeFallback(false);
                            setIsBuffering(true);
                            stallRecoveryCountRef.current = 0;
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

                  {/* Freely Floating Center Transport Trio (-10s | Play/Pause | +10s — Zero Boxes) */}
                  {!videoError && (
                    <div
                      data-hud-control="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`absolute inset-0 z-20 flex items-center justify-center gap-10 sm:gap-16 pointer-events-none transition-opacity duration-200 ${
                        controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSeekBy(-10)}
                        aria-label="Rewind 10 seconds"
                        className={`no-liquid p-3 bg-transparent border-none shadow-none text-white/90 hover:text-sky-300 drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)] flex flex-col items-center justify-center cursor-pointer active:scale-90 transition ${
                          controlsVisible || !isPlaying ? 'pointer-events-auto' : 'pointer-events-none'
                        }`}
                      >
                        <RotateCcw className="w-7 h-7 sm:w-8 sm:h-8" />
                        <span className="text-[10px] font-mono font-bold tabular-nums mt-0.5">-10s</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className={`no-liquid p-3.5 bg-transparent border-none shadow-none text-white hover:scale-110 drop-shadow-[0_4px_20px_rgba(0,0,0,0.98)] flex items-center justify-center cursor-pointer active:scale-90 transition-transform ${
                          controlsVisible || !isPlaying
                            ? isBuffering && isPlaying
                              ? 'opacity-0 pointer-events-none'
                              : 'pointer-events-auto'
                            : 'pointer-events-none'
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-11 h-11 sm:w-12 sm:h-12 fill-white" />
                        ) : (
                          <Play className="w-11 h-11 sm:w-12 sm:h-12 fill-white ml-1" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSeekBy(10)}
                        aria-label="Forward 10 seconds"
                        className={`no-liquid p-3 bg-transparent border-none shadow-none text-white/90 hover:text-sky-300 drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)] flex flex-col items-center justify-center cursor-pointer active:scale-90 transition ${
                          controlsVisible || !isPlaying ? 'pointer-events-auto' : 'pointer-events-none'
                        }`}
                      >
                        <RotateCw className="w-7 h-7 sm:w-8 sm:h-8" />
                        <span className="text-[10px] font-mono font-bold tabular-nums mt-0.5">+10s</span>
                      </button>
                    </div>
                  )}

                  {/* Subtle Bottom Scrim Gradient (Not a box, keeps floating icons crisp over light videos) */}
                  <div
                    className={`pointer-events-none absolute inset-x-0 bottom-0 h-28 z-20 bg-gradient-to-t from-black/85 via-black/40 to-transparent transition-opacity duration-300 ${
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
                      className={`w-full max-w-4xl px-1 sm:px-2 py-0.5 ${
                        controlsVisible || isScrubbing || !isPlaying ? 'pointer-events-auto' : 'pointer-events-none'
                      }`}
                    >
                      {/* Pointer-Capture Timeline Scrubber (Never Sticks on Drag, Slide-off, or Rotated Landscape) */}
                      <div
                        ref={scrubberTrackRef}
                        role="slider"
                        aria-label="Timeline"
                        aria-valuemin={0}
                        aria-valuemax={Math.round(effectiveTotalDuration || 0)}
                        aria-valuenow={Math.round(effectiveTime || 0)}
                        onPointerDown={handleScrubberPointerDown}
                        onPointerMove={handleScrubberPointerMove}
                        onPointerUp={handleScrubberPointerUp}
                        onPointerCancel={handleScrubberPointerCancel}
                        onLostPointerCapture={handleScrubberPointerCancel}
                        onPointerLeave={() => setHoverScrubTime(null)}
                        style={{ touchAction: 'none' }}
                        className="relative w-full h-7 flex items-center cursor-pointer group select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                      >
                        {/* Live Drag / Hover Floating Timestamp Tooltip */}
                        {(isScrubbing ? scrubPreviewTime : hoverScrubTime) !== null &&
                          effectiveTotalDuration > 0 && (
                            <span
                              className="pointer-events-none absolute -top-5 -translate-x-1/2 text-[11px] font-mono font-bold text-white tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,1)]"
                              style={{
                                left: `${Math.max(
                                  4,
                                  Math.min(
                                    96,
                                    (((isScrubbing ? scrubPreviewTime : hoverScrubTime) || 0) /
                                      effectiveTotalDuration) *
                                      100
                                  )
                                )}%`
                              }}
                            >
                              {formatTime((isScrubbing ? scrubPreviewTime : hoverScrubTime) || 0)}
                            </span>
                          )}

                        {/* Scrubber Track */}
                        <div
                          className={`relative w-full rounded-full bg-white/25 overflow-hidden transition-[height] duration-150 ${
                            isScrubbing ? 'h-2' : 'h-1 group-hover:h-1.5'
                          }`}
                        >
                          <div
                            className="absolute inset-0 bg-white/40"
                            style={{
                              transformOrigin: 'left center',
                              transform: `scaleX(${Math.max(0, Math.min(1, bufferedPct / 100))})`,
                              willChange: 'transform'
                            }}
                          />
                          <div
                            className="absolute inset-0 bg-gradient-to-r from-sky-400 via-cyan-300 to-white"
                            style={{
                              transformOrigin: 'left center',
                              transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`,
                              willChange: 'transform'
                            }}
                          />
                        </div>

                        {/* Glowing Scrubber Thumb */}
                        <div
                          className={`pointer-events-none absolute top-1/2 rounded-full bg-white shadow-[0_0_12px_rgba(56,189,248,0.95)] transition-transform duration-100 ${
                            isScrubbing ? 'w-4 h-4 scale-110' : 'w-3 h-3 group-hover:scale-125'
                          }`}
                          style={{
                            left: `${progressPct}%`,
                            transform: 'translate3d(-50%, -50%, 0)',
                            willChange: 'transform'
                          }}
                        />
                      </div>

                      {/* Clean & Intuitive Floating Controls Row (Zero Boxes / Pills) */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.98)]">
                        {/* Left Group: Play/Pause, Mute + Pointer Volume Bar, Timestamp */}
                        <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
                          <button
                            type="button"
                            onClick={handleTogglePlay}
                            aria-label={isPlaying ? 'Pause' : 'Play'}
                            className="no-liquid p-1 bg-transparent border-none shadow-none text-white hover:text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                          >
                            {isPlaying ? (
                              <Pause className="w-5 h-5 fill-white" />
                            ) : (
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            )}
                          </button>

                          {/* Mute Button + Custom Pointer-Capture Volume Track */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={handleToggleMute}
                              aria-label={isMuted ? 'Unmute' : 'Mute'}
                              className="no-liquid p-1 bg-transparent border-none shadow-none text-white hover:text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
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
                                  className="absolute inset-0 bg-white"
                                  style={{
                                    transformOrigin: 'left center',
                                    transform: `scaleX(${isMuted ? 0 : volume})`,
                                    willChange: 'transform'
                                  }}
                                />
                              </div>
                              <div
                                className="pointer-events-none absolute top-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                                style={{
                                  left: `${(isMuted ? 0 : volume) * 100}%`,
                                  transform: 'translate3d(-50%, -50%, 0)'
                                }}
                              />
                            </div>
                          </div>

                          {/* Tabular Monospace Timestamp */}
                          <span className="text-[11px] sm:text-xs font-mono font-semibold text-white/95 tabular-nums whitespace-nowrap">
                            {formatTime(effectiveTime)} / {formatTime(effectiveTotalDuration)}
                          </span>
                        </div>

                        {/* Right Group: Quality, Speed, PiP, Fullscreen */}
                        <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                          {/* Video Quality Selector (Auto, 1080p, 720p, 480p, 360p, 240p) */}
                          {canSelectQuality && (
                            <div className="relative">
                              {showQualityMenu && (
                                <div className="absolute bottom-9 right-0 z-40 flex flex-col items-end gap-1.5 py-1 min-w-[68px] drop-shadow-[0_2px_12px_rgba(0,0,0,1)]">
                                  {VIDEO_QUALITIES.map((q) => (
                                    <button
                                      key={q}
                                      type="button"
                                      onClick={() => handleSelectQuality(q)}
                                      className={`no-liquid py-0.5 bg-transparent border-none shadow-none text-[12px] font-mono tabular-nums flex items-center gap-1 cursor-pointer transition ${
                                        videoQuality === q
                                          ? 'text-sky-400 font-black scale-105'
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
                                    ? 'text-sky-400 hover:text-sky-300'
                                    : 'text-white hover:text-sky-300'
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
                              <div className="absolute bottom-9 right-0 z-40 flex flex-col items-end gap-1.5 py-1 min-w-[56px] drop-shadow-[0_2px_12px_rgba(0,0,0,1)]">
                                {PLAYBACK_RATES.map((rate) => (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => handleSelectRate(rate)}
                                    className={`no-liquid py-0.5 bg-transparent border-none shadow-none text-[12px] font-mono tabular-nums flex items-center gap-1 cursor-pointer transition ${
                                      playbackRate === rate
                                        ? 'text-sky-400 font-black scale-105'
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
                                  ? 'text-sky-400 hover:text-sky-300'
                                  : 'text-white hover:text-sky-300'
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
                              className="no-liquid p-1 bg-transparent border-none shadow-none text-white hover:text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
                            >
                              <PictureInPicture2 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Fullscreen (Forces Landscape Mode) */}
                          <button
                            type="button"
                            onClick={handleToggleFullscreen}
                            aria-label="Fullscreen"
                            className="no-liquid p-1 bg-transparent border-none shadow-none text-white hover:text-sky-300 flex items-center justify-center cursor-pointer active:scale-90 transition"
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
              ) : youtubeEmbedUrl ? (
                <div className="relative w-full h-full bg-black overflow-hidden">
                  <iframe
                    key={youtubeEmbedUrl}
                    src={youtubeEmbedUrl}
                    title={material.title}
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                    className="w-full h-full border-none block bg-black"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-full bg-black gap-5">
                  <AlertCircle className="w-8 h-8 text-amber-400 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]" />
                  <button
                    type="button"
                    data-hud-control="true"
                    onClick={() => {
                      setVideoError(false);
                      setDirectDriveHtml5Failed(false);
                      setDriveIframeFallback(false);
                      setIsBuffering(true);
                      setStreamReloadNonce((n) => n + 1);
                    }}
                    aria-label="Retry"
                    className="no-liquid p-2 bg-transparent border-none shadow-none text-white hover:text-sky-400 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] flex items-center justify-center cursor-pointer active:scale-90 transition"
                  >
                    <RefreshCw className="w-6 h-6" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* GOOGLE DRIVE NATIVE PDF READER WITH FLOATING TOP-RIGHT CLOSE & BOTTOM-CENTER ZOOM CONTROLS */
          <div className="relative flex-1 min-h-0 w-full h-full flex flex-col bg-[#111623]">
            {/* Subtle Floating Document Title Pill (Top-Left, Non-Blocking) */}
            <div className="pointer-events-none absolute top-3 left-3 z-30 max-w-[calc(100%-5.25rem)]">
              <div className="inline-flex items-center gap-2 max-w-full px-3.5 py-2 rounded-full bg-slate-950/80 border border-white/15 shadow-[0_8px_22px_rgba(0,0,0,0.4)]">
                <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <h2 className="text-xs font-bold text-white truncate">
                  {material.title}
                </h2>
              </div>
            </div>

            {/* Floating Top-Right Cross Button to Cancel / Minimize PDF */}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close or minimize PDF"
              title="Close / Minimize PDF (Esc)"
              className="no-liquid absolute top-3 right-3 z-40 w-11 h-11 rounded-full bg-slate-950/90 hover:bg-rose-500 text-white border border-white/25 shadow-[0_10px_28px_rgba(0,0,0,0.55)] flex items-center justify-center cursor-pointer active:scale-90 transition-transform duration-150"
            >
              <X className="w-5 h-5 stroke-[2.5]" />
            </button>

            <div
              className="study-pdf-wrapper relative flex-1 min-h-0 w-full bg-[#141926] overflow-hidden"
              data-pdf-wrapper="true"
            >
              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#111623] text-sky-400 space-y-3">
                  <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                  <p className="text-xs font-mono font-bold text-slate-300">
                    Loading Document ({cloudLoadPct}%)...
                  </p>
                </div>
              ) : cloudLoadError ? (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-rose-400" />
                  <p className="text-sm font-bold text-white">{cloudLoadError}</p>
                </div>
              ) : isPhotoMaterial && (resolvedCloudObjectUrl || rawMaterialUrl) ? (
                <div className="w-full h-full flex items-center justify-center p-3 overflow-auto bg-[#0B0F19]">
                  <img
                    src={isCloudUrl ? resolvedCloudObjectUrl : rawMaterialUrl}
                    alt={material.title}
                    className="max-w-full max-h-full object-contain rounded-lg"
                    style={{
                      transform: `scale(${pdfZoom})`,
                      transformOrigin: 'center center',
                      transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                      willChange: 'transform'
                    }}
                  />
                </div>
              ) : !isCloudUrl && !pdfCacheLookupDone && !pdfAutoFallbackToDrive ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-3 text-sky-400">
                  <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                  <p className="text-xs font-mono font-bold text-slate-300">
                    Opening {material.title}...
                  </p>
                </div>
              ) : !pdfAutoFallbackToDrive && canvasPdfSourceUrl ? (
                <MobilePdfCanvasViewer
                  key={canvasPdfSourceUrl}
                  src={canvasPdfSourceUrl}
                  cacheKey={pdfCacheKey}
                  title={material.title}
                  onAutoFallback={embeddableDocumentUrl ? handlePdfCanvasFailure : undefined}
                />
              ) : embeddableDocumentUrl ? (
                <>
                  {!iframeLoaded && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#111623] text-sky-400 space-y-3 pointer-events-none">
                      <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                      <p className="text-xs font-mono font-bold text-slate-300">
                        Opening PDF Document...
                      </p>
                    </div>
                  )}

                  {/* Scrollable 120fps GPU-Scaled Viewport for Embedded PDF Reader */}
                  <div
                    className="w-full h-full overflow-auto bg-[#141926]"
                    style={{ WebkitOverflowScrolling: 'touch' }}
                  >
                    <div
                      style={
                        pdfZoom >= 1
                          ? {
                              position: 'relative',
                              width: `${pdfZoom * 100}%`,
                              height: `${pdfZoom * 100}%`,
                              minWidth: '100%',
                              minHeight: '100%'
                            }
                          : {
                              position: 'relative',
                              width: '100%',
                              height: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }
                      }
                    >
                      <div
                        style={
                          pdfZoom >= 1
                            ? {
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: `${100 / pdfZoom}%`,
                                height: `${100 / pdfZoom}%`,
                                transform: `translate3d(0, 0, 0) scale(${pdfZoom})`,
                                transformOrigin: 'top left',
                                transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                                willChange: 'transform'
                              }
                            : {
                                width: '100%',
                                height: '100%',
                                transform: `translate3d(0, 0, 0) scale(${pdfZoom})`,
                                transformOrigin: 'center center',
                                transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                                willChange: 'transform'
                              }
                        }
                      >
                        <iframe
                          key={embeddableDocumentUrl}
                          ref={pdfIframeRef}
                          src={embeddableDocumentUrl}
                          title={material.title}
                          onLoad={() => setIframeLoaded(true)}
                          className="w-full h-full border-none block bg-[#141926]"
                          allow="fullscreen"
                          referrerPolicy="no-referrer-when-downgrade"
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-rose-400" />
                  <p className="text-sm font-bold text-white">Document preview unavailable.</p>
                </div>
              )}

              {/* Floating Middle-Bottom Zoom In & Zoom Out Control Pill */}
              {((embeddableDocumentUrl && (pdfAutoFallbackToDrive || !canvasPdfSourceUrl)) || isPhotoMaterial) && !cloudLoadError && (
                <div
                  style={{
                    bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)'
                  }}
                  className="pointer-events-auto absolute left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-slate-950/92 border border-white/20 shadow-[0_12px_34px_rgba(0,0,0,0.6)]"
                >
                  <button
                    type="button"
                    onClick={handlePdfZoomOut}
                    disabled={pdfZoom <= 0.6}
                    aria-label="Zoom out PDF"
                    title="Zoom Out (-)"
                    className="no-liquid w-10 h-10 rounded-full bg-white/10 hover:bg-sky-500/85 disabled:opacity-35 disabled:hover:bg-white/10 text-white flex items-center justify-center cursor-pointer active:scale-90 transition"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handlePdfZoomReset}
                    aria-label="Reset zoom to 100%"
                    title="Reset Zoom (0)"
                    className="no-liquid min-w-[54px] h-10 px-2.5 rounded-full hover:bg-white/10 text-xs font-mono font-bold text-white tabular-nums flex items-center justify-center cursor-pointer transition"
                  >
                    {Math.round(pdfZoom * 100)}%
                  </button>

                  <button
                    type="button"
                    onClick={handlePdfZoomIn}
                    disabled={pdfZoom >= 2.6}
                    aria-label="Zoom in PDF"
                    title="Zoom In (+)"
                    className="no-liquid w-10 h-10 rounded-full bg-white/10 hover:bg-sky-500/85 disabled:opacity-35 disabled:hover:bg-white/10 text-white flex items-center justify-center cursor-pointer active:scale-90 transition"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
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
