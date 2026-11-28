import {
  EXCLUSIVE_VAULT_DPS,
  MPS_GLASS_SOURCES,
  UI_PROFILE_DPS,
  resolveOptimizedImageSources
} from '../assets/mpsGlassAssets';
import { isSlowConnection } from './networkAdaptation';

const HIGH_PRIORITY_DPS = [
  '/a_polished_high_contrast_futuristic_neon_gaming.png',
  '/aarambh-batch.jpeg',
  '/mps-poster.jpg',
  '/exclusive-content-dp.jpg',
  '/assets/aistudio/image_379a9d7d_92b7634e.jpg',
  '/IMG_20261013_231018.jpg',
  '/IMG_20261013_231032.jpg',
  '/IMG_20261013_231046.jpg',
  '/IMG_20261013_231056.jpg',
  MPS_GLASS_SOURCES.notes.fallback,
  MPS_GLASS_SOURCES.lecture.fallback,
  MPS_GLASS_SOURCES.qna.fallback,
  MPS_GLASS_SOURCES.sample_papers.fallback,
  UI_PROFILE_DPS.varom,
  UI_PROFILE_DPS.old
];

const SECONDARY_FOLDER_DPS = [
  '/IMG_20261013_231121.jpg',
  '/IMG_20261013_231153.jpg',
  '/IMG_20261013_231204.jpg',
  '/IMG_20261013_231215.jpg',
  '/1792097294962.png',
  '/notes-dp.jpg',
  '/lecture-dp.jpg',
  '/dpp-dp.jpg',
  '/test-dp.jpg',
  '/module-dp.jpg',
  '/acp-dp.jpg',
  '/liquid-glass-videos-dp.jpg',
  '/liquid-glass-photos-dp.jpg',
  EXCLUSIVE_VAULT_DPS.corn,
  EXCLUSIVE_VAULT_DPS.leaks
];

let didPreload = false;
let preferredFormat: 'avif' | 'webp' | 'fallback' | null = null;

// Keep strong references to decoded Image objects in RAM so the browser never evicts folder DP bitmaps
const PINNED_IMAGES = new Map<string, HTMLImageElement>();
const WARM_IMAGE_SOURCES = new Set<string>();

function normalizeKey(src: string): string {
  return (src || '').split('?')[0].trim();
}

export function markImageWarmInMemory(src: string): void {
  if (!src) return;
  const clean = normalizeKey(src);
  WARM_IMAGE_SOURCES.add(src);
  WARM_IMAGE_SOURCES.add(clean);
  const resolved = resolveOptimizedImageSources(src);
  if (resolved.fallback) WARM_IMAGE_SOURCES.add(normalizeKey(resolved.fallback));
  if (resolved.webp) WARM_IMAGE_SOURCES.add(normalizeKey(resolved.webp));
  if (resolved.avif) WARM_IMAGE_SOURCES.add(normalizeKey(resolved.avif));
}

export function isImageWarmInMemory(src: string): boolean {
  if (!src) return false;
  const clean = normalizeKey(src);
  if (WARM_IMAGE_SOURCES.has(src) || WARM_IMAGE_SOURCES.has(clean)) {
    return true;
  }
  const resolved = resolveOptimizedImageSources(src);
  return Boolean(
    (resolved.avif && WARM_IMAGE_SOURCES.has(normalizeKey(resolved.avif))) ||
      (resolved.webp && WARM_IMAGE_SOURCES.has(normalizeKey(resolved.webp))) ||
      (resolved.fallback && WARM_IMAGE_SOURCES.has(normalizeKey(resolved.fallback)))
  );
}

/**
 * Synchronous 0ms format probe so DP warming begins on frame 0 without awaiting async Image probes.
 * Chromium/Firefox/Safari >=14 all support WebP synchronously via canvas check; AVIF is verified in background.
 */
