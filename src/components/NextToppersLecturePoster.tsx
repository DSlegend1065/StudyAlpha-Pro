import React, { useMemo } from 'react';

interface NextToppersLecturePosterProps {
  title: string;
  chapter?: string;
  subjectLabel: string;
  teacher: string;
  batchLabel: string;
  lectureBadge: string | null;
  isAbhay: boolean;
  index: number;
}

/**
 * Strips file extensions, batch boilerplate, and duplicate lecture prefixes so the
 * poster headline displays the crisp topic name cleanly.
 */
function buildPosterHeadline(rawTitle: string, chapter?: string): string {
  let clean = (rawTitle || '').trim();
  clean = clean.replace(/\.(mp4|mkv|webm|mov|m4v|avi)$/i, '');
  clean = clean.replace(
    /\b(next\s*toppers|abhay\s*batch\s*202\d?|abhay\s*202\d?|aarambh\s*202\d?|class\s*10(?:th)?)\b/gi,
    ''
  );
  clean = clean.replace(
    /^\s*(?:lec(?:ture)?|l|part|ep|episode)\s*[-#:.]?\s*0*\d{1,3}\s*[-:|–—]?\s*/i,
    ''
  );
  clean = clean.replace(/^[\s\-:|–—•]+|[\s\-:|–—•]+$/g, '').replace(/\s+/g, ' ').trim();

  if (clean.length >= 3) {
    return clean;
  }

  const fallbackChapter = (chapter || '').trim();
  if (fallbackChapter && !['general', 'study notes'].includes(fallbackChapter.toLowerCase())) {
    return fallbackChapter;
  }
  return rawTitle.trim() || 'Lecture';
}

function resolveFacultyPortrait(teacher: string, subjectLabel: string): string | null {
  const combined = `${teacher} ${subjectLabel}`.toLowerCase();
  if (combined.includes('prashant') || combined.includes('science') || combined.includes('physics') || combined.includes('chem') || combined.includes('bio')) {
    return '/covers/nt/teacher_prashant.jpg';
  }
  if (combined.includes('shobhit') || combined.includes('math')) {
    return '/covers/nt/teacher_shobhit.jpg';
  }
  if (combined.includes('digraj') || combined.includes('social') || combined.includes('sst') || combined.includes('history') || combined.includes('geography')) {
    return '/covers/nt/teacher_digraj.jpg';
  }
  return null;
}

const NextToppersLecturePosterInner: React.FC<NextToppersLecturePosterProps> = ({
  title,
  chapter,
  subjectLabel,
  teacher,
  batchLabel,
  lectureBadge,
  isAbhay,
  index
}) => {
  const headline = useMemo(() => buildPosterHeadline(title, chapter), [title, chapter]);
  const portraitSrc = useMemo(
    () => resolveFacultyPortrait(teacher, subjectLabel),
    [teacher, subjectLabel]
  );

  const isShortHeadline = headline.length <= 14;
  const topTag = lectureBadge || `L-${String(index + 1).padStart(2, '0')}`;
  const isFacultyNamed = teacher && !teacher.toLowerCase().includes('next toppers');
  const footerCaption = isFacultyNamed ? teacher : `${subjectLabel} · ${batchLabel}`;

  // Authentic Abhay crimson-red fire backdrop vs Aarambh emerald-teal backdrop
  const bgStyle: React.CSSProperties = isAbhay
    ? {
        background:
          'radial-gradient(ellipse 90% 85% at 35% 48%, #a80c10 0%, #640407 52%, #240103 84%, #0d0001 100%)'
      }
    : {
        background:
          'radial-gradient(ellipse 90% 85% at 35% 48%, #0f766e 0%, #08484b 52%, #031e24 84%, #010b0e 100%)'
      };

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none flex flex-col justify-between p-2 sm:p-2.5"
      style={bgStyle}
    >
      {/* Real Next Toppers Educator Portrait blended cleanly on the right (Science, Maths, SST) */}
      {portraitSrc && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[44%] overflow-hidden"
        >
          <img
            src={portraitSrc}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top scale-[1.06]"
          />
          {/* Smooth left-side feather blend into Abhay crimson / Aarambh teal poster */}
          <div
            className="absolute inset-0"
            style={{
              background: isAbhay
                ? 'linear-gradient(90deg, #640407 0%, rgba(100,4,7,0.72) 24%, rgba(100,4,7,0.12) 55%, rgba(0,0,0,0.22) 100%)'
                : 'linear-gradient(90deg, #08484b 0%, rgba(8,72,75,0.74) 24%, rgba(8,72,75,0.12) 55%, rgba(0,0,0,0.25) 100%)'
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
        </div>
      )}

      {/* Subtle distressed light highlight & inner shadow vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage: isAbhay
            ? 'linear-gradient(128deg, rgba(255,214,102,0.18) 0%, transparent 45%, rgba(0,0,0,0.45) 100%)'
            : 'linear-gradient(128deg, rgba(52,211,153,0.18) 0%, transparent 45%, rgba(0,0,0,0.45) 100%)'
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ boxShadow: 'inset 0 0 18px rgba(0, 0, 0, 0.65)' }}
      />

      {/* Top Row: CLASS 10th / Lecture Index Badge + Next Toppers Chevron Mark */}
      <div className="relative z-10 flex items-center justify-between gap-1">
        <div className="inline-flex items-center gap-1 min-w-0">
          <span
            className={`px-1.5 py-[1.5px] rounded-[4px] text-[8px] sm:text-[9px] font-black tracking-wider uppercase leading-none tabular-nums ${
              isAbhay
                ? 'bg-[#FBBF24] text-[#1a0404] shadow-[0_1px_6px_rgba(251,191,36,0.4)]'
                : 'bg-[#00C896] text-[#021c18] shadow-[0_1px_6px_rgba(0,200,150,0.4)]'
            }`}
          >
            {topTag}
          </span>
          <span className="hidden sm:inline text-[7.5px] font-extrabold uppercase tracking-wider text-white/85 drop-shadow">
            {isAbhay ? 'ABHAY 10TH' : 'CLASS 10TH'}
          </span>
        </div>

        <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-black/45 backdrop-blur-xs text-[6.5px] sm:text-[7.5px] font-extrabold tracking-tight text-white/95">
          <span className="leading-none">
            Next<span className="text-[#00C896]">Toppers</span>
          </span>
          <svg
            width="9"
            height="9"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M3 2.5L8.5 8L3 13.5H6.4L11.9 8L6.4 2.5H3Z" fill="#00C896" />
            <path d="M7.6 2.5L13.1 8L7.6 13.5H10.5L15.6 8L10.5 2.5H7.6Z" fill="#34D399" />
          </svg>
        </span>
      </div>

      {/* Center Bold Next Toppers Yellow-White Impact Headline (left-aligned when portrait present) */}
      <div
        className={`relative z-10 my-auto ${
          portraitSrc ? 'pr-[38%] text-left' : 'px-0.5 text-center'
        }`}
      >
        <span
          className={`block font-black italic uppercase tracking-[-0.02em] leading-[1.06] line-clamp-2 bg-gradient-to-b from-[#FFFDF2] via-[#FDE047] to-[#F59E0B] bg-clip-text text-transparent drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)] ${
            isShortHeadline
              ? portraitSrc
                ? 'text-[10px] sm:text-[12px]'
                : 'text-[11px] sm:text-[13.5px]'
              : portraitSrc
              ? 'text-[8.8px] sm:text-[10.5px]'
              : 'text-[9.5px] sm:text-[11.5px]'
          }`}
        >
          {headline}
        </span>
      </div>

      {/* Bottom Caption: Educator Name & Subject */}
      <div className="relative z-10 flex items-center justify-between gap-1 pr-9 sm:pr-11">
        <span className="truncate text-[7px] sm:text-[8px] font-bold tracking-wide text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          {footerCaption}
        </span>
      </div>
    </div>
  );
};

export const NextToppersLecturePoster = React.memo(NextToppersLecturePosterInner);
