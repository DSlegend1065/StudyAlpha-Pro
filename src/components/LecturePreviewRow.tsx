import React from 'react';
import { motion } from 'framer-motion';
import { Calendar, ChevronRight, Clock, Play, Trash2 } from 'lucide-react';
import { StudyMaterial } from '../types';
import { useVideoDuration } from '../utils/videoDurationService';

interface LecturePreviewRowProps {
  material: StudyMaterial;
  subjectTitle: string;
  index: number;
  variant: 'varom' | 'sudharshan' | 'old';
  isAdmin: boolean;
  confirmDeleteId: string | null;
  isLowEndDevice: boolean;
  onOpen: (material: StudyMaterial) => void;
  onDelete: (e: React.MouseEvent, id: string) => void;
  onWarm: () => void;
}

function formatLectureDate(rawDate?: string): string | null {
  if (!rawDate) return null;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

const LecturePreviewRowInner: React.FC<LecturePreviewRowProps> = ({
  material,
  subjectTitle,
  index,
  variant,
  isAdmin,
  confirmDeleteId,
  isLowEndDevice,
  onOpen,
  onDelete,
  onWarm
}) => {
  const isOld = variant === 'old';
  const isSudharshan = variant === 'sudharshan';
  const rawVideoUrl = (material.driveUrl || material.pdfUrl || '').trim();
  const { formattedDuration } = useVideoDuration(rawVideoUrl, material.size, {
    priority: index < 10,
    enabled: Boolean(rawVideoUrl)
  });

  const chapterLabel =
    material.chapter && material.chapter.trim().toLowerCase() !== 'general'
      ? material.chapter.trim()
      : null;
  const formattedDate = formatLectureDate(material.createdAt);

  const primaryMetaLabel = formattedDuration || chapterLabel || 'HD Lecture';
  const secondaryText = !formattedDate && formattedDuration && chapterLabel ? chapterLabel : null;

  return (
    <motion.div
      initial={isLowEndDevice ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        isLowEndDevice
          ? { duration: 0.08 }
          : { duration: 0.18, delay: Math.min(index * 0.015, 0.12), ease: [0.16, 1, 0.36, 1] }
      }
      whileTap={{ scale: 0.992 }}
      role="button"
      tabIndex={0}
      aria-label={`Play lecture ${material.title}`}
      data-cursor-target="card"
      onClick={() => onOpen(material)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(material);
        }
      }}
      onMouseEnter={onWarm}
      onFocus={onWarm}
      onTouchStart={onWarm}
      className={`group relative w-full flex items-center gap-3 sm:gap-4 rounded-[18px] sm:rounded-[20px] p-2.5 sm:p-3.5 cursor-pointer transition-all duration-200 select-none focus-visible:outline-none ${
        isOld
          ? 'bg-[#111111] border border-zinc-800/90 hover:border-violet-500/55 hover:bg-[#15151a] hover:shadow-[0_8px_24px_rgba(109,91,255,0.14)] focus-visible:ring-2 focus-visible:ring-violet-500/70'
          : isSudharshan
          ? 'bg-[#0E1015] border border-amber-500/20 shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:border-amber-400/65 hover:bg-[#13161E] focus-visible:ring-2 focus-visible:ring-amber-500/70'
          : 'liquid-acrylic-card hover:border-sky-400/70 hover:bg-white/95 focus-visible:ring-2 focus-visible:ring-sky-500/70'
      }`}
    >
      {/* Left Thumbnail Box */}
      <div
        className={`relative w-[112px] h-[66px] sm:w-[144px] sm:h-[82px] shrink-0 rounded-xl overflow-hidden flex items-center justify-center ${
          isOld
            ? 'bg-[#050507] border border-zinc-800'
            : isSudharshan
            ? 'bg-[#050507] border border-amber-500/20'
            : 'bg-slate-900 border border-slate-200/80'
        }`}
        style={{
          backgroundImage: isOld
            ? 'radial-gradient(circle at 50% 46%, rgba(109, 91, 255, 0.16) 0%, rgba(7, 9, 16, 1) 70%)'
            : isSudharshan
            ? 'radial-gradient(circle at 50% 46%, rgba(245, 158, 11, 0.16) 0%, rgba(5, 5, 7, 1) 70%)'
            : 'radial-gradient(circle at 50% 46%, rgba(14, 165, 233, 0.25) 0%, rgba(15, 23, 42, 1) 75%)'
        }}
      >
        <div
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
            isOld
              ? 'bg-gradient-to-br from-[#7B5CFF] via-[#6442F6] to-[#4E30D9] shadow-[0_4px_16px_rgba(100,66,246,0.52)]'
              : isSudharshan
              ? 'bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-500 shadow-[0_4px_16px_rgba(245,158,11,0.42)]'
              : 'bg-gradient-to-br from-sky-400 via-sky-500 to-blue-600 shadow-[0_4px_16px_rgba(14,165,233,0.45)]'
          }`}
        >
          <Play
            className={`w-4 h-4 sm:w-[18px] sm:h-[18px] ml-0.5 ${
              isSudharshan ? 'fill-[#09090B] text-[#09090B]' : 'fill-white text-white'
            }`}
          />
        </div>

        {formattedDuration && (
          <span
            className={`absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[9.5px] sm:text-[10.5px] font-bold tabular-nums leading-none tracking-tight ${
              isSudharshan
                ? 'border border-amber-500/25 text-amber-300'
                : 'border border-white/15 text-white'
            }`}
          >
            {formattedDuration}
          </span>
        )}
      </div>

      {/* Middle Title & Metadata Row */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 pr-1">
        <h3
          className={`text-[13.5px] sm:text-[15.5px] font-bold leading-snug line-clamp-2 tracking-[-0.01em] transition-colors ${
            isOld
              ? 'text-white group-hover:text-violet-400'
              : isSudharshan
              ? 'text-white group-hover:text-amber-300'
              : 'text-[#14171F] group-hover:text-[#1A73E8]'
          }`}
        >
          {material.title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs tabular-nums">
          <span
            className={`inline-flex items-center gap-1 font-semibold min-w-0 ${
              isOld ? 'text-[#A78BFA]' : isSudharshan ? 'text-amber-400' : 'text-[#1A73E8]'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-[140px] sm:max-w-[240px]">{primaryMetaLabel}</span>
          </span>

          {formattedDate ? (
            <span
              className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                isOld || isSudharshan ? 'text-zinc-400' : 'text-[#5A6275]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>{formattedDate}</span>
            </span>
          ) : secondaryText ? (
            <span
              className={`truncate max-w-[140px] sm:max-w-[220px] font-medium ${
                isOld || isSudharshan ? 'text-zinc-400' : 'text-[#5A6275]'
              }`}
            >
              {secondaryText}
            </span>
          ) : (
            <span
              className={`hidden sm:inline truncate max-w-[180px] font-medium ${
                isOld || isSudharshan ? 'text-zinc-500' : 'text-slate-400'
              }`}
            >
              {subjectTitle}
            </span>
          )}
        </div>
      </div>

      {/* Right Admin Delete + Circular Chevron Affordance */}
      <div className="shrink-0 flex items-center gap-1.5">
        {isAdmin && (
          <button
            type="button"
            onClick={(e) => onDelete(e, material.id)}
            className={`no-liquid flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-full border transition-colors cursor-pointer shrink-0 ${
              confirmDeleteId === material.id
                ? 'bg-rose-600 text-white border-rose-500'
                : isOld || isSudharshan
                ? 'bg-[#141720] border-zinc-800 text-zinc-400 hover:border-rose-500/50 hover:text-rose-400'
                : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
            }`}
            title="Delete Lecture"
            aria-label={`Delete ${material.title}`}
          >
            <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        )}

        <span
          aria-hidden="true"
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-colors ${
            isOld
              ? 'bg-zinc-900 border border-zinc-800/80 text-zinc-400 group-hover:border-violet-500/45 group-hover:text-violet-400'
              : isSudharshan
              ? 'bg-[#141720] border border-amber-500/25 text-zinc-400 group-hover:border-amber-400/60 group-hover:bg-amber-500/15 group-hover:text-amber-300'
              : 'bg-slate-100 border border-slate-200 text-[#5A6275] group-hover:border-sky-300 group-hover:bg-sky-50 group-hover:text-[#1A73E8]'
          }`}
        >
          <ChevronRight className="w-4 h-4" />
        </span>
      </div>
    </motion.div>
  );
};

export const LecturePreviewRow = React.memo(LecturePreviewRowInner);
