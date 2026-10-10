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
  BookOpen,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Eye,
  EyeOff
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
  const [copiedText, setCopiedText] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(100);
  const [distractionFree, setDistractionFree] = useState<boolean>(false);
  const [iframeLoaded, setIframeLoaded] = useState<boolean>(false);
  const { showToast } = useToast();

  const handleDownload = async () => {
    await downloadStudyMaterial(material, undefined, (msg) => {
      setDownloadNotice(msg);
      showToast(msg, 'download');
      setTimeout(() => setDownloadNotice(null), 3500);
    });
  };

  // Strictly video if in lecture folder, explicit video type, Marathon, or MMS subject (NEVER for notes, acp, dpp, module, test)
  const isVideoMaterial =
    material.subjectId === 'marathon' ||
    material.subjectId === 'mms' ||
    (material.subFolderId === 'lecture' && !/\b(acp)\b/i.test(material.title)) ||
    (material.type === 'video' &&
      !['notes', 'acp', 'dpp', 'module', 'test'].includes(material.subFolderId || '') &&
      !/\b(acp)\b/i.test(material.title));

  // Extract URL from all possible fields: pdfUrl, pdfNotesUrl, dppUrl, driveUrl, or embedded in content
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

  const hasPdfPreview = Boolean(parsedSource.streamUrl);
  const hasTextContent = Boolean(material.content && material.content.trim().length > 0);

  const [activeDocTab, setActiveDocTab] = useState<'pdf' | 'notes'>(
    hasPdfPreview ? 'pdf' : 'notes'
  );

  useEffect(() => {
    setActiveDocTab(hasPdfPreview ? 'pdf' : 'notes');
  }, [material.id, hasPdfPreview]);

  const cleanChapter = material.chapter && material.chapter.trim().toLowerCase() !== 'general' ? material.chapter.trim() : '';

  // Cleanup orientation lock when modal is closed/unmounted
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.screen?.orientation && typeof (window.screen.orientation as any).unlock === 'function') {
        try {
          (window.screen.orientation as any).unlock();
        } catch {}
      }
    };
  }, []);

  const isAnyFullscreen = isFullscreen || inWindowFullscreen;

  // Enter Full Screen Mode: forces screen from portrait to landscape (even if device rotation lock is on)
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

      // Check current orientation: if not already landscape, force rotate to landscape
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

  // Exit Full Screen Mode: forces app to leave fullscreen and forces screen from landscape back to portrait
  const handleExitFullscreenToPortrait = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {}
    }
    setIsFullscreen(false);
    setInWindowFullscreen(false);
    setDistractionFree(false);

    // Force orientation back from landscape to portrait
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
        // Exited fullscreen via browser gesture -> restore portrait orientation
        if (typeof window !== 'undefined' && window.screen?.orientation) {
          if (typeof (window.screen.orientation as any).lock === 'function') {
            (window.screen.orientation as any).lock('portrait').catch(() => {
              try {
                (window.screen.orientation as any).unlock();
              } catch {}
            });
          } else if (typeof (window.screen.orientation as any).unlock === 'function') {
            try {
              (window.screen.orientation as any).unlock();
            } catch {}
          }
        }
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
  }, [onClose, inWindowFullscreen, initialFullscreen, distractionFree, isAnyFullscreen]);

  const handleCopyLink = () => {
    const url = parsedSource.openInNativeUrl || material.pdfUrl || material.driveUrl || window.location.href;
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
    if (material.subFolderId === 'dpp') return 'DPP PRACTICE SHEET';
    if (material.subFolderId === 'acp') return 'ACP CONCEPT PAPER';
    if (material.subFolderId === 'module') return 'MODULE GUIDE';
    if (material.subFolderId === 'test') return 'TEST PAPER';
    return 'PDF NOTES VIEWER';
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-2xl animate-fadeIn select-none font-sans ${
      isAnyFullscreen ? 'p-0' : 'p-2 sm:p-4 md:p-6'
    }`}>
      {/* Background Ambient Glow Behind Player */}
      {!isAnyFullscreen && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[45rem] h-[30rem] rounded-full bg-cyan-500/10 blur-[140px]" />
        </div>
      )}

      {/* Main Player Window Container */}
      <div
        ref={containerRef}
        className={`relative flex flex-col justify-between w-full bg-slate-950 text-white shadow-2xl overflow-hidden transition-all duration-300 ${
          isAnyFullscreen
            ? 'h-full w-full max-w-none rounded-none border-0 p-0 justify-start'
            : 'max-w-5xl max-h-[92vh] rounded-3xl border border-white/20'
        }`}
      >
        {/* ============================================================== */}
        {/* TOP BAR: LECTURE/PDF TITLE, FULLSCREEN & CLOSE CONTROLS         */}
        {/* ============================================================== */}
        {/* ============================================================== */}
        {/* TOP BAR: LECTURE/PDF TITLE, FULLSCREEN & CLOSE CONTROLS         */}
        {/* (Only visible in normal mode; completely hidden in fullscreen)  */}
        {/* ============================================================== */}
        {!isAnyFullscreen && !distractionFree && (
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-white/10 shrink-0 z-20">
            {/* Title & Subject Info */}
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
                      {selectedQuality ? `${selectedQuality}` : '1080p Ultra HD'}
                    </span>
                  )}
                </div>
                <h2 className="text-xs sm:text-sm md:text-base font-black text-white truncate mt-0.5">
                  {material.title}
                </h2>
              </div>
            </div>

            {/* TOP RIGHT CONTROLS: DOWNLOAD, FULLSCREEN TOGGLE & CLOSE */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Direct Download Button (Strictly for Notes, ACP, DPP, Module, Test - NEVER for lectures) */}
              {!isVideoMaterial && (
                <button
                  type="button"
                  onClick={handleDownload}
                  title="Download material directly to device"
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-2 text-xs font-black transition active:scale-95 shadow-md shadow-blue-500/25 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span className="hidden sm:inline">Download</span>
                </button>
              )}

              {/* Full Screen Toggle Button (Both for Video Lectures & PDF Documents) */}
              <button
                type="button"
                onClick={handleEnterFullscreen}
                title="Enter Full Screen Mode (Rotates Screen to Landscape)"
                className="flex items-center gap-1.5 rounded-xl text-white px-3 py-2 text-xs font-black transition active:scale-95 border cursor-pointer bg-slate-800/90 hover:bg-sky-600 border-white/10 shadow hover:shadow-sky-500/20"
              >
                <Maximize className="w-4 h-4 text-sky-400" />
                <span>Full Screen</span>
              </button>

              {/* Prominent Cross / Close Area */}
              <button
                type="button"
                onClick={handleCloseModal}
                title="Close Viewer (Esc)"
                className="group flex items-center justify-center h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 hover:border-rose-400 transition active:scale-90 shadow-md cursor-pointer"
              >
                <X className="w-5 h-5 transition-transform group-hover:rotate-90 duration-200" />
              </button>
            </div>
          </div>
        )}

        {/* Little Red Cross ❌ inside a glass frosted box at the top of the screen in full screen */}
        {isAnyFullscreen && (
          <div className="fixed top-3.5 right-3.5 sm:top-5 sm:right-5 z-[99999] pointer-events-auto animate-fadeIn">
            <button
              type="button"
              onClick={handleExitFullscreenToPortrait}
              className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-black/45 hover:bg-black/70 backdrop-blur-xl border border-white/25 hover:border-rose-500/70 shadow-2xl transition-all duration-200 active:scale-90 cursor-pointer group"
              title="Leave Full Screen & Rotate to Portrait"
              aria-label="Leave Full Screen and Rotate to Portrait"
            >
              <span className="text-rose-500 group-hover:scale-110 transition-transform text-lg sm:text-xl font-black select-none leading-none">
                ❌
              </span>
            </button>
          </div>
        )}

        {/* ============================================================== */}
        {/* MIDDLE CONTENT AREA: VIDEO STREAM OR FULL-SCREEN PDF READER     */}
        {/* ============================================================== */}
        <div
          className={`relative flex items-center justify-center w-full bg-black ${
            isAnyFullscreen
              ? 'fixed inset-0 w-full h-full z-10 overflow-hidden'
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
            /* Native Google Drive / Stream Video Player in Full Purity */
            <div className="relative w-full h-full flex items-center justify-center">
              <iframe
                src={parsedSource.streamUrl}
                className="w-full h-full border-0 object-contain absolute inset-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                title={material.title}
                onError={() => setStreamError(true)}
              />

              {/* Clean Stream Player Overlay (Only in normal view for external YouTube videos) */}
              {/* Clean Stream Player Overlay (Only in normal view for external YouTube videos) */}
              {!isAnyFullscreen && parsedSource.type === 'youtube' && parsedSource.openInNativeUrl && (
                <div className="absolute bottom-3 right-3 z-30 flex items-center gap-2">
                  <a
                    href={parsedSource.openInNativeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 bg-black/80 hover:bg-black text-white px-3 py-2 rounded-xl text-xs font-black backdrop-blur-md border border-white/20 shadow-xl transition active:scale-95 cursor-pointer"
                    title="Open in YouTube"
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
          ) : isAnyFullscreen ? (
            /* ============================================================== */
            /* FULL-SCREEN PDF & NOTES READER MODE (Distraction-Free)         */
            /* ============================================================== */
            <div className="relative w-full h-full flex-1 flex flex-col bg-slate-950 overflow-hidden select-text">
              {/* Floating Pill when Distraction Free / Focus Mode is active */}
              {distractionFree && (
                <div className="absolute top-4 right-4 z-50 flex items-center gap-2 bg-slate-900/90 backdrop-blur-md border border-white/20 p-1.5 rounded-2xl shadow-2xl animate-fadeIn">
                  <button
                    type="button"
                    onClick={() => setDistractionFree(false)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition cursor-pointer shadow-xs"
                    title="Exit Focus Mode (Show Toolbars)"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Exit Focus</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
                    title="Exit Full Screen Mode (Esc or F)"
                  >
                    <Minimize className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition cursor-pointer"
                    title="Close Reader"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* In-Viewer Fullscreen Toolbar (Hidden in Distraction-Free mode) */}
              {!distractionFree && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-900/95 border-b border-white/10 text-xs font-bold shrink-0 z-20 backdrop-blur-md">
                  {/* Left: Material Title & Chapter */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-white font-black truncate max-w-xs sm:max-w-md text-xs sm:text-sm">
                        {material.title}
                      </h2>
                      <p className="text-[10px] text-slate-400 truncate">
                        {cleanChapter || 'Class 10th'} &bull; Aarambh 2.0
                      </p>
                    </div>
                  </div>

                  {/* Middle / Right: Tab Switcher & Fullscreen Controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* View Switcher: PDF Document vs Live Notes */}
                    {hasPdfPreview && hasTextContent && (
                      <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-white/10 mr-1">
                        <button
                          type="button"
                          onClick={() => setActiveDocTab('pdf')}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                            activeDocTab === 'pdf'
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <FileText className="w-3 h-3" />
                          <span>PDF View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveDocTab('notes')}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                            activeDocTab === 'notes'
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Notes View</span>
                        </button>
                      </div>
                    )}

                    {/* Zoom Controls */}
                    {activeDocTab === 'pdf' && hasPdfPreview && (
                      <div className="hidden sm:flex items-center bg-slate-950 p-0.5 rounded-xl border border-white/10">
                        <button
                          type="button"
                          onClick={() => setZoomScale((prev) => Math.max(prev - 15, 60))}
                          className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
                          title="Zoom Out (-)"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomScale(100)}
                          className="px-2 py-0.5 text-[11px] font-mono text-slate-400 hover:text-white"
                          title="Reset Zoom to 100%"
                        >
                          {zoomScale}%
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomScale((prev) => Math.min(prev + 15, 200))}
                          className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
                          title="Zoom In (+)"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Focus Mode / Distraction Free Toggle */}
                    <button
                      type="button"
                      onClick={() => setDistractionFree(true)}
                      className="hidden md:flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1.5 text-[11px] font-bold border border-white/10 transition cursor-pointer"
                      title="Distraction-Free Focus Mode (Hides Toolbars)"
                    >
                      <Eye className="w-3.5 h-3.5 text-sky-400" />
                      <span>Focus Mode</span>
                    </button>

                    {/* Direct Download */}
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1.5 text-[11px] font-bold border border-white/10 transition cursor-pointer"
                      title="Download document to device"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="hidden xs:inline">Download</span>
                    </button>

                    {/* Exit Fullscreen Button */}
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white px-3 py-1.5 text-xs font-black transition cursor-pointer shadow-xs active:scale-95"
                      title="Exit Full Screen Mode (Esc or F)"
                    >
                      <Minimize className="w-3.5 h-3.5" />
                      <span>Exit Full Screen</span>
                    </button>

                    {/* Close Button */}
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition cursor-pointer"
                      title="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Reader Body: Either PDF Iframe or Live Notes */}
              {activeDocTab === 'pdf' && hasPdfPreview ? (
                <div className="relative w-full h-full flex-1 overflow-auto bg-slate-950 flex items-center justify-center">
                  {!iframeLoaded && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950 z-10 space-y-3">
                      <div className="h-10 w-10 rounded-full border-3 border-sky-400 border-t-transparent animate-spin" />
                      <span className="text-xs text-slate-300 font-bold">Rendering PDF document in Full Screen...</span>
                    </div>
                  )}
                  <iframe
                    src={parsedSource.streamUrl}
                    title={material.title}
                    onLoad={() => setIframeLoaded(true)}
                    style={{
                      transform: zoomScale !== 100 ? `scale(${zoomScale / 100})` : undefined,
                      transformOrigin: 'top center'
                    }}
                    className="w-full h-full border-0 transition-transform duration-200"
                    allow="autoplay; fullscreen"
                  />
                </div>
              ) : hasTextContent ? (
                /* LIVE FORMATTED STUDY NOTES & FORMULAS (Real-time readability) */
                <div className="w-full h-full flex-1 overflow-y-auto p-6 sm:p-10 bg-slate-950 text-slate-100">
                  <div className="max-w-4xl mx-auto space-y-6">
                    <div className="border-b border-white/10 pb-4 flex items-center justify-between">
                      <div>
                        <span className="text-xs font-black text-sky-400 uppercase tracking-wider">
                          Class 10th &bull; {cleanChapter || 'Study Material'}
                        </span>
                        <h1 className="text-xl sm:text-2xl font-black text-white mt-1">
                          {material.title}
                        </h1>
                      </div>
                      <button
                        onClick={handleCopyTextContent}
                        className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 text-xs font-black border border-white/10 transition cursor-pointer"
                      >
                        {copiedText ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Notes</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="whitespace-pre-wrap font-sans text-sm sm:text-base leading-relaxed text-slate-200 font-medium bg-slate-900/50 p-6 sm:p-8 rounded-3xl border border-white/10">
                      {material.content}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <FileText className="w-12 h-12 text-slate-500" />
                  <h3 className="text-lg font-black text-white">No PDF Preview Available</h3>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Use the Download button above to download and read this document on your device.
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* ============================================================== */
            /* NORMAL MODAL VIEW: PDF & NOTES READER                           */
            /* ============================================================== */
            <div className="h-full w-full flex flex-col p-4 sm:p-6 bg-slate-950 overflow-y-auto max-h-[82vh]">
              <div className="max-w-4xl mx-auto w-full space-y-4">
                
                {/* Header Banner */}
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-400 uppercase tracking-wider">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                      <span>{getHeaderBadge()}</span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white">
                      {material.title}
                    </h3>
                    <p className="text-xs text-slate-400 font-mono font-bold">
                      {cleanChapter || 'Class 10th'} &bull; Aarambh 2.0
                    </p>
                  </div>

                  {/* PDF Action Buttons: Full Screen Read, Download & Open in New Tab */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {/* Primary Full Screen Button */}
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white px-3.5 py-2 text-xs font-black transition active:scale-95 shadow-md shadow-blue-500/25 cursor-pointer"
                      title="Read PDF in Full Screen"
                    >
                      <Maximize className="w-3.5 h-3.5" />
                      <span>Enter Full Screen</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 text-xs font-black transition active:scale-95 shadow-xs cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>

                    {parsedSource.openInNativeUrl && (
                      <a
                        href={parsedSource.openInNativeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-2 text-xs font-bold transition active:scale-95 border border-white/10 cursor-pointer"
                        title="Open in external browser tab"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span className="hidden xs:inline">New Tab</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Tab Switcher if both PDF and Text Notes exist */}
                {hasPdfPreview && hasTextContent && (
                  <div className="flex items-center bg-slate-900 p-1 rounded-2xl border border-white/10 w-fit">
                    <button
                      type="button"
                      onClick={() => setActiveDocTab('pdf')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                        activeDocTab === 'pdf'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF Document View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveDocTab('notes')}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                        activeDocTab === 'notes'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Live Notes &amp; Formulas</span>
                    </button>
                  </div>
                )}

                {/* Embedded PDF Viewer View */}
                {activeDocTab === 'pdf' && hasPdfPreview ? (
                  <div className="w-full h-[62vh] sm:h-[68vh] rounded-2xl overflow-hidden bg-slate-900 border border-white/10 shadow-lg relative">
                    {!iframeLoaded && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 z-10 space-y-2">
                        <div className="h-8 w-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                        <span className="text-xs text-slate-400 font-bold">Loading PDF Document...</span>
                      </div>
                    )}
                    <iframe
                      src={parsedSource.streamUrl}
                      title={material.title}
                      onLoad={() => setIframeLoaded(true)}
                      className="w-full h-full border-0"
                      allow="autoplay; fullscreen"
                    />
                  </div>
                ) : null}

                {/* Formatted Study Notes & Formulas View */}
                {(activeDocTab === 'notes' || !hasPdfPreview) && hasTextContent && (
                  <div className="p-6 rounded-2xl bg-slate-900/60 border border-white/10 space-y-4 text-slate-200">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2 text-xs font-black text-sky-400 uppercase tracking-wider">
                        <BookOpen className="w-4 h-4 text-sky-400" />
                        <span>Document Content &amp; Revision Notes</span>
                      </div>
                      <button
                        onClick={handleCopyTextContent}
                        className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-white px-2 py-1 rounded-lg bg-slate-800 border border-white/10 cursor-pointer"
                      >
                        {copiedText ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Notes</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed text-slate-200 font-medium">
                      {material.content}
                    </div>
                  </div>
                )}

              </div>
            </div>
          )}
        </div>

        {/* ============================================================== */}
        {/* FOOTER BAR: CONTROLS, SHARE & STATUS (Only in non-fullscreen)   */}
        {/* ============================================================== */}
        {!isAnyFullscreen && !distractionFree && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 bg-slate-950/95 border-t border-white/10 text-xs font-black text-slate-400 shrink-0">
            {/* Left Status */}
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-[11px] font-mono text-sky-400">
                <Tv className="w-4 h-4 text-sky-400" />
                Study Alpha Pro
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-[11px] text-slate-400 font-bold truncate max-w-[200px]">
                {cleanChapter || 'Class 10th'}
              </span>
            </div>

            {/* Right Action Tools */}
            <div className="flex items-center gap-2">
              {/* Fullscreen Quick Button */}
              <button
                type="button"
                onClick={toggleFullscreen}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-sky-400 border border-white/10 px-3 py-1.5 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span>Full Screen</span>
              </button>

              {/* Download option is strictly available for Notes, ACP, DPP, Module, Test - NEVER for lectures */}
              {!isVideoMaterial && (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 text-xs font-black transition active:scale-95 shadow-sm cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              )}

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

        {/* Floating Download Notification */}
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

