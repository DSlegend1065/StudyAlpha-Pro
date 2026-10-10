import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Maximize,
  Minimize,
  Download,
  Share2,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FileText,
  Video,
  ExternalLink
} from 'lucide-react';
import { StudyMaterial } from '../types';
import { getGDrivePreviewUrl, getGDriveDownloadUrl } from '../utils/driveUtils';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LecturePlayerModalProps {
  material: StudyMaterial;
  onClose: () => void;
}

export const LecturePlayerModal: React.FC<LecturePlayerModalProps> = ({
  material,
  onClose
}) => {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const previewUrl = getGDrivePreviewUrl(material.gdriveUrl);
  const downloadUrl = getGDriveDownloadUrl(material.gdriveUrl);

  const handleZoomIn = () => {
    triggerHaptic('light');
    playSound('click');
    setZoomLevel((prev) => Math.min(prev + 25, 250));
  };

  const handleZoomOut = () => {
    triggerHaptic('light');
    playSound('click');
    setZoomLevel((prev) => Math.max(prev - 25, 50));
  };

  const handleResetZoom = () => {
    triggerHaptic('light');
    setZoomLevel(100);
  };

  const toggleFullscreen = () => {
    triggerHaptic('medium');
    playSound('click');
    setIsFullscreen((prev) => !prev);
  };

  const handleCopyShare = () => {
    triggerHaptic('light');
    playSound('success');
    navigator.clipboard.writeText(material.gdriveUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, onClose]);

  return (
    <div className="fixed inset-0 z-[9900] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4 animate-in fade-in duration-200">
      
      {/* FULL SCREEN VIEW MODE */}
      {isFullscreen ? (
        <div
          ref={containerRef}
          className="fixed inset-0 z-[9990] bg-slate-950 flex flex-col w-screen h-screen overflow-hidden"
        >
          {/* Top-Right Location Frosted Glass Close ❌ Button */}
          <button
            onClick={() => {
              triggerHaptic('medium');
              playSound('click');
              setIsFullscreen(false);
            }}
            title="Exit Full Screen"
            className="fixed top-4 right-4 z-[9999] flex items-center justify-center w-11 h-11 rounded-full bg-black/60 backdrop-blur-md border border-white/25 text-white hover:bg-black/80 hover:scale-105 active:scale-95 transition-all shadow-2xl group cursor-pointer"
          >
            <X className="w-6 h-6 text-slate-100 group-hover:rotate-90 transition-transform duration-200" />
          </button>

          {/* Floating Zoom & Controls bar in full screen (bottom-right) */}
          <div className="fixed bottom-6 right-6 z-[9999] flex items-center gap-2 bg-slate-900/80 backdrop-blur-md border border-slate-700/60 p-2 rounded-2xl shadow-2xl text-xs text-white">
            <button
              onClick={handleZoomOut}
              className="p-2 hover:bg-slate-800 rounded-lg transition-colors text-slate-200"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono text-cyan-400 font-bold px-1">{zoomLevel}%</span>
            <button
              onClick={handleZoomIn}
              className="p-2 hover:bg-slate-800 rounded-lg transition-colors text-slate-200"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <div className="h-4 w-px bg-slate-700 mx-1" />
            <button
              onClick={toggleFullscreen}
              className="p-2 hover:bg-slate-800 rounded-lg transition-colors text-slate-200 flex items-center gap-1 font-semibold"
            >
              <Minimize className="w-4 h-4" />
              <span>Exit</span>
            </button>
          </div>

          {/* Edge-to-Edge PDF / Video Viewer */}
          <div className="w-full h-full overflow-auto bg-slate-950 flex items-start justify-center p-0">
            <div
              className="w-full h-full transition-transform duration-200 ease-out"
              style={{
                transform: `scale(${zoomLevel / 100})`,
                transformOrigin: 'top center',
                width: zoomLevel > 100 ? `${100 * (100 / zoomLevel)}%` : '100%',
                height: zoomLevel > 100 ? `${100 * (100 / zoomLevel)}%` : '100%'
              }}
            >
              <iframe
                src={previewUrl}
                title={material.title}
                className="w-full h-full border-0"
                allow="autoplay; encrypted-media; fullscreen"
              />
            </div>
          </div>
        </div>
      ) : (
        /* SMALL BOX PREVIEW MODE (max-w-3xl) */
        <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200">
          
          {/* Header Bar - Clean & Necessary Controls Only */}
          <div className="flex items-center justify-between px-4 py-3 bg-slate-950/90 border-b border-slate-800 text-slate-100 gap-2">
            
            {/* Title & Badge */}
            <div className="flex items-center gap-2.5 min-w-0 pr-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center shrink-0 text-indigo-400">
                {material.type === 'video' ? <Video className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-100 truncate tracking-tight">
                  {material.title}
                </h2>
                <p className="text-[11px] text-slate-400 truncate">
                  {material.subjectId.toUpperCase()} • {material.size || 'Study Note'}
                </p>
              </div>
            </div>

            {/* Controls Right Section */}
            <div className="flex items-center gap-1.5 shrink-0">
              
              {/* Working Zoom In & Zoom Out Buttons */}
              <div className="hidden sm:flex items-center bg-slate-800/80 border border-slate-700/60 rounded-xl px-1 py-0.5">
                <button
                  onClick={handleZoomOut}
                  className="p-1.5 hover:bg-slate-700/80 rounded-lg text-slate-300 hover:text-white transition-colors"
                  title="Zoom Out (-)"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleResetZoom}
                  className="px-1.5 text-[11px] font-mono font-bold text-cyan-400 hover:text-cyan-300"
                  title="Reset Zoom"
                >
                  {zoomLevel}%
                </button>
                <button
                  onClick={handleZoomIn}
                  className="p-1.5 hover:bg-slate-700/80 rounded-lg text-slate-300 hover:text-white transition-colors"
                  title="Zoom In (+)"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Full Screen Button */}
              <button
                onClick={toggleFullscreen}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/30 transition-all active:scale-95 cursor-pointer"
                title="Open Full Screen"
              >
                <Maximize className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Full Screen</span>
              </button>

              {/* Download / External Link */}
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                download
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors"
                title="Download PDF"
              >
                <Download className="w-4 h-4" />
              </a>

              {/* Close Button */}
              <button
                onClick={() => {
                  triggerHaptic('light');
                  playSound('click');
                  onClose();
                }}
                className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition-colors ml-1"
                title="Close Viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Main PDF Box Content View (First Page Preview Embed) */}
          <div className="relative w-full h-[62vh] sm:h-[70vh] bg-slate-950 overflow-auto flex items-center justify-center p-0">
            <div
              className="w-full h-full transition-transform duration-200 ease-out origin-top"
              style={{
                transform: `scale(${zoomLevel / 100})`,
                width: zoomLevel > 100 ? `${100 * (100 / zoomLevel)}%` : '100%',
                height: zoomLevel > 100 ? `${100 * (100 / zoomLevel)}%` : '100%'
              }}
            >
              <iframe
                src={previewUrl}
                title={material.title}
                className="w-full h-full border-0"
                allow="autoplay; encrypted-media; fullscreen"
              />
            </div>
          </div>

          {/* Footer Bar */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-950 border-t border-slate-800/80 text-xs text-slate-400">
            <span className="truncate">
              Click <strong className="text-slate-200">Full Screen</strong> to view edge-to-edge without distraction.
            </span>
            <button
              onClick={handleCopyShare}
              className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium shrink-0 ml-2"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{copiedLink ? 'Copied Link!' : 'Share'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
