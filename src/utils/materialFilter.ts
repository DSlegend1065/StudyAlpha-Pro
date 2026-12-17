import type { StudyMaterial } from '../types';
import { extractYouTubeId } from './driveUtils';

/**
 * Known fake / placeholder / Rickroll YouTube video IDs that originated in sample prompts or templates.
 */
export const BLOCKED_DUMMY_YOUTUBE_IDS = new Set([
  'dqw4w9wgxcq',
  'aqz-ke-bpkq',
  'jnqxac9ivrw',
  'scmzivxbsi4'
]);

/**
 * Known placeholder Google Drive / fake URL tokens that must never enter the live study catalog.
 */
export const BLOCKED_DUMMY_URL_TOKENS = [
  '1bximvs0xra5nfmdkvbdbzjgmllqptlbs',
  '1bximvs0xra5nfmdkvbdbzjgmuuqptlbs',
  '1xlj77jjon81nu5oxejpoilqri6wjq1nr',
  '1samplehindinotes01',
  '1samplehindivyakaranpdf',
  '1samplephysicsnotes01',
  'example_video_id',
  'example_note_id',
  'paste_your_',
  'paste_real_'
];

const BLOCKED_DUMMY_TITLES = [
  'sample mock lecture',
  'test sample',
  'surdas ke pad - lecture 01 (complete explanation)',
  'ram lakshman parshuram samvad - lecture 02',
  'netaji ka chashma - one shot revision',
  'hindi vyakaran - rachna ke aadhar par vakya bhed pdf',
  'light reflection and refraction - lecture 01',
  'real numbers & euclid division',
  'fundamental theorem of arithmetic'
];

export function isBlockedDummyUrl(rawUrl?: string | null): boolean {
  const url = String(rawUrl || '').trim();
  if (!url) return false;
  const lower = url.toLowerCase();

  for (const token of BLOCKED_DUMMY_URL_TOKENS) {
    if (lower.includes(token)) return true;
  }

  const ytId = extractYouTubeId(url);
  if (ytId && BLOCKED_DUMMY_YOUTUBE_IDS.has(ytId.toLowerCase())) {
    return true;
  }

  return false;
}

/**
 * Allows ONLY genuine human/admin-uploaded study materials and strictly blocks
 * dummy/mock/sample/Rickroll/AI-fabricated placeholder entries.
 */
export function isAllowedUserDriveMaterial(
  mat: Partial<StudyMaterial> | null | undefined
): boolean {
  if (!mat || !mat.id) return false;

  const id = String(mat.id).trim().toLowerCase();
  const title = String(mat.title || '').trim().toLowerCase();
  const driveUrl = String(mat.driveUrl || '').trim();
  const pdfUrl = String(mat.pdfUrl || '').trim();
  const thumbUrl = String(mat.thumbnailUrl || '').trim();

  if (
    isBlockedDummyUrl(driveUrl) ||
    isBlockedDummyUrl(pdfUrl) ||
    isBlockedDummyUrl(thumbUrl)
  ) {
    return false;
  }

  if (
    id.includes('dummy') ||
    id.includes('mock_mat') ||
    id.startsWith('sample_') ||
    id.startsWith('extra_') ||
    id.startsWith('init_') ||
    id.startsWith('yt_') ||
    title.includes('dummy') ||
    title.includes('sample mock lecture') ||
    title.includes('test sample')
  ) {
    return false;
  }

  // Catch legacy sample notepad titles that came with demo YouTube/Drive links
  if (
    BLOCKED_DUMMY_TITLES.some((dummyTitle) => title.includes(dummyTitle)) &&
    (id.startsWith('mat_') || extractYouTubeId(driveUrl) !== null)
  ) {
    // Only reject exact Rickroll/sample titles when URL is YouTube sample or known demo pattern
    if (
      title.includes('surdas ke pad - lecture 01 (complete explanation)') ||
      title.includes('ram lakshman parshuram samvad - lecture 02') ||
      title.includes('netaji ka chashma - one shot revision') ||
      title.includes('hindi vyakaran - rachna ke aadhar par vakya bhed pdf') ||
      title.includes('light reflection and refraction - lecture 01')
    ) {
      return false;
    }
  }

  const primaryUrl = (driveUrl || pdfUrl).trim();
  if (!primaryUrl) return false;

  return true;
}
