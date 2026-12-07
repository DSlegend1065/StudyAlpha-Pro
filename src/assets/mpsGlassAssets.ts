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
import vaultCornDpWebp from './images/vault_corn_dp_1795066546755.webp';
import vaultCornDpAvif from './images/vault_corn_dp_1795066546755.avif';

import vaultLeaksDpJpg from './images/vault_leaks_dp_1795066547303.jpg';
import vaultLeaksDpWebp from './images/vault_leaks_dp_1795066547303.webp';
import vaultLeaksDpAvif from './images/vault_leaks_dp_1795066547303.avif';

import varomUiProfileJpg from './images/varom_ui_profile_1795856918096.jpg';
import varomUiProfileWebp from './images/varom_ui_profile_1795856918096.webp';
import varomUiProfileAvif from './images/varom_ui_profile_1795856918096.avif';

import oldUiProfileJpg from './images/old_ui_profile_1795856917417.jpg';
import oldUiProfileWebp from './images/old_ui_profile_1795856917417.webp';
import oldUiProfileAvif from './images/old_ui_profile_1795856917417.avif';

import studyMeme1Jpg from './memes/study_meme_1.jpg';
import studyMeme1Webp from './memes/study_meme_1.webp';
import studyMeme1Avif from './memes/study_meme_1.avif';

import batchDpLectureJpg from './images/batch_dp_lecture_1796392705722.jpg';
import batchDpNotesJpg from './images/batch_dp_notes_1796392680665.jpg';
import batchDpQnaJpg from './images/batch_dp_qna_1796392697647.jpg';

export interface OptimizedImageSource {
  avif?: string;
  webp?: string;
  fallback: string;
}

export const EXCLUSIVE_VAULT_DPS = {
  corn: vaultCornDpJpg,
  leaks: vaultLeaksDpJpg
} as const;

export const UI_PROFILE_DPS = {
  varom: varomUiProfileJpg,
  old: oldUiProfileJpg
} as const;

export const MODERN_BATCH_SUBFOLDER_DPS: Record<string, string> = {
  lecture: batchDpLectureJpg,
  notes: batchDpNotesJpg,
  qna: batchDpQnaJpg
};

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
  [vaultCornDpJpg, { avif: vaultCornDpAvif, webp: vaultCornDpWebp, fallback: vaultCornDpJpg }],
  [vaultLeaksDpJpg, { avif: vaultLeaksDpAvif, webp: vaultLeaksDpWebp, fallback: vaultLeaksDpJpg }],
  [varomUiProfileJpg, { avif: varomUiProfileAvif, webp: varomUiProfileWebp, fallback: varomUiProfileJpg }],
  [oldUiProfileJpg, { avif: oldUiProfileAvif, webp: oldUiProfileWebp, fallback: oldUiProfileJpg }],
  [studyMeme1Jpg, { avif: studyMeme1Avif, webp: studyMeme1Webp, fallback: studyMeme1Jpg }],
  [batchDpLectureJpg, { fallback: batchDpLectureJpg }],
  [batchDpNotesJpg, { fallback: batchDpNotesJpg }],
  [batchDpQnaJpg, { fallback: batchDpQnaJpg }],
  [
    '/assets/aistudio/image_379a9d7d_92b7634e.jpg',
    {
      avif: '/study-material-dp.avif',
      webp: '/study-material-dp.webp',
      fallback: '/assets/aistudio/image_379a9d7d_92b7634e.jpg'
    }
  ]
]);

const SKIP_PUBLIC_OPTIMIZATION = new Set([
  '/favicon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/aarambh-batch.jpeg',
  '/aarambh-2-batch-hd.jpg',
  '/udaan-2027-hd.png',
  '/abhay-26-batch.png',
  '/project-45-batch.png'
]);

export function resolveOptimizedImageSources(src: string): OptimizedImageSource {
  if (!src) return { fallback: '' };

  const bundled = BUNDLED_MAP.get(src);
  if (bundled) return bundled;

  // Local public directory asset (/name.jpg, /name.jpeg, /name.png)
  const clean = src.split('?')[0];
  if (
    src.startsWith('/') &&
    !src.startsWith('/assets/') &&
    !src.startsWith('/src/') &&
    !SKIP_PUBLIC_OPTIMIZATION.has(clean)
  ) {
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
