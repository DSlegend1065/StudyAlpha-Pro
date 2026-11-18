import React, { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { resolveMediaUrl, toEmbeddableDriveUrl } from '../utils/driveUtils';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';
import { reportSilentGlitch } from '../services/backgroundOptimizerService';
import {
  X,
  AlertCircle,
  ExternalLink,
  FolderOpen,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Monitor,
  Play
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
}

const TARGET_PC_TABLET_WIDTH = 960;

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose,
  initialFullscreen = false
}) => {
  const { soundEnabled, hapticsEnabled, showToast, uiMode } = useStudy();
  const { videoPreloadStrategy } = useMotionBlur();
  const isVaromUi = uiMode === 'varom';
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(initialFullscreen);
  const [showRotationNotice, setShowRotationNotice] = useState(false);
  const [embedRetryCount, setEmbedRetryCount] = useState(0);
  const [isPausedOnMinimize, setIsPausedOnMinimize] = useState(false);

  // PC / Tablet Big-Screen Player UI mode (strictly Varom UI only; always starts in responsive Standard Fit on mobile)
  const [pcTabletDriveMode, setPcTabletDriveMode] = useState<boolean>(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768
  }));

  // Document / PDF / Photo Reader Zoom State (50% to 300%)
  const [pdfZoom, setPdfZoom] = useState<number>(1);

  // Cloud File Resolution State (for files uploaded directly from a device via Firestore chunks)
  const rawMaterialUrl = material.driveUrl || material.pdfUrl || '';
  const [resolvedCloudObjectUrl, setResolvedCloudObjectUrl] = useState<string>('');
  const [cloudLoadPct, setCloudLoadPct] = useState<number>(0);
  const [cloudLoadError, setCloudLoadError] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoIframeRef = useRef<HTMLIFrameElement>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);
  const savedScrollYRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    if (!isCloudFileUrl(rawMaterialUrl)) {
      setResolvedCloudObjectUrl('');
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
        setIframeLoaded(true);
      })
      .catch((err: any) => {
        if (!active) return;
        setCloudLoadError(err?.message || 'Could not load cloud file');
        setIframeLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [rawMaterialUrl]);

  const effectiveSourceUrl = isCloudFileUrl(rawMaterialUrl)
    ? resolvedCloudObjectUrl
    : rawMaterialUrl;

  const media = resolveMediaUrl(rawMaterialUrl);
  const embeddableUrl = isCloudFileUrl(rawMaterialUrl)
    ? resolvedCloudObjectUrl
    : toEmbeddableDriveUrl(rawMaterialUrl);

  const isExclusiveMaterial = Boolean((material.subjectId || '').startsWith('exclusive_'));
  const isPhotoMaterial =
    material.type === 'photo' ||
    material.subFolderId === 'photos' ||
    rawMaterialUrl.startsWith('data:image/') ||
    /[?&]type=photo/i.test(rawMaterialUrl);

  const isVideo =
    !isPhotoMaterial &&
    (material.subjectId === 'marathon' ||
      material.subjectId === 'mps' ||
      (material.subFolderId === 'lecture' && !/\b(acp)\b/i.test(material.title)) ||
      (material.type === 'video' &&
        !['notes', 'acp', 'dpp', 'module', 'test', 'photos'].includes(material.subFolderId || '') &&
        !/\b(acp)\b/i.test(material.title)) ||
      media.type === 'youtube' ||
      media.type === 'direct_video');

  // Track viewport size for responsive PC/Tablet Drive stage scaling on smartphones
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateSize = () => {
      setViewportSize({
        w: window.innerWidth || 1024,
        h: window.innerHeight || 768
      });
    };
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  // Stop playback immediately when the app/tab is minimized, hidden, or closed
  const stopAllPlayback = useCallback((fromMinimize = false) => {
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
    }
    if (videoIframeRef.current) {
      try {
        videoIframeRef.current.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
          '*'
        );
      } catch {}
    }
    if (fromMinimize && isVideo) {
      setIsPausedOnMinimize(true);
    }
  }, [isVideo]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' || document.hidden) {
        stopAllPlayback(true);
      }
    };

    const handlePageHide = () => {
      stopAllPlayback(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      // Guarantee audio/video stops when modal unmounts
      if (videoRef.current) {
        try {
          videoRef.current.pause();
          videoRef.current.removeAttribute('src');
          videoRef.current.load();
        } catch {}
      }
      if (videoIframeRef.current) {
        try {
          videoIframeRef.current.src = 'about:blank';
        } catch {}
      }
    };
  }, [stopAllPlayback]);

  // Immediate user-gesture-safe video initialization (eliminates mobile 200ms post-mount .load() race condition)
  const triggerVideoPlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || isPausedOnMinimize || media.type !== 'direct_video') return;
    try {
      if (el.paused) {
        const playPromise = el.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            // Mobile browsers may require muted initial autoplay if sound policy blocks direct play
            try {
              el.muted = true;
              el.play().catch(() => {});
            } catch {}
          });
        }
      }
    } catch {}
  }, [isPausedOnMinimize, media.type]);

  // LOCK SCROLL POSITION & FORCE (0,0) ON MODAL OPEN, RESTORE ON CLOSE
  useEffect(() => {
    savedScrollYRef.current = window.scrollY || window.pageYOffset || 0;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

    const savedBodyOverflow = document.body.style.overflow;
    const savedBodyHeight = document.body.style.height;
    const savedDocOverflow = document.documentElement.style.overflow;
    const savedDocHeight = document.documentElement.style.height;

    const rootElem = document.getElementById('root');
    let savedRootHeight = '';
    let savedRootOverflow = '';
    let savedRootTransform = '';
    let savedRootFilter = '';
    let savedRootBackdropFilter = '';

    if (rootElem) {
      savedRootHeight = rootElem.style.height;
      savedRootOverflow = rootElem.style.overflow;
      savedRootTransform = rootElem.style.transform;
      savedRootFilter = rootElem.style.filter;
      savedRootBackdropFilter = rootElem.style.backdropFilter;

      rootElem.style.height = '100dvh';
      rootElem.style.overflow = 'hidden';
      rootElem.style.transform = 'none';
      rootElem.style.filter = 'none';
      rootElem.style.backdropFilter = 'none';
    }

    document.body.style.overflow = 'hidden';
    document.body.style.height = '100dvh';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.height = '100dvh';
    document.body.classList.add('modal-open');

    return () => {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = savedBodyOverflow;
      document.body.style.height = savedBodyHeight;
      document.documentElement.style.overflow = savedDocOverflow;
      document.documentElement.style.height = savedDocHeight;

      if (rootElem) {
        rootElem.style.height = savedRootHeight;
        rootElem.style.overflow = savedRootOverflow;
        rootElem.style.transform = savedRootTransform;
        rootElem.style.filter = savedRootFilter;
        rootElem.style.backdropFilter = savedRootBackdropFilter;
      }

      window.scrollTo(0, savedScrollYRef.current);
    };
  }, []);

  // Safety timer to prevent spinner locking
  useEffect(() => {
    setIframeLoaded(false);
    const timer = setTimeout(() => {
      setIframeLoaded(true);
    }, 1800);
    return () => clearTimeout(timer);
  }, [material.id, embeddableUrl, isPausedOnMinimize, pcTabletDriveMode]);

  const handleClose = () => {
    stopAllPlayback(false);
    if (videoIframeRef.current) {
      try {
        videoIframeRef.current.src = 'about:blank';
      } catch {}
    }
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (document.fullscreenElement) {
      try {
        document.exitFullscreen().catch(() => {});
      } catch {}
    }
    onClose();
  };

  const executeFullscreen = async (targetState: boolean) => {
    setIsFullscreen(targetState);
    const target = modalBoxRef.current || document.documentElement;

    if (targetState) {
      try {
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        } else if ((target as any).webkitRequestFullscreen) {
          await (target as any).webkitRequestFullscreen();
        }
        if ((window.screen as any)?.orientation?.lock) {
          (window.screen as any).orientation.lock('landscape').catch(() => {});
        }
      } catch (e) {
        console.debug('Native fullscreen note:', e);
      }
    } else {
      try {
        if ((window.screen as any)?.orientation?.unlock) {
          (window.screen as any).orientation.unlock();
        }
        if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
          if (document.exitFullscreen) {
            await document.exitFullscreen();
          } else if ((document as any).webkitExitFullscreen) {
            await (document as any).webkitExitFullscreen();
          }
        }
      } catch (e) {
        console.debug('Exit fullscreen note:', e);
      }
    }
  };

  const handleConfirmFullscreen = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setShowRotationNotice(false);
    executeFullscreen(true);
  };

  const handleCancelFullscreen = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setShowRotationNotice(false);
  };

  const handleToggleFullscreen = async () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    if (isFullscreen) {
      setShowRotationNotice(false);
      executeFullscreen(false);
      return;
    }

    if (isVideo) {
      setShowRotationNotice(true);
      return;
    }

    executeFullscreen(true);
  };

  useEffect(() => {
    const handleNativeFsChange = () => {
      const isNative = Boolean(document.fullscreenElement || (document as any).webkitFullscreenElement);
      if (!isNative && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleNativeFsChange);
    document.addEventListener('webkitfullscreenchange', handleNativeFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleNativeFsChange);
      document.removeEventListener('webkitfullscreenchange', handleNativeFsChange);
    };
  }, [isFullscreen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreen) {
          handleToggleFullscreen();
        } else {
          handleClose();
        }
      } else if (e.key === 'f' || e.key === 'F') {
        if (isVideo) {
          handleToggleFullscreen();
        }
      } else if (!isVideo && (e.key === '+' || e.key === '=')) {
        setPdfZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100));
      } else if (!isVideo && e.key === '-') {
        setPdfZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, isVideo]);

  const handleDownload = () => {
    const targetUrl = media.openInNativeUrl || material.driveUrl || material.pdfUrl || '';
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      showToast(`Opening "${material.title}"...`, 'info');
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }
  };

  const handleZoomIn = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setPdfZoom((prev) => Math.min(3, Math.round((prev + 0.25) * 100) / 100));
  };

  const handleZoomOut = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setPdfZoom((prev) => Math.max(0.5, Math.round((prev - 0.25) * 100) / 100));
  };

  const handleZoomReset = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setPdfZoom(1);
  };

  const handleResumeFromMinimize = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setIsPausedOnMinimize(false);
    if (videoRef.current && media.type === 'direct_video') {
      videoRef.current.play().catch(() => {});
    }
  };

  // Compute PC/Tablet Big-Screen layout parameters (Strictly Varom UI only; mobile initializes cleanly in Standard Fit 16:9)
  const isGDriveVideo = isVideo && media.type === 'gdrive';
  const isCompactScreen = viewportSize.w < TARGET_PC_TABLET_WIDTH;
  const usePcTabletStage = isVaromUi && isGDriveVideo && pcTabletDriveMode && isCompactScreen;
  const stageZoomFactor = usePcTabletStage
    ? Math.max(0.32, Math.min(1, viewportSize.w / TARGET_PC_TABLET_WIDTH))
    : 1;
  const stageVirtualHeight = usePcTabletStage
    ? Math.min(Math.round(viewportSize.h / stageZoomFactor), 680)
    : viewportSize.h;

  // FULL-VIEWPORT BACKDROP OVERLAY
  const backdropOverlayStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    width: '100vw',
    height: '100dvh',
    zIndex: 2147483647,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    boxSizing: 'border-box',
    backgroundColor: '#000000',
    overflow: 'hidden'
  };

  // CLEAN IMMERSIVE FULLSCREEN CONTAINER
  const modalBoxStyle: React.CSSProperties = {
    position: 'relative',
    width: '100vw',
    height: '100dvh',
    maxWidth: '100vw',
    maxHeight: '100dvh',
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    borderRadius: 0,
    overflow: 'hidden',
    backgroundColor: '#000000',
    border: 'none',
    boxShadow: 'none',
    color: '#ffffff'
  };

  // 100% FULLSCREEN VIDEO FRAME WRAPPER
  const videoMiddleContainerStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    flex: '1 1 auto',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  };

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="study-modal-overlay modal-backdrop"
      data-modal="true"
      style={backdropOverlayStyle}
    >
      <div
        ref={modalBoxRef}
        className="study-modal-box"
        data-modal-box="true"
        data-fullscreen="true"
        data-mode={isVideo ? 'video' : 'pdf'}
        style={modalBoxStyle}
      >
        {/* Top-Left PC / Tablet Big-Screen Player UI Switcher (Strictly Varom UI Only) */}
        {isVaromUi && isGDriveVideo && isCompactScreen && (
          <button
            type="button"
            onClick={() => {
              playSound('pop', soundEnabled);
              triggerHaptic('light', hapticsEnabled);
              setPcTabletDriveMode((v) => !v);
            }}
            className="fixed top-3 left-3 sm:top-4 sm:left-4 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 hover:bg-black/90 text-white border border-cyan-400/35 backdrop-blur-md shadow-xl text-[11px] font-bold transition cursor-pointer active:scale-95"
            title="Switch between PC/Tablet wide timeline UI and standard fit"
          >
            <Monitor className="w-3.5 h-3.5 text-cyan-400" />
            <span>{pcTabletDriveMode ? 'PC/Tablet UI: ON' : 'Standard Fit'}</span>
          </button>
        )}

        {/* Floating Minimalist Close Button */}
        <button
          type="button"
          onClick={handleClose}
          className="fixed top-3 right-3 sm:top-4 sm:right-4 z-50 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/60 hover:bg-black/90 text-white/90 hover:text-white border border-white/20 flex items-center justify-center backdrop-blur-md shadow-2xl transition cursor-pointer active:scale-90"
          title="Close (Esc)"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* FROSTED GLASS AUTO-ROTATE NOTIFICATION POPUP MODAL */}
        {isVideo && showRotationNotice && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 100,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              backgroundColor: 'rgba(5, 10, 26, 0.75)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              animation: 'fadeIn 0.2s ease-out'
            }}
          >
            <div
              style={{
                backgroundColor: 'rgba(10, 18, 42, 0.94)',
                backdropFilter: 'blur(30px)',
                WebkitBackdropFilter: 'blur(30px)',
                border: '1.5px solid rgba(0, 242, 254, 0.55)',
                boxShadow:
                  '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 35px rgba(0, 242, 254, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
                borderRadius: '24px',
                padding: '24px',
                maxWidth: '460px',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
                position: 'relative'
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    style={{
                      fontSize: '22px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '42px',
                      height: '42px',
                      borderRadius: '14px',
                      backgroundColor: 'rgba(0, 242, 254, 0.18)',
                      border: '1px solid rgba(0, 242, 254, 0.45)',
                      boxShadow: '0 0 16px rgba(0, 242, 254, 0.4)',
                      flexShrink: 0
                    }}
                    role="img"
                    aria-label="Rotate screen"
                  >
                    🔄
                  </span>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                      Auto-Rotate Advice
                    </h3>
                    <p className="text-[11px] font-mono font-bold text-cyan-400">
                      Landscape Orientation
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmFullscreen}
                  className="w-8 h-8 shrink-0 flex items-center justify-center rounded-xl bg-white/10 hover:bg-cyan-500/20 text-slate-300 hover:text-white border border-white/10 hover:border-cyan-400/40 transition cursor-pointer active:scale-95"
                  title="Remove popup & open fullscreen"
                >
                  <X className="w-4 h-4 text-cyan-300" />
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-white/10">
                <p className="text-xs sm:text-sm font-bold text-slate-100 leading-relaxed">
                  Please turn on auto rotate on your device to see the {isExclusiveMaterial ? 'corn' : 'lecture'} on landscape without any worries
                </p>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCancelFullscreen}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-black border border-white/10 transition active:scale-95 cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmFullscreen}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black shadow-[0_0_20px_rgba(0,242,254,0.45)] transition active:scale-95 cursor-pointer text-center"
                >
                  Proceed to Fullscreen →
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MIDDLE CONTENT AREA */}
        {isVideo ? (
          <div
            className="study-video-wrapper"
            data-video-wrapper="true"
            style={videoMiddleContainerStyle}
          >
            {isPausedOnMinimize ? (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-400 shadow-lg">
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <h3 className="text-base font-bold text-white">
                    {isExclusiveMaterial ? 'Corn Paused When Minimized' : 'Lecture Paused When Minimized'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Background playback was automatically stopped when you minimized or switched away from the app.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResumeFromMinimize}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-bold shadow-lg cursor-pointer active:scale-95 transition"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Resume {isExclusiveMaterial ? 'Corn' : 'Lecture'}</span>
                </button>
              </div>
            ) : (
              <>
                {!iframeLoaded && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black text-cyan-400 space-y-3 pointer-events-none">
                    <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                    <p className="text-xs font-mono font-bold text-slate-300">
                      {isCloudFileUrl(rawMaterialUrl)
                        ? `Streaming from Cloud (${cloudLoadPct}%)...`
                        : isExclusiveMaterial
                        ? 'Loading Corn...'
                        : 'Loading Video Lecture...'}
                    </p>
                  </div>
                )}

                {cloudLoadError ? (
                  <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <AlertCircle className="w-8 h-8 text-rose-400" />
                    <h3 className="text-sm font-black text-white">{cloudLoadError}</h3>
                  </div>
                ) : media.type === 'direct_video' ? (
                  effectiveSourceUrl ? (
                    <div
                      className="relative w-full h-full flex items-center justify-center bg-black"
                      style={{
                        aspectRatio: isCompactScreen ? '16 / 9' : undefined,
                        maxWidth: '100%',
                        maxHeight: '100%'
                      }}
                    >
                      <video
                        ref={videoRef}
                        src={effectiveSourceUrl}
                        controls
                        autoPlay
                        playsInline
                        preload={videoPreloadStrategy}
                        style={{
                          width: '100%',
                          height: '100%',
                          border: 'none',
                          objectFit: 'contain'
                        }}
                        onLoadedMetadata={() => {
                          setIframeLoaded(true);
                          triggerVideoPlay();
                        }}
                        onCanPlay={() => {
                          setIframeLoaded(true);
                          triggerVideoPlay();
                        }}
                        onError={() => {
                          setIframeLoaded(true);
                          reportSilentGlitch('media', 'Direct video playback error', {
                            materialId: material.id,
                            mediaType: media.type
                          }).catch(() => {});
                        }}
                      />
                    </div>
                  ) : null
                ) : media.streamUrl ? (
                  usePcTabletStage ? (
                    <div
                      style={{
                        width: `${TARGET_PC_TABLET_WIDTH}px`,
                        height: `${stageVirtualHeight}px`,
                        zoom: stageZoomFactor,
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: '#000000'
                      }}
                    >
                      <iframe
                        ref={videoIframeRef}
                        key={`${material.id}-${embedRetryCount}-pctablet`}
                        src={media.streamUrl}
                        width={TARGET_PC_TABLET_WIDTH}
                        height={stageVirtualHeight}
                        style={{
                          width: `${TARGET_PC_TABLET_WIDTH}px`,
                          height: `${stageVirtualHeight}px`,
                          border: 'none',
                          display: 'block'
                        }}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen={true}
                        referrerPolicy="strict-origin-when-cross-origin"
                        title={material.title}
                        onLoad={() => setIframeLoaded(true)}
                        onError={() => {
                          reportSilentGlitch('media', 'Lecture iframe load issue', {
                            materialId: material.id
                          })
                            .then((diag) => {
                              if (diag?.recoveryAction === 'retry_embed' && embedRetryCount < 1) {
                                setEmbedRetryCount((c) => c + 1);
                              }
                            })
                            .catch(() => {});
                        }}
                      />
                    </div>
                  ) : (
                    <div
                      className="relative w-full h-full flex items-center justify-center bg-black"
                      style={{
                        maxWidth: '100%',
                        maxHeight: '100%'
                      }}
                    >
                      <iframe
                        ref={videoIframeRef}
                        key={`${material.id}-${embedRetryCount}-standard`}
                        src={media.streamUrl}
                        style={{
                          position: 'relative',
                          width: '100%',
                          height: isCompactScreen && viewportSize.h > viewportSize.w ? 'auto' : '100%',
                          aspectRatio: isCompactScreen && viewportSize.h > viewportSize.w ? '16 / 9' : undefined,
                          maxHeight: '100%',
                          border: 'none',
                          display: 'block'
                        }}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen={true}
                        referrerPolicy="strict-origin-when-cross-origin"
                        title={material.title}
                        onLoad={() => setIframeLoaded(true)}
                        onError={() => {
                          reportSilentGlitch('media', 'Lecture iframe load issue', {
                            materialId: material.id
                          })
                            .then((diag) => {
                              if (diag?.recoveryAction === 'retry_embed' && embedRetryCount < 1) {
                                setEmbedRetryCount((c) => c + 1);
                              }
                            })
                            .catch(() => {});
                        }}
                      />
                    </div>
                  )
                ) : (
                  <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <AlertCircle className="w-8 h-8 text-rose-400" />
                    <h3 className="text-sm font-black text-white">No Video Link Configured</h3>
                  </div>
                )}
              </>
            )}
          </div>
        ) : media.isFolder ? (
          /* GOOGLE DRIVE FOLDER RESOURCE CARD */
          <div className="flex-1 w-full relative bg-[#0a0f1d] p-6 sm:p-10 flex flex-col items-center justify-center text-center space-y-5 overflow-y-auto">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-cyan-500/15 border-2 border-cyan-400/30 flex items-center justify-center text-cyan-400 shadow-xl">
              <FolderOpen className="w-9 h-9 sm:w-11 sm:h-11" />
            </div>

            <div className="max-w-md space-y-2">
              <span className="text-[11px] font-mono font-bold text-cyan-400 uppercase tracking-widest bg-cyan-950/80 px-3 py-1 rounded-full border border-cyan-800/60">
                Google Drive Resource Folder
              </span>
              <h3 className="text-lg sm:text-xl font-black text-white">
                {material.title}
              </h3>
              <p className="text-xs text-slate-400 font-semibold leading-relaxed">
                This material contains a full Google Drive folder of notes, formulas, and resources. Google Drive security requires folders to be opened directly in Drive.
              </p>
            </div>

            <a
              href={media.openInNativeUrl || material.driveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs sm:text-sm shadow-[0_0_25px_rgba(0,242,254,0.4)] transition-all transform active:scale-95 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 stroke-[2.5]" />
              <span>Explore All Folder Files in Google Drive</span>
            </a>
          </div>
        ) : (
          /* PDF / DOCUMENT READER VIEWPORT WITH FLOATING BOTTOM-MIDDLE ZOOM CONTROLS */
          <div
            className="study-pdf-wrapper"
            data-pdf-wrapper="true"
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              backgroundColor: '#000000',
              overflow: 'auto',
              WebkitOverflowScrolling: 'touch',
              flex: '1 1 auto'
            }}
          >
            {!iframeLoaded && (
              <div className="fixed inset-0 z-10 flex flex-col items-center justify-center bg-[#000000] text-cyan-400 space-y-3 pointer-events-none">
                <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                <p className="text-xs font-mono font-bold text-slate-300">
                  {isCloudFileUrl(rawMaterialUrl)
                    ? `Loading Cloud File (${cloudLoadPct}%)...`
                    : isPhotoMaterial
                    ? 'Loading Photo...'
                    : 'Loading Document Reader...'}
                </p>
              </div>
            )}

            <div
              style={{
                width: `${Math.round(pdfZoom * 100)}%`,
                height: `${Math.round(pdfZoom * 100)}%`,
                minWidth: '100%',
                minHeight: '100%',
                position: 'relative',
                margin: '0 auto',
                transition: 'width 0.16s ease-out, height 0.16s ease-out'
              }}
            >
              {isPhotoMaterial ? (
                <div className="w-full h-full min-h-[80dvh] flex items-center justify-center p-4">
                  <img
                    src={effectiveSourceUrl || material.thumbnailUrl || ''}
                    alt={material.title}
                    onLoad={() => setIframeLoaded(true)}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '100%',
                      objectFit: 'contain',
                      transform: `scale(${pdfZoom})`,
                      transformOrigin: 'center center',
                      transition: 'transform 0.16s ease-out'
                    }}
                  />
                </div>
              ) : embeddableUrl ? (
                <iframe
                  src={embeddableUrl}
                  style={{
                    width: '100%',
                    height: '100%',
                    minHeight: `${Math.round(viewportSize.h * pdfZoom)}px`,
                    border: 'none',
                    display: 'block',
                    zoom: pdfZoom
                  }}
                  title={material.title}
                  onLoad={() => setIframeLoaded(true)}
                  allow="autoplay; fullscreen"
                  allowFullScreen={true}
                  referrerPolicy="no-referrer-when-downgrade"
                />
              ) : (
                <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-4">
                  <AlertCircle className="w-10 h-10 text-rose-400" />
                  <p className="text-sm font-bold text-white">Document preview is not directly embeddable.</p>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="px-5 py-2.5 rounded-xl bg-cyan-500 text-slate-950 font-black text-xs flex items-center gap-2 cursor-pointer shadow-md"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open in Direct Viewer</span>
                  </button>
                </div>
              )}
            </div>

            {/* Floating Zoom In / Zoom Out Controls at the Bottom Middle of the Screen */}
            <div
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-950/90 border border-cyan-400/35 text-white shadow-[0_12px_32px_rgba(0,0,0,0.85),0_0_20px_rgba(14,165,233,0.28)] backdrop-blur-xl select-none"
              role="toolbar"
              aria-label="Document Zoom Controls"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={pdfZoom <= 0.5}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-cyan-500/25 disabled:opacity-40 flex items-center justify-center text-white transition cursor-pointer active:scale-90"
                title="Zoom Out"
                aria-label="Zoom Out"
              >
                <ZoomOut className="w-4 h-4 text-cyan-300" />
              </button>

              <button
                type="button"
                onClick={handleZoomReset}
                className="px-3 h-9 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center gap-1 text-xs font-mono font-bold text-cyan-300 transition cursor-pointer active:scale-95 min-w-[68px]"
                title="Reset Zoom to 100%"
              >
                <span>{Math.round(pdfZoom * 100)}%</span>
                {pdfZoom !== 1 && <RotateCcw className="w-3 h-3 ml-0.5 text-slate-300" />}
              </button>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={pdfZoom >= 3}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-cyan-500/25 disabled:opacity-40 flex items-center justify-center text-white transition cursor-pointer active:scale-90"
                title="Zoom In"
                aria-label="Zoom In"
              >
                <ZoomIn className="w-4 h-4 text-cyan-300" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
