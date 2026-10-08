import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Maximize,
  Minimize,
  PlayCircle,
  Sparkles,
  FileText,
  Clock,
  Download,
  Share2,
  Tv,
  RotateCw,
  Copy,
  Check,
  BookOpen
} from 'lucide-react';
import { StudyMaterial } from '../types';
import { parseVideoSource, ParsedVideoSource } from '../utils/driveUtils';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [streamMode, setStreamMode] = useState<'embed' | 'direct'>('embed');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const isVideoMaterial =
    material.subFolderId === 'lecture' ||
    material.type === 'video' ||
    Boolean(material.driveUrl && !material.pdfUrl && material.type !== 'notes');

  const parsedSource: ParsedVideoSource = parseVideoSource(material.driveUrl || material.content);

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
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen?.();
        } else {
          onClose();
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
  }, [onClose]);

  const toggleFullscreen = async () => {
    try {
      if (!isFullscreen) {
        if (containerRef.current) {
          if (containerRef.current.requestFullscreen) {
            await containerRef.current.requestFullscreen();
          } else if ((containerRef.current as any).webkitRequestFullscreen) {
            await (containerRef.current as any).webkitRequestFullscreen();
          } else if ((containerRef.current as any).msRequestFullscreen) {
            await (containerRef.current as any).msRequestFullscreen();
          }
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        }
      }
    } catch (err) {
      console.warn('Fullscreen toggle note:', err);
    }
  };

  const handleCopyLink = () => {
    const url = parsedSource.openInNativeUrl || material.driveUrl || window.location.href;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyTextContent = () => {
    if (material.content) {
      navigator.clipboard.writeText(material.content);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    }
  };

  // Accurate category badge for header
  const getHeaderBadge = () => {
    if (isVideoMaterial) {
      return parsedSource.type === 'youtube' ? 'YouTube Stream' : 'HD Video Lecture';
    }
    return 'PDF';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-2 sm:p-4 md:p-6 backdrop-blur-2xl animate-fadeIn select-none font-sans">
      {/* Background Ambient Glow Behind Player */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[45rem] h-[30rem] rounded-full bg-cyan-500/10 blur-[140px]" />
      </div>

      {/* Main Player Window Container */}
      <div
        ref={containerRef}
        className={`relative flex flex-col justify-between w-full rounded-3xl bg-slate-950 border border-white/20 text-white shadow-2xl overflow-hidden transition-all duration-300 ${
          isFullscreen
            ? 'h-full w-full max-w-none rounded-none border-0 p-0 justify-center items-center'
            : 'max-w-5xl max-h-[92vh]'
        }`}
      >
        {/* ============================================================== */}
        {/* TOP BAR: LECTURE TITLE, FULLSCREEN & CROSS CLOSE BUTTON AREA   */}
        {/* ============================================================== */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-white/10 shrink-0 z-20">
          {/* Lecture Title & Subject Info */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 shrink-0">
              {isVideoMaterial ? (
                <PlayCircle className="w-5 h-5 fill-current" />
              ) : (
                <FileText className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="rounded bg-sky-500/20 text-sky-300 text-[10px] font-black px-2 py-0.5 uppercase tracking-wide border border-sky-500/30">
                  {getHeaderBadge()}
                </span>
                {isVideoMaterial && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    1080p Ultra HD
                  </span>
                )}
              </div>
              <h2 className="text-xs sm:text-sm md:text-base font-black text-white truncate mt-0.5">
                {material.title}
              </h2>
            </div>
          </div>

          {/* TOP RIGHT CONTROLS: FULLSCREEN & CROSS CLOSE BUTTON */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Full Screen Button */}
            {isVideoMaterial && (
              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit Fullscreen (F / Esc)' : 'Force Full Screen View (F)'}
                className="flex items-center gap-1.5 rounded-xl bg-slate-800/90 hover:bg-sky-600 text-white px-3 py-2 text-xs font-black transition active:scale-95 border border-white/10 shadow hover:shadow-sky-500/20 cursor-pointer"
              >
                {isFullscreen ? (
                  <>
                    <Minimize className="w-4 h-4 text-sky-300" />
                    <span className="hidden sm:inline">Exit Fullscreen</span>
                  </>
                ) : (
                  <>
                    <Maximize className="w-4 h-4 text-sky-400" />
                    <span className="hidden sm:inline">Full Screen</span>
                  </>
                )}
              </button>
            )}

            {/* Prominent Cross / Close Area */}
            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  document.exitFullscreen?.();
                }
                onClose();
              }}
              title="Close (Esc)"
              className="group flex items-center justify-center h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 hover:border-rose-400 transition active:scale-90 shadow-md cursor-pointer"
            >
              <X className="w-5 h-5 transition-transform group-hover:rotate-90 duration-200" />
            </button>
          </div>
        </div>

        {/* ============================================================== */}
        {/* MIDDLE CONTENT AREA: VIDEO STREAM OR RICH PDF DOCUMENT READER  */}
        {/* ============================================================== */}
        <div
          className={`relative flex items-center justify-center w-full bg-black ${
            isFullscreen
              ? 'flex-1 h-full'
              : 'aspect-video min-h-[300px] sm:min-h-[440px]'
          }`}
        >
          {isVideoMaterial && (parsedSource.type === 'direct_video' || (streamMode === 'direct' && parsedSource.directStreamUrl)) ? (
            /* Direct HTML5 Video Player */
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
          ) : isVideoMaterial && parsedSource.streamUrl ? (
            /* Embedded Stream (YouTube / Clean Player) */
            <div className="relative w-full h-full flex items-center justify-center">
              <iframe
                src={parsedSource.streamUrl}
                className="w-full h-full border-0 object-contain"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                title={material.title}
                onError={() => setStreamError(true)}
              />

              {streamError && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 bg-slate-950/95 text-center space-y-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-400">
                    <RotateCw className="w-8 h-8" />
                  </div>
                  <div className="space-y-1 max-w-md">
                    <h3 className="text-base font-black text-white">Stream Playback Mode</h3>
                    <p className="text-xs text-slate-300 font-bold">
                      Switching to direct high-performance player mode for ultra-smooth playback.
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
          ) : (
            /* PDF Notes & Document Reader View */
            <div className="h-full w-full flex flex-col p-6 sm:p-8 bg-slate-950 overflow-y-auto max-h-[75vh]">
              <div className="max-w-3xl mx-auto w-full space-y-6">
                
                {/* Header Banner */}
                <div className="p-5 rounded-2xl bg-slate-900 border border-white/10 flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-400 uppercase tracking-wider">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                      <span>{getHeaderBadge()}</span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white">
                      {material.title}
                    </h3>
                    <p className="text-xs text-slate-400 font-mono font-bold">
                      {material.chapter} &bull; Class 10th Aarambh 2.0 Batch
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={handleCopyTextContent}
                      className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-2 text-xs font-black transition active:scale-95 border border-white/10 cursor-pointer"
                    >
                      {copiedText ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Document Body */}
                <div className="p-6 rounded-2xl bg-slate-900/60 border border-white/10 space-y-4 text-slate-200">
                  <div className="flex items-center gap-2 text-xs font-black text-sky-400 uppercase tracking-wider border-b border-white/10 pb-3">
                    <BookOpen className="w-4 h-4 text-sky-400" />
                    <span>Document Content &amp; Revision Notes</span>
                  </div>

                  <div className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-300 font-medium">
                    {material.content || 'Study notes text content loaded directly for student reading.'}
                  </div>
                </div>

              </div>
            </div>
          )}
        </div>

        {/* ============================================================== */}
        {/* FOOTER BAR: CONTROLS, SHARE & STATUS                            */}
        {/* ============================================================== */}
        {!isFullscreen && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-slate-950/95 border-t border-white/10 text-xs font-black text-slate-400 shrink-0">
            {/* Left Status */}
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-[11px] font-mono text-sky-400">
                <Tv className="w-4 h-4 text-sky-400" />
                Study Alpha Pro
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-[11px] text-slate-400 font-bold">
                {material.chapter}
              </span>
            </div>

            {/* Right Action Tools */}
            <div className="flex items-center gap-2">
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

      </div>
    </div>
  );
};
