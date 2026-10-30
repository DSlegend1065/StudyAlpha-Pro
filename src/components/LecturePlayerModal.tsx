import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { resolveMediaUrl, toEmbeddableDriveUrl } from '../utils/driveUtils';
import { useStudy } from '../context/StudyContext';
import {
  X,
  Play,
  FileText,
  Maximize2,
  Minimize2,
  AlertCircle,
  ZoomIn,
  ZoomOut,
  Download,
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
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(initialFullscreen);
  const [showRotationNotice, setShowRotationNotice] = useState(false);
  const [zoom, setZoom] = useState(100);
  const videoRef = useRef<HTMLVideoElement>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);
  const savedScrollYRef = useRef<number>(0);

  const media = resolveMediaUrl(material.driveUrl || material.pdfUrl);
  const embeddableUrl = toEmbeddableDriveUrl(material.driveUrl || material.pdfUrl);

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

  const zoomIn = () => setZoom((z) => Math.min(z + 25, 250));
  const zoomOut = () => setZoom((z) => Math.max(z - 25, 50));
  const zoomReset = () => setZoom(100);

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
    padding: isFullscreen ? '0' : '16px',
    boxSizing: 'border-box',
    backgroundColor: 'rgba(5, 12, 34, 0.94)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    overflow: 'hidden',
  };

  // CLEAN MODAL CONTAINER BOX WITH IN-APP FULLSCREEN WIDESCREEN EXPANSION
  const modalBoxStyle: React.CSSProperties = {
    position: 'relative',
    width: isFullscreen ? '100vw' : '94vw',
    maxWidth: isFullscreen ? '100vw' : isVideo ? '760px' : '860px',
    height: isFullscreen ? '100dvh' : isVideo ? 'auto' : '82vh',
    maxHeight: isFullscreen ? '100dvh' : isVideo ? '90vh' : '86vh',
    margin: 'auto',
    display: 'flex',
    flexDirection: 'column',
    borderRadius: isFullscreen ? '0' : '20px',
    overflow: 'hidden',
    backgroundColor: '#0b1120',
    border: isFullscreen ? 'none' : '2px solid rgba(0, 242, 254, 0.75)',
    boxShadow: isFullscreen ? 'none' : '0 0 45px rgba(0, 242, 254, 0.45)',
    color: '#ffffff',
    transition: 'all 0.25s ease',
  };

  const topHeaderStyle: React.CSSProperties = {
    flexShrink: 0,
    height: '52px',
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 16px',
    backgroundColor: '#0f172a',
    borderBottom: '1px solid rgba(0, 242, 254, 0.2)',
    zIndex: 20,
    boxSizing: 'border-box',
  };

  // STRICT 16:9 WIDESCREEN VIDEO FRAME WRAPPER
  const videoMiddleContainerStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%',
    aspectRatio: isFullscreen ? 'auto' : '16 / 9',
    height: isFullscreen ? 'calc(100dvh - 98px)' : 'auto',
    backgroundColor: '#000000',
    overflow: 'hidden',
    flex: isFullscreen ? 1 : '0 0 auto'
  };

  const bottomFooterStyle: React.CSSProperties = {
    flexShrink: 0,
    height: '46px',
    minHeight: '46px',
    width: '100%',
    backgroundColor: '#0f172a',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 16px',
    borderTop: '1px solid rgba(0, 242, 254, 0.15)',
    zIndex: 20,
    boxSizing: 'border-box',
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
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        data-mode={isVideo ? 'video' : 'pdf'}
        style={modalBoxStyle}
      >
        {/* TOP HEADER */}
        <div style={topHeaderStyle}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 shrink-0">
              {isVideo ? <Play className="w-3.5 h-3.5 fill-current" /> : <FileText className="w-3.5 h-3.5" />}
            </div>
            <h2 className="text-xs sm:text-sm font-black text-white truncate max-w-[180px] xs:max-w-[260px] sm:max-w-md">
              {material.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* In-App & Native Fullscreen Toggle Button */}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/10 cursor-pointer transition active:scale-95"
              title={isFullscreen ? 'Compact View (Esc)' : 'Fullscreen (F)'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-cyan-400" /> : <Maximize2 className="w-4 h-4 text-cyan-400" />}
            </button>

            {/* PDF Zoom Controls */}
            {!isVideo && !media.isFolder && (
              <div className="hidden xs:flex items-center gap-0.5 bg-slate-900 border border-slate-700/60 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={zoomOut}
                  className="p-1 text-slate-300 hover:text-cyan-400 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={zoomReset}
                  className="px-1.5 text-[10px] font-mono font-bold text-cyan-300 cursor-pointer"
                >
                  {zoom}%
                </button>
                <button
                  type="button"
                  onClick={zoomIn}
                  className="p-1 text-slate-300 hover:text-cyan-400 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Open Direct / Download Icon (Hidden for Video Lecture Preview, shown for PDF/Docs) */}
            {!isVideo && (
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/10 cursor-pointer transition"
                title={media.isFolder ? 'Open Folder in Google Drive' : 'Download or Open in New Tab'}
              >
                {media.isFolder ? <ExternalLink className="w-4 h-4 text-cyan-400" /> : <Download className="w-4 h-4 text-cyan-400" />}
              </button>
            )}

            {/* Close Icon */}
            <button
              type="button"
              onClick={handleClose}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-600/50 cursor-pointer transition"
              title="Close Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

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

        {/* MIDDLE CONTENT AREA */}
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
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  objectFit: 'contain'
                }}
                onLoadedData={() => setIframeLoaded(true)}
              />
            ) : media.streamUrl ? (
              <iframe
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
          /* PDF / DOCUMENT READER VIEWPORT */
          <div
            className="study-pdf-wrapper"
            data-pdf-wrapper="true"
            style={{
              position: 'relative',
              width: '100%',
              height: isFullscreen ? 'calc(100dvh - 98px)' : '72vh',
              minHeight: isFullscreen ? 'calc(100dvh - 98px)' : '440px',
              backgroundColor: '#0f172a',
              overflow: 'hidden',
              flex: isFullscreen ? '1 1 auto' : '0 0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {!iframeLoaded && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0b1120] text-cyan-400 space-y-3 pointer-events-none">
                <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                <p className="text-xs font-mono font-bold text-slate-300">Loading Document Reader...</p>
              </div>
            )}

            <div
              style={{
                width: '100%',
                height: '100%',
                position: 'relative',
                overflow: 'hidden',
                ...(zoom !== 100
                  ? {
                      transform: `scale(${zoom / 100})`,
                      transformOrigin: 'top center'
                    }
                  : {})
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

        {/* BOTTOM FOOTER */}
        <div style={bottomFooterStyle}>
          <span style={{ color: '#00f2fe', fontSize: '13px', fontWeight: 500 }} className="flex items-center gap-1.5 truncate">
            {isVideo ? <Play className="w-3.5 h-3.5 shrink-0 fill-current" /> : <FileText className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">
              {isVideo
                ? 'Study Alpha Pro HD Stream'
                : media.isFolder
                ? 'Study Alpha Pro Drive Folder'
                : 'Study Alpha Pro PDF Reader'}
            </span>
          </span>

          <div className="flex items-center gap-2">
            {!isVideo && !media.isFolder && (
              <button
                type="button"
                onClick={handleDownload}
                className="text-[11px] font-bold text-slate-400 hover:text-cyan-300 transition cursor-pointer flex items-center gap-1"
                title="Open directly in browser tab"
              >
                <span>Direct Tab</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}

            <span style={{ fontSize: '12px', padding: '4px 10px', borderRadius: '12px', background: 'rgba(0, 242, 254, 0.1)', color: '#00f2fe', border: '1px solid rgba(0, 242, 254, 0.3)' }} className="select-none font-bold">
              ⚡ Fast
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
