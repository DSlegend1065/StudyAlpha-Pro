import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { useStudy } from '../context/StudyContext';
import {
  X,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Download,
  Image as ImageIcon,
  Heart,
  Move
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface StudyPhotoPreviewModalProps {
  material: StudyMaterial;
  onClose: () => void;
  initialFullscreen?: boolean;
}

export const StudyPhotoPreviewModal: React.FC<StudyPhotoPreviewModalProps> = ({
  material,
  onClose,
  initialFullscreen = false
}) => {
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const [isFullscreen, setIsFullscreen] = useState(initialFullscreen);
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });
  const modalBoxRef = useRef<HTMLDivElement>(null);
  const savedScrollYRef = useRef<number>(0);

  // Lock background scroll on mount
  useEffect(() => {
    savedScrollYRef.current = window.scrollY || window.pageYOffset || 0;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

    const savedBodyOverflow = document.body.style.overflow;
    const savedBodyHeight = document.body.style.height;

    document.body.style.overflow = 'hidden';
    document.body.style.height = '100dvh';
    document.body.classList.add('modal-open');

    return () => {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = savedBodyOverflow;
      document.body.style.height = savedBodyHeight;
      window.scrollTo({ top: savedScrollYRef.current, left: 0, behavior: 'instant' });
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreen) {
          handleToggleFullscreen();
        } else {
          handleClose();
        }
      } else if (e.key === 'f' || e.key === 'F') {
        handleToggleFullscreen();
      } else if (e.key === '+' || e.key === '=') {
        zoomIn();
      } else if (e.key === '-') {
        zoomOut();
      } else if (e.key === 'r' || e.key === 'R') {
        handleRotate();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, zoom, rotation]);

  const handleClose = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    onClose();
  };

  const handleToggleFullscreen = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setIsFullscreen(!isFullscreen);
  };

  const zoomIn = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setZoom((prev) => Math.min(prev + 25, 300));
  };

  const zoomOut = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setZoom((prev) => Math.max(prev - 25, 50));
  };

  const zoomReset = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setZoom(100);
    setRotation(0);
    setPosition({ x: 0, y: 0 });
  };

  const handleRotate = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setRotation((prev) => (prev + 90) % 360);
  };

  const handleDownload = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    const url = material.driveUrl || material.pdfUrl || '';
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast?.('Opening photo in new tab...', 'info');
    }
  };

  // Drag handlers for zoomed image
  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom <= 100) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX - position.x, y: e.clientY - position.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || zoom <= 100) return;
    setPosition({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Resolve photo URL
  const rawUrl = material.driveUrl || material.pdfUrl || material.thumbnailUrl || '';
  // If it's a drive file link, convert to drive thumbnail or direct preview
  const resolvedPhotoUrl = rawUrl.includes('drive.google.com')
    ? rawUrl.replace(/\/view.*$/, '/preview').replace(/\/preview.*$/, '/preview')
    : rawUrl;

  const isDriveEmbed = resolvedPhotoUrl.includes('drive.google.com');

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="study-modal-overlay modal-backdrop select-none"
      style={{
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
        backgroundColor: 'rgba(15, 5, 20, 0.94)',
        backdropFilter: 'blur(28px)',
        WebkitBackdropFilter: 'blur(28px)',
        backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(244, 63, 94, 0.2) 0%, rgba(10, 4, 16, 0.98) 85%)',
        overflow: 'hidden'
      }}
    >
      {/* Floating ambient hearts in photo preview */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/4 left-10 text-pink-500/20 animate-pulse text-3xl">💖</div>
        <div className="absolute bottom-1/4 right-10 text-rose-500/20 animate-pulse text-3xl">💕</div>
      </div>

      {/* Modal Box Container */}
      <div
        ref={modalBoxRef}
        className="study-modal-box transition-all duration-200"
        style={{
          position: isFullscreen ? 'fixed' : 'relative',
          top: isFullscreen ? 0 : 'auto',
          left: isFullscreen ? 0 : 'auto',
          width: isFullscreen ? '100vw' : '94vw',
          maxWidth: isFullscreen ? '100vw' : '880px',
          height: isFullscreen ? '100dvh' : '82vh',
          maxHeight: isFullscreen ? '100dvh' : '86vh',
          margin: 'auto',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: isFullscreen ? '0' : '22px',
          overflow: 'hidden',
          backgroundColor: '#0e0614',
          border: isFullscreen ? 'none' : '2px solid rgba(244, 63, 94, 0.7)',
          boxShadow: isFullscreen ? 'none' : '0 0 50px rgba(244, 63, 94, 0.35)',
          color: '#ffffff'
        }}
      >
        {/* Top Header */}
        <div
          style={{
            height: '52px',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 16px',
            backgroundColor: '#16081e',
            borderBottom: '1px solid rgba(244, 63, 94, 0.3)',
            zIndex: 30
          }}
        >
          {/* Title & Preview Badge */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-pink-500/20 text-pink-400 border border-pink-500/40 shrink-0 shadow-[0_0_12px_rgba(244,63,94,0.4)]">
              <ImageIcon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-pink-400 bg-pink-500/15 border border-pink-500/30 px-1.5 py-0.2 rounded-md">
                  StudyAlphaPro Photos preview
                </span>
              </div>
              <h2 className="text-xs sm:text-sm font-black text-white truncate max-w-[200px] xs:max-w-xs sm:max-w-md">
                {material.title}
              </h2>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Zoom Controls */}
            <div className="flex items-center gap-0.5 bg-pink-950/40 border border-pink-700/40 p-0.5 rounded-xl">
              <button
                type="button"
                onClick={zoomOut}
                className="p-1 text-slate-300 hover:text-pink-400 cursor-pointer transition"
                title="Zoom Out (-)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={zoomReset}
                className="px-1.5 text-[10px] font-mono font-bold text-pink-300 hover:text-pink-200 cursor-pointer"
                title="Reset Zoom & Rotation"
              >
                {zoom}%
              </button>
              <button
                type="button"
                onClick={zoomIn}
                className="p-1 text-slate-300 hover:text-pink-400 cursor-pointer transition"
                title="Zoom In (+)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Rotate Button */}
            <button
              type="button"
              onClick={handleRotate}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-pink-950/40 hover:bg-pink-900/50 text-slate-300 hover:text-pink-300 border border-pink-700/40 cursor-pointer transition active:scale-95"
              title="Rotate 90° Clockwise (R)"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            {/* Fullscreen Button */}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-pink-950/40 hover:bg-pink-900/50 text-slate-300 hover:text-pink-300 border border-pink-700/40 cursor-pointer transition active:scale-95"
              title={isFullscreen ? 'Compact View (Esc)' : 'Fullscreen (F)'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-pink-400" /> : <Maximize2 className="w-3.5 h-3.5 text-pink-400" />}
            </button>

            {/* Download Button */}
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-pink-950/40 hover:bg-pink-900/50 text-slate-300 hover:text-pink-300 border border-pink-700/40 cursor-pointer transition"
              title="Open / Download Photo"
            >
              <Download className="w-3.5 h-3.5 text-pink-400" />
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={handleClose}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-pink-950/40 hover:bg-pink-900/50 text-slate-300 hover:text-white border border-pink-700/40 cursor-pointer transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Photo Viewport Area */}
        <div
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className={`relative flex-1 w-full bg-[#07020a] overflow-hidden flex items-center justify-center ${
            zoom > 100 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
          }`}
          style={{
            touchAction: 'none'
          }}
        >
          {/* Subtle background pink grid and glow */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-pink-950/30 via-black to-black pointer-events-none" />

          {/* Direct Image or Google Drive Iframe Fallback */}
          {isDriveEmbed ? (
            <div className="relative w-full h-full flex items-center justify-center">
              <iframe
                src={resolvedPhotoUrl}
                title={material.title}
                className="w-full h-full border-none"
                allow="autoplay; fullscreen"
                allowFullScreen
              />
            </div>
          ) : (
            <div
              style={{
                transform: `translate(${position.x}px, ${position.y}px) scale(${zoom / 100}) rotate(${rotation}deg)`,
                transformOrigin: 'center center',
                transition: isDragging ? 'none' : 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                maxWidth: '100%',
                maxHeight: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <img
                src={resolvedPhotoUrl}
                alt={material.title}
                onLoad={() => setIsLoaded(true)}
                onError={() => setHasError(true)}
                className={`max-w-[92vw] max-h-[72vh] object-contain rounded-lg shadow-2xl transition-opacity duration-300 ${
                  isLoaded ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  border: '1px solid rgba(244, 63, 94, 0.3)',
                  boxShadow: '0 0 35px rgba(244, 63, 94, 0.2)'
                }}
              />
            </div>
          )}

          {/* Loading Indicator */}
          {!isLoaded && !hasError && !isDriveEmbed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 backdrop-blur-sm z-10">
              <div className="w-10 h-10 border-3 border-pink-500/20 border-t-pink-500 rounded-full animate-spin" />
              <span className="text-xs font-mono font-bold text-pink-300">
                Loading Study Photo...
              </span>
            </div>
          )}

          {/* Fallback if Image fails */}
          {hasError && (
            <div className="flex flex-col items-center gap-3 p-6 text-center max-w-sm">
              <div className="w-12 h-12 rounded-2xl bg-pink-500/20 flex items-center justify-center text-pink-400 border border-pink-500/30">
                <ImageIcon className="w-6 h-6" />
              </div>
              <p className="text-sm font-black text-white">Study Photo Preview</p>
              <p className="text-xs text-slate-400">
                High-yield formula sheet / diagram is ready to view.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-black shadow-lg shadow-pink-500/30 cursor-pointer"
              >
                Open in Full High-Res Tab
              </button>
            </div>
          )}

          {/* Hint Overlay for Pan when zoomed */}
          {zoom > 100 && (
            <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-pink-950/80 border border-pink-500/30 text-[10px] text-pink-300 backdrop-blur-md">
              <Move className="w-3 h-3" />
              <span>Click & Drag to pan</span>
            </div>
          )}
        </div>

        {/* Bottom Footer Info Bar */}
        <div
          style={{
            height: '42px',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 16px',
            backgroundColor: '#16081e',
            borderTop: '1px solid rgba(244, 63, 94, 0.25)',
            fontSize: '11px',
            color: '#cbd5e1'
          }}
        >
          <div className="flex items-center gap-2">
            <Heart className="w-3.5 h-3.5 text-pink-400 fill-pink-500 animate-pulse" />
            <span className="font-bold text-pink-300">StudyAlphaPro Photos Vault</span>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-400">
            <span>Zoom: {zoom}%</span>
            <span>Rotation: {rotation}°</span>
            <span className="text-pink-400 font-mono">100% Free Access</span>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
