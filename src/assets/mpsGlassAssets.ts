import mpsGlassNotesJpg from './images/mps_glass_notes_1794909234008.jpg';
import mpsGlassNotesWebp from './images/mps_glass_notes_1794909234008.webp';
import mpsGlassNotesAvif from './images/mps_glass_notes_1794909234008.avif';

import mpsGlassLectureJpg from './images/mps_glass_lecture_1794909236459.jpg';
import mpsGlassLectureWebp from './images/mps_glass_lecture_1794909236459.webp';
import mpsGlassLectureAvif from './images/mps_glass_lecture_1794909236459.avif';

import mpsGlassQnaJpg from './images/mps_glass_qna_1794909235755.jpg';
import mpsGlassQnaWebp from './images/mps_glass_qna_1794909235755.webp';
import mpsGlassQnaAvif from './images/mps_glass_qna_1794909235755.avif';

import mpsGlassSamplePapersJpg from './images/mps_glass_sample_papers_1794909236452.jpg';
import mpsGlassSamplePapersWebp from './images/mps_glass_sample_papers_1794909236452.webp';
import mpsGlassSamplePapersAvif from './images/mps_glass_sample_papers_1794909236452.avif';

import vaultCornDpJpg from './images/vault_corn_dp_1795066546755.jpg';
import vaultLeaksDpJpg from './images/vault_leaks_dp_1795066547303.jpg';

export interface OptimizedImageSource {
  avif?: string;
  webp?: string;
  fallback: string;
}

export const EXCLUSIVE_VAULT_DPS = {
  corn: vaultCornDpJpg,
  leaks: vaultLeaksDpJpg
} as const;

export const MPS_GLASS_SOURCES: Record<string, OptimizedImageSource> = {
  notes: {
    avif: mpsGlassNotesAvif,
    webp: mpsGlassNotesWebp,
    fallback: mpsGlassNotesJpg
  },
  lecture: {
    avif: mpsGlassLectureAvif,
    webp: mpsGlassLectureWebp,
    fallback: mpsGlassLectureJpg
  },
  qna: {
    avif: mpsGlassQnaAvif,
    webp: mpsGlassQnaWebp,
    fallback: mpsGlassQnaJpg
  },
  sample_papers: {
    avif: mpsGlassSamplePapersAvif,
    webp: mpsGlassSamplePapersWebp,
    fallback: mpsGlassSamplePapersJpg
  }
};

const BUNDLED_MAP = new Map<string, OptimizedImageSource>([
  [mpsGlassNotesJpg, MPS_GLASS_SOURCES.notes],
  [mpsGlassLectureJpg, MPS_GLASS_SOURCES.lecture],
  [mpsGlassQnaJpg, MPS_GLASS_SOURCES.qna],
  [mpsGlassSamplePapersJpg, MPS_GLASS_SOURCES.sample_papers],
  [vaultCornDpJpg, { fallback: vaultCornDpJpg }],
  [vaultLeaksDpJpg, { fallback: vaultLeaksDpJpg }]
]);

const SKIP_PUBLIC_OPTIMIZATION = new Set([
  '/favicon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/liquid-glass-videos-dp.jpg',
  '/liquid-glass-photos-dp.jpg'
]);

export function resolveOptimizedImageSources(src: string): OptimizedImageSource {
  if (!src) return { fallback: '' };

  const bundled = BUNDLED_MAP.get(src);
  if (bundled) return bundled;

  // Local public directory asset (/name.jpg, /name.jpeg, /name.png)
  if (
    src.startsWith('/') &&
    !src.startsWith('/assets/') &&
    !SKIP_PUBLIC_OPTIMIZATION.has(src)
  ) {
    const clean = src.split('?')[0];
    if (/\.(jpe?g|png)$/i.test(clean)) {
      const base = clean.replace(/\.(jpe?g|png)$/i, '');
      return {
        avif: `${base}.avif`,
        webp: `${base}.webp`,
        fallback: src
      };
    }
    if (/\.webp$/i.test(clean)) {
      const base = clean.replace(/\.webp$/i, '');
      return {
        avif: `${base}.avif`,
        webp: src,
        fallback: src
      };
    }
    if (/\.avif$/i.test(clean)) {
      return {
        avif: src,
        fallback: src
      };
    }
  }

  return { fallback: src };
}
