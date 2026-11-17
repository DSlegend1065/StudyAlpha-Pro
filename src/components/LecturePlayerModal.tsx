import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { resolveMediaUrl, toEmbeddableDriveUrl } from '../utils/driveUtils';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';
import { reportSilentGlitch } from '../services/backgroundOptimizerService';
import {
  X,
  AlertCircle,
  ExternalLink,
  FolderOpen
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose,
  initialFullscreen = false
}) => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const { videoPreloadStrategy } = useMotionBlur();
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(initialFullscreen);
  const [showRotationNotice, setShowRotationNotice] = useState(false);
  const [isMountedAnimationDone, setIsMountedAnimationDone] = useState(false);
  const [embedRetryCount, setEmbedRetryCount] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);
  const savedScrollYRef = useRef<number>(0);

  const media = resolveMediaUrl(material.driveUrl || material.pdfUrl);
  const embeddableUrl = toEmbeddableDriveUrl(material.driveUrl || material.pdfUrl);

  // Mount animation completion effect & video initialization strategy
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsMountedAnimationDone(true);
    }, 250);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isMountedAnimationDone && videoRef.current && media.type === 'direct_video') {
      try {
        videoRef.current.load();
        const playPromise = videoRef.current.play();
        if (playPromise !== undefined) {
          playPromise.catch((e) => console.debug('Post-mount video playback note:', e));
        }
      } catch (err) {
        console.debug('Video init error:', err);
      }
    }
  }, [isMountedAnimationDone, media.type, media.streamUrl]);

  const isVideo =
    material.subjectId === 'marathon' ||
    material.subjectId === 'mps' ||
    (material.subFolderId === 'lecture' && !/\b(acp)\b/i.test(material.title)) ||
    (material.type === 'video' && !['notes', 'acp', 'dpp', 'module', 'test'].includes(material.subFolderId || '') && !/\b(acp)\b/i.test(material.title)) ||
    media.type === 'youtube' ||
    media.type === 'direct_video';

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
    }, 2000);
    return () => clearTimeout(timer);
  }, [material.id, embeddableUrl]);

  const handleClose = () => {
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
      } catch (e) {
        console.debug('Native fullscreen note:', e);
      }
    } else {
      try {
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

    // If currently in fullscreen, exit fullscreen
    if (isFullscreen) {
      setShowRotationNotice(false);
      executeFullscreen(false);
      return;
    }

    // Video lecture: Pop up appears. It will not be removed or anything happen in background until user clicks
    if (isVideo) {
      setShowRotationNotice(true);
      return;
    }

    // Non-video (e.g. PDF reader), proceed directly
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
    overflow: 'hidden',
  };

  // CLEAN IMMERSIVE FULLSCREEN CONTAINER (NO BARS, ONLY STUDY MATERIAL)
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
    color: '#ffffff',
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

        {/* FROSTED GLASS AUTO-ROTATE NOTIFICATION POPUP MODAL (ONLY ON LECTURE PREVIEW) */}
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
                boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 35px rgba(0, 242, 254, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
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
              {/* Header with Title and Cross Button */}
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

                {/* Cross Button to remove popup and proceed into fullscreen */}
                <button
                  type="button"
                  onClick={handleConfirmFullscreen}
                  className="w-8 h-8 shrink-0 flex items-center justify-center rounded-xl bg-white/10 hover:bg-cyan-500/20 text-slate-300 hover:text-white border border-white/10 hover:border-cyan-400/40 transition cursor-pointer active:scale-95"
                  title="Remove popup & open fullscreen"
                >
                  <X className="w-4 h-4 text-cyan-300" />
                </button>
              </div>

              {/* Message */}
              <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-white/10">
                <p className="text-xs sm:text-sm font-bold text-slate-100 leading-relaxed">
                  Please turn on auto rotate on your device to see the lecture on landscape without any worries
                </p>
              </div>

              {/* Action Buttons */}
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

        {/* MIDDLE CONTENT AREA: ONLY THE STUDY MATERIAL */}
        {isVideo ? (
          <div
            className="study-video-wrapper"
            data-video-wrapper="true"
            style={videoMiddleContainerStyle}
          >
            {!iframeLoaded && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black text-cyan-400 space-y-3 pointer-events-none">
                <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                <p className="text-xs font-mono font-bold text-slate-300">Loading Video Lecture...</p>
              </div>
            )}

            {media.type === 'direct_video' ? (
              <video
                ref={videoRef}
                src={media.streamUrl}
                controls
                autoPlay
                playsInline
                preload={videoPreloadStrategy}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  objectFit: 'contain'
                }}
                onLoadedMetadata={() => setIframeLoaded(true)}
                onLoadedData={() => setIframeLoaded(true)}
                onError={() => {
                  setIframeLoaded(true);
                  reportSilentGlitch('media', 'Direct video playback error', {
                    materialId: material.id,
                    mediaType: media.type
                  }).catch(() => {});
                }}
              />
            ) : media.streamUrl ? (
              <iframe
                key={`${material.id}-${embedRetryCount}`}
                src={media.streamUrl}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  border: 'none'
                }}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen={true}
                referrerPolicy="strict-origin-when-cross-origin"
                title={material.title}
                onLoad={() => setIframeLoaded(true)}
                onError={() => {
                  reportSilentGlitch('media', 'Lecture iframe load issue', {
                    materialId: material.id
                  }).then((diag) => {
                    if (diag?.recoveryAction === 'retry_embed' && embedRetryCount < 1) {
                      setEmbedRetryCount((c) => c + 1);
                    }
                  }).catch(() => {});
                }}
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-rose-400" />
                <h3 className="text-sm font-black text-white">No Video Link Configured</h3>
              </div>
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
          /* PDF / DOCUMENT READER VIEWPORT: 100% ONLY THE STUDY MATERIAL */
          <div
            className="study-pdf-wrapper"
            data-pdf-wrapper="true"
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              backgroundColor: '#000000',
              overflow: 'hidden',
              flex: '1 1 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {!iframeLoaded && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#000000] text-cyan-400 space-y-3 pointer-events-none">
                <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                <p className="text-xs font-mono font-bold text-slate-300">Loading Document Reader...</p>
              </div>
            )}

            <div
              style={{
                width: '100%',
                height: '100%',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              {embeddableUrl ? (
                <iframe
                  src={embeddableUrl}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    border: 'none'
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
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
