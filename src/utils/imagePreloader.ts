import { MPS_GLASS_SOURCES, resolveOptimizedImageSources } from '../assets/mpsGlassAssets';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';
import { getCachedDeviceProfile } from './deviceAdapter';

const HIGH_PRIORITY_DPS = [
  '/a_polished_high_contrast_futuristic_neon_gaming.png',
  '/aarambh-batch.jpeg',
  '/mps-poster.jpg',
  '/exclusive-content-dp.jpg'
];

const SECONDARY_FOLDER_DPS = [
  '/IMG_20261013_231018.jpg',
  '/IMG_20261013_231032.jpg',
  '/IMG_20261013_231046.jpg',
  '/IMG_20261013_231056.jpg',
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
  MPS_GLASS_SOURCES.notes.fallback,
  MPS_GLASS_SOURCES.lecture.fallback,
  MPS_GLASS_SOURCES.qna.fallback,
  MPS_GLASS_SOURCES.sample_papers.fallback
];

let didPreload = false;
let preferredFormat: 'avif' | 'webp' | 'fallback' | null = null;

function detectSupportedModernFormat(): Promise<'avif' | 'webp' | 'fallback'> {
  if (preferredFormat) return Promise.resolve(preferredFormat);
  if (typeof document === 'undefined') return Promise.resolve('fallback');

  const testImage = (dataUri: string) =>
    new Promise<boolean>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.width > 0 && img.height > 0);
      img.onerror = () => resolve(false);
      img.src = dataUri;
    });

  // Tiny valid 1x1 AVIF and WebP test payloads
  const AVIF_PROBE =
    'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8Wf8B8=';
  const WEBP_PROBE =
    'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

  return testImage(AVIF_PROBE).then((supportsAvif) => {
    if (supportsAvif) {
      preferredFormat = 'avif';
      return 'avif';
    }
    return testImage(WEBP_PROBE).then((supportsWebp) => {
      preferredFormat = supportsWebp ? 'webp' : 'fallback';
      return preferredFormat;
    });
  });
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
    if (!fastest) return;
    const img = new Image();
    img.decoding = highPriority ? 'sync' : 'async';
    (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = highPriority ? 'high' : 'low';
    img.src = fastest;
    if (typeof img.decode === 'function') {
      img.decode().catch(() => {});
    }
  });
}

export function warmUpAllFolderDps(): void {
  if (didPreload || typeof window === 'undefined') return;
  didPreload = true;

  const deviceProfile = getCachedDeviceProfile();

  detectSupportedModernFormat().then((format) => {
    // Immediately warm up viewport/batch cards in optimal AVIF/WebP format
    warmBatch(HIGH_PRIORITY_DPS, format, true);

    // Respect Save-Data or low-end devices: skip aggressive off-screen prefetch
    // so IntersectionObserver loads off-screen folders strictly on demand.
    if (deviceProfile.saveData || deviceProfile.isLowEnd) {
      return;
    }

    const runSecondaryWaves = () => {
      const { prefetchBatchSize } = getRuntimeOptimizationState();
      const step = Math.max(2, prefetchBatchSize || 4);
      let index = 0;

      const loadNext = () => {
        if (index >= SECONDARY_FOLDER_DPS.length) return;
        const batch = SECONDARY_FOLDER_DPS.slice(index, index + step);
        index += step;
        warmBatch(batch, format, false);
        if (index < SECONDARY_FOLDER_DPS.length) {
          window.setTimeout(loadNext, 75);
        }
      };
      loadNext();
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(runSecondaryWaves, { timeout: 350 });
    } else {
      window.setTimeout(runSecondaryWaves, 150);
    }
  });
}
