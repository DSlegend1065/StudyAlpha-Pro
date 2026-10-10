import React, { useState, useEffect } from 'react';
import { Play, Download, X, Film, Check, ShieldCheck, Clock, Calendar, Sparkles } from 'lucide-react';
import { StudyMaterial } from '../types';
import { VideoQuality } from '../context/LectureDownloadContext';
import { SmartLectureThumbnail } from './SmartLectureThumbnail';

interface LectureActionModalProps {
  material: StudyMaterial | null;
  isOpen: boolean;
  onClose: () => void;
  onPlay: (material: StudyMaterial, quality: VideoQuality) => void;
  onDownload: (material: StudyMaterial, quality: VideoQuality) => void;
}

export const LectureActionModal: React.FC<LectureActionModalProps> = ({
  material,
  isOpen,
  onClose,
  onPlay,
  onDownload
}) => {
  const [selectedQuality, setSelectedQuality] = useState<VideoQuality>('Auto');

  // Handle escape key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !material) return null;

  const qualityOptions: {
    id: VideoQuality;
    label: string;
    badge: string;
    estSize: string;
    description: string;
  }[] = [
    {
      id: 'Auto',
      label: 'Auto (Recommended)',
      badge: 'Adaptive',
      estSize: '~65 MB',
      description: 'Auto-adjusts for smoothest playback and low data'
    },
    {
      id: '1080p Full HD',
      label: '1080p Full HD',
      badge: 'Crisp',
      estSize: '~145 MB',
      description: 'Maximum blackboard clarity and sharpest text'
    },
    {
      id: '720p HD',
      label: '720p HD',
      badge: 'Balanced',
      estSize: '~85 MB',
      description: 'Standard high-definition for regular viewing'
    },
    {
      id: '480p SD',
      label: '480p SD',
      badge: 'Data Saver',
      estSize: '~42 MB',
      description: 'Lightweight & instant for low bandwidth'
    }
  ];

  const handlePlayClick = () => {
    onPlay(material, selectedQuality);
    onClose();
  };

  const handleDownloadClick = () => {
    onDownload(material, selectedQuality);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[950] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200 select-none font-sans"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-3xl border border-white/15 dark:border-white/10 bg-slate-900/95 dark:bg-[#080d1a]/98 text-white p-5 sm:p-7 shadow-[0_25px_60px_rgba(0,0,0,0.85)] ring-1 ring-white/10 overflow-hidden animate-in zoom-in-95 duration-200"
      >
        {/* Subtle Ambient Glow */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-blue-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-cyan-600/20 rounded-full blur-3xl pointer-events-none" />

        {/* Header Bar */}
        <div className="flex items-start justify-between gap-4 mb-4 relative z-10">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 text-[10px] font-black uppercase tracking-wider">
                <Film className="w-3 h-3" />
                Lecture Selection
              </span>
              {material.duration && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-slate-300 text-[10px] font-mono font-medium">
                  <Clock className="w-2.5 h-2.5 text-sky-400" />
                  {material.duration}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-black text-white leading-snug line-clamp-2">
              {material.title}
            </h2>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Compact Thumbnail Preview */}
        <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-white/10 mb-5 shadow-inner">
          <SmartLectureThumbnail
            url={material.driveUrl || material.pdfUrl}
            thumbnailUrl={material.thumbnailUrl}
            title={material.title}
            chapter={material.chapter && material.chapter.trim().toLowerCase() !== 'general' ? material.chapter : undefined}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end p-3">
            <p className="text-xs font-semibold text-slate-200 truncate">
              {material.chapter && material.chapter.trim().toLowerCase() !== 'general' ? material.chapter : 'Class 10th Curriculum'}
            </p>
          </div>
        </div>

        {/* Quality Selector Section */}
        <div className="space-y-2 mb-6">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <span>Choose Quality</span>
              <span className="text-[10px] text-slate-400 font-normal">(Select before action)</span>
            </span>
            <span className="text-[10px] font-mono text-sky-400 font-semibold">
              Est. {qualityOptions.find((q) => q.id === selectedQuality)?.estSize}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {qualityOptions.map((opt) => {
              const isSelected = selectedQuality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedQuality(opt.id)}
                  className={`flex flex-col items-start p-2.5 rounded-xl border transition-all text-left cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600/20 border-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.3)]'
                      : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="w-full flex items-center justify-between">
                    <span className={`text-xs font-black ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                      {opt.id}
                    </span>
                    {isSelected ? (
                      <span className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center text-white">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 font-mono">{opt.estSize}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">
                    {opt.badge} · {opt.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Action Buttons: Play vs Download */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
          {/* Action 1: Play Video */}
          <button
            type="button"
            onClick={handlePlayClick}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs sm:text-sm shadow-lg shadow-blue-600/30 active:scale-98 transition cursor-pointer"
          >
            <div className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center">
              <Play className="w-3.5 h-3.5 fill-white text-white ml-0.5" />
            </div>
            <span>Play Lecture</span>
          </button>

          {/* Action 2: Download Video */}
          <button
            type="button"
            onClick={handleDownloadClick}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-black text-xs sm:text-sm active:scale-98 transition hover:border-emerald-500/50 hover:text-emerald-300 cursor-pointer group"
          >
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition">
              <Download className="w-3.5 h-3.5" />
            </div>
            <span>Download Offline</span>
          </button>
        </div>

        {/* Discreet Notice */}
        <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
          <span>High-speed chunked streaming · Zero bandwidth lag</span>
        </div>
      </div>
    </div>
  );
};
