import React, { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import {
  resolveMediaUrl,
  toEmbeddableDriveUrl,
  toNativeGoogleDriveReaderUrl,
  isDirectVideoFileUrl,
  getFreeRangeStreamUrl,
  getFreeRangeProbeUrl
} from '../utils/driveUtils';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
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
  Film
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
  const { soundEnabled, hapticsEnabled } = useStudy();
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [pdfAutoFallbackToDrive, setPdfAutoFallbackToDrive] = useState<boolean>(false);

  const subFolderLower = (material.subFolderId || '').trim().toLowerCase();
  const subjectLower = (material.subjectId || '').trim().toLowerCase();
  const rawMaterialUrl = (material.driveUrl || material.pdfUrl || '').trim();

  const [resolvedCloudObjectUrl, setResolvedCloudObjectUrl] = useState<string>('');
  const [resolvedCloudMimeType, setResolvedCloudMimeType] = useState<string>('');
  const [resolvedCloudFileType, setResolvedCloudFileType] = useState<'video' | 'photo' | 'pdf' | ''>('');
  const [cloudLoadPct, setCloudLoadPct] = useState<number>(0);
  const [cloudLoadError, setCloudLoadError] = useState<string>('');

  // Zero-cost hybrid streaming state:
  // 'native' = HTTP Range chunked edge stream / Direct MP4 / CloudFile inside native HTML5 <video>
  // 'shielded_embed' = Seamless shielded Google Drive / YouTube Unlisted embed with pop-out masking
  const [playbackEngine, setPlaybackEngine] = useState<'probing' | 'native' | 'shielded_embed'>('probing');
  const [directVideoSrc, setDirectVideoSrc] = useState<string>('');

  // Native HTML5 <video> controls state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedPct, setBufferedPct] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(initialFullscreen);
  const [isRotatedLandscape, setIsRotatedLandscape] = useState<boolean>(false);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720
  }));

  const modalBoxRef = useRef<HTMLDivElement>(null);
  const videoWrapperRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const shieldedIframeRef = useRef<HTMLIFrameElement>(null);
  const controlsTimeoutRef = useRef<number | null>(null);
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

  const shieldedEmbedUrl =
    media.type === 'youtube'
      ? media.viewerUrl || ''
      : media.viewerUrl || toEmbeddableDriveUrl(rawMaterialUrl, false);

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

  // Zero-Cost Chunked HTTP Range Stream Probe -> Instant Seamless Shielded Embed Fallback
  useEffect(() => {
    let active = true;
    const abortCtrl = new AbortController();

    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedPct(0);
    playerInitializedRef.current = false;

    if (!isVideoLecture) {
      setDirectVideoSrc('');
      setPlaybackEngine('probing');
      return;
    }

    // 1. YouTube / YouTube Unlisted embeds -> instant clean nocookie player
    if (media.type === 'youtube') {
      setDirectVideoSrc('');
      setPlaybackEngine('shielded_embed');
      return;
    }

    // 2. Cloud-uploaded video blob -> native HTML5 <video>
    if (isCloudUrl) {
      if (resolvedCloudObjectUrl) {
        setDirectVideoSrc(resolvedCloudObjectUrl);
        setPlaybackEngine('native');
      } else {
        setDirectVideoSrc('');
        setPlaybackEngine('probing');
      }
      return;
    }

    // 3. Direct MP4 / WebM / MOV / HLS (.m3u8) / Blob URL -> native HTML5 <video>
    if (media.type === 'video' && media.directStreamUrl) {
      setDirectVideoSrc(media.directStreamUrl);
      setPlaybackEngine('native');
      return;
    }

    // 4. Google Drive Lecture: Probe zero-cost HTTP 200 JSON pre-flight endpoint (?probe=1).
    // Returns `{ streamable: true }` -> stream via HTTP Range (`bytes=0-`) in native HTML5 <video>.
    // Returns `{ streamable: false }` -> switch silently in <200ms to Shielded Drive Embed (ZERO red 422 console errors).
    if (media.type === 'gdrive' && media.fileId) {
      const rangeStreamUrl = getFreeRangeStreamUrl(media.fileId, media.resourceKey);
      const probeUrl = getFreeRangeProbeUrl(media.fileId, media.resourceKey);
      setPlaybackEngine('probing');
      setDirectVideoSrc('');

      const timeoutId = window.setTimeout(() => abortCtrl.abort(), 1800);

      fetch(probeUrl, {
        method: 'GET',
        signal: abortCtrl.signal
      })
        .then(async (resp) => {
          window.clearTimeout(timeoutId);
          if (!active) return;
          const payload = (await resp.json().catch(() => null)) as { streamable?: boolean } | null;

          if (resp.ok && payload?.streamable === true) {
            setDirectVideoSrc(rangeStreamUrl);
            setPlaybackEngine('native');
          } else {
            setDirectVideoSrc('');
            setPlaybackEngine('shielded_embed');
          }
        })
        .catch(() => {
          window.clearTimeout(timeoutId);
          if (!active) return;
          setDirectVideoSrc('');
          setPlaybackEngine('shielded_embed');
        });

      return () => {
        active = false;
        window.clearTimeout(timeoutId);
        abortCtrl.abort();
      };
    }

    setDirectVideoSrc('');
    setPlaybackEngine('shielded_embed');
    return () => {
      active = false;
      abortCtrl.abort();
    };
  }, [
    isVideoLecture,
    isCloudUrl,
    resolvedCloudObjectUrl,
    media.type,
    media.fileId,
    media.resourceKey,
    media.directStreamUrl,
    material.id
  ]);

  // Bind webkit-playsinline & PiP attributes cleanly on native <video>
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', 'true');
    vid.disablePictureInPicture = false;
  }, [directVideoSrc, playbackEngine]);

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

  // Synchronously initialize Standard Fit dimensions on mount / engine switch so mobile never needs a second tap or Desktop mode
  useLayoutEffect(() => {
    if (!isVideoLecture) return;
    ensurePlayerDimensionsAndStandardFit();
  }, [isVideoLecture, playbackEngine, directVideoSrc, ensurePlayerDimensionsAndStandardFit]);

  const scheduleHideControls = useCallback(() => {
    if (controlsTimeoutRef.current) {
      window.clearTimeout(controlsTimeoutRef.current);
    }
    setControlsVisible(true);
    controlsTimeoutRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) {
        window.clearTimeout(controlsTimeoutRef.current);
      }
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
      const target = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + deltaSeconds));
      vid.currentTime = target;
      setCurrentTime(target);
      scheduleHideControls();
    },
    [scheduleHideControls]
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

  const handleCycleRate = useCallback(() => {
    const vid = videoRef.current;
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    if (vid) vid.playbackRate = nextRate;
    scheduleHideControls();
  }, [playbackRate, scheduleHideControls]);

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

    if (vid && playbackEngine === 'native' && typeof vid.webkitEnterFullscreen === 'function') {
      try {
        vid.webkitEnterFullscreen();
        return;
      } catch {}
    }

    if (isMobilePortrait) {
      setIsRotatedLandscape(true);
    }
  }, [ensurePlayerDimensionsAndStandardFit, isFullscreen, isRotatedLandscape, playbackEngine]);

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

  const isDirectHttpPdf =
    !isPhotoMaterial &&
    !isVideoLecture &&
    !isCloudUrl &&
    media.type !== 'gdrive' &&
    /\.pdf(?:$|[?#&%])/i.test(rawMaterialUrl);

  const canvasPdfSourceUrl =
    isDocumentMaterial && isCloudUrl
      ? resolvedCloudObjectUrl
      : isDirectHttpPdf
      ? rawMaterialUrl
      : '';

  useEffect(() => {
    setPdfAutoFallbackToDrive(false);
  }, [material.id, rawMaterialUrl]);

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
    if (shieldedIframeRef.current) {
      try {
        shieldedIframeRef.current.src = 'about:blank';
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
      } else if (isVideoLecture && playbackEngine === 'native') {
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleClose,
    handleSeekBy,
    handleToggleFullscreen,
    handleToggleMute,
    handleTogglePlay,
    isFullscreen,
    isRotatedLandscape,
    isVideoLecture,
    playbackEngine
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
        zIndex: 2147483647,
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
          /* ZERO-BUFFER, ZERO-COST STREAMING & SHIELDED CUSTOM PLAYER ENGINE */
          <div className="flex-1 min-h-0 w-full h-full flex flex-col bg-black text-white">
            {/* Compact Header Bar (Hidden cleanly during Fullscreen) */}
            {!(isFullscreen || isRotatedLandscape) && (
              <div className="h-12 px-4 sm:px-5 flex items-center justify-between gap-2.5 bg-[#090D16] border-b border-white/10 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Film className="w-4 h-4 text-sky-400 shrink-0" />
                  <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                    {material.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close Player"
                  title="Close (Esc)"
                  className="no-liquid w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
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
              ) : playbackEngine === 'probing' ? (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black text-sky-400 space-y-3">
                  <div className="w-9 h-9 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                  <p className="text-xs font-mono font-bold text-slate-300">
                    Starting Instant Stream...
                  </p>
                </div>
              ) : playbackEngine === 'native' && directVideoSrc ? (
                <>
                  {/* Native GPU-Accelerated HTML5 <video> with HTTP Range Chunked Streaming */}
                  <video
                    key={directVideoSrc}
                    ref={videoRef}
                    src={directVideoSrc}
                    playsInline
                    preload="metadata"
                    disablePictureInPicture={false}
                    onClick={handleTogglePlay}
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      ensurePlayerDimensionsAndStandardFit();
                      setDuration(Number.isFinite(vid.duration) ? vid.duration : 0);
                      setIsBuffering(false);
                    }}
                    onCanPlay={() => setIsBuffering(false)}
                    onWaiting={() => setIsBuffering(true)}
                    onPlaying={() => {
                      setIsPlaying(true);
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
                      // Seamlessly pivot to shielded Google Drive embed if Range chunk decoding fails
                      if (shieldedEmbedUrl) {
                        setIsBuffering(false);
                        setPlaybackEngine('shielded_embed');
                      }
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

                  {/* Subtle Buffering Spinner */}
                  {isBuffering && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                    </div>
                  )}

                  {/* Center First-Click Play Trigger */}
                  {!isPlaying && !isBuffering && (
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      aria-label="Play Video"
                      className="no-liquid absolute z-20 w-16 h-16 rounded-full bg-sky-500/90 hover:bg-sky-400 text-white flex items-center justify-center shadow-[0_0_32px_rgba(14,165,233,0.55)] cursor-pointer transition-transform active:scale-90"
                    >
                      <Play className="w-7 h-7 fill-white ml-0.5" />
                    </button>
                  )}

                  {/* Fullscreen Top Close/Title Bar */}
                  {(isFullscreen || isRotatedLandscape) && (
                    <div
                      className={`absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-200 ${
                        controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-bold text-white truncate pr-4">
                        {material.title}
                      </span>
                      <button
                        type="button"
                        onClick={handleClose}
                        aria-label="Close Player"
                        className="no-liquid w-9 h-9 rounded-full bg-black/60 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Custom Responsive Overlay Controls (Play/Pause, ±10s, Scrubber, Speed, Volume, Fullscreen) */}
                  <div
                    className={`absolute bottom-0 inset-x-0 z-30 px-3 sm:px-5 pt-8 pb-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 pointer-events-auto ${
                      controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    {/* Custom Timeline Scrubber */}
                    <div className="relative w-full h-5 flex items-center mb-1.5">
                      <div className="absolute inset-x-0 h-1 rounded-full bg-white/20 overflow-hidden">
                        <div
                          className="h-full bg-white/35"
                          style={{ width: `${bufferedPct}%` }}
                        />
                        <div
                          className="absolute inset-y-0 left-0 bg-sky-400"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        step={0.1}
                        value={currentTime}
                        onChange={handleSeekBarChange}
                        aria-label="Seek timeline"
                        className="relative z-10 w-full h-5 opacity-0 cursor-pointer"
                      />
                    </div>

                    {/* Controls Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 sm:gap-2">
                        <button
                          type="button"
                          onClick={handleTogglePlay}
                          aria-label={isPlaying ? 'Pause' : 'Play'}
                          className="no-liquid w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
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
                          className="no-liquid w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSeekBy(10)}
                          aria-label="Forward 10 seconds"
                          className="no-liquid w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleToggleMute}
                            aria-label={isMuted ? 'Unmute' : 'Mute'}
                            className="no-liquid w-8 h-8 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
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

                        <span className="text-[11px] font-mono text-slate-200 tabular-nums pl-1">
                          {formatTime(currentTime)} / {formatTime(duration)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCycleRate}
                          aria-label="Playback speed"
                          className="no-liquid px-2.5 h-8 rounded-full bg-white/12 hover:bg-white/22 text-[11px] font-mono font-bold text-white cursor-pointer"
                        >
                          {playbackRate}x
                        </button>

                        {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                          <button
                            type="button"
                            onClick={handleTogglePiP}
                            aria-label="Picture in Picture"
                            className="no-liquid hidden sm:flex w-8 h-8 rounded-full hover:bg-white/15 text-white items-center justify-center cursor-pointer"
                          >
                            <PictureInPicture2 className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleToggleFullscreen}
                          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                          className="no-liquid w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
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
                </>
              ) : shieldedEmbedUrl ? (
                /* COMPLETE UI-SHIELDED GOOGLE DRIVE / YOUTUBE UNLISTED EMBED CONTAINER */
                <div className="relative w-full h-full bg-black overflow-hidden">
                  <div
                    className="w-full h-full overflow-hidden"
                    style={{
                      transform: media.type === 'gdrive' ? 'translate3d(0,0,0) scale(1.02)' : 'translate3d(0,0,0)',
                      willChange: 'transform'
                    }}
                  >
                    <iframe
                      key={shieldedEmbedUrl}
                      ref={shieldedIframeRef}
                      src={shieldedEmbedUrl}
                      title={material.title}
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      referrerPolicy="no-referrer"
                      className="w-full h-full border-none block bg-black"
                    />
                  </div>

                  {/* Permanent Top-Bar & Top-Right Pop-Out Shield: completely blocks & hides Drive's external pop-out icon and header UI while keeping single-tap playback instant on mobile */}
                  {media.type === 'gdrive' && (
                    <>
                      <div
                        aria-hidden="true"
                        className="absolute top-0 inset-x-0 z-20 h-14 bg-gradient-to-b from-black/95 via-black/65 to-transparent pointer-events-auto"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute top-0 right-0 z-20 w-28 h-16 bg-black pointer-events-auto"
                      />
                    </>
                  )}

                  {/* Custom Responsive Overlay Controls (Top-Right Fullscreen & Close over Shielded Mask) */}
                  <div className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5 pointer-events-auto">
                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                      className="no-liquid w-9 h-9 rounded-full bg-black/80 hover:bg-sky-500/85 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                    >
                      {isFullscreen || isRotatedLandscape ? (
                        <Minimize className="w-4 h-4" />
                      ) : (
                        <Maximize className="w-4 h-4" />
                      )}
                    </button>
                    {(isFullscreen || isRotatedLandscape) && (
                      <button
                        type="button"
                        onClick={handleClose}
                        aria-label="Close"
                        className="no-liquid w-9 h-9 rounded-full bg-black/80 hover:bg-rose-500/85 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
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
          /* DOCUMENT / PDF / PHOTO VIEWER */
          <div className="flex-1 min-h-0 w-full h-full flex flex-col bg-[#111623]">
            <div className="h-13 px-4 sm:px-5 flex items-center justify-between gap-2.5 bg-[#0D111B] border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                  {material.title}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {nativeDriveReaderUrl && !isCloudUrl && (
                  <a
                    href={nativeDriveReaderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open External"
                    className="no-liquid inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-sky-500/20 hover:bg-sky-500/80 border border-sky-400/35 text-sky-200 hover:text-white text-[11px] font-bold transition shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open External</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  title="Close (Esc)"
                  className="no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer active:scale-90 transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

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
                        Opening Document...
                      </p>
                    </div>
                  )}
                  <iframe
                    key={embeddableDocumentUrl}
                    ref={pdfIframeRef}
                    src={embeddableDocumentUrl}
                    title={material.title}
                    onLoad={() => setIframeLoaded(true)}
                    className="absolute inset-0 w-full h-full border-none block bg-[#141926]"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-rose-400" />
                  <p className="text-sm font-bold text-white">Document preview unavailable.</p>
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
