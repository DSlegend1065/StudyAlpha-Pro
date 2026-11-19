import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { resolveMediaUrl, toEmbeddableDriveUrl, toNativeGoogleDriveReaderUrl, isKnownVideoUrl, withStreamProxyBase, normalizeMeshOrProxyUrl } from '../utils/driveUtils';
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
  FileText,
  PictureInPicture2,
  Maximize2,
  Server
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
  onPipStateChange?: (isPip: boolean, material: StudyMaterial) => void;
}

interface WebKitPipVideoElement extends HTMLVideoElement {
  webkitSupportsPresentationMode?: (mode: 'inline' | 'fullscreen' | 'picture-in-picture') => boolean;
  webkitSetPresentationMode?: (mode: 'inline' | 'fullscreen' | 'picture-in-picture') => void;
  webkitPresentationMode?: 'inline' | 'fullscreen' | 'picture-in-picture';
}

function getActivePipElement(videoEl: HTMLVideoElement | null): Element | null {
  if (typeof document === 'undefined') return null;
  if (document.pictureInPictureElement) return document.pictureInPictureElement;
  const wk = videoEl as WebKitPipVideoElement | null;
  if (wk && wk.webkitPresentationMode === 'picture-in-picture') return wk;
  return null;
}

async function exitActiveNativePip(videoEl: HTMLVideoElement | null): Promise<void> {
  if (typeof document === 'undefined') return;
  try {
    if (document.pictureInPictureElement && document.exitPictureInPicture) {
      await document.exitPictureInPicture();
      return;
    }
  } catch {}
  try {
    const wk = videoEl as WebKitPipVideoElement | null;
    if (wk?.webkitPresentationMode === 'picture-in-picture' && wk.webkitSetPresentationMode) {
      wk.webkitSetPresentationMode('inline');
    }
  } catch {}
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
  initialFullscreen = true,
  onPipStateChange
}) => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const [isFullscreenMode, setIsFullscreenMode] = useState<boolean>(initialFullscreen);
  const [forceLandscape, setForceLandscape] = useState<boolean>(() => {
    const vp = measureMobileViewport();
    return vp.w < 640 && vp.h > vp.w;
  });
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
    Boolean(material.meshStreamUrl) ||
    isKnownVideoUrl(rawMaterialUrl);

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
  const [useAlternateEmbed, setUseAlternateEmbed] = useState<boolean>(false);

  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const [isNativePip, setIsNativePip] = useState<boolean>(false);
  const [isMiniDockFallback, setIsMiniDockFallback] = useState<boolean>(false);
  const isPipActive = isNativePip || isMiniDockFallback;

  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoIframeRef = useRef<HTMLIFrameElement>(null);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);
  const isPipActiveRef = useRef<boolean>(false);
  const isClosingRef = useRef<boolean>(false);
  const prevPipNotifiedRef = useRef<boolean>(false);

  isPipActiveRef.current = isPipActive;

  const isCloudUrl = isCloudFileUrl(rawMaterialUrl);
  const media = resolveMediaUrl(rawMaterialUrl);
  const backupMedia = material.backupStreamUrl ? resolveMediaUrl(material.backupStreamUrl) : null;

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
      media.type === 'vimeo' ||
      media.type === 'dailymotion' ||
      media.type === 'hls' ||
      media.type === 'dropbox' ||
      media.type === 'archive_org' ||
      media.type === 'streamable' ||
      media.type === 'onedrive' ||
      media.type === 'cloudfile' ||
      media.type === 'direct_video');

  // Cloud-uploaded videos stream immediately via /api/media/cloud-stream/:fileId HTTP 206 Range requests
  // (only PDFs/Photos or client fallback Tier 1 pre-fetch the full cloud blob)
  const shouldUseCloudRangeStreaming =
    isCloudUrl && isVideo && !isPhotoMaterial && !isDocumentMaterial && media.type === 'cloudfile';

  useEffect(() => {
    setUseAlternateEmbed(false);
  }, [material.id, rawMaterialUrl]);

  useEffect(() => {
    let active = true;

    if (!isCloudUrl || shouldUseCloudRangeStreaming) {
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
  }, [isCloudUrl, rawMaterialUrl, shouldUseCloudRangeStreaming]);

  const normalizedMeshUrl = normalizeMeshOrProxyUrl(material.meshStreamUrl);

  // Stream Google Drive / Multi-Host / Cloud / HLS / Direct CDN videos through our custom HTML5 player
  // so Google Drive's native video player NEVER appears or intercepts touches.
  // PDF documents and notes NEVER use this path — they run strictly on Google Drive native PDF reader.
  const customVideoSourceUrl =
    isDocumentMaterial
      ? ''
      : media.type === 'cloudfile'
      ? media.streamUrl
      : isCloudUrl
      ? resolvedCloudObjectUrl
      : media.type === 'gdrive' && !media.isFolder && media.fileId
      ? media.streamUrl ||
        media.directStreamUrl ||
        withStreamProxyBase(`/api/media/gdrive-stream/${encodeURIComponent(media.fileId)}?kind=video`)
      : media.isDirectVideo
      ? media.streamUrl || media.directStreamUrl || rawMaterialUrl
      : normalizedMeshUrl || '';

  const useCustomPlayer =
    isVideo &&
    !isDocumentMaterial &&
    !media.isFolder &&
    (Boolean(normalizedMeshUrl) ||
      media.type === 'gdrive' ||
      media.type === 'dropbox' ||
      media.type === 'archive_org' ||
      media.type === 'streamable' ||
      media.type === 'onedrive' ||
      media.type === 'hls' ||
      media.type === 'cloudfile' ||
      media.type === 'direct_video' ||
      customVideoSourceUrl.startsWith('blob:') ||
      customVideoSourceUrl.startsWith('data:video/') ||
      customVideoSourceUrl.includes('/api/media/'));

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
        if (
          node !== activeVideoRef.current &&
          !modalBoxRef.current?.contains(node) &&
          node !== document.pictureInPictureElement &&
          !node.closest('[data-pip-active="true"]')
        ) {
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
      setVideoElement(el);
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

  // Lock body scroll ONLY while modal is foreground (release immediately in PiP so students can browse & scroll)
  useEffect(() => {
    if (isPipActive) {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
      return;
    }

    const savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    pauseBackgroundPageMedia();

    return () => {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = savedBodyOverflow;
    };
  }, [isPipActive, pauseBackgroundPageMedia]);

  // Playback lifecycle: allow background tab playback while PiP is active; clean up on true unmount
  useEffect(() => {
    const onVisibility = () => {
      if (
        (document.visibilityState === 'hidden' || document.hidden) &&
        !isPipActiveRef.current &&
        !getActivePipElement(activeVideoRef.current)
      ) {
        stopAllPlayback(false);
      }
    };
    const onPageHide = () => stopAllPlayback(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      if (getActivePipElement(activeVideoRef.current)) {
        void exitActiveNativePip(activeVideoRef.current);
      }
      stopAllPlayback(true);
    };
  }, [stopAllPlayback]);

  useEffect(() => {
    if (isCloudUrl && !shouldUseCloudRangeStreaming && !resolvedCloudObjectUrl && !cloudLoadError) return;
    setIframeLoaded(false);
    const timer = window.setTimeout(() => setIframeLoaded(true), 750);
    return () => window.clearTimeout(timer);
  }, [material.id, embeddableDocumentUrl, isCloudUrl, shouldUseCloudRangeStreaming, resolvedCloudObjectUrl, cloudLoadError]);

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

  // Automatically force landscape mode ONLY for portrait phones watching videos (NEVER on PC/desktop or for PDFs/notes)
  useEffect(() => {
    if (!isVideo || isDocumentMaterial || isPhotoMaterial) return;
    const isPortraitPhone =
      typeof window !== 'undefined' &&
      window.innerWidth < 640 &&
      window.innerHeight > window.innerWidth;

    setForceLandscape(isPortraitPhone);
    setIsFullscreenMode(true);

    if (isPortraitPhone) {
      enterNativeFullscreen()
        .then(() => lockScreenLandscape())
        .catch(() => lockScreenLandscape());
    }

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

  // Notify parent whenever PiP active state transitions (false <-> true)
  useEffect(() => {
    if (!onPipStateChange) return;
    if (prevPipNotifiedRef.current === isPipActive) return;
    prevPipNotifiedRef.current = isPipActive;
    if (!isClosingRef.current) {
      onPipStateChange(isPipActive, material);
    }
  }, [isPipActive, material, onPipStateChange]);

  // Bind W3C Picture-in-Picture & Safari WebKit PiP listeners + MediaSession controls
  useEffect(() => {
    if (!videoElement) return;
    const wkVideo = videoElement as WebKitPipVideoElement;

    const handleEnterPip = () => {
      setIsMiniDockFallback(false);
      setIsNativePip(true);
      setIsFullscreenMode(false);
      setForceLandscape(false);
      unlockScreenOrientation();
      exitNativeFullscreen().catch(() => {});
    };

    const handleLeavePip = () => {
      setIsNativePip(false);
    };

    const handleWebkitPresentationChange = () => {
      if (wkVideo.webkitPresentationMode === 'picture-in-picture') {
        handleEnterPip();
      } else {
        handleLeavePip();
      }
    };

    videoElement.addEventListener('enterpictureinpicture', handleEnterPip);
    videoElement.addEventListener('leavepictureinpicture', handleLeavePip);
    videoElement.addEventListener('webkitpresentationmodechanged', handleWebkitPresentationChange);

    // Register rich MediaSession metadata & transport actions inside the native PiP window
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        if (typeof MediaMetadata !== 'undefined') {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: material.title || 'Lecture Video',
            artist: material.chapter || 'Study Alpha pro',
            album: 'Study Alpha pro',
            artwork: material.thumbnailUrl
              ? [{ src: material.thumbnailUrl, sizes: '480x270', type: 'image/jpeg' }]
              : undefined
          });
        }
        navigator.mediaSession.setActionHandler('play', () => {
          void videoElement.play().catch(() => {});
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          videoElement.pause();
        });
        navigator.mediaSession.setActionHandler('seekbackward', (details) => {
          const offset = details.seekOffset || 10;
          videoElement.currentTime = Math.max(0, videoElement.currentTime - offset);
        });
        navigator.mediaSession.setActionHandler('seekforward', (details) => {
          const offset = details.seekOffset || 10;
          const dur = Number.isFinite(videoElement.duration) ? videoElement.duration : videoElement.currentTime + offset;
          videoElement.currentTime = Math.min(dur, videoElement.currentTime + offset);
        });
      } catch {}
    }

    return () => {
      videoElement.removeEventListener('enterpictureinpicture', handleEnterPip);
      videoElement.removeEventListener('leavepictureinpicture', handleLeavePip);
      videoElement.removeEventListener('webkitpresentationmodechanged', handleWebkitPresentationChange);
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.setActionHandler('play', null);
          navigator.mediaSession.setActionHandler('pause', null);
          navigator.mediaSession.setActionHandler('seekbackward', null);
          navigator.mediaSession.setActionHandler('seekforward', null);
        } catch {}
      }
    };
  }, [exitNativeFullscreen, material.chapter, material.thumbnailUrl, material.title, unlockScreenOrientation, videoElement]);

  const handleTogglePip = useCallback(async () => {
    const vid = activeVideoRef.current as WebKitPipVideoElement | null;
    const hasStandardPip =
      typeof document !== 'undefined' &&
      Boolean(document.pictureInPictureEnabled) &&
      Boolean(vid) &&
      typeof vid?.requestPictureInPicture === 'function';
    const hasWebkitPip =
      Boolean(vid) &&
      typeof vid?.webkitSupportsPresentationMode === 'function' &&
      Boolean(vid?.webkitSupportsPresentationMode?.('picture-in-picture'));

    // 1. If currently in PiP (either Native OS PiP or Mini-Dock fallback), exit cleanly back to full player
    if (isNativePip || (vid && getActivePipElement(vid))) {
      await exitActiveNativePip(vid);
      setIsNativePip(false);
      setIsMiniDockFallback(false);
      return;
    }

    if (isMiniDockFallback) {
      setIsMiniDockFallback(false);
      return;
    }

    // 2. Attempt Native Browser Picture-in-Picture API on the <video> element
    if (vid && (hasStandardPip || hasWebkitPip)) {
      if (vid.readyState < 1) {
        showToast('Loading video metadata — please wait a second.', 'info');
        return;
      }
      try {
        if (getActiveFullscreenElement()) {
          await exitNativeFullscreen();
        }
        setIsFullscreenMode(false);
        setForceLandscape(false);
        unlockScreenOrientation();

        if (hasStandardPip && vid.requestPictureInPicture) {
          await vid.requestPictureInPicture();
          return;
        }
        if (hasWebkitPip && vid.webkitSetPresentationMode) {
          vid.webkitSetPresentationMode('picture-in-picture');
          return;
        }
      } catch {
        // Browser denied native PiP (e.g., iOS Chrome / strict policy) -> fall back to in-app mini dock
      }
    }

    // 3. Fallback In-App Mini-Player Dock (for YouTube embeds or browsers without JS requestPictureInPicture)
    if (getActiveFullscreenElement()) {
      await exitNativeFullscreen();
    }
    setIsFullscreenMode(false);
    setForceLandscape(false);
    unlockScreenOrientation();
    setIsMiniDockFallback(true);
  }, [exitNativeFullscreen, isMiniDockFallback, isNativePip, showToast, unlockScreenOrientation]);

  const handleClose = useCallback(() => {
    isClosingRef.current = true;
    setIsNativePip(false);
    setIsMiniDockFallback(false);
    if (getActivePipElement(activeVideoRef.current)) {
      void exitActiveNativePip(activeVideoRef.current);
    }
    stopAllPlayback(true);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    unlockScreenOrientation();
    exitNativeFullscreen().catch(() => {});
    onClose();
  }, [exitNativeFullscreen, hapticsEnabled, onClose, soundEnabled, stopAllPlayback, unlockScreenOrientation]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPipActive) return;
      if (e.key === 'Escape') handleClose();
      else if (e.key === 'f' || e.key === 'F') handleToggleFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, handleToggleFullscreen, isPipActive]);

  const effectiveFullscreen = isVideo && !isPipActive ? (isFullscreenMode || isNativeFullscreen) : false;
  // When user is on a portrait mobile screen and browser/iframe blocked native orientation.lock,
  // apply true 90° forced landscape rotation ONLY for videos (never for PDFs or notes)
  const isCssRotatedLandscape =
    isVideo &&
    !isPipActive &&
    !isDocumentMaterial &&
    !isPhotoMaterial &&
    forceLandscape &&
    viewportSize.h > viewportSize.w;

  const modalContent = (
    <div
      onClick={(e) => {
        if (!isPipActive && e.target === e.currentTarget) handleClose();
      }}
      className={isPipActive ? '' : 'study-modal-overlay modal-backdrop'}
      data-modal={isPipActive ? undefined : 'true'}
      data-pip-active={isPipActive ? 'true' : 'false'}
      data-video-modal={isVideo ? 'true' : 'false'}
      style={
        isPipActive
          ? {
              position: 'fixed',
              inset: 0,
              pointerEvents: 'none',
              backgroundColor: 'transparent',
              zIndex: 2147483640
            }
          : {
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 2147483647,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: isVideo && effectiveFullscreen ? 0 : '12px',
              boxSizing: 'border-box',
              backgroundColor: isVideo ? '#000000' : 'rgba(13, 16, 23, 0.86)',
              overflow: 'hidden'
            }
      }
    >
      {/* Compact Non-Blocking Pill while Native Browser Picture-in-Picture is active */}
      {isNativePip && (
        <div
          style={{ pointerEvents: 'auto' }}
          className="fixed bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.5rem))] sm:bottom-5 left-3 z-[2147483642] flex items-center gap-2 rounded-full bg-[#0D111B]/92 border border-white/20 px-3 py-1.5 shadow-2xl backdrop-blur-xl text-white text-xs font-bold select-none"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="max-w-[135px] sm:max-w-[200px] truncate">{material.title}</span>
          <button
            type="button"
            onClick={() => void handleTogglePip()}
            title="Return to Video Player"
            className="no-liquid inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/25 hover:bg-sky-500/45 border border-sky-400/40 text-sky-200 text-[11px] font-bold cursor-pointer transition"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Expand</span>
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Lecture"
            title="Close Lecture"
            className="no-liquid w-6 h-6 rounded-full bg-white/10 hover:bg-rose-500/80 text-white flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div
        ref={modalBoxRef}
        className={isPipActive ? '' : 'study-modal-box'}
        data-modal-box="true"
        data-pip-active={isPipActive ? 'true' : 'false'}
        data-fullscreen={effectiveFullscreen ? 'true' : 'false'}
        data-rotated-landscape={isCssRotatedLandscape ? 'true' : 'false'}
        data-mode={isVideo ? 'video' : 'pdf'}
        style={
          isNativePip
            ? {
                // Keep <video> rendered at 1x1px without display:none so browser Native PiP stays active while browsing app
                position: 'fixed',
                bottom: 0,
                left: 0,
                width: '1px',
                height: '1px',
                opacity: 0.001,
                pointerEvents: 'none',
                overflow: 'hidden',
                zIndex: -1
              }
            : isMiniDockFallback
            ? {
                position: 'fixed',
                right: '14px',
                bottom: 'max(4.75rem, calc(env(safe-area-inset-bottom, 0px) + 4.5rem))',
                width: 'min(340px, 78vw)',
                aspectRatio: '16 / 9',
                borderRadius: '18px',
                overflow: 'hidden',
                backgroundColor: '#000000',
                border: '1px solid rgba(255, 255, 255, 0.24)',
                boxShadow: '0 18px 50px rgba(0, 0, 0, 0.72)',
                pointerEvents: 'auto',
                display: 'flex',
                flexDirection: 'column',
                color: '#ffffff',
                zIndex: 2147483642
              }
            : isCssRotatedLandscape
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
                right: 0,
                bottom: 0,
                left: 0,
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
          /* SIMPLE VIDEO PREVIEW: Custom Touch Video Player + Clean Top Controls */
          <div
            className="study-video-wrapper relative w-full h-full bg-black flex items-center justify-center"
            data-video-wrapper="true"
            style={
              effectiveFullscreen || isCssRotatedLandscape || isMiniDockFallback
                ? { width: '100%', height: '100%' }
                : { width: '100%', aspectRatio: '16 / 9', maxHeight: '82dvh' }
            }
          >
            {/* Top-Right Controls: Expand (when docked) or PiP (on non-custom iframes like YouTube) + Close */}
            {isMiniDockFallback ? (
              <div
                style={{ top: '8px', right: '8px', touchAction: 'manipulation' }}
                className="absolute z-50 flex items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => void handleTogglePip()}
                  className="no-liquid w-8 h-8 rounded-full bg-black/75 hover:bg-sky-500/85 text-white border border-white/25 flex items-center justify-center shadow-lg transition cursor-pointer"
                  title="Expand Video"
                  aria-label="Expand Video"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="no-liquid w-8 h-8 rounded-full bg-black/75 hover:bg-rose-600/90 text-white border border-white/25 flex items-center justify-center shadow-lg transition cursor-pointer"
                  title="Close"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                {!useCustomPlayer && (media.type === 'youtube' || /^https?:\/\//i.test(rawMaterialUrl)) && (
                  <button
                    type="button"
                    onClick={() => void handleTogglePip()}
                    style={{
                      top: '12px',
                      right: '60px',
                      touchAction: 'manipulation'
                    }}
                    className="no-liquid absolute z-50 w-10 h-10 rounded-full bg-black/70 hover:bg-sky-500/80 text-white border border-white/25 flex items-center justify-center shadow-lg transition active:scale-90 cursor-pointer"
                    title="Mini-Player Picture-in-Picture"
                    aria-label="Picture-in-Picture"
                  >
                    <PictureInPicture2 className="w-4 h-4" />
                  </button>
                )}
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
              </>
            )}

            {isCloudUrl && !shouldUseCloudRangeStreaming && !resolvedCloudObjectUrl && !cloudLoadError ? (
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
                meshStreamUrl={normalizedMeshUrl || undefined}
                backupSrc={backupMedia?.isDirectVideo ? backupMedia.streamUrl : undefined}
                directFallbackSrc={
                  media.directStreamUrl && media.directStreamUrl !== customVideoSourceUrl
                    ? media.directStreamUrl
                    : undefined
                }
                hlsProxyManifestSrc={media.type === 'hls' ? media.directStreamUrl : undefined}
                cloudFileFallbackUrl={shouldUseCloudRangeStreaming ? rawMaterialUrl : undefined}
                streamingProviderLabel={media.providerLabel}
                openInNativeUrl={
                  media.type === 'gdrive' && !media.isFolder ? media.openInNativeUrl : undefined
                }
                title={material.title}
                soundEnabled={soundEnabled}
                hapticsEnabled={hapticsEnabled}
                isFullscreen={effectiveFullscreen}
                isRotatedLandscape={isCssRotatedLandscape}
                isPipActive={isPipActive}
                onTogglePip={handleTogglePip}
                onToggleFullscreen={handleToggleFullscreen}
                onVideoRef={handleVideoRef}
                onStreamError={handleStreamError}
              />
            ) : (media.type === 'youtube' || media.type === 'vimeo' || media.type === 'dailymotion') &&
              media.streamUrl ? (
              <div className="relative w-full h-full bg-black">
                <iframe
                  ref={videoIframeRef}
                  src={
                    useAlternateEmbed && backupMedia?.canEmbed && backupMedia.streamUrl
                      ? backupMedia.streamUrl
                      : useAlternateEmbed && media.alternateEmbedUrl
                      ? media.alternateEmbedUrl
                      : media.streamUrl
                  }
                  className="w-full h-full border-none bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  title={material.title}
                />
                {(media.alternateEmbedUrl || (backupMedia?.canEmbed && backupMedia.streamUrl)) && (
                  <button
                    type="button"
                    onClick={() => setUseAlternateEmbed((prev) => !prev)}
                    className="no-liquid absolute top-3 left-3 z-40 h-8 px-3 rounded-full bg-black/75 hover:bg-sky-500/80 text-white border border-white/25 inline-flex items-center gap-1.5 text-[11px] font-bold transition cursor-pointer"
                    title="Switch to alternate streaming mirror if playback is blocked"
                  >
                    <Server className="w-3.5 h-3.5 text-sky-300" />
                    <span>
                      {useAlternateEmbed
                        ? 'Primary Player'
                        : backupMedia?.canEmbed
                        ? 'Mirror Player'
                        : 'Switch Mirror (No-Cookie)'}
                    </span>
                  </button>
                )}
              </div>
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
            ) : /^https?:\/\//i.test(rawMaterialUrl) && media.type !== 'gdrive' ? (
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
