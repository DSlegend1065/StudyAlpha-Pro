import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight, Clock, ImagePlus, Play, Trash2 } from 'lucide-react';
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
  onEditThumbnail?: (material: StudyMaterial) => void;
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
  index,
  variant,
  isAdmin,
  confirmDeleteId,
  isLowEndDevice,
  onOpen,
  onDelete,
  onEditThumbnail,
  onWarm
}) => {
  const isOld = variant === 'old';
  const isSudharshan = variant === 'sudharshan';
  const isNextToppersLight = variant === 'nexttoppers' || variant === 'amoled';
  const isDark = isOld || isSudharshan;

  const thumbSrc = (material.thumbnailUrl || '').trim();
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [thumbSrc]);

  const rawVideoUrl = (material.driveUrl || material.pdfUrl || '').trim();
  const { formattedDuration } = useVideoDuration(rawVideoUrl, material.size, {
    priority: index < 10,
    enabled: Boolean(rawVideoUrl)
  });

  const formattedDate = formatLectureDate(material.createdAt);
  const showThumbImg = Boolean(thumbSrc && !thumbFailed);

  return (
    <motion.div
      initial={isLowEndDevice ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, delay: Math.min(index, 6) * 0.018, ease: [0.16, 1, 0.3, 1] }}
      whileTap={{ scale: 0.994, transition: { duration: 0.08 } }}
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
      className={`group relative w-full flex items-center gap-3.5 sm:gap-4 rounded-2xl px-3.5 py-3 cursor-pointer transition-[border-color,background-color,transform,box-shadow] duration-150 select-none focus-visible:outline-none ${
        isNextToppersLight
          ? 'nt-web-card focus-visible:ring-2 focus-visible:ring-[#10B981]'
          : 'solid-liquid-glass-card focus-visible:ring-1 focus-visible:ring-slate-400/50'
      }`}
    >
      {/* 16:9 Thumbnail matching reference: soft-mint fallback, centered emerald play button, bottom-right crisp white duration pill */}
      {isNextToppersLight ? (
        <div
          aria-hidden="true"
          className="relative w-[112px] sm:w-[138px] aspect-[16/9] rounded-xl overflow-hidden shrink-0 border border-[#E2EEE7] dark:border-white/15 bg-gradient-to-br from-[#DEF3E7] to-[#C8E9D7] dark:from-[#0B221B] dark:to-[#133A2C] flex items-center justify-center shadow-[0_1px_4px_rgba(15,23,42,0.06)]"
        >
          {showThumbImg && (
            <img
              src={thumbSrc}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
            />
          )}
          {showThumbImg && (
            <div className="absolute inset-0 bg-black/10 group-hover:bg-black/5 transition-opacity" />
          )}
          <span className="relative z-10 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#10B981] text-white flex items-center justify-center shadow-[0_4px_12px_rgba(16,185,129,0.42)] transition-transform duration-150 group-hover:scale-105">
            <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current ml-0.5" />
          </span>

          {/* Crisp white duration pill with exact vertical centering */}
          {formattedDuration && (
            <span className="absolute bottom-1 right-1 sm:bottom-1.5 sm:right-1.5 z-20 inline-flex items-center justify-center rounded-full bg-white text-[#047857] border border-[#6EE7B7] px-1.5 sm:px-2 py-[2.5px] sm:py-[3px] text-[9px] sm:text-[10px] font-extrabold leading-[1.15] tracking-[-0.01em] shadow-[0_2px_6px_rgba(15,23,42,0.2)] tabular-nums whitespace-nowrap">
              {formattedDuration}
            </span>
          )}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
            isOld
              ? 'bg-sky-500/15 border-sky-400/30 text-sky-400 group-hover:bg-sky-500 group-hover:border-sky-400 group-hover:text-white'
              : isSudharshan
              ? 'bg-[#141720] border-amber-500/25 text-amber-400 group-hover:bg-amber-400 group-hover:border-amber-300 group-hover:text-[#09090B]'
              : 'bg-sky-50 border-sky-200 text-[#1A73E8] group-hover:bg-[#1A73E8] group-hover:border-[#1A73E8] group-hover:text-white'
          }`}
        >
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </div>
      )}

      {/* Lecture Title & Dual Meta Pills (Vertically Centered & Highlighted) */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 sm:gap-2 pr-1">
        <h3
          className={`text-[14px] sm:text-[16px] font-bold leading-snug line-clamp-2 tracking-[-0.012em] transition-colors ${
            isNextToppersLight
              ? 'text-[#111827] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300'
              : isOld
              ? 'text-white group-hover:text-sky-300'
              : isSudharshan
              ? 'text-white group-hover:text-amber-300'
              : 'text-[#14171F] group-hover:text-[#1A73E8]'
          }`}
        >
          {material.title}
        </h3>

        {isNextToppersLight ? (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs tabular-nums">
            <span className="inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-full bg-[#DCFCE7] dark:bg-[#064E3B] border border-[#6EE7B7] dark:border-[#34D399]/75 px-2.5 py-[3px] text-[11px] sm:text-[11.5px] font-bold text-[#047857] dark:text-[#ECFDF5] shrink-0 leading-[1.2] shadow-[0_1px_2px_rgba(16,185,129,0.14)]">
              {formattedDuration ? (
                <>
                  <Clock className="w-3 h-3 text-[#059669] dark:text-[#6EE7B7] stroke-[2.3] shrink-0" />
                  <span>{formattedDuration}</span>
                </>
              ) : (
                <>
                  <Play className="w-2.5 h-2.5 text-[#059669] dark:text-[#6EE7B7] fill-current shrink-0" />
                  <span>Video</span>
                </>
              )}
            </span>

            {formattedDate && (
              <span className="inline-flex items-center justify-center rounded-full bg-[#F8FAFC] dark:bg-slate-800/80 border border-[#E2E8F0] dark:border-slate-700 px-2.5 py-[3px] font-medium text-[#475569] dark:text-slate-300 shrink-0 text-[11px] sm:text-[11.5px] leading-[1.2]">
                {formattedDate}
              </span>
            )}
          </div>
        ) : (
          (formattedDate || formattedDuration) && (
            <div
              className={`flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs tabular-nums ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {formattedDuration && (
                <span className="inline-flex items-center gap-1 font-medium shrink-0">
                  <Clock className="w-3 h-3 shrink-0 opacity-80" />
                  <span>{formattedDuration}</span>
                </span>
              )}

              {formattedDate && (
                <>
                  {formattedDuration && (
                    <span aria-hidden="true" className="opacity-45">
                      ·
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 font-medium shrink-0">
                    <span>{formattedDate}</span>
                  </span>
                </>
              )}
            </div>
          )
        )}
      </div>

      {/* Far Right: Admin Change DP + Admin Delete + Rounded-Square Emerald Chevron */}
      <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
        {isAdmin && onEditThumbnail && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditThumbnail(material);
            }}
            className={`no-liquid flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-xl border transition-colors cursor-pointer shrink-0 ${
              isNextToppersLight
                ? 'bg-[#EDFBF3] dark:bg-emerald-500/15 border-[#C7EED8] dark:border-emerald-500/35 text-[#059669] dark:text-emerald-300 hover:bg-[#D5F5E3] dark:hover:bg-emerald-500/25'
                : isOld || isSudharshan
                ? 'bg-slate-900/90 border-white/10 text-slate-300 hover:border-emerald-400/50 hover:text-emerald-300'
                : 'bg-sky-50 border-sky-200 text-sky-600 hover:bg-sky-100'
            }`}
            title="Change Lecture DP"
            aria-label={`Change thumbnail for ${material.title}`}
          >
            <ImagePlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={(e) => onDelete(e, material.id)}
            className={`no-liquid flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-xl border transition-colors cursor-pointer shrink-0 ${
              confirmDeleteId === material.id
                ? 'bg-rose-600 text-white border-rose-500'
                : isNextToppersLight
                ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                : isOld || isSudharshan
                ? 'bg-slate-900/90 border-white/10 text-slate-400 hover:border-rose-500/50 hover:text-rose-400'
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
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
            isNextToppersLight
              ? 'bg-white dark:bg-[#131F30] border border-[#E5ECE8] dark:border-slate-700 text-[#10B981] dark:text-emerald-300 group-hover:bg-[#EAF8F0] dark:group-hover:bg-[#064E3B] group-hover:border-[#A7F3D0] dark:group-hover:border-[#34D399]/60 group-hover:translate-x-0.5'
              : isOld
              ? 'bg-white/[0.06] border border-white/12 text-slate-300 group-hover:border-sky-400/50 group-hover:bg-sky-500/15 group-hover:text-sky-300'
              : isSudharshan
              ? 'bg-[#141720] border border-amber-500/25 text-zinc-400 group-hover:border-amber-400/60 group-hover:bg-amber-500/15 group-hover:text-amber-300'
              : 'bg-slate-100 border border-slate-200 text-[#5A6275] group-hover:border-sky-300 group-hover:bg-sky-50 group-hover:text-[#1A73E8]'
          }`}
        >
          <ChevronRight className="w-4 h-4 stroke-[2.2]" />
        </span>
      </div>
    </motion.div>
  );
};

export const LecturePreviewRow = React.memo(LecturePreviewRowInner);

