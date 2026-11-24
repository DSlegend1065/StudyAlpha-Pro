import React, { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import {
  resolveMediaUrl,
  toEmbeddableDriveUrl,
  toNativeGoogleDriveReaderUrl,
  isDirectVideoFileUrl,
  extractDriveFileId,
  buildWorkerStreamUrl,
  buildDirectDriveDownloadUrl,
  buildAndroidVlcIntentUrl,
  buildDesktopVlcProtocolUrl,
  ONLINE_PLAYER_CLOUD_URL,
  buildOnlinePlayerDriveUrl
} from '../utils/driveUtils';
import {
  DEFAULT_WORKER_EXAMPLE_URL,
  normalizeAndValidateWorkerUrl
} from '../services/streamingConfigService';
import {
  DEFAULT_DRIVE_GMAIL,
  GoogleDriveVideoFile,
  BackendDriveResolveResult,
  fetchGoogleDriveFileMeta,
  fetchGoogleDriveVideoBlobUrl,
  formatDriveFileSize,
  resolveDriveVideoViaBackend
} from '../services/googleWorkspaceService';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
import { useStudy } from '../context/StudyContext';
import { MobilePdfCanvasViewer } from './MobilePdfCanvasViewer';
import { GoogleSignInButton } from './GoogleSignInButton';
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
  Film,
  ZoomIn,
  ZoomOut,
  Tv,
  CloudLightning,
  Save,
  Globe,
  CheckCircle2,
  Copy,
  HardDrive
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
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
    updateStreamWorkerBaseUrl,
    driveAccessToken,
    driveConnectedEmail,
    isDriveSigningIn,
    connectGoogleDriveAccount
  } = useStudy();
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [pdfAutoFallbackToDrive, setPdfAutoFallbackToDrive] = useState<boolean>(false);
  const [pdfZoom, setPdfZoom] = useState<number>(1);

  const subFolderLower = (material.subFolderId || '').trim().toLowerCase();
  const subjectLower = (material.subjectId || '').trim().toLowerCase();
  const rawMaterialUrl = (material.driveUrl || material.pdfUrl || '').trim();

  const [resolvedCloudObjectUrl, setResolvedCloudObjectUrl] = useState<string>('');
  const [resolvedCloudMimeType, setResolvedCloudMimeType] = useState<string>('');
  const [resolvedCloudFileType, setResolvedCloudFileType] = useState<'video' | 'photo' | 'pdf' | ''>('');
  const [cloudLoadPct, setCloudLoadPct] = useState<number>(0);
  const [cloudLoadError, setCloudLoadError] = useState<string>('');

  // OnlinePlayer Cloud Video Player + Backend Drive Extraction & Direct Streaming state
  const [drivePlayerMode, setDrivePlayerMode] = useState<
    'drive-direct' | 'onlineplayer-auto' | 'onlineplayer-cloud'
  >('drive-direct');
  const [backendResolved, setBackendResolved] = useState<BackendDriveResolveResult | null>(null);
  const [isResolvingBackend, setIsResolvingBackend] = useState<boolean>(false);
  const [onlinePlayerLoaded, setOnlinePlayerLoaded] = useState<boolean>(false);
  const [driveFileMeta, setDriveFileMeta] = useState<GoogleDriveVideoFile | null>(null);
  const [driveMetaError, setDriveMetaError] = useState<string>('');
  const [driveDirectBlobUrl, setDriveDirectBlobUrl] = useState<string>('');
  const [driveDirectPct, setDriveDirectPct] = useState<number>(0);
  const [driveDirectLoading, setDriveDirectLoading] = useState<boolean>(false);
  const [driveDirectError, setDriveDirectError] = useState<string>('');

  // 100% Native HTML5 <video> streaming state via Cloudflare Worker or Signed-In Google Drive
  const [directVideoSrc, setDirectVideoSrc] = useState<string>('');
  const [videoError, setVideoError] = useState<string>('');
  const [streamReloadNonce, setStreamReloadNonce] = useState<number>(0);
  const [inlineWorkerInput, setInlineWorkerInput] = useState<string>(streamWorkerBaseUrl);
  const [inlineWorkerError, setInlineWorkerError] = useState<string>('');
  const [isSavingWorkerInline, setIsSavingWorkerInline] = useState<boolean>(false);

  // Native HTML5 <video> controls state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedPct, setBufferedPct] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1);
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
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720
  }));

  const modalBoxRef = useRef<HTMLDivElement>(null);
  const videoWrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const controlsTimeoutRef = useRef<number | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center'
  });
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

  // Resolve cloudfile:// blobs cleanly
  useEffect(() => {
    let active = true;
    if (!isCloudUrl) {
      setResolvedCloudObjectUrl('');
      setResolvedCloudMimeType('');
      setResolvedCloudFileType('');
      setCloudLoadError('');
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

  const extractedDriveFileId =
    backendResolved?.fileId || extractDriveFileId(rawMaterialUrl) || media.fileId || '';
  const isDriveVideo =
    isVideoLecture && !isCloudUrl && media.type === 'gdrive' && Boolean(extractedDriveFileId);
  const isUsingOnlinePlayer =
    isDriveVideo &&
    (drivePlayerMode === 'onlineplayer-cloud' || drivePlayerMode === 'onlineplayer-auto');

  const onlinePlayerIframeUrl = isDriveVideo
    ? drivePlayerMode === 'onlineplayer-auto'
      ? backendResolved?.onlinePlayerAutoloadUrl ||
        buildOnlinePlayerDriveUrl(extractedDriveFileId, {
          workerBaseUrl: streamWorkerBaseUrl,
          resourceKey: backendResolved?.resourceKey || media.resourceKey,
          mode: 'autoload',
          theme: 'dark'
        })
      : backendResolved?.onlinePlayerCloudUrl || ONLINE_PLAYER_CLOUD_URL
    : ONLINE_PLAYER_CLOUD_URL;

  const hasBackendStream = Boolean(backendResolved?.streamUrl);
  const needsDriveOrWorkerSetup =
    isDriveVideo &&
    drivePlayerMode === 'drive-direct' &&
    !isResolvingBackend &&
    !hasBackendStream &&
    !streamWorkerBaseUrl &&
    !driveAccessToken;

  useEffect(() => {
    setInlineWorkerInput(streamWorkerBaseUrl);
  }, [streamWorkerBaseUrl]);

  // Reset OnlinePlayer loading spinner when switching lecture or mode
  useEffect(() => {
    setOnlinePlayerLoaded(false);
  }, [material.id, drivePlayerMode, onlinePlayerIframeUrl]);

  // Step 1-3 Backend API Pipeline: Extract any Drive link -> Verify on Google Drive Cloud -> Mint HTTP 206 streamUrl
  useEffect(() => {
    let active = true;
    setBackendResolved(null);
    setDriveFileMeta(null);

    if (!isDriveVideo || !rawMaterialUrl) {
      setIsResolvingBackend(false);
      return;
    }

    setIsResolvingBackend(true);
    setDriveMetaError('');

    resolveDriveVideoViaBackend(rawMaterialUrl)
      .then((res) => {
        if (!active) return;
        setBackendResolved(res);
        if (res?.file) {
          setDriveFileMeta({
            id: res.file.id,
            name: res.file.name,
            mimeType: res.file.mimeType,
            size: res.file.size,
            thumbnailLink: res.file.thumbnailLink
          });
        }
        if (res?.warning) {
          setDriveMetaError(res.warning);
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
  }, [isDriveVideo, rawMaterialUrl, driveAccessToken, streamReloadNonce]);

  // Fallback client-side Google Drive metadata check when backend resolver is unavailable (e.g. static host)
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
          setDriveMetaError('');
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setDriveMetaError(
            (err as { message?: string })?.message || 'Could not read Google Drive metadata.'
          );
        }
      });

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

  // Client-side Google Drive Blob fallback ONLY when backend range streamer AND Worker are both unavailable
  useEffect(() => {
    let active = true;
    let createdObjectUrl = '';
    const abortCtrl = new AbortController();

    setDriveDirectError('');
    setDriveDirectPct(0);

    if (
      !isDriveVideo ||
      drivePlayerMode !== 'drive-direct' ||
      isResolvingBackend ||
      hasBackendStream ||
      streamWorkerBaseUrl ||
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
      .catch((err: unknown) => {
        if (!active || abortCtrl.signal.aborted) return;
        setDriveDirectLoading(false);
        setDriveDirectError(
          (err as { message?: string })?.message ||
            'Could not stream directly from Google Drive.'
        );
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
    drivePlayerMode,
    isResolvingBackend,
    hasBackendStream,
    streamWorkerBaseUrl,
    driveAccessToken,
    extractedDriveFileId,
    media.resourceKey,
    driveFileMeta?.size,
    streamReloadNonce
  ]);

  // Direct HTML5 <video> Stream Resolution (Backend Range Stream -> Cloudflare Worker -> Drive Blob -> Cloudfile -> Direct Video)
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedPct(0);
    setVideoError('');
    setShowSpeedMenu(false);
    playerInitializedRef.current = false;

    if (!isVideoLecture) {
      setDirectVideoSrc('');
      return;
    }

    // 1. YouTube links (non-Drive)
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

    // 4. Google Drive Video in 'drive-direct' mode -> Backend HTTP 206 Stream -> Cloudflare Worker -> Drive Blob
    if (media.type === 'gdrive' && extractedDriveFileId) {
      if (drivePlayerMode !== 'drive-direct') {
        setDirectVideoSrc('');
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

      const workerStream = buildWorkerStreamUrl(
        streamWorkerBaseUrl,
        extractedDriveFileId,
        media.resourceKey
      );
      if (workerStream) {
        setDirectVideoSrc(
          streamReloadNonce > 0 ? `${workerStream}&retry=${streamReloadNonce}` : workerStream
        );
      } else if (driveDirectBlobUrl) {
        setDirectVideoSrc(driveDirectBlobUrl);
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
    backendResolved?.streamUrl,
    isResolvingBackend,
    streamWorkerBaseUrl,
    drivePlayerMode,
    driveDirectBlobUrl,
    material.id,
    streamReloadNonce
  ]);

  const handleCopyDriveShareLink = useCallback(async () => {
    const shareUrl = extractedDriveFileId
      ? `https://drive.google.com/file/d/${extractedDriveFileId}/view`
      : rawMaterialUrl;
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      playSound('success', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      showToast('Google Drive video link copied!', 'success');
    } catch {
      showToast('Could not copy link automatically.', 'error');
    }
  }, [extractedDriveFileId, hapticsEnabled, rawMaterialUrl, showToast, soundEnabled]);

  const handleSaveInlineWorker = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setInlineWorkerError('');
      const check = normalizeAndValidateWorkerUrl(inlineWorkerInput);
      if (!check.valid || !check.normalized) {
        setInlineWorkerError(
          check.error || `Enter a valid HTTPS Worker URL (e.g. ${DEFAULT_WORKER_EXAMPLE_URL}).`
        );
        return;
      }

      setIsSavingWorkerInline(true);
      try {
        const res = await updateStreamWorkerBaseUrl(check.normalized);
        if (!res.ok) {
          setInlineWorkerError(res.error || 'Could not save Worker URL.');
          return;
        }
        setVideoError('');
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        showToast('Cloudflare Worker connected — starting stream!', 'success');
      } finally {
        setIsSavingWorkerInline(false);
      }
    },
    [hapticsEnabled, inlineWorkerInput, showToast, soundEnabled, updateStreamWorkerBaseUrl]
  );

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
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
        setShowSpeedMenu(false);
      }
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) window.clearTimeout(controlsTimeoutRef.current);
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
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

  const handleSeekBy = useCallback(
    (deltaSeconds: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const maxDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : Infinity;
      const target = Math.max(0, Math.min(maxDur, (vid.currentTime || 0) + deltaSeconds));
      vid.currentTime = target;
      setCurrentTime(target);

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
    [hapticsEnabled, scheduleHideControls]
  );

  // Mobile double-tap left (-10s) / right (+10s) & single-tap center play/pause gesture handler
  const handleVideoSurfaceClick = useCallback(
    (e: React.MouseEvent<HTMLVideoElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
      const side: 'left' | 'right' | 'center' =
        relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center';

      const now = Date.now();
      const isDoubleTap =
        side !== 'center' &&
        lastTapRef.current.side === side &&
        now - lastTapRef.current.time < 300;

      if (isDoubleTap) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = { time: 0, side: 'center' };
        handleSeekBy(side === 'left' ? -10 : 10);
        return;
      }

      lastTapRef.current = { time: now, side };
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }

      if (side === 'center') {
        handleTogglePlay();
      } else {
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          handleTogglePlay();
        }, 230);
      }
    },
    [handleSeekBy, handleTogglePlay]
  );

  const handleSeekBarChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const vid = videoRef.current;
      const val = Number(e.target.value);
      if (vid && Number.isFinite(val)) {
        vid.currentTime = val;
      }
      setCurrentTime(val);
      scheduleHideControls();
    },
    [scheduleHideControls]
  );

  const handleVolumeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const vid = videoRef.current;
      const nextVol = Math.max(0, Math.min(1, Number(e.target.value)));
      setVolume(nextVol);
      const nextMuted = nextVol === 0;
      setIsMuted(nextMuted);
      if (vid) {
        vid.volume = nextVol;
        vid.muted = nextMuted;
      }
      scheduleHideControls();
    },
    [scheduleHideControls]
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
    scheduleHideControls();
  }, [scheduleHideControls]);

  const handleSelectRate = useCallback(
    (nextRate: number) => {
      const vid = videoRef.current;
      setPlaybackRate(nextRate);
      if (vid) vid.playbackRate = nextRate;
      setShowSpeedMenu(false);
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

  // Fullscreen handler supporting Native Fullscreen API, WebKit iOS Fullscreen, and Rotated Mobile Landscape
  const handleToggleFullscreen = useCallback(async () => {
    const container = modalBoxRef.current;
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
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (docAny.webkitFullscreenElement && docAny.webkitExitFullscreen) {
          await docAny.webkitExitFullscreen();
        }
      } catch {}
      try {
        const ori = screen.orientation as ScreenOrientation & { unlock?: () => void };
        ori?.unlock?.();
      } catch {}
      return;
    }

    ensurePlayerDimensionsAndStandardFit();
    setIsFullscreen(true);

    const isMobilePortrait = window.innerWidth < window.innerHeight && window.innerWidth <= 920;

    if (container) {
      const elAny = container as HTMLDivElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      try {
        if (typeof elAny.requestFullscreen === 'function') {
          await elAny.requestFullscreen();
          try {
            const ori = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
            if (isMobilePortrait && ori?.lock) {
              await ori.lock('landscape');
            }
          } catch {
            if (isMobilePortrait) setIsRotatedLandscape(true);
          }
          return;
        }
        if (typeof elAny.webkitRequestFullscreen === 'function') {
          await elAny.webkitRequestFullscreen();
          return;
        }
      } catch {
        // Fall through to iOS video fullscreen or rotated landscape fullscreen
      }
    }

    if (vid && directVideoSrc && typeof vid.webkitEnterFullscreen === 'function') {
      try {
        vid.webkitEnterFullscreen();
        return;
      } catch {}
    }

    if (isMobilePortrait) {
      setIsRotatedLandscape(true);
    }
  }, [directVideoSrc, ensurePlayerDimensionsAndStandardFit, isFullscreen, isRotatedLandscape]);

  // Sync native fullscreen exit (e.g., Esc or hardware back button)
  useEffect(() => {
    const onFsChange = () => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      const activeFs = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);
      if (!activeFs) {
        setIsFullscreen(false);
        setIsRotatedLandscape(false);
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
  const nativeDriveReaderUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : toNativeGoogleDriveReaderUrl(rawMaterialUrl);

  // Only local cloudfile:// blob PDFs (unreachable by Google Drive servers) use canvas rendering;
  // all normal Google Drive & HTTP PDF documents open directly via Google Drive native PDF reader.
  const canvasPdfSourceUrl =
    isDocumentMaterial && isCloudUrl ? resolvedCloudObjectUrl : '';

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
    const timer = window.setTimeout(() => setIframeLoaded(true), 240);
    return () => window.clearTimeout(timer);
  }, [material.id, embeddableDocumentUrl, isCloudUrl, resolvedCloudObjectUrl, cloudLoadError]);

  const handleClose = useCallback(() => {
    const docAny = document as Document & { webkitExitFullscreen?: () => void };
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (docAny.webkitExitFullscreen) {
      try {
        docAny.webkitExitFullscreen();
      } catch {}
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
        if (e.key === ' ' || e.key.toLowerCase() === 'k') {
          e.preventDefault();
          handleTogglePlay();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleSeekBy(10);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleSeekBy(-10);
        } else if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          void handleToggleFullscreen();
        } else if (e.key.toLowerCase() === 'm') {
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
        margin: 0,
        zIndex: 2147483647,
        backgroundColor: '#000000'
      }
    : {
        position: 'relative',
        width: '96vw',
        maxWidth: isVideoLecture ? '1120px' : '1040px',
        height: isVideoLecture ? 'auto' : '90dvh',
        maxHeight: '94dvh',
        margin: 'auto',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '22px',
        overflow: 'hidden',
        backgroundColor: isVideoLecture ? '#000000' : '#0D111B',
        border: '1px solid rgba(255, 255, 255, 0.16)',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.78)',
        color: '#ffffff'
      };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const modalContent = (
    <div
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
        zIndex: isFullscreen || isRotatedLandscape ? 2147483647 : 2147483600,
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
                This item links to a Google Drive folder. Open it directly in Google Drive to browse all files.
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
          /* ONLINEPLAYER CLOUD + GOOGLE DRIVE AUTHENTICATED + CUSTOM HTML5 STREAMING ENGINE */
          <div className="flex-1 min-h-0 w-full h-full flex flex-col bg-black text-white">
            {/* Compact Header Bar with Cloud Stream / OnlinePlayer Switcher, Google Drive Sign-In, Fullscreen & VLC (Hidden in Fullscreen) */}
            {!(isFullscreen || isRotatedLandscape) && (
              <div className="px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 bg-[#090D16] border-b border-white/10 shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Film className="w-4 h-4 text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                      {driveFileMeta?.name || material.title}
                    </h2>
                    {isDriveVideo && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400">
                        {driveConnectedEmail || backendResolved?.accountEmail ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold truncate">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Drive Cloud: {driveConnectedEmail || backendResolved?.accountEmail}
                            </span>
                          </span>
                        ) : hasBackendStream ? (
                          <span className="text-sky-300 font-semibold">
                            Cloud API Extracted • Sign in with {DEFAULT_DRIVE_GMAIL} for private Drive videos
                          </span>
                        ) : (
                          <span>Sign in with {DEFAULT_DRIVE_GMAIL} for Google Drive access</span>
                        )}
                        {driveFileMeta?.size && (
                          <span className="font-mono text-sky-300 shrink-0">
                            • {formatDriveFileSize(driveFileMeta.size)}
                          </span>
                        )}
                        {backendResolved?.file?.height && (
                          <span className="font-mono text-indigo-300 shrink-0">
                            • {backendResolved.file.height}p
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isDriveVideo && (
                    <div className="inline-flex items-center rounded-full bg-white/[0.06] border border-white/12 p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDrivePlayerMode('drive-direct');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition ${
                          drivePlayerMode === 'drive-direct'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Cloud Stream
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrivePlayerMode('onlineplayer-auto');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition ${
                          drivePlayerMode === 'onlineplayer-auto'
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        OnlinePlayer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrivePlayerMode('onlineplayer-cloud');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition ${
                          drivePlayerMode === 'onlineplayer-cloud'
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Cloud Player
                      </button>
                    </div>
                  )}

                  {isDriveVideo && !driveAccessToken && (
                    <GoogleSignInButton
                      compact
                      variant="light"
                      loading={isDriveSigningIn}
                      label="Sign in Drive"
                      loadingLabel="Connecting..."
                      onClick={() => {
                        void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                      }}
                    />
                  )}

                  {(extractedDriveFileId || directVideoSrc) && !isCloudUrl && (
                    <button
                      type="button"
                      onClick={handleStreamInVlc}
                      title="Open direct video stream in VLC Media Player"
                      className="no-liquid inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-orange-500/20 hover:bg-orange-500 border border-orange-400/45 text-orange-200 hover:text-white text-[11px] font-extrabold cursor-pointer transition-colors active:scale-95"
                    >
                      <Tv className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">VLC</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    aria-label="Fullscreen Player"
                    title="Fullscreen (F)"
                    className="no-liquid w-8 h-8 rounded-full bg-white/10 hover:bg-sky-500/80 text-white flex items-center justify-center cursor-pointer transition shrink-0"
                  >
                    <Maximize className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close Player"
                    title="Close (Esc)"
                    className="no-liquid w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer active:scale-90 transition-transform shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Main Video Viewport (Standard Fit object-fit: contain, 100vw x 100dvh in Fullscreen) */}
            <div
              ref={videoWrapperRef}
              data-video-wrapper="true"
              onMouseMove={scheduleHideControls}
              onTouchStart={scheduleHideControls}
              className="study-video-wrapper relative w-full bg-black overflow-hidden select-none flex items-center justify-center"
              style={
                isFullscreen || isRotatedLandscape
                  ? {
                      width: '100%',
                      height: '100%',
                      flex: '1 1 0%',
                      backgroundColor: '#000000'
                    }
                  : isUsingOnlinePlayer
                  ? {
                      width: '100%',
                      height: '72dvh',
                      minHeight: '420px',
                      maxHeight: '80dvh',
                      backgroundColor: '#000000'
                    }
                  : {
                      width: '100%',
                      aspectRatio: '16 / 9',
                      maxHeight: '76dvh',
                      backgroundColor: '#000000'
                    }
              }
            >
              {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black text-sky-400 space-y-3">
                  <div className="w-9 h-9 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                  <p className="text-xs font-mono font-bold text-slate-300">
                    Preparing Video ({cloudLoadPct}%)...
                  </p>
                </div>
              ) : cloudLoadError ? (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-rose-400" />
                  <p className="text-sm font-bold text-white">{cloudLoadError}</p>
                </div>
              ) : isUsingOnlinePlayer ? (
                /* INTEGRATED ONLINEPLAYER CLOUD VIDEO PLAYER (https://onlineplayer.app/en/cloud-video-player) */
                <div className="relative w-full h-full flex flex-col bg-[#070B14]">
                  {(isFullscreen || isRotatedLandscape) && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#090D16]/95 border-b border-white/10 shrink-0 z-30">
                      <span className="text-xs font-bold text-white truncate">
                        {driveFileMeta?.name || material.title} — OnlinePlayer
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleToggleFullscreen}
                          aria-label="Exit Fullscreen"
                          className="no-liquid w-8 h-8 rounded-full bg-white/10 hover:bg-sky-500 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Minimize className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleClose}
                          aria-label="Close Player"
                          className="no-liquid w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="relative flex-1 min-h-0 w-full bg-black">
                    {!onlinePlayerLoaded && (
                      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#070B14] text-sky-400 space-y-2.5">
                        <div className="w-9 h-9 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                        <p className="text-xs font-semibold text-slate-300">
                          Loading OnlinePlayer Cloud Video Player...
                        </p>
                      </div>
                    )}
                    <iframe
                      key={onlinePlayerIframeUrl}
                      src={onlinePlayerIframeUrl}
                      title={`${material.title} — OnlinePlayer`}
                      onLoad={() => setOnlinePlayerLoaded(true)}
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-read; clipboard-write"
                      allowFullScreen
                      referrerPolicy="no-referrer-when-downgrade"
                      className="w-full h-full border-none block bg-black"
                    />
                  </div>

                  {/* Slim Action Bar beneath OnlinePlayer: Copy Drive Link, Sign in with Gmail, Open OnlinePlayer Tab */}
                  {!(isFullscreen || isRotatedLandscape) && (
                    <div className="px-3 sm:px-4 py-2 bg-[#090D16] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                      <div className="flex items-center gap-2 min-w-0 text-slate-300">
                        <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="truncate">
                          {drivePlayerMode === 'onlineplayer-cloud'
                            ? 'onlineplayer.app/en/cloud-player — connect Google Drive or switch to Cloud Stream.'
                            : 'OnlinePlayer streaming the API-extracted Google Drive video.'}
                        </span>
                        {driveMetaError && (
                          <span className="text-amber-300 truncate hidden md:inline">
                            ({driveMetaError})
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleCopyDriveShareLink}
                          className="no-liquid inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer transition"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy Drive Link</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDrivePlayerMode('drive-direct')}
                          className="no-liquid inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500 border border-emerald-400/35 text-emerald-200 hover:text-slate-950 font-bold cursor-pointer transition"
                        >
                          <HardDrive className="w-3 h-3" />
                          <span>Switch to Cloud Stream</span>
                        </button>

                        <a
                          href={onlinePlayerIframeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="no-liquid inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/20 hover:bg-sky-500 border border-sky-400/35 text-sky-200 hover:text-slate-950 font-bold cursor-pointer transition"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open OnlinePlayer</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ) : isResolvingBackend && !directVideoSrc ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#070B14] text-center space-y-3">
                  <div className="w-10 h-10 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-white">
                      Extracting &amp; Verifying on Google Drive Cloud...
                    </p>
                    <p className="text-xs text-slate-400">
                      {driveConnectedEmail
                        ? `Authenticated via ${driveConnectedEmail} • Launching HTTP 206 stream`
                        : 'Extracting Drive link format & preparing instant stream'}
                    </p>
                  </div>
                </div>
              ) : driveDirectLoading ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#070B14] text-center space-y-3">
                  <div className="w-10 h-10 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-white">
                      Streaming from Google Drive ({driveDirectPct}%)
                    </p>
                    <p className="text-xs text-slate-400">
                      Signed in as {driveConnectedEmail || DEFAULT_DRIVE_GMAIL}
                      {driveFileMeta?.size ? ` • ${formatDriveFileSize(driveFileMeta.size)}` : ''}
                    </p>
                  </div>
                  <div className="w-56 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-transform duration-150"
                      style={{
                        transformOrigin: 'left center',
                        transform: `scaleX(${Math.max(0.04, driveDirectPct / 100)})`
                      }}
                    />
                  </div>
                </div>
              ) : driveDirectError && !directVideoSrc ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#070B14] text-center space-y-4">
                  <AlertCircle className="w-9 h-9 text-amber-400" />
                  <p className="text-xs sm:text-sm font-semibold text-slate-200 max-w-md leading-relaxed">
                    {driveDirectError}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDrivePlayerMode('onlineplayer-cloud')}
                      className="no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Open OnlinePlayer Cloud</span>
                    </button>
                    <GoogleSignInButton
                      compact
                      variant="light"
                      loading={isDriveSigningIn}
                      label={`Reconnect ${DEFAULT_DRIVE_GMAIL}`}
                      onClick={() => {
                        void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleStreamInVlc}
                      className="no-liquid inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-xs font-extrabold cursor-pointer"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      <span>Stream in VLC</span>
                    </button>
                  </div>
                </div>
              ) : needsDriveOrWorkerSetup ? (
                /* Sign in with Google (naikkabita40@gmail.com) OR Cloudflare Worker URL Setup */
                <div className="w-full h-full flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-[#070B14] via-[#0B1222] to-[#050811] overflow-y-auto">
                  <div className="w-full max-w-lg rounded-3xl bg-white/[0.06] backdrop-blur-xl border border-white/15 p-5 sm:p-6 space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                        <HardDrive className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-extrabold text-white">
                          Sign in with Google for Direct Drive Access
                        </h3>
                        <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                          Sign in with <span className="font-mono text-sky-300">{DEFAULT_DRIVE_GMAIL}</span> to stream authorized Google Drive videos directly in the custom HTML5 player.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <GoogleSignInButton
                        variant="light"
                        loading={isDriveSigningIn}
                        label={`Sign in with Google (${DEFAULT_DRIVE_GMAIL})`}
                        loadingLabel="Connecting Google Drive..."
                        onClick={() => {
                          void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                        }}
                        className="w-full sm:w-auto"
                      />
                      <button
                        type="button"
                        onClick={() => setDrivePlayerMode('onlineplayer-cloud')}
                        className="no-liquid inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-sky-500/20 hover:bg-sky-500 border border-sky-400/40 text-sky-200 hover:text-slate-950 text-xs font-extrabold cursor-pointer min-h-[42px]"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Use OnlinePlayer Cloud</span>
                      </button>
                    </div>

                    <form onSubmit={handleSaveInlineWorker} className="space-y-2 pt-3 border-t border-white/10">
                      <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                        <CloudLightning className="w-3.5 h-3.5 text-sky-400" />
                        <span>Optional: Cloudflare Worker URL for 1GB+ byte-range scrubbing</span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="url"
                          value={inlineWorkerInput}
                          onChange={(e) => {
                            setInlineWorkerInput(e.target.value);
                            setInlineWorkerError('');
                          }}
                          placeholder={DEFAULT_WORKER_EXAMPLE_URL}
                          aria-label="Cloudflare Worker URL"
                          className="flex-1 rounded-full bg-black/55 border border-white/20 px-4 py-2 text-xs font-mono text-white placeholder-slate-400 focus:outline-none focus:border-sky-400 min-h-[40px]"
                        />
                        <button
                          type="submit"
                          disabled={isSavingWorkerInline}
                          className="no-liquid inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold cursor-pointer transition-transform active:scale-95 min-h-[40px] disabled:opacity-60"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{isSavingWorkerInline ? 'Saving...' : 'Save & Play'}</span>
                        </button>
                      </div>
                      {inlineWorkerError && (
                        <p className="text-[11px] font-semibold text-rose-400">{inlineWorkerError}</p>
                      )}
                    </form>
                  </div>
                </div>
              ) : directVideoSrc ? (
                <>
                  {/* 100% Custom GPU-Accelerated HTML5 <video> streaming via Google Drive OAuth or Cloudflare Worker */}
                  <video
                    key={directVideoSrc}
                    ref={videoRef}
                    src={directVideoSrc}
                    crossOrigin={
                      !isCloudUrl &&
                      !directVideoSrc.startsWith('blob:') &&
                      !directVideoSrc.startsWith('/api/')
                        ? 'anonymous'
                        : undefined
                    }
                    playsInline
                    preload="metadata"
                    disablePictureInPicture={false}
                    onClick={handleVideoSurfaceClick}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      ensurePlayerDimensionsAndStandardFit();
                      vid.playbackRate = playbackRate;
                      setDuration(Number.isFinite(vid.duration) ? vid.duration : 0);
                      setVideoError('');
                      setIsBuffering(false);
                    }}
                    onCanPlay={() => {
                      setVideoError('');
                      setIsBuffering(false);
                    }}
                    onWaiting={() => setIsBuffering(true)}
                    onPlaying={() => {
                      setIsPlaying(true);
                      setVideoError('');
                      setIsBuffering(false);
                      scheduleHideControls();
                    }}
                    onPause={() => {
                      setIsPlaying(false);
                      setControlsVisible(true);
                    }}
                    onEnded={() => {
                      setIsPlaying(false);
                      setControlsVisible(true);
                    }}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      setCurrentTime(vid.currentTime || 0);
                      if (vid.duration && vid.buffered.length > 0) {
                        const end = vid.buffered.end(vid.buffered.length - 1);
                        setBufferedPct(Math.min(100, (end / vid.duration) * 100));
                      }
                    }}
                    onError={() => {
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setControlsVisible(true);
                      setVideoError(
                        driveAccessToken
                          ? 'Google Drive stream could not play directly. Retry the stream, open in OnlinePlayer Cloud, or launch in VLC.'
                          : `This Google Drive video requires sign-in (${DEFAULT_DRIVE_GMAIL}) or public sharing. Sign in with Google below, or open in OnlinePlayer Cloud.`
                      );
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      transform: 'translate3d(0,0,0)',
                      willChange: 'transform',
                      contain: 'strict',
                      backgroundColor: '#000000'
                    }}
                  />

                  {/* Mobile Double-Tap ±10s Visual Ripple Feedback */}
                  {seekFeedback && (
                    <div
                      key={seekFeedback.key}
                      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex flex-col items-center justify-center w-20 h-20 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/20 text-white shadow-[0_10px_28px_rgba(0,0,0,0.45)] ${
                        seekFeedback.side === 'left' ? 'left-[14%]' : 'right-[14%]'
                      }`}
                      style={{
                        transform: 'translate3d(0, -50%, 0)',
                        willChange: 'transform, opacity'
                      }}
                    >
                      {seekFeedback.side === 'left' ? (
                        <RotateCcw className="w-5 h-5 text-sky-400 mb-0.5" />
                      ) : (
                        <RotateCw className="w-5 h-5 text-sky-400 mb-0.5" />
                      )}
                      <span className="text-[11px] font-mono font-bold tabular-nums">
                        {seekFeedback.side === 'left' ? `-${seekFeedback.amount}s` : `+${seekFeedback.amount}s`}
                      </span>
                    </div>
                  )}

                  {/* Subtle Buffering Spinner */}
                  {isBuffering && !videoError && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                    </div>
                  )}

                  {/* Stream Error Overlay with Google Drive Sign-In + OnlinePlayer Cloud + Retry + VLC */}
                  {videoError && (
                    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md p-6 text-center space-y-3.5">
                      <AlertCircle className="w-9 h-9 text-amber-400" />
                      <p className="text-xs sm:text-sm font-semibold text-slate-200 max-w-md leading-relaxed">
                        {videoError}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {isDriveVideo && !driveAccessToken && (
                          <GoogleSignInButton
                            compact
                            variant="light"
                            loading={isDriveSigningIn}
                            label={`Sign in with Google (${DEFAULT_DRIVE_GMAIL})`}
                            loadingLabel="Connecting..."
                            onClick={() => {
                              setVideoError('');
                              void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
                            }}
                          />
                        )}
                        {isDriveVideo && (
                          <button
                            type="button"
                            onClick={() => {
                              setVideoError('');
                              setDrivePlayerMode('onlineplayer-cloud');
                            }}
                            className="no-liquid inline-flex items-center gap-2 px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold cursor-pointer transition-transform active:scale-95"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            <span>Open OnlinePlayer Cloud</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setVideoError('');
                            setIsBuffering(true);
                            setStreamReloadNonce((n) => n + 1);
                          }}
                          className="no-liquid inline-flex items-center gap-2 px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold cursor-pointer transition-transform active:scale-95"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry Stream</span>
                        </button>
                        {extractedDriveFileId && (
                          <button
                            type="button"
                            onClick={handleStreamInVlc}
                            className="no-liquid inline-flex items-center gap-2 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-xs font-extrabold cursor-pointer transition-transform active:scale-95"
                          >
                            <Tv className="w-3.5 h-3.5" />
                            <span>Stream in VLC</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Center First-Click Play Trigger (Glassmorphic) */}
                  {!isPlaying && !isBuffering && !videoError && (
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      aria-label="Play Video"
                      className="no-liquid absolute z-20 w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full bg-sky-500/85 hover:bg-sky-400 backdrop-blur-md border border-white/30 text-white flex items-center justify-center shadow-[0_0_36px_rgba(14,165,233,0.55)] cursor-pointer transition-transform duration-150 active:scale-90"
                      style={{ willChange: 'transform' }}
                    >
                      <Play className="w-7 h-7 fill-white ml-0.5" />
                    </button>
                  )}

                  {/* Fullscreen Top Close/Title/VLC Bar */}
                  {(isFullscreen || isRotatedLandscape) && (
                    <div
                      className={`absolute top-0 inset-x-0 z-30 flex items-center justify-between gap-2 px-4 py-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent transition-opacity duration-200 ${
                        controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                      style={{ willChange: 'opacity' }}
                    >
                      <span className="text-xs sm:text-sm font-bold text-white truncate pr-2 drop-shadow">
                        {material.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {(extractedDriveFileId || directVideoSrc) && !isCloudUrl && (
                          <button
                            type="button"
                            onClick={handleStreamInVlc}
                            className="no-liquid inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500/30 hover:bg-orange-500 backdrop-blur-md border border-orange-400/45 text-white text-[11px] font-extrabold cursor-pointer transition-colors"
                          >
                            <Tv className="w-3.5 h-3.5" />
                            <span>Stream in VLC</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleClose}
                          aria-label="Close Player"
                          className="no-liquid w-9 h-9 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/20 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Glassmorphic Custom Controls Overlay */}
                  <div
                    className={`absolute bottom-0 inset-x-0 z-30 px-2.5 sm:px-4 pb-2.5 sm:pb-4 pt-10 bg-gradient-to-t from-black/90 via-black/45 to-transparent transition-opacity duration-200 pointer-events-auto ${
                      controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                    style={{ willChange: 'opacity' }}
                  >
                    <div className="w-full rounded-2xl bg-slate-950/65 backdrop-blur-xl border border-white/15 px-3 sm:px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
                      {/* GPU-Only Draggable Timeline Progress Scrubber (transform: scaleX — zero width animations) */}
                      <div className="relative w-full h-5 flex items-center mb-1.5 group">
                        <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/20 overflow-hidden">
                          <div
                            className="absolute inset-0 bg-white/35"
                            style={{
                              transformOrigin: 'left center',
                              transform: `scaleX(${Math.max(0, Math.min(1, bufferedPct / 100))})`,
                              willChange: 'transform'
                            }}
                          />
                          <div
                            className="absolute inset-0 bg-gradient-to-r from-sky-400 to-cyan-300"
                            style={{
                              transformOrigin: 'left center',
                              transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`,
                              willChange: 'transform'
                            }}
                          />
                        </div>
                        <div
                          className="pointer-events-none absolute top-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_10px_rgba(56,189,248,0.85)] border-2 border-sky-400"
                          style={{
                            left: `${progressPct}%`,
                            transform: 'translate3d(-50%, -50%, 0)',
                            willChange: 'transform'
                          }}
                        />
                        <input
                          type="range"
                          min={0}
                          max={duration || 100}
                          step={0.1}
                          value={currentTime}
                          onChange={handleSeekBarChange}
                          aria-label="Seek timeline"
                          className="relative z-10 w-full h-6 opacity-0 cursor-pointer"
                        />
                      </div>

                      {/* Controls Row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={handleTogglePlay}
                            aria-label={isPlaying ? 'Pause' : 'Play'}
                            className="no-liquid w-9 h-9 rounded-full bg-white/15 hover:bg-sky-500/80 text-white flex items-center justify-center cursor-pointer transition shrink-0"
                          >
                            {isPlaying ? (
                              <Pause className="w-4 h-4 fill-white" />
                            ) : (
                              <Play className="w-4 h-4 fill-white ml-0.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSeekBy(-10)}
                            aria-label="Rewind 10 seconds"
                            title="Rewind 10s (←)"
                            className="no-liquid h-8 px-1.5 sm:px-2 rounded-full hover:bg-white/15 text-white flex items-center gap-0.5 cursor-pointer transition shrink-0"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-mono font-bold">10</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSeekBy(10)}
                            aria-label="Forward 10 seconds"
                            title="Forward 10s (→)"
                            className="no-liquid h-8 px-1.5 sm:px-2 rounded-full hover:bg-white/15 text-white flex items-center gap-0.5 cursor-pointer transition shrink-0"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-mono font-bold">10</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={handleToggleMute}
                              aria-label={isMuted ? 'Unmute' : 'Mute'}
                              className="no-liquid w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer transition shrink-0"
                            >
                              {isMuted || volume === 0 ? (
                                <VolumeX className="w-4 h-4 text-rose-400" />
                              ) : (
                                <Volume2 className="w-4 h-4" />
                              )}
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={isMuted ? 0 : volume}
                              onChange={handleVolumeChange}
                              aria-label="Volume"
                              className="hidden sm:block w-16 accent-sky-400 cursor-pointer h-1"
                            />
                          </div>

                          <span className="text-[11px] font-mono text-slate-200 tabular-nums pl-1 truncate">
                            {formatTime(currentTime)} / {formatTime(duration)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* Playback Speed Selector (0.75x - 2x) */}
                          <div className="relative">
                            {showSpeedMenu && (
                              <div className="absolute bottom-11 right-0 z-40 flex flex-col gap-0.5 p-1.5 rounded-xl bg-slate-950/92 backdrop-blur-xl border border-white/20 shadow-[0_12px_32px_rgba(0,0,0,0.65)] min-w-[74px]">
                                {PLAYBACK_RATES.map((rate) => (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => handleSelectRate(rate)}
                                    className={`no-liquid px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold text-left cursor-pointer transition ${
                                      playbackRate === rate
                                        ? 'bg-sky-500 text-slate-950'
                                        : 'text-slate-200 hover:bg-white/15'
                                    }`}
                                  >
                                    {rate}x
                                  </button>
                                ))}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setShowSpeedMenu((prev) => !prev);
                                scheduleHideControls();
                              }}
                              aria-label="Playback speed"
                              className="no-liquid px-2.5 h-8 rounded-full bg-white/12 hover:bg-white/22 border border-white/10 text-[11px] font-mono font-bold text-white cursor-pointer transition"
                            >
                              {playbackRate}x
                            </button>
                          </div>

                          {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                            <button
                              type="button"
                              onClick={handleTogglePiP}
                              aria-label="Picture in Picture"
                              className="no-liquid hidden sm:flex w-8 h-8 rounded-full hover:bg-white/15 text-white items-center justify-center cursor-pointer transition"
                            >
                              <PictureInPicture2 className="w-4 h-4" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleToggleFullscreen}
                            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                            className="no-liquid w-9 h-9 rounded-full bg-white/15 hover:bg-sky-500/80 text-white flex items-center justify-center cursor-pointer transition"
                          >
                            {isFullscreen || isRotatedLandscape ? (
                              <Minimize className="w-4 h-4" />
                            ) : (
                              <Maximize className="w-4 h-4" />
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
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-amber-400" />
                  <p className="text-sm font-bold text-white">Video source unavailable.</p>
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
              ) : !pdfAutoFallbackToDrive && canvasPdfSourceUrl ? (
                <MobilePdfCanvasViewer
                  src={canvasPdfSourceUrl}
                  title={material.title}
                  nativeDriveUrl={!isCloudUrl ? nativeDriveReaderUrl : undefined}
                  onAutoFallback={embeddableDocumentUrl ? handlePdfCanvasFailure : undefined}
                />
              ) : embeddableDocumentUrl ? (
                <>
                  {!iframeLoaded && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#111623] text-sky-400 space-y-3 pointer-events-none">
                      <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                      <p className="text-xs font-mono font-bold text-slate-300">
                        Opening in Google Drive PDF Reader...
                      </p>
                    </div>
                  )}

                  {/* Scrollable 120fps GPU-Scaled Viewport for Google Drive Native PDF Reader */}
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
              {(embeddableDocumentUrl || isPhotoMaterial) && !canvasPdfSourceUrl && !cloudLoadError && (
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

                  {nativeDriveReaderUrl && !isCloudUrl && (
                    <>
                      <span className="h-5 w-px bg-white/15 mx-0.5" aria-hidden="true" />
                      <a
                        href={nativeDriveReaderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open in Google Drive"
                        title="Open directly in Google Drive"
                        className="no-liquid w-10 h-10 rounded-full bg-sky-500/20 hover:bg-sky-500 text-sky-200 hover:text-white flex items-center justify-center cursor-pointer transition"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </>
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
