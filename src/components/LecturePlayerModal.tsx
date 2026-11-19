import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { resolveMediaUrl, toEmbeddableDriveUrl, toNativeGoogleDriveReaderUrl } from '../utils/driveUtils';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
import { useStudy } from '../context/StudyContext';
import { reportSilentGlitch } from '../services/backgroundOptimizerService';
import { CustomVideoPlayer } from './CustomVideoPlayer';
import { MobilePdfCanvasViewer } from './MobilePdfCanvasViewer';
import { getAccessToken } from '../services/googleWorkspaceService';
import {
  X,
  AlertCircle,
  ExternalLink,
  FolderOpen,
  FileText
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
}

function getActiveFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as unknown as {
    webkitFullscreenElement?: Element;
    mozFullScreenElement?: Element;
    msFullscreenElement?: Element;
  };
  return (
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

function measureMobileViewport(): { w: number; h: number; isLandscape: boolean } {
  if (typeof window === 'undefined') {
    return { w: 1024, h: 768, isLandscape: true };
  }
  const vv = window.visualViewport;
  const w = Math.max(
    280,
    Math.round(vv?.width || window.innerWidth || document.documentElement?.clientWidth || 1024)
  );
  const h = Math.max(
    240,
    Math.round(vv?.height || window.innerHeight || document.documentElement?.clientHeight || 768)
  );
  return { w, h, isLandscape: w > h };
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose,
  initialFullscreen = true
}) => {
  const { soundEnabled, hapticsEnabled } = useStudy();
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const [isFullscreenMode, setIsFullscreenMode] = useState<boolean>(initialFullscreen);
  const [forceLandscape, setForceLandscape] = useState<boolean>(true);
  const [pdfRenderMode, setPdfRenderMode] = useState<'drive' | 'canvas'>('drive');
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() =>
    Boolean(getActiveFullscreenElement())
  );
  const [viewportSize, setViewportSize] = useState<{
    w: number;
    h: number;
    isLandscape: boolean;
  }>(() => measureMobileViewport());

  const subFolderLower = (material.subFolderId || '').trim().toLowerCase();
  // Always prefer canonical driveUrl so updated Aarambh links are never shadowed by stale pdfUrl copies
  const rawMaterialUrl = (material.driveUrl || material.pdfUrl || '').trim();
  const isExplicitVideoMaterial =
    material.type === 'video' ||
    subFolderLower === 'lecture' ||
    subFolderLower === 'corn' ||
    (material.subjectId || '').trim().toLowerCase() === 'marathon' ||
    /[?&]type=video/i.test(rawMaterialUrl) ||
    /\.(mp4|webm|m4v|mov|mkv|m3u8)(\?|$)/i.test(rawMaterialUrl) ||
    /(youtube\.com|youtu\.be)/i.test(rawMaterialUrl);

  const isDeclaredDocument =
    !isExplicitVideoMaterial &&
    (material.type === 'pdf' ||
      material.type === 'notes' ||
      (material.type as string) === 'document' ||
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
      ].includes(subFolderLower));
  const [resolvedCloudObjectUrl, setResolvedCloudObjectUrl] = useState<string>('');
  const [resolvedCloudMimeType, setResolvedCloudMimeType] = useState<string>('');
  const [resolvedCloudFileType, setResolvedCloudFileType] = useState<'video' | 'photo' | 'pdf' | ''>('');
  const [cloudLoadPct, setCloudLoadPct] = useState<number>(0);
  const [cloudLoadError, setCloudLoadError] = useState<string>('');
  const [pdfOauthSid, setPdfOauthSid] = useState<string>('');

  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoIframeRef = useRef<HTMLIFrameElement>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    if (!isCloudFileUrl(rawMaterialUrl)) {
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
  }, [rawMaterialUrl]);

  const isCloudUrl = isCloudFileUrl(rawMaterialUrl);
  const media = resolveMediaUrl(rawMaterialUrl);

  const isExclusiveMaterial = Boolean((material.subjectId || '').startsWith('exclusive_'));
  const isPhotoMaterial =
    material.type === 'photo' ||
    subFolderLower === 'photos' ||
    resolvedCloudFileType === 'photo' ||
    resolvedCloudMimeType.startsWith('image/') ||
    rawMaterialUrl.startsWith('data:image/') ||
    /[?&]type=photo/i.test(rawMaterialUrl);

  const isDocumentMaterial =
    !isPhotoMaterial &&
    (isDeclaredDocument ||
      resolvedCloudFileType === 'pdf' ||
      resolvedCloudMimeType === 'application/pdf' ||
      /\.pdf(?:$|[?#&%])/i.test(rawMaterialUrl) ||
      (!isExplicitVideoMaterial && /\.pdf\b/i.test(material.title || '')) ||
      /docs\.google\.com\/(document|spreadsheets|presentation)\//i.test(rawMaterialUrl));

  const isVideo =
    !isPhotoMaterial &&
    !isDocumentMaterial &&
    (isExplicitVideoMaterial ||
      material.subjectId === 'mps_works' ||
      material.subjectId === 'mps' ||
      isExclusiveMaterial ||
      subFolderLower === 'leaks' ||
      resolvedCloudFileType === 'video' ||
      resolvedCloudMimeType.startsWith('video/') ||
      media.type === 'youtube' ||
      media.type === 'direct_video');

  // Stream Google Drive videos + direct/cloud videos through our custom HTML5 player
  // so Google Drive's native player UI NEVER appears or intercepts touches.
  // PDF documents and notes NEVER use this path — they run strictly on Google Drive native PDF reader.
  const customVideoSourceUrl =
    isDocumentMaterial
      ? ''
      : isCloudUrl
      ? resolvedCloudObjectUrl
      : media.type === 'gdrive' && !media.isFolder
      ? media.directStreamUrl || media.streamUrl
      : media.type === 'direct_video'
      ? media.streamUrl || rawMaterialUrl
      : '';

  const useCustomPlayer =
    isVideo &&
    !isDocumentMaterial &&
    !media.isFolder &&
    (media.type === 'gdrive' ||
      media.type === 'direct_video' ||
      isCloudUrl ||
      customVideoSourceUrl.startsWith('blob:') ||
      customVideoSourceUrl.startsWith('data:video/') ||
      customVideoSourceUrl.startsWith('/api/media/'));

  // Register ephemeral Google OAuth session for Drive PDF HD Canvas proxy when user is signed in
  useEffect(() => {
    if (isVideo || isPhotoMaterial || isCloudUrl || media.type !== 'gdrive' || media.isFolder) {
      return;
    }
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
          setPdfOauthSid(data.sid);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isCloudUrl, isPhotoMaterial, isVideo, media.isFolder, media.type, material.id]);

  const embeddableDocumentUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : toEmbeddableDriveUrl(rawMaterialUrl, true);
  const nativeDriveReaderUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : toNativeGoogleDriveReaderUrl(rawMaterialUrl);
  const isBlobOrDataPdf =
    !isPhotoMaterial &&
    (isCloudUrl ||
      rawMaterialUrl.startsWith('blob:') ||
      rawMaterialUrl.startsWith('data:application/pdf'));
  const drivePdfProxyUrl = (() => {
    if (isPhotoMaterial || media.type !== 'gdrive' || media.isFolder || !media.fileId) return '';
    const params = new URLSearchParams();
    if (media.resourceKey) params.set('rk', media.resourceKey);
    if (pdfOauthSid) params.set('sid', pdfOauthSid);
    const qs = params.toString();
    return `/api/media/gdrive-pdf/${encodeURIComponent(media.fileId)}${qs ? `?${qs}` : ''}`;
  })();
  const canvasPdfSourceUrl = isCloudUrl
    ? resolvedCloudObjectUrl
    : drivePdfProxyUrl || rawMaterialUrl;

  useEffect(() => {
    // Cloudfile/blob PDFs cannot render inside mobile Chrome/Safari iframes -> render via high-DPI canvas automatically.
    // All Google Drive & web PDFs default strictly to Google Drive Native PDF Reader.
    setPdfRenderMode(isBlobOrDataPdf ? 'canvas' : 'drive');
  }, [material.id, isBlobOrDataPdf]);

  const pauseBackgroundPageMedia = useCallback(() => {
    if (typeof document === 'undefined') return;
    try {
      const allMedia = document.querySelectorAll('video, audio');
      allMedia.forEach((node) => {
        if (node !== activeVideoRef.current && !modalBoxRef.current?.contains(node)) {
          try {
            (node as HTMLMediaElement).pause();
          } catch {}
        }
      });
    } catch {}
  }, []);

  const handleVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      activeVideoRef.current = el;
      if (el) pauseBackgroundPageMedia();
    },
    [pauseBackgroundPageMedia]
  );

  const handleStreamError = useCallback(() => {
    reportSilentGlitch('media', 'Custom stream error', {
      materialId: material.id,
      mediaType: media.type
    }).catch(() => {});
  }, [material.id, media.type]);

  const stopAllPlayback = useCallback((destroySources = false) => {
    const activeVideo = activeVideoRef.current;
    if (activeVideo) {
      try {
        activeVideo.pause();
        if (destroySources) {
          activeVideo.muted = true;
          activeVideo.removeAttribute('src');
          activeVideo.srcObject = null;
          activeVideo.load();
        }
      } catch {}
    }

    if (modalBoxRef.current) {
      try {
        const innerMedia = modalBoxRef.current.querySelectorAll('video, audio');
        innerMedia.forEach((node) => {
          const mediaEl = node as HTMLMediaElement;
          try {
            mediaEl.pause();
            if (destroySources) {
              mediaEl.muted = true;
              mediaEl.removeAttribute('src');
              mediaEl.srcObject = null;
              mediaEl.load();
            }
          } catch {}
        });
      } catch {}
    }

    const activeIframe = videoIframeRef.current;
    if (activeIframe) {
      try {
        activeIframe.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
          '*'
        );
        if (destroySources) {
          activeIframe.src = 'about:blank';
        }
      } catch {}
    }

    if (destroySources && pdfIframeRef.current) {
      try {
        pdfIframeRef.current.src = 'about:blank';
      } catch {}
    }
  }, []);

  const syncViewportSize = useCallback(() => {
    const metrics = measureMobileViewport();
    setViewportSize((prev) =>
      prev.w === metrics.w && prev.h === metrics.h && prev.isLandscape === metrics.isLandscape
        ? prev
        : metrics
    );
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    syncViewportSize();
    const handleResize = () => syncViewportSize();
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', handleResize, { passive: true });
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      if (vv) vv.removeEventListener('resize', handleResize);
    };
  }, [syncViewportSize]);

  const enterNativeFullscreen = useCallback(async (): Promise<boolean> => {
    if (typeof document === 'undefined') return false;
    setIsFullscreenMode(true);
    // Avoid racing if fullscreen was already entered on the click gesture
    if (getActiveFullscreenElement()) {
      setIsNativeFullscreen(true);
      return true;
    }
    const containerEl = modalBoxRef.current as unknown as {
      requestFullscreen?: (opts?: { navigationUI?: string }) => Promise<void>;
      webkitRequestFullscreen?: () => void;
    } | null;

    try {
      if (containerEl?.requestFullscreen) {
        await containerEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => containerEl.requestFullscreen?.());
        setIsNativeFullscreen(true);
        return true;
      }
      if (containerEl?.webkitRequestFullscreen) {
        containerEl.webkitRequestFullscreen();
        setIsNativeFullscreen(true);
        return true;
      }
    } catch {}
    return false;
  }, []);

  const exitNativeFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    const doc = document as unknown as {
      webkitExitFullscreen?: () => void;
    };
    try {
      if (getActiveFullscreenElement()) {
        if (document.exitFullscreen) {
          await document.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          doc.webkitExitFullscreen();
        }
      }
    } catch {}
    setIsNativeFullscreen(false);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (getActiveFullscreenElement()) {
      await exitNativeFullscreen();
      setIsFullscreenMode(false);
    } else if (!isFullscreenMode) {
      setIsFullscreenMode(true);
      await enterNativeFullscreen();
    } else {
      const entered = await enterNativeFullscreen();
      if (!entered) setIsFullscreenMode(false);
    }
  }, [enterNativeFullscreen, exitNativeFullscreen, isFullscreenMode]);

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(getActiveFullscreenElement()));
      syncViewportSize();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [syncViewportSize]);

  useEffect(() => {
    const savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    pauseBackgroundPageMedia();

    const onVisibility = () => {
      if (document.visibilityState === 'hidden' || document.hidden) {
        stopAllPlayback(false);
      }
    };
    const onPageHide = () => stopAllPlayback(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = savedBodyOverflow;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      stopAllPlayback(true);
    };
  }, [pauseBackgroundPageMedia, stopAllPlayback]);

  useEffect(() => {
    if (isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError) return;
    setIframeLoaded(false);
    const timer = window.setTimeout(() => setIframeLoaded(true), 750);
    return () => window.clearTimeout(timer);
  }, [material.id, embeddableDocumentUrl, isCloudUrl, resolvedCloudObjectUrl, cloudLoadError]);

  const lockScreenLandscape = useCallback(() => {
    try {
      const orient = (
        window.screen as unknown as {
          orientation?: { lock?: (o: string) => Promise<void>; unlock?: () => void };
        }
      )?.orientation;
      if (orient?.lock) {
        orient.lock('landscape').catch(() => {});
      }
    } catch {}
  }, []);

  const unlockScreenOrientation = useCallback(() => {
    try {
      const orient = (
        window.screen as unknown as {
          orientation?: { unlock?: () => void };
        }
      )?.orientation;
      if (orient?.unlock) {
        orient.unlock();
      }
    } catch {}
  }, []);

  // Automatically force landscape mode for MP4/videos ONLY (NEVER for PDFs/notes/documents)
  useEffect(() => {
    if (!isVideo || isDocumentMaterial || isPhotoMaterial) return;
    setForceLandscape(true);
    setIsFullscreenMode(true);
    enterNativeFullscreen()
      .then(() => lockScreenLandscape())
      .catch(() => lockScreenLandscape());

    return () => {
      unlockScreenOrientation();
    };
  }, [
    enterNativeFullscreen,
    isDocumentMaterial,
    isPhotoMaterial,
    isVideo,
    lockScreenLandscape,
    unlockScreenOrientation
  ]);

  const handleClose = useCallback(() => {
    stopAllPlayback(true);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    unlockScreenOrientation();
    exitNativeFullscreen().catch(() => {});
    onClose();
  }, [exitNativeFullscreen, hapticsEnabled, onClose, soundEnabled, stopAllPlayback, unlockScreenOrientation]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      else if (e.key === 'f' || e.key === 'F') handleToggleFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, handleToggleFullscreen]);

  const effectiveFullscreen = isVideo ? (isFullscreenMode || isNativeFullscreen) : false;
  // When user is on a portrait mobile screen and browser/iframe blocked native orientation.lock,
  // apply true 90° forced landscape rotation ONLY for videos (never for PDFs or notes)
  const isCssRotatedLandscape =
    isVideo &&
    !isDocumentMaterial &&
    !isPhotoMaterial &&
    forceLandscape &&
    viewportSize.h > viewportSize.w;

  const handleToggleRotate = useCallback(() => {
    setForceLandscape((prev) => {
      const next = !prev;
      if (next) {
        lockScreenLandscape();
      } else {
        unlockScreenOrientation();
      }
      return next;
    });
  }, [lockScreenLandscape, unlockScreenOrientation]);

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="study-modal-overlay modal-backdrop"
      data-modal="true"
      data-video-modal={isVideo ? 'true' : 'false'}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: `${viewportSize.w}px`,
        height: `${viewportSize.h}px`,
        maxWidth: '100vw',
        maxHeight: '100dvh',
        zIndex: 2147483647,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isVideo && effectiveFullscreen ? 0 : '12px',
        boxSizing: 'border-box',
        backgroundColor: isVideo ? '#000000' : 'rgba(13, 16, 23, 0.86)',
        overflow: 'hidden'
      }}
    >
      <div
        ref={modalBoxRef}
        className="study-modal-box"
        data-modal-box="true"
        data-fullscreen={effectiveFullscreen ? 'true' : 'false'}
        data-rotated-landscape={isCssRotatedLandscape ? 'true' : 'false'}
        data-mode={isVideo ? 'video' : 'pdf'}
        style={
          isCssRotatedLandscape
            ? {
                position: 'fixed',
                top: '50%',
                left: '50%',
                width: `${viewportSize.h}px`,
                height: `${viewportSize.w}px`,
                transform: 'translate(-50%, -50%) rotate(90deg)',
                transformOrigin: 'center center',
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                borderRadius: 0,
                overflow: 'hidden',
                backgroundColor: '#000000',
                color: '#ffffff'
              }
            : isVideo && effectiveFullscreen
            ? {
                position: 'fixed',
                top: 0,
                left: 0,
                width: `${viewportSize.w}px`,
                height: `${viewportSize.h}px`,
                maxWidth: '100vw',
                maxHeight: '100dvh',
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                borderRadius: 0,
                overflow: 'hidden',
                backgroundColor: '#000000',
                color: '#ffffff'
              }
            : {
                position: 'relative',
                width: '96vw',
                maxWidth: isVideo ? '960px' : '1040px',
                height: isVideo ? 'auto' : '90dvh',
                maxHeight: '92dvh',
                margin: 'auto',
                display: 'flex',
                flexDirection: 'column',
                borderRadius: '22px',
                overflow: 'hidden',
                backgroundColor: isVideo ? '#000000' : '#0D111B',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.78)',
                color: '#ffffff'
              }
        }
      >
        {isVideo ? (
          /* SIMPLE VIDEO PREVIEW: Custom Touch Video Player + Single Minimal Close Button */
          <div
            className="study-video-wrapper relative w-full h-full bg-black flex items-center justify-center"
            data-video-wrapper="true"
            style={
              effectiveFullscreen || isCssRotatedLandscape
                ? { width: '100%', height: '100%' }
                : { width: '100%', aspectRatio: '16 / 9', maxHeight: '82dvh' }
            }
          >
            {/* Single Clean Close Button (Top-Right inside video viewport) */}
            <button
              type="button"
              onClick={handleClose}
              style={{
                top: '12px',
                right: '12px',
                touchAction: 'manipulation'
              }}
              className="no-liquid absolute z-50 w-10 h-10 rounded-full bg-black/70 hover:bg-rose-600/90 text-white border border-white/25 flex items-center justify-center shadow-lg transition active:scale-90 cursor-pointer"
              title="Close (Esc)"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            {isCloudUrl && !resolvedCloudObjectUrl && !cloudLoadError ? (
              <div className="flex flex-col items-center justify-center gap-3 text-sky-400">
                <div className="w-9 h-9 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                <p className="text-xs font-mono font-bold text-slate-200">
                  Loading Video ({cloudLoadPct}%)...
                </p>
              </div>
            ) : cloudLoadError ? (
              <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-rose-400" />
                <p className="text-sm font-bold text-white">{cloudLoadError}</p>
              </div>
            ) : useCustomPlayer && customVideoSourceUrl ? (
              <CustomVideoPlayer
                src={customVideoSourceUrl}
                drivePreviewUrl={media.type === 'gdrive' && !media.isFolder ? media.viewerUrl : undefined}
                openInNativeUrl={media.type === 'gdrive' && !media.isFolder ? media.openInNativeUrl : undefined}
                title={material.title}
                soundEnabled={soundEnabled}
                hapticsEnabled={hapticsEnabled}
                isFullscreen={effectiveFullscreen}
                isRotatedLandscape={isCssRotatedLandscape}
                onToggleRotate={handleToggleRotate}
                onToggleFullscreen={handleToggleFullscreen}
                onVideoRef={handleVideoRef}
                onStreamError={handleStreamError}
              />
            ) : media.type === 'youtube' && media.streamUrl ? (
              <iframe
                ref={videoIframeRef}
                src={media.streamUrl}
                className="w-full h-full border-none bg-black"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                title={material.title}
              />
            ) : media.isFolder && media.openInNativeUrl ? (
              <div className="flex flex-col items-center justify-center p-6 text-center space-y-4">
                <FolderOpen className="w-9 h-9 text-sky-400" />
                <p className="text-sm font-bold text-white">{material.title}</p>
                <p className="text-xs text-slate-300 max-w-sm">
                  This lecture links to a Google Drive folder. Open it directly in Google Drive to play its videos.
                </p>
                <a
                  href={media.openInNativeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open Drive Folder</span>
                </a>
              </div>
            ) : /^https?:\/\//i.test(rawMaterialUrl) ? (
              <div className="relative w-full h-full bg-black">
                <iframe
                  ref={videoIframeRef}
                  src={media.viewerUrl || media.streamUrl || rawMaterialUrl}
                  className="w-full h-full border-none bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                  title={material.title}
                />
                <a
                  href={media.openInNativeUrl || rawMaterialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="no-liquid absolute top-3 left-3 z-40 h-8 px-3 rounded-full bg-black/75 hover:bg-sky-500/80 text-white border border-white/25 inline-flex items-center gap-1.5 text-[11px] font-bold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Video</span>
                </a>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-rose-400" />
                <p className="text-sm font-bold text-white">No Video Link Configured</p>
              </div>
            )}
          </div>
        ) : media.isFolder ? (
          /* SIMPLE GOOGLE DRIVE FOLDER VIEW */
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
        ) : (
          /* SIMPLE PDF / DOCUMENT READER LAYOUT: Google Drive Native PDF Reader + HD Canvas Fallback */
          <div className="flex-1 min-h-0 w-full h-full flex flex-col bg-[#111623]">
            <div className="h-13 px-4 sm:px-5 flex items-center justify-between gap-2.5 bg-[#0D111B] border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                <h2 className="text-xs sm:text-sm font-bold text-white truncate">
                  {material.title}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {drivePdfProxyUrl && !isBlobOrDataPdf && (
                  <button
                    type="button"
                    onClick={() => setPdfRenderMode((m) => (m === 'drive' ? 'canvas' : 'drive'))}
                    className="no-liquid inline-flex items-center h-8 px-2.5 rounded-full bg-white/10 hover:bg-sky-500/80 text-white text-[11px] font-bold transition cursor-pointer shrink-0"
                    title={
                      pdfRenderMode === 'drive'
                        ? 'Switch to HD Canvas Renderer if Google Drive preview is blank'
                        : 'Switch back to Google Drive Native PDF Reader'
                    }
                  >
                    {pdfRenderMode === 'drive' ? 'HD View' : 'Drive View'}
                  </button>
                )}

                {nativeDriveReaderUrl && !isCloudUrl && (
                  <a
                    href={nativeDriveReaderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in Google Drive PDF Reader"
                    className="no-liquid inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-sky-500/20 hover:bg-sky-500/80 border border-sky-400/35 text-sky-200 hover:text-white text-[11px] font-bold transition shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Drive</span>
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
              ) : pdfRenderMode === 'canvas' && canvasPdfSourceUrl ? (
                <MobilePdfCanvasViewer
                  src={canvasPdfSourceUrl}
                  title={material.title}
                  nativeDriveUrl={!isCloudUrl ? nativeDriveReaderUrl : undefined}
                />
              ) : embeddableDocumentUrl ? (
                <>
                  {!iframeLoaded && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#111623] text-sky-400 space-y-3 pointer-events-none">
                      <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                      <p className="text-xs font-mono font-bold text-slate-300">
                        Opening Google Drive PDF Reader...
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
                    allow="autoplay; fullscreen"
                    referrerPolicy="no-referrer-when-downgrade"
                    allowFullScreen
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
