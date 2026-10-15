import React, { useEffect, useState, useRef } from 'react';
import { StudyMaterial } from '../types';
import { resolveMediaUrl } from '../utils/driveUtils';
import { useStudy } from '../context/StudyContext';
import { getAmbientPalette } from '../utils/ambientColors';
import {
  X,
  ExternalLink,
  Download,
  Video,
  FileText,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Sparkles,
  AlertCircle,
  Share2,
  Check,
  Play
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
  selectedQuality?: string;
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose,
  initialFullscreen = false,
  selectedQuality
}) => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const videoRef = useRef<HTMLVideoElement>(null);

  // Fullscreen states
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);
  const [isForcedFullscreen, setIsForcedFullscreen] = useState<boolean>(!!initialFullscreen);

  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [playbackMode, setPlaybackMode] = useState<'embed' | 'direct'>('embed');
  const [hasPlaybackError, setHasPlaybackError] = useState<boolean>(false);

  // Viewport dimensions and portrait detection
  const [viewport, setViewport] = useState(() => {
    if (typeof window === 'undefined') return { width: 1920, height: 1080, isPortrait: false };
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      isPortrait: window.innerHeight > window.innerWidth
    };
  });

  useEffect(() => {
    const handleResize = () => {
      setViewport((prev) => {
        const nextW = window.innerWidth;
        const nextH = window.innerHeight;
        const nextPortrait = nextH > nextW;
        if (prev.width === nextW && prev.height === nextH && prev.isPortrait === nextPortrait) {
          return prev;
        }
        return { width: nextW, height: nextH, isPortrait: nextPortrait };
      });
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  const isFullscreen = isNativeFullscreen || isForcedFullscreen;
  const media = resolveMediaUrl(material.driveUrl || material.pdfUrl);
  const ambientPalette = getAmbientPalette(material.subjectId);

  const isVideoLecture =
    material.subjectId === 'marathon' ||
    material.subjectId === 'mms' ||
    (material.subFolderId === 'lecture' && !/\b(acp)\b/i.test(material.title)) ||
    (material.type === 'video' &&
      !['notes', 'acp', 'dpp', 'module', 'test'].includes(material.subFolderId || '') &&
      !/\b(acp)\b/i.test(material.title)) ||
    media.type === 'youtube' ||
    media.type === 'direct_video';

  // AUTOMATIC LANDSCAPE ROTATION ON FULLSCREEN:
  // When in fullscreen and the device is held in portrait mode, automatically rotate 90°
  // into landscape!
  const isRotated = isVideoLecture && isFullscreen && viewport.isPortrait;

  const zoomIn = () => setZoomLevel((z) => Math.min(z + 25, 250));
  const zoomOut = () => setZoomLevel((z) => Math.max(z - 25, 50));
  const zoomReset = () => setZoomLevel(100);

  // Fullscreen Entry:
  // Automatically switches lecture to Landscape mode
  const enterFullscreen = async () => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    setIsForcedFullscreen(true);

    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      } else if ((document.documentElement as any).webkitRequestFullscreen) {
        await (document.documentElement as any).webkitRequestFullscreen().catch(() => {});
      }

      // Try native hardware orientation lock if supported
      if (typeof window !== 'undefined' && window.screen?.orientation && typeof (window.screen.orientation as any).lock === 'function') {
        try {
          await (window.screen.orientation as any).lock('landscape').catch(() => {});
        } catch {}
      }
    } catch {}
  };

  // Fullscreen Exit:
  // Reverts orientation back to Portrait mode immediately
  const exitFullscreen = async () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    setIsNativeFullscreen(false);
    setIsForcedFullscreen(false);

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      } else if ((document as any).webkitFullscreenElement) {
        await (document as any).webkitExitFullscreen().catch(() => {});
      }
    } catch {}

    // Unlock screen orientation
    if (typeof window !== 'undefined' && window.screen?.orientation) {
      if (typeof (window.screen.orientation as any).unlock === 'function') {
        try {
          (window.screen.orientation as any).unlock();
        } catch {}
      }
    }
  };

  const toggleFullscreen = () => {
    if (isFullscreen) exitFullscreen();
    else enterFullscreen();
  };

  const handleClose = async () => {
    await exitFullscreen();
    onClose();
  };

  useEffect(() => {
    const handleFsChange = () => {
      const active = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsNativeFullscreen(active);
      if (!active) {
        setIsForcedFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('mozfullscreenchange', handleFsChange);
    document.addEventListener('msfullscreenchange', handleFsChange);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreen) exitFullscreen();
        else handleClose();
      }
      if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    // Lock body scroll while modal is mounted
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('mozfullscreenchange', handleFsChange);
      document.removeEventListener('msfullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);

      document.body.style.overflow = prevOverflow;

      // Clean up orientation lock on unmount
      if (typeof window !== 'undefined' && window.screen?.orientation) {
        try {
          (window.screen.orientation as any).unlock?.();
        } catch {}
      }
    };
  }, [isFullscreen, isForcedFullscreen, initialFullscreen]);

  const handleCopyShareLink = () => {
    const url = media.openInNativeUrl || material.pdfUrl || material.driveUrl || window.location.href;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    showToast('Link copied to clipboard!', 'success');
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleDownload = () => {
    const targetUrl = material.driveUrl || material.pdfUrl || '';
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      showToast(`Downloading "${material.title}"...`, 'info');
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }
  };

  const handleOpenExternal = () => {
    const targetUrl = media.openInNativeUrl || material.driveUrl || material.pdfUrl || '';
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      showToast('Opening video in new tab...', 'info');
      playSound('click', soundEnabled);
    }
  };

  // Landscape Rotation CSS Styles:
  // When rotated, width is set to physical screen height and height is set to physical screen width,
  // rotated 90 degrees around center to fill the portrait display in true landscape!
  const rotatedPlayerStyle: React.CSSProperties = isRotated
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: `${viewport.height}px`,
        height: `${viewport.width}px`,
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
        zIndex: 99999,
        maxWidth: 'none',
        maxHeight: 'none',
        borderRadius: 0,
        margin: 0
      }
    : isFullscreen
    ? {
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 99999,
        maxWidth: 'none',
        maxHeight: 'none',
        borderRadius: 0,
        margin: 0
      }
    : {};

  // ==========================================
  // CASE 1: VIDEO LECTURE PREVIEW THEME
  // ==========================================
  if (isVideoLecture) {
    return (
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-2xl select-none font-sans ${
          isFullscreen ? 'p-0 overflow-hidden w-screen h-screen' : 'p-2 sm:p-4 md:p-6'
        }`}
      >
        {!isFullscreen && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <div
              className="absolute top-1/3 left-1/4 -translate-x-1/2 -translate-y-1/2 w-[35rem] h-[35rem] rounded-full blur-[140px] animate-smoke-1 transition-all duration-1000"
              style={{ background: ambientPalette.primary }}
            />
            <div
              className="absolute bottom-1/4 right-1/4 translate-x-1/3 translate-y-1/3 w-[30rem] h-[30rem] rounded-full blur-[150px] animate-smoke-2 transition-all duration-1000"
              style={{ background: ambientPalette.secondary }}
            />
          </div>
        )}

        <div
          style={rotatedPlayerStyle}
          className={`relative flex flex-col justify-between w-full bg-slate-950 text-white shadow-2xl overflow-hidden ${
            isRotated || isFullscreen
              ? 'h-full w-full max-w-none rounded-none border-0 p-0 justify-start bg-black'
              : 'max-w-5xl max-h-[92vh] rounded-3xl border border-white/20'
          }`}
        >
          {/* Top Bar (When not in fullscreen) */}
          {!isFullscreen && (
            <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-slate-900 border-b border-white/10 shrink-0 z-20">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 shrink-0">
                  <Video className="w-5 h-5 fill-current" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-sky-500/20 text-sky-300 text-[10px] font-black px-2 py-0.5 uppercase tracking-wide border border-sky-500/30">
                      {media.type === 'youtube' ? 'YouTube Stream' : 'HD Video Lecture'}
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>{selectedQuality || '1080p Ultra HD'}</span>
                    </span>
                  </div>
                  <h2 className="text-xs sm:text-sm md:text-base font-black text-white truncate mt-0.5">
                    {material.title}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* Full Screen Button (Automatically switches to Landscape) */}
                <button
                  type="button"
                  onClick={enterFullscreen}
                  className="flex items-center gap-1.5 rounded-xl text-white px-3 py-2 text-xs font-black border cursor-pointer bg-blue-600 hover:bg-blue-500 border-blue-400/30 shadow-lg shadow-blue-500/25 active:scale-95 transition"
                  title="Enter Full Screen Mode (Plays in Landscape automatically)"
                >
                  <Maximize2 className="w-4 h-4 text-white" />
                  <span>Full Screen</span>
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex items-center justify-center h-8.5 w-8.5 rounded-xl bg-slate-800/85 hover:bg-slate-700/90 active:bg-slate-600/90 text-slate-300 hover:text-white border border-slate-600/50 hover:border-slate-400/80 backdrop-blur-md shadow-md active:scale-90 cursor-pointer group transition-all"
                  title="Close Preview"
                >
                  <X className="w-4 h-4 stroke-[2.3] group-hover:rotate-90 transition-transform duration-200" />
                </button>
              </div>
            </div>
          )}

          {/* Fullscreen Floating Exit Cross Button (Custom developed fluid greyish design) */}
          {isFullscreen && (
            <div className="absolute top-4 right-4 z-[999999] pointer-events-auto">
              <button
                type="button"
                onClick={exitFullscreen}
                className="flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-900/85 hover:bg-slate-800/95 active:bg-slate-700 backdrop-blur-xl border border-slate-600/60 hover:border-slate-400/80 text-slate-200 hover:text-white shadow-[0_8px_32px_rgba(0,0,0,0.7)] active:scale-90 cursor-pointer group transition-all duration-200"
                title="Exit Full Screen Mode (Reverts to Portrait)"
                aria-label="Exit Full Screen Mode"
              >
                <X className="w-6 h-6 stroke-[2.4] text-slate-300 group-hover:text-white group-hover:rotate-90 group-hover:scale-110 transition-transform duration-200" />
              </button>
            </div>
          )}

          {/* Video / Embed Viewport */}
          <div
            className={`relative flex items-center justify-center w-full bg-black ${
              isFullscreen
                ? 'w-full h-full z-10 overflow-hidden flex-1'
                : 'aspect-video min-h-[300px] sm:min-h-[440px]'
            }`}
          >
            {media.type === 'direct_video' || (playbackMode === 'direct' && media.directStreamUrl) ? (
              <video
                ref={videoRef}
                src={playbackMode === 'direct' && media.directStreamUrl ? media.directStreamUrl : media.streamUrl}
                controls
                autoPlay
                playsInline
                className="w-full h-full max-h-[100vh] object-contain mx-auto"
                onError={() => {
                  setHasPlaybackError(true);
                  setPlaybackMode('embed');
                }}
              />
            ) : media.streamUrl ? (
              <div className="relative w-full h-full flex items-center justify-center">
                <iframe
                  src={media.streamUrl}
                  className="w-full h-full border-0 object-contain absolute inset-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  title={material.title}
                  onError={() => setHasPlaybackError(true)}
                />

                {!isFullscreen && media.type === 'youtube' && media.openInNativeUrl && (
                  <div className="absolute bottom-3 right-3 z-30 flex items-center gap-2">
                    <a
                      href={media.openInNativeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 bg-black/80 hover:bg-black text-white px-3 py-2 rounded-xl text-xs font-black backdrop-blur-md border border-white/20 shadow-xl active:scale-95 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Watch on YouTube</span>
                    </a>
                  </div>
                )}

                {hasPlaybackError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 bg-slate-950/95 text-center space-y-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-400">
                      <AlertCircle className="w-8 h-8" />
                    </div>
                    <div className="space-y-1 max-w-md">
                      <h3 className="text-base font-black text-white">Stream Playback Mode</h3>
                      <p className="text-xs text-slate-300 font-bold">
                        Video provider restricts iframe embedding on this device. Click below to launch the video directly!
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        onClick={handleOpenExternal}
                        className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-lg cursor-pointer flex items-center gap-2"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Watch Video in New Tab</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center space-y-4 max-w-md">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-500/30 text-rose-400">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">No Video Link Configured</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Is lecture ka video URL abhi add nahi kiya gaya hai. Aap Admin Portal mein jaakar YouTube ya Google Drive link paste kar sakte hain.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Control Strip (When not fullscreen) */}
          {!isFullscreen && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-slate-900 border-t border-white/10 shrink-0 z-20">
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-bold text-slate-300">
                  {material.chapter || 'Study Alpha Pro HD Stream'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={enterFullscreen}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 text-xs font-black shadow-md shadow-blue-500/20 active:scale-95 cursor-pointer"
                  title="Enter Full Screen Mode (Plays in Landscape automatically)"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Full Screen</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 px-3 py-1.5 text-xs font-bold active:scale-95 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Link Copied!' : 'Share'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // CASE 2: PDF VIEWER / NOTES / DPP / MODULE
  // ==========================================
  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen) handleClose();
      }}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md select-none font-sans ${
        isFullscreen ? 'p-0 overflow-hidden' : 'p-3 sm:p-4'
      }`}
    >
      {!isFullscreen && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div
            className="absolute top-1/3 left-1/4 -translate-x-1/2 -translate-y-1/2 w-[32rem] h-[32rem] rounded-full blur-[140px] animate-smoke-1 transition-all duration-1000"
            style={{ background: ambientPalette.primary }}
          />
          <div
            className="absolute bottom-1/4 right-1/4 translate-x-1/3 translate-y-1/3 w-[28rem] h-[28rem] rounded-full blur-[150px] animate-smoke-2 transition-all duration-1000"
            style={{ background: ambientPalette.secondary }}
          />
        </div>
      )}

      <div
        className={`relative flex flex-col w-full bg-slate-950 text-white shadow-2xl overflow-hidden ${
          isFullscreen
            ? 'fixed inset-0 h-full w-full max-w-none rounded-none border-0 p-0 z-40 bg-black'
            : 'max-w-3xl rounded-2xl sm:rounded-3xl border border-white/15'
        }`}
      >
        {/* Fullscreen Floating Controls */}
        {isFullscreen && (
          <>
            {/* Top Right Floating Exit Cross Button (Custom developed fluid greyish design) */}
            <div className="absolute top-4 right-4 z-[999999] pointer-events-auto">
              <button
                type="button"
                onClick={exitFullscreen}
                className="flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-900/85 hover:bg-slate-800/95 active:bg-slate-700 backdrop-blur-xl border border-slate-600/60 hover:border-slate-400/80 text-slate-200 hover:text-white shadow-[0_8px_32px_rgba(0,0,0,0.7)] active:scale-90 cursor-pointer group transition-all duration-200"
                title="Exit Full Screen Mode"
                aria-label="Exit Full Screen Mode"
              >
                <X className="w-6 h-6 stroke-[2.4] text-slate-300 group-hover:text-white group-hover:rotate-90 group-hover:scale-110 transition-transform duration-200" />
              </button>
            </div>

            {/* Top Left Floating Zoom Controls */}
            <div className="absolute top-4 left-4 z-[999999] pointer-events-auto flex items-center gap-1 bg-black/80 backdrop-blur-xl border border-white/30 p-1.5 rounded-2xl shadow-2xl">
              <button
                type="button"
                onClick={zoomOut}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white active:scale-90 cursor-pointer"
                title="Zoom Out (-)"
              >
                <ZoomOut className="w-4 h-4 text-cyan-400" />
              </button>
              <button
                type="button"
                onClick={zoomReset}
                className="px-2.5 py-1 text-xs font-mono font-black text-cyan-300 hover:text-white cursor-pointer min-w-[46px] text-center"
                title="Reset Zoom to 100%"
              >
                {zoomLevel}%
              </button>
              <button
                type="button"
                onClick={zoomIn}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white active:scale-90 cursor-pointer"
                title="Zoom In (+)"
              >
                <ZoomIn className="w-4 h-4 text-cyan-400" />
              </button>
            </div>
          </>
        )}

        {/* Regular Top Header (When not fullscreen) */}
        {!isFullscreen && (
          <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-slate-900 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h3 className="text-xs sm:text-sm font-bold text-white truncate max-w-[150px] sm:max-w-xs">
                {material.title}
              </h3>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Zoom Controls */}
              <div className="flex items-center gap-0.5 bg-slate-800/90 border border-white/10 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={zoomOut}
                  className="p-1 rounded-lg hover:bg-slate-700 text-slate-200 hover:text-white active:scale-90 cursor-pointer"
                  title="Zoom Out (-)"
                >
                  <ZoomOut className="w-3.5 h-3.5 text-cyan-400" />
                </button>
                <button
                  type="button"
                  onClick={zoomReset}
                  className="px-1.5 py-0.5 text-[10px] font-mono font-bold text-cyan-300 hover:text-white cursor-pointer min-w-[36px] text-center"
                  title="Reset Zoom to 100%"
                >
                  {zoomLevel}%
                </button>
                <button
                  type="button"
                  onClick={zoomIn}
                  className="p-1 rounded-lg hover:bg-slate-700 text-slate-200 hover:text-white active:scale-90 cursor-pointer"
                  title="Zoom In (+)"
                >
                  <ZoomIn className="w-3.5 h-3.5 text-cyan-400" />
                </button>
              </div>

              {/* Fullscreen Button */}
              <button
                type="button"
                onClick={enterFullscreen}
                className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-2.5 sm:px-3 py-1.5 text-xs font-black shadow-md shadow-blue-500/25 active:scale-95 cursor-pointer"
                title="Enter Full Screen Mode"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Full Screen</span>
              </button>

              {/* Download Button */}
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 sm:px-2.5 py-1.5 text-xs font-bold active:scale-95 border border-white/10 cursor-pointer"
                title="Download Document"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" />
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={handleClose}
                className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-800/85 hover:bg-slate-700/90 active:bg-slate-600/90 text-slate-300 hover:text-white active:scale-90 border border-slate-600/50 hover:border-slate-400/80 backdrop-blur-md shadow-md cursor-pointer group transition-all"
                title="Close"
              >
                <X className="w-4 h-4 stroke-[2.3] group-hover:rotate-90 transition-transform duration-200" />
              </button>
            </div>
          </div>
        )}

        {/* PDF Frame with Zoom Support */}
        <div
          className={`relative w-full bg-slate-900 overflow-auto flex items-center justify-center ${
            isFullscreen ? 'h-full flex-1' : 'h-[65vh] sm:h-[72vh]'
          }`}
        >
          <div
            className="w-full h-full"
            style={{
              transform: `scale(${zoomLevel / 100})`,
              transformOrigin: 'top center'
            }}
          >
            <iframe
              src={media.viewerUrl || media.streamUrl}
              className="w-full h-full border-0"
              title={material.title}
              allow="autoplay"
            />
          </div>
        </div>

        {/* PDF Bottom Footer (When not fullscreen) */}
        {!isFullscreen && (
          <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-t border-white/10 text-[11px] font-mono text-slate-400 shrink-0">
            <span className="flex items-center gap-1.5 text-cyan-400 font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Study Alpha Pro PDF Reader</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
