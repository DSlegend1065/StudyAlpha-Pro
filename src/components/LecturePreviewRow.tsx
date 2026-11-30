import React from 'react';
import { motion } from 'framer-motion';
import { Calendar, ChevronRight, Clock, Play, Trash2 } from 'lucide-react';
import { StudyMaterial } from '../types';
import { useVideoDuration } from '../utils/videoDurationService';

interface LecturePreviewRowProps {
  material: StudyMaterial;
  subjectTitle: string;
  index: number;
  variant: 'varom' | 'old';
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
      className={`group relative w-full flex items-center gap-3 sm:gap-4 rounded-[18px] sm:rounded-[20px] p-2.5 sm:p-3.5 cursor-pointer transition-all duration-200 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/70 ${
        isOld
          ? 'bg-[#111111] border border-zinc-800/90 hover:border-violet-500/55 hover:bg-[#15151a] hover:shadow-[0_8px_24px_rgba(109,91,255,0.14)]'
          : 'bg-white/95 dark:bg-[#121624]/92 border border-slate-200/90 dark:border-white/[0.08] shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-[0_4px_18px_rgba(0,0,0,0.34)] hover:border-violet-400/60 dark:hover:border-violet-500/45 hover:shadow-[0_6px_22px_rgba(99,68,245,0.10)] dark:hover:bg-[#161B2E]/95'
      }`}
    >
      {/* Left Black Thumbnail Box with Centered Purple Circle & Auto-Detected Duration Overlay */}
      <div
        className="relative w-[112px] h-[66px] sm:w-[144px] sm:h-[82px] shrink-0 rounded-xl overflow-hidden bg-[#06080F] border border-white/[0.08] flex items-center justify-center"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 46%, rgba(109, 91, 255, 0.16) 0%, rgba(7, 9, 16, 1) 70%)'
        }}
      >
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-[#7B5CFF] via-[#6442F6] to-[#4E30D9] shadow-[0_4px_16px_rgba(100,66,246,0.52)] flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
          <Play className="w-4 h-4 sm:w-[18px] sm:h-[18px] fill-white text-white ml-0.5" />
        </div>

        {formattedDuration && (
          <span className="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded bg-black/80 border border-white/10 text-[9.5px] sm:text-[10.5px] font-bold text-white tabular-nums leading-none tracking-tight">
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
              : 'text-[#14171F] dark:text-[#F2F4F8] group-hover:text-[#5B3DF5] dark:group-hover:text-[#A78BFA]'
          }`}
        >
          {material.title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs tabular-nums">
          <span className="inline-flex items-center gap-1 font-semibold text-[#6344F5] dark:text-[#A78BFA] min-w-0">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-[140px] sm:max-w-[240px]">{primaryMetaLabel}</span>
          </span>

          {formattedDate ? (
            <span
              className={`inline-flex items-center gap-1 font-medium shrink-0 ${
                isOld ? 'text-zinc-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>{formattedDate}</span>
            </span>
          ) : secondaryText ? (
            <span
              className={`truncate max-w-[140px] sm:max-w-[220px] font-medium ${
                isOld ? 'text-zinc-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {secondaryText}
            </span>
          ) : (
            <span
              className={`hidden sm:inline truncate max-w-[180px] font-medium ${
                isOld ? 'text-zinc-500' : 'text-slate-400 dark:text-slate-500'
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
                : isOld
                ? 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-rose-500/50 hover:text-rose-400'
                : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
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
              : 'bg-slate-100/90 dark:bg-white/[0.06] text-slate-400 dark:text-slate-400 group-hover:bg-violet-500/12 group-hover:text-[#6344F5] dark:group-hover:text-[#A78BFA]'
          }`}
        >
          <ChevronRight className="w-4 h-4" />
        </span>
      </div>
    </motion.div>
  );
};

export const LecturePreviewRow = React.memo(LecturePreviewRowInner);
