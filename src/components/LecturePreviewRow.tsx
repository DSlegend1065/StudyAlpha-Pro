import React from 'react';
import { motion } from 'framer-motion';
import { Calendar, ChevronRight, Clock, Play, Trash2 } from 'lucide-react';
import { StudyMaterial } from '../types';
import { useVideoDuration } from '../utils/videoDurationService';

interface LecturePreviewRowProps {
  material: StudyMaterial;
  subjectId?: string;
  subjectTitle: string;
  batchId?: string | null;
  batchTitle?: string | null;
  index: number;
  variant: 'varom' | 'sudharshan' | 'old' | 'amoled' | 'nexttoppers';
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
  const isNextToppersLight = variant === 'nexttoppers' || variant === 'amoled';
  const isDark = isOld || isSudharshan;

  const rawVideoUrl = (material.driveUrl || material.pdfUrl || '').trim();
  const { formattedDuration } = useVideoDuration(rawVideoUrl, material.size, {
    priority: index < 10,
    enabled: Boolean(rawVideoUrl)
  });

  const formattedDate = formatLectureDate(material.createdAt);

  return (
    <motion.div
      initial={isLowEndDevice ? { opacity: 1 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
      whileTap={{ scale: 0.988, transition: { duration: 0.06 } }}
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
      className={`group relative w-full flex items-center gap-3 sm:gap-3.5 rounded-2xl px-3.5 py-3 cursor-pointer transition-[border-color,background-color,box-shadow] duration-150 select-none focus-visible:outline-none ${
        isNextToppersLight
          ? 'nt-web-card focus-visible:ring-2 focus-visible:ring-[#00A884]/70'
          : isOld
          ? 'bg-[#111111] border border-zinc-800/90 hover:border-violet-500/55 hover:bg-[#15151a] hover:shadow-[0_8px_24px_rgba(109,91,255,0.14)] focus-visible:ring-2 focus-visible:ring-violet-500/70'
          : isSudharshan
          ? 'bg-[#0E1015] border border-amber-500/20 shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:border-amber-400/65 hover:bg-[#13161E] focus-visible:ring-2 focus-visible:ring-amber-500/70'
          : 'liquid-acrylic-card hover:border-sky-400/70 hover:bg-white focus-visible:ring-2 focus-visible:ring-sky-500/70'
      }`}
    >
      {/* Clean Video Play Icon (No Lecture/Video DP) */}
      <div
        aria-hidden="true"
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
          isNextToppersLight
            ? 'bg-emerald-50 border-emerald-200 text-[#00A884] group-hover:bg-[#00A884] group-hover:border-[#00A884] group-hover:text-white'
            : isOld
            ? 'bg-zinc-900 border-zinc-800 text-emerald-400 group-hover:bg-emerald-500 group-hover:border-emerald-400 group-hover:text-black'
            : isSudharshan
            ? 'bg-[#141720] border-amber-500/25 text-amber-400 group-hover:bg-amber-400 group-hover:border-amber-300 group-hover:text-[#09090B]'
            : 'bg-sky-50 border-sky-200 text-[#1A73E8] group-hover:bg-[#1A73E8] group-hover:border-[#1A73E8] group-hover:text-white'
        }`}
      >
        <Play className="w-4 h-4 fill-current ml-0.5" />
      </div>

      {/* Lecture Title & Metadata */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1 pr-1">
        <h3
          className={`text-[13.5px] sm:text-[15px] font-semibold sm:font-bold leading-snug line-clamp-2 tracking-[-0.01em] transition-colors ${
            isNextToppersLight
              ? 'text-slate-900 group-hover:text-[#00A884]'
              : isOld
              ? 'text-white group-hover:text-violet-400'
              : isSudharshan
              ? 'text-white group-hover:text-amber-300'
              : 'text-[#14171F] group-hover:text-[#1A73E8]'
          }`}
        >
          {material.title}
        </h3>

        {(formattedDate || formattedDuration || !isNextToppersLight) && (
          <div
            className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-[12px] tabular-nums ${
              isDark ? 'text-zinc-400' : 'text-slate-500'
            }`}
          >
            {!isNextToppersLight && (
              <span
                className={`font-semibold truncate max-w-[160px] sm:max-w-[220px] ${
                  isOld
                    ? 'text-[#A78BFA]'
                    : isSudharshan
                    ? 'text-amber-400'
                    : 'text-[#1A73E8]'
                }`}
              >
                {subjectTitle}
              </span>
            )}

            {formattedDate && (
              <>
                {!isNextToppersLight && (
                  <span aria-hidden="true" className="opacity-45">
                    ·
                  </span>
                )}
                <span className="inline-flex items-center gap-1 font-medium shrink-0">
                  <Calendar className="w-3 h-3 shrink-0 opacity-80" />
                  <span>{formattedDate}</span>
                </span>
              </>
            )}

            {formattedDuration && (
              <>
                {(formattedDate || !isNextToppersLight) && (
                  <span aria-hidden="true" className="opacity-45">
                    ·
                  </span>
                )}
                <span className="inline-flex items-center gap-1 font-medium shrink-0">
                  <Clock className="w-3 h-3 shrink-0 opacity-80" />
                  <span>{formattedDuration}</span>
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Far Right: Admin Delete + Chevron */}
      <div className="shrink-0 flex items-center gap-1.5">
        {isAdmin && (
          <button
            type="button"
            onClick={(e) => onDelete(e, material.id)}
            className={`no-liquid flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-full border transition-colors cursor-pointer shrink-0 ${
              confirmDeleteId === material.id
                ? 'bg-rose-600 text-white border-rose-500'
                : isNextToppersLight
                ? 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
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
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
            isNextToppersLight
              ? 'bg-emerald-50 border border-emerald-300 text-emerald-600 shadow-[0_0_12px_rgba(16,185,129,0.28)] group-hover:border-emerald-400 group-hover:bg-emerald-100 group-hover:text-emerald-700 group-hover:shadow-[0_0_16px_rgba(16,185,129,0.48)]'
              : isOld
              ? 'bg-zinc-900 border border-zinc-800/80 text-zinc-400 group-hover:border-violet-500/45 group-hover:text-violet-400'
              : isSudharshan
              ? 'bg-[#141720] border border-amber-500/25 text-zinc-400 group-hover:border-amber-400/60 group-hover:bg-amber-500/15 group-hover:text-amber-300'
              : 'bg-slate-100 border border-slate-200 text-[#5A6275] group-hover:border-sky-300 group-hover:bg-sky-50 group-hover:text-[#1A73E8]'
          }`}
        >
          <ChevronRight
            className={`w-4 h-4 ${
              isNextToppersLight ? 'drop-shadow-[0_0_5px_rgba(16,185,129,0.75)]' : ''
            }`}
          />
        </span>
      </div>
    </motion.div>
  );
};

export const LecturePreviewRow = React.memo(LecturePreviewRowInner);
