/**
 * High-speed image preloader utility.
 * Immediately warms up the browser image cache and decodes images in memory
 * so that they paint instantly on screen with zero delay.
 */

const CRITICAL_IMAGES = [
  '/a_polished_high_contrast_futuristic_neon_gaming.png',
  '/Girl.jpg',
  '/aarambh-batch.jpeg',
];

const preloadedSet = new Set<string>();

/**
 * Asynchronously decode and cache an image into the browser's GPU/render cache
 */
export function preloadImageFast(src: string): Promise<void> {
  if (!src || preloadedSet.has(src)) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const img = new Image();
    
    const finish = () => {
      preloadedSet.add(src);
      resolve();
    };

    img.onload = finish;
    img.onerror = finish;
    img.src = src;

    if (typeof img.decode === 'function') {
      img.decode().then(finish).catch(finish);
    }
  });
}

/**
 * Preload all critical static application images immediately
 */
export function preloadAllCriticalImages(): void {
  // Preload critical assets immediately
  CRITICAL_IMAGES.forEach((url) => {
    preloadImageFast(url);
  });
}

/**
 * Preload dynamic images (such as custom avatars, thumbnails, or user-provided item URLs)
 */
export function preloadBatchImages(urls: (string | undefined | null)[]): void {
  urls.forEach((u) => {
    if (u && typeof u === 'string' && u.trim().length > 0) {
      preloadImageFast(u.trim());
    }
  });
}

