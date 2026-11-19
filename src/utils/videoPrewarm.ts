import { StudyMaterial } from '../types';
import {
  isKnownVideoUrl,
  normalizeMeshOrProxyUrl,
  resolveMediaUrl,
  withStreamProxyBase
} from './driveUtils';

const PREWARMED_KEY_TIMESTAMPS = new Map<string, number>();
const PREWARM_TTL_MS = 60 * 1000;

function shouldSkipPrewarm(key: string): boolean {
  const now = Date.now();
  const prev = PREWARMED_KEY_TIMESTAMPS.get(key);
  if (prev && now - prev < PREWARM_TTL_MS) return true;
  PREWARMED_KEY_TIMESTAMPS.set(key, now);
  if (PREWARMED_KEY_TIMESTAMPS.size > 120) {
    const oldest = PREWARMED_KEY_TIMESTAMPS.keys().next().value;
    if (oldest) PREWARMED_KEY_TIMESTAMPS.delete(oldest);
  }
  return false;
}

/**
 * Quietly warms metadata + first byte slice on server RAM LRU and browser cache
 * so tapping a lecture card starts playback instantaneously (<150ms like YouTube).
 */
export function prewarmVideoMaterial(mat: StudyMaterial): void {
  if (typeof window === 'undefined' || !mat) return;
  const rawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
  const sub = (mat.subFolderId || '').trim().toLowerCase();
  if (sub === 'photos' || mat.type === 'photo') return;

  const isVideo =
    mat.type === 'video' ||
    sub === 'lecture' ||
    sub === 'corn' ||
    sub === 'leaks' ||
    Boolean(mat.meshStreamUrl) ||
    isKnownVideoUrl(rawUrl);

  if (!isVideo) return;

  const meshUrl = normalizeMeshOrProxyUrl(mat.meshStreamUrl);
  if (meshUrl) {
    if (shouldSkipPrewarm(`mesh:${meshUrl}`)) return;
    fetch(meshUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-65535' },
      cache: 'force-cache',
      priority: 'low' as RequestPriority
    })
      .then((r) => r.body?.cancel().catch(() => {}))
      .catch(() => {});
    return;
  }

  const media = resolveMediaUrl(rawUrl);
  if (media.type === 'cloudfile' && media.streamUrl) {
    if (shouldSkipPrewarm(`cloud:${media.streamUrl}`)) return;
    fetch(media.streamUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-65535' },
      cache: 'force-cache',
      priority: 'low' as RequestPriority
    })
      .then((r) => r.body?.cancel().catch(() => {}))
      .catch(() => {});
    return;
  }

  if (media.type === 'gdrive' && !media.isFolder && media.fileId) {
    if (shouldSkipPrewarm(`gdrive:${media.fileId}`)) return;
    const rk = media.resourceKey ? `&rk=${encodeURIComponent(media.resourceKey)}` : '';
    const streamUrl = withStreamProxyBase(
      `/api/media/gdrive-stream/${encodeURIComponent(media.fileId)}?kind=video${rk}`
    );
    fetch(streamUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-1023' },
      priority: 'low' as RequestPriority
    })
      .then((r) => r.body?.cancel().catch(() => {}))
      .catch(() => {});
    return;
  }

  if (media.isDirectVideo && media.streamUrl && !media.streamUrl.startsWith('blob:')) {
    if (shouldSkipPrewarm(`ext:${media.streamUrl}`)) return;
    if (/\.m3u8(?:$|\?)/i.test(media.streamUrl) || media.streamUrl.includes('/api/media/hls-manifest')) {
      fetch(media.streamUrl, { method: 'GET', priority: 'low' as RequestPriority })
        .then((r) => r.body?.cancel().catch(() => {}))
        .catch(() => {});
      return;
    }
    fetch(media.streamUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-65535' },
      cache: 'force-cache',
      priority: 'low' as RequestPriority
    })
      .then((r) => r.body?.cancel().catch(() => {}))
      .catch(() => {});
  }
}

/**
 * Warms the first 2 visible lectures when entering a folder so the very first click plays instantly.
 */
export function prewarmTopVisibleVideos(materials: StudyMaterial[], count = 2): void {
  if (!Array.isArray(materials) || materials.length === 0) return;
  for (let i = 0; i < Math.min(count, materials.length); i++) {
    prewarmVideoMaterial(materials[i]);
  }
}