function detectSupportedModernFormatSync(): 'avif' | 'webp' | 'fallback' {
  if (preferredFormat) return preferredFormat;
  if (typeof document === 'undefined') return 'fallback';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    if (canvas.toDataURL('image/avif').startsWith('data:image/avif')) {
      preferredFormat = 'avif';
      return 'avif';
    }
    if (canvas.toDataURL('image/webp').startsWith('data:image/webp')) {
      preferredFormat = 'webp';
      return 'webp';
    }
  } catch {
    // Ignore canvas probe failures
  }
  return 'webp';
}

function upgradeAvifDetectionInBackground(): void {
  if (typeof document === 'undefined' || preferredFormat === 'avif') return;
  const AVIF_PROBE =
    'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8Wf8B8=';
  const probeImg = new Image();
  probeImg.onload = () => {
    if (probeImg.width > 0 && probeImg.height > 0) {
      preferredFormat = 'avif';
    }
  };
  probeImg.src = AVIF_PROBE;
}

function pickFastestUrl(src: string, format: 'avif' | 'webp' | 'fallback'): string {
  const sources = resolveOptimizedImageSources(src);
  if (format === 'avif' && sources.avif) return sources.avif;
  if (format === 'webp' && sources.webp) return sources.webp;
  return sources.fallback;
}

function warmBatch(urls: string[], format: 'avif' | 'webp' | 'fallback', highPriority = false) {
  urls.forEach((rawSrc) => {
    const fastest = pickFastestUrl(rawSrc, format);
    if (!fastest || PINNED_IMAGES.has(fastest)) {
      if (fastest && PINNED_IMAGES.has(fastest)) {
        markImageWarmInMemory(rawSrc);
      }
      return;
    }

    const img = new Image();
    img.decoding = highPriority ? 'sync' : 'async';
    (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = highPriority ? 'high' : 'low';
    img.onload = () => {
      markImageWarmInMemory(rawSrc);
      markImageWarmInMemory(fastest);
    };
    img.onerror = () => {
      // Fallback gracefully to the base JPG/PNG if a modern variant failed to fetch
      const resolved = resolveOptimizedImageSources(rawSrc);
      if (resolved.fallback && fastest !== resolved.fallback && !PINNED_IMAGES.has(resolved.fallback)) {
        const fbImg = new Image();
        fbImg.decoding = 'async';
        fbImg.onload = () => {
          markImageWarmInMemory(rawSrc);
          markImageWarmInMemory(resolved.fallback);
        };
        fbImg.src = resolved.fallback;
        PINNED_IMAGES.set(resolved.fallback, fbImg);
      }
    };
    img.src = fastest;
    PINNED_IMAGES.set(fastest, img);

    if (img.complete && img.naturalWidth > 0) {
      markImageWarmInMemory(rawSrc);
      markImageWarmInMemory(fastest);
    } else if (typeof img.decode === 'function') {
      img
        .decode()
        .then(() => {
          markImageWarmInMemory(rawSrc);
          markImageWarmInMemory(fastest);
        })
        .catch(() => {});
    }
  });
}

export function warmUpAllFolderDps(): void {
  if (didPreload || typeof window === 'undefined') return;
  didPreload = true;

  const format = detectSupportedModernFormatSync();
  upgradeAvifDetectionInBackground();

  // Warm visible root & hero folder DPs immediately on frame 0
  warmBatch(HIGH_PRIORITY_DPS, format, true);

  // On slower connections, stagger secondary subfolder DPs slightly so active route data & root DPs paint first
  const scheduleSecondary = () => {
    warmBatch(SECONDARY_FOLDER_DPS, preferredFormat || format, false);
  };

  if (isSlowConnection()) {
    window.setTimeout(scheduleSecondary, 450);
  } else {
    scheduleSecondary();
  }
}

// Kick off warmup as soon as this module is imported so DPs are already decoded before user navigation
if (typeof window !== 'undefined') {
  warmUpAllFolderDps();
}
