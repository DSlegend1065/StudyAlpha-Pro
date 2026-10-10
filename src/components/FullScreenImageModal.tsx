import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, Download, Maximize2, Minimize2, Shield } from 'lucide-react';

interface FullScreenImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  src: string;
  alt?: string;
  title?: string;
}

export const FullScreenImageModal: React.FC<FullScreenImageModalProps> = ({
  isOpen,
  onClose,
  src,
  alt = 'Profile Picture Full Screen',
  title = 'MMS 💀 Profile Picture — Actual Size'
}) => {
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      setZoomLevel(1);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const toggleNativeFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsNativeFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsNativeFullscreen(false);
    }
  };

  const handleDownloadImage = async (e: React.MouseEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'MMS_Profile_Picture.jpg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
    } catch {
      const a = document.createElement('a');
      a.href = src;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = 'MMS_Profile_Picture.jpg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-black/98 backdrop-blur-2xl p-3 sm:p-6 animate-fadeIn select-none overflow-hidden h-screen w-screen">
      {/* Top Header Controls Bar */}
      <div className="w-full max-w-5xl flex items-center justify-between gap-3 bg-slate-900/90 border border-white/10 rounded-2xl px-4 py-3 shadow-2xl backdrop-blur-md z-10">
        <div className="flex items-center gap-3 truncate">
          <div className="p-2 rounded-xl bg-gradient-to-tr from-rose-500 to-amber-500 text-white shadow-md shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="truncate">
            <h3 className="text-sm sm:text-base font-black text-white truncate uppercase tracking-wide">
              {title}
            </h3>
            <p className="text-[10px] sm:text-[11px] font-mono font-bold text-amber-400">
              FULL RESOLUTION • NATURAL ASPECT RATIO
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={toggleNativeFullscreen}
            className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 px-3 py-2 text-xs font-bold transition active:scale-95 cursor-pointer"
            title="Toggle Native Browser Full Screen"
          >
            {isNativeFullscreen ? <Minimize2 className="w-4 h-4 text-amber-400" /> : <Maximize2 className="w-4 h-4 text-amber-400" />}
            <span className="hidden sm:inline">{isNativeFullscreen ? 'Exit Native FS' : 'Native FS'}</span>
          </button>

          <button
            onClick={() => setZoomLevel((prev) => (prev >= 2.5 ? 1 : prev + 0.5))}
            className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 px-3 py-2 text-xs font-bold transition active:scale-95 cursor-pointer"
            title="Toggle Zoom"
          >
            {zoomLevel > 1 ? <ZoomOut className="w-4 h-4 text-amber-400" /> : <ZoomIn className="w-4 h-4 text-amber-400" />}
            <span className="hidden sm:inline">{Math.round(zoomLevel * 100)}%</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadImage}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 transition active:scale-95 cursor-pointer"
            title="Download Original Image"
          >
            <Download className="w-4 h-4" />
          </button>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold transition active:scale-95 cursor-pointer shadow-lg shadow-rose-600/30"
            title="Close Full Screen View (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Center Display Area showing actual size image without cropping */}
      <div className="relative flex-1 w-full flex items-center justify-center my-4 overflow-auto p-2">
        <div
          className="transition-transform duration-200 ease-out flex items-center justify-center max-w-full max-h-full"
          style={{ transform: `scale(${zoomLevel})` }}
        >
          <img
            src={src}
            alt={alt}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className="max-w-full max-h-[85vh] sm:max-h-[90vh] w-auto h-auto object-contain rounded-2xl shadow-2xl border-2 border-white/20"
          />
        </div>
      </div>

      {/* Footer Instructions Tag */}
      <div className="w-full max-w-md text-center py-2 px-4 rounded-xl bg-slate-900/90 border border-white/10 text-[11px] font-mono text-slate-300 flex items-center justify-center gap-2 shadow-xl">
        <Maximize2 className="w-3.5 h-3.5 text-amber-400" />
        <span>Full screen actual picture display — high resolution preview</span>
      </div>
    </div>
  );
};
