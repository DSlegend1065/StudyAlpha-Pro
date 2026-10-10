import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Maximize,
  Minimize,
  PlayCircle,
  FileText,
  Download,
  Share2,
  Tv,
  RotateCw,
  ExternalLink,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { StudyMaterial } from '../types';
import { useToast } from '../context/ToastContext';
import { parseVideoSource, ParsedVideoSource } from '../utils/driveUtils';
import { downloadStudyMaterial } from '../utils/downloadUtils';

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
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [inWindowFullscreen, setInWindowFullscreen] = useState(Boolean(initialFullscreen));
  const [streamError, setStreamError] = useState(false);
  const [streamMode, setStreamMode] = useState<'embed' | 'direct'>('embed');
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const { showToast } = useToast();

  const handleZoomIn = () => setZoomLevel((prev) => Math.min(prev + 25, 250));
  const handleZoomOut = () => setZoomLevel((prev) => Math.max(prev - 25, 50));
  const handleResetZoom = () => setZoomLevel(100);

  const handleDownload = async () => {
    await downloadStudyMaterial(material, undefined, (msg) => {
      setDownloadNotice(msg);
      showToast(msg, 'download');
      setTimeout(() => setDownloadNotice(null), 3500);
    });
  };

  // Strictly video if in lecture folder, explicit video type, Marathon, or MMS subject
  const isVideoMaterial =
    material.subjectId === 'marathon' ||
    material.subjectId === 'mms' ||
    (material.subFolderId === 'lecture' && !/\b(acp)\b/i.test(material.title)) ||
    (material.type === 'video' &&
      !['notes', 'acp', 'dpp', 'module', 'test'].includes(material.subFolderId || '') &&
      !/\b(acp)\b/i.test(material.title));

  const extractUrl = (text?: string): string => {
    if (!text) return '';
    const trimmed = text.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
    return match ? match[0] : '';
  };

  const docOrVideoUrl =
    material.pdfUrl ||
    material.pdfNotesUrl ||
    material.dppUrl ||
    material.driveUrl ||
    extractUrl(material.content);
  const parsedSource: ParsedVideoSource = parseVideoSource(docOrVideoUrl);

  const isAnyFullscreen = isFullscreen || inWindowFullscreen;

  // Enter Full Screen Mode: forces screen to landscape
  const handleEnterFullscreen = async () => {
    try {
      if (containerRef.current && containerRef.current.requestFullscreen) {
        try {
          await containerRef.current.requestFullscreen();
        } catch {
          setInWindowFullscreen(true);
        }
      } else {
        setInWindowFullscreen(true);
      }

      const isAlreadyLandscape =
        (typeof window !== 'undefined' && window.screen?.orientation && window.screen.orientation.type.startsWith('landscape')) ||
        (typeof window !== 'undefined' && window.innerWidth > window.innerHeight);

      if (!isAlreadyLandscape) {
        if (typeof window !== 'undefined' && window.screen?.orientation && typeof (window.screen.orientation as any).lock === 'function') {
          try {
            await (window.screen.orientation as any).lock('landscape');
          } catch (e) {
            console.warn('Orientation lock to landscape:', e);
          }
        }
      }
    } catch {
      setInWindowFullscreen(true);
    }
  };

  // Exit Full Screen Mode: forces app to leave fullscreen and restore portrait
  const handleExitFullscreenToPortrait = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {}
    }
    setIsFullscreen(false);
    setInWindowFullscreen(false);

    if (typeof window !== 'undefined' && window.screen?.orientation) {
      if (typeof (window.screen.orientation as any).lock === 'function') {
        try {
          await (window.screen.orientation as any).lock('portrait');
        } catch {
          try {
            (window.screen.orientation as any).unlock();
          } catch {}
        }
      } else if (typeof (window.screen.orientation as any).unlock === 'function') {
        try {
          (window.screen.orientation as any).unlock();
        } catch {}
      }
    }
  };

  const toggleFullscreen = () => {
    if (isAnyFullscreen) {
      handleExitFullscreenToPortrait();
    } else {
      handleEnterFullscreen();
    }
  };

  const handleCloseModal = () => {
    if (typeof window !== 'undefined' && window.screen?.orientation && typeof (window.screen.orientation as any).unlock === 'function') {
      try {
        (window.screen.orientation as any).unlock();
      } catch {}
    }
    if (document.fullscreenElement) {
      try {
        document.exitFullscreen?.();
      } catch {}
    }
    setInWindowFullscreen(false);
    onClose();
  };

  // Fullscreen state listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isCurrentlyFull = Boolean(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullscreen(isCurrentlyFull);
      if (!isCurrentlyFull && inWindowFullscreen && !initialFullscreen) {
        setInWindowFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isAnyFullscreen) {
          handleExitFullscreenToPortrait();
        } else {
          handleCloseModal();
        }
      } else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, inWindowFullscreen, initialFullscreen, isAnyFullscreen]);

  const handleCopyLink = () => {
    const url = parsedSource.openInNativeUrl || material.pdfUrl || material.driveUrl || window.location.href;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // ==============================================================
  // 1. PDF NOTES / DOCUMENTS VIEWER MODE (Clean Small Box Preview)
  // ==============================================================
  if (!isVideoMaterial) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 animate-fadeIn select-none font-sans">
        
        {/* Small Box Preview Card Container */}
        <div
          ref={containerRef}
          className={`relative flex flex-col w-full bg-slate-950 text-white shadow-2xl overflow-hidden transition-all duration-300 ${
            isAnyFullscreen
              ? 'fixed inset-0 h-full w-full max-w-none rounded-none border-0 p-0 z-40'
              : 'max-w-3xl rounded-2xl sm:rounded-3xl border border-white/15'
          }`}
        >
          {/* Floating Frosted Glass ❌ Button (ONLY element shown in Full Screen Mode at Top Right) */}
          {isAnyFullscreen && (
            <div className="absolute top-4 right-4 z-[999999] pointer-events-auto animate-fadeIn">
              <button
                type="button"
                onClick={handleExitFullscreenToPortrait}
                className="flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-black/75 hover:bg-rose-600 backdrop-blur-xl border-2 border-white/40 hover:border-rose-400 text-white shadow-[0_0_30px_rgba(0,0,0,0.9)] transition-all duration-200 active:scale-90 cursor-pointer group"
                title="Exit Full Screen Mode"
                aria-label="Exit Full Screen Mode"
              >
                <span className="text-xl sm:text-2xl font-black leading-none group-hover:scale-110 transition-transform select-none">
                  ❌
                </span>
              </button>
            </div>
          )}

          {/* Floating Zoom Controls in Full Screen Mode (Top-Left Overlay) */}
          {isAnyFullscreen && (
            <div className="absolute top-4 left-4 z-[999999] pointer-events-auto animate-fadeIn flex items-center gap-1 bg-black/80 backdrop-blur-xl border border-white/30 p-1.5 rounded-2xl shadow-2xl">
              <button
                type="button"
                onClick={handleZoomOut}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white transition active:scale-90 cursor-pointer"
                title="Zoom Out (-)"
              >
                <ZoomOut className="w-4 h-4 text-cyan-400" />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                className="px-2.5 py-1 text-xs font-mono font-black text-cyan-300 hover:text-white transition cursor-pointer min-w-[46px] text-center"
                title="Reset Zoom to 100%"
              >
                {zoomLevel}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white transition active:scale-90 cursor-pointer"
                title="Zoom In (+)"
              >
                <ZoomIn className="w-4 h-4 text-cyan-400" />
              </button>
            </div>
          )}

          {/* Top Bar (ONLY in normal small box preview mode; hidden in full screen) */}
          {!isAnyFullscreen && (
            <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-slate-900 border-b border-white/10 shrink-0">
              {/* Document Title */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <h3 className="text-xs sm:text-sm font-bold text-white truncate max-w-[150px] sm:max-w-xs">
                  {material.title}
                </h3>
              </div>

              {/* Necessary Action Buttons: Zoom, Full Screen, Download, Close */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Zoom In / Zoom Out Controls Bar */}
                <div className="flex items-center gap-0.5 bg-slate-800/90 border border-white/10 p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    className="p-1 rounded-lg hover:bg-slate-700 text-slate-200 hover:text-white transition active:scale-90 cursor-pointer"
                    title="Zoom Out (-)"
                  >
                    <ZoomOut className="w-3.5 h-3.5 text-cyan-400" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetZoom}
                    className="px-1.5 py-0.5 text-[10px] font-mono font-bold text-cyan-300 hover:text-white transition cursor-pointer min-w-[36px] text-center"
                    title="Reset Zoom to 100%"
                  >
                    {zoomLevel}%
                  </button>
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    className="p-1 rounded-lg hover:bg-slate-700 text-slate-200 hover:text-white transition active:scale-90 cursor-pointer"
                    title="Zoom In (+)"
                  >
                    <ZoomIn className="w-3.5 h-3.5 text-cyan-400" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleEnterFullscreen}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-2.5 sm:px-3 py-1.5 text-xs font-black transition active:scale-95 shadow-md shadow-blue-500/25 cursor-pointer"
                  title="Enter Full Screen Mode"
                >
                  <Maximize className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">Full Screen</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 sm:px-3 py-1.5 text-xs font-bold border border-white/10 transition active:scale-95 cursor-pointer"
                  title="Download PDF"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Download</span>
                </button>

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-800/80 hover:bg-rose-600 text-slate-300 hover:text-white border border-white/10 transition active:scale-90 cursor-pointer"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PDF First Page Preview Box with Real-Life Working Zoom */}
          <div
            className={`relative w-full bg-slate-900 overflow-auto flex items-start justify-center ${
              isAnyFullscreen
                ? 'h-full flex-1'
                : 'h-[440px] sm:h-[500px] max-h-[65vh]'
            }`}
          >
            {!iframeLoaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 z-10 space-y-2">
                <div className="h-8 w-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                <span className="text-xs text-slate-400 font-bold">Loading PDF Preview...</span>
              </div>
            )}

            {parsedSource.streamUrl ? (
              <div
                className="w-full h-full transition-transform duration-200 ease-out origin-top"
                style={{
                  width: zoomLevel > 100 ? `${zoomLevel}%` : '100%',
                  height: zoomLevel > 100 ? `${zoomLevel}%` : '100%',
                  transform: zoomLevel !== 100 ? `scale(${zoomLevel / 100})` : 'none',
                  transformOrigin: 'top center'
                }}
              >
                <iframe
                  src={
                    parsedSource.streamUrl.includes('#')
                      ? parsedSource.streamUrl
                      : `${parsedSource.streamUrl}#zoom=${zoomLevel}`
                  }
                  title={material.title}
                  onLoad={() => setIframeLoaded(true)}
                  className="w-full h-full border-0 bg-slate-900"
                  allow="autoplay; fullscreen"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
                <FileText className="w-10 h-10 text-slate-500" />
                <p className="text-xs text-slate-300 font-bold">No PDF preview available for this document.</p>
                <button
                  onClick={handleDownload}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  Download PDF
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Floating Download Notice */}
        {downloadNotice && (
          <div className="fixed top-12 left-1/2 -translate-x-1/2 z-[99999] bg-blue-600 text-white px-4 py-2 rounded-2xl shadow-2xl text-xs font-black animate-fadeIn flex items-center gap-2 border border-blue-400">
            <Download className="w-4 h-4 animate-bounce" />
            <span>{downloadNotice}</span>
          </div>
        )}
      </div>
    );
  }

  // ==============================================================
  // 2. VIDEO LECTURE PLAYER MODE (isVideoMaterial = true)
  // ==============================================================
  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-2xl animate-fadeIn select-none font-sans ${
      isAnyFullscreen ? 'p-0' : 'p-2 sm:p-4 md:p-6'
    }`}>
      {!isAnyFullscreen && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[45rem] h-[30rem] rounded-full bg-cyan-500/10 blur-[140px]" />
        </div>
      )}

      <div
        ref={containerRef}
        className={`relative flex flex-col justify-between w-full bg-slate-950 text-white shadow-2xl overflow-hidden transition-all duration-300 ${
          isAnyFullscreen
            ? 'h-full w-full max-w-none rounded-none border-0 p-0 justify-start'
            : 'max-w-5xl max-h-[92vh] rounded-3xl border border-white/20'
        }`}
      >
        {/* Top Video Header */}
        {!isAnyFullscreen && (
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-slate-900 border-b border-white/10 shrink-0 z-20">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 shrink-0">
                <PlayCircle className="w-5 h-5 fill-current" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-sky-500/20 text-sky-300 text-[10px] font-black px-2 py-0.5 uppercase tracking-wide border border-sky-500/30">
                    {parsedSource.type === 'youtube' ? 'YouTube Stream' : 'HD Video Lecture'}
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {selectedQuality ? `${selectedQuality}` : '1080p Ultra HD'}
                  </span>
                </div>
                <h2 className="text-xs sm:text-sm md:text-base font-black text-white truncate mt-0.5">
                  {material.title}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleEnterFullscreen}
                className="flex items-center gap-1.5 rounded-xl text-white px-3 py-2 text-xs font-black transition active:scale-95 border cursor-pointer bg-slate-800/90 hover:bg-sky-600 border-white/10 shadow hover:shadow-sky-500/20"
                title="Enter Full Screen Mode"
              >
                <Maximize className="w-4 h-4 text-sky-400" />
                <span>Full Screen</span>
              </button>

              <button
                type="button"
                onClick={handleCloseModal}
                className="group flex items-center justify-center h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 transition active:scale-90 shadow-md cursor-pointer"
                title="Close"
              >
                <X className="w-5 h-5 transition-transform group-hover:rotate-90 duration-200" />
              </button>
            </div>
          </div>
        )}

        {/* Floating Frosted Glass ❌ Button in Full Screen Video (Top Right) */}
        {isAnyFullscreen && (
          <div className="absolute top-4 right-4 z-[999999] pointer-events-auto animate-fadeIn">
            <button
              type="button"
              onClick={handleExitFullscreenToPortrait}
              className="flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-black/75 hover:bg-rose-600 backdrop-blur-xl border-2 border-white/40 hover:border-rose-400 text-white shadow-[0_0_30px_rgba(0,0,0,0.9)] transition-all duration-200 active:scale-90 cursor-pointer group"
              title="Exit Full Screen Mode"
              aria-label="Exit Full Screen Mode"
            >
              <span className="text-xl sm:text-2xl font-black leading-none group-hover:scale-110 transition-transform select-none">
                ❌
              </span>
            </button>
          </div>
        )}

        {/* Video Player Frame */}
        <div
          className={`relative flex items-center justify-center w-full bg-black ${
            isAnyFullscreen
              ? 'fixed inset-0 w-full h-full z-10 overflow-hidden'
              : 'aspect-video min-h-[300px] sm:min-h-[440px]'
          }`}
        >
          {parsedSource.type === 'direct_video' || (streamMode === 'direct' && parsedSource.directStreamUrl) ? (
            <video
              ref={videoRef}
              src={
                streamMode === 'direct' && parsedSource.directStreamUrl
                  ? parsedSource.directStreamUrl
                  : parsedSource.streamUrl
              }
              controls
              autoPlay
              playsInline
              className="w-full h-full max-h-[85vh] object-contain mx-auto"
              onError={() => {
                setStreamError(true);
                setStreamMode('embed');
              }}
            />
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
              <iframe
                src={parsedSource.streamUrl}
                className="w-full h-full border-0 object-contain absolute inset-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                title={material.title}
                onError={() => setStreamError(true)}
              />

              {!isAnyFullscreen && parsedSource.type === 'youtube' && parsedSource.openInNativeUrl && (
                <div className="absolute bottom-3 right-3 z-30 flex items-center gap-2">
                  <a
                    href={parsedSource.openInNativeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 bg-black/80 hover:bg-black text-white px-3 py-2 rounded-xl text-xs font-black backdrop-blur-md border border-white/20 shadow-xl transition active:scale-95 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Watch on YouTube</span>
                  </a>
                </div>
              )}

              {streamError && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 bg-slate-950/95 text-center space-y-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-400">
                    <RotateCw className="w-8 h-8" />
                  </div>
                  <div className="space-y-1 max-w-md">
                    <h3 className="text-base font-black text-white">Stream Playback Mode</h3>
                    <p className="text-xs text-slate-300 font-bold">
                      Switching to direct high-performance player mode.
                    </p>
                  </div>

                  {parsedSource.directStreamUrl && (
                    <button
                      onClick={() => {
                        setStreamError(false);
                        setStreamMode('direct');
                      }}
                      className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2.5 text-xs font-black text-white shadow-lg transition active:scale-95 cursor-pointer"
                    >
                      <RotateCw className="w-4 h-4" />
                      <span>Switch to Direct Player</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Video Footer */}
        {!isAnyFullscreen && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 bg-slate-950/95 border-t border-white/10 text-xs font-black text-slate-400 shrink-0">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-[11px] font-mono text-sky-400">
                <Tv className="w-4 h-4 text-sky-400" />
                Study Alpha Pro
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleFullscreen}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-sky-400 border border-white/10 px-3 py-1.5 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span>Full Screen</span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10 px-3 py-1.5 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{copiedLink ? 'Link Copied!' : 'Share'}</span>
              </button>
            </div>
          </div>
        )}

        {downloadNotice && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-blue-600 text-white px-4 py-2 rounded-2xl shadow-2xl text-xs font-black animate-fadeIn flex items-center gap-2 border border-blue-400">
            <Download className="w-4 h-4 animate-bounce" />
            <span>{downloadNotice}</span>
          </div>
        )}
      </div>
    </div>
  );
};


