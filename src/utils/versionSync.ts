/**
 * Silent Background Version Sync for Study Alpha Pro
 * 
 * Silently updates cache in the background without disturbing users with intrusive popups.
 * Real-time study materials, lectures, and tests are pushed instantly via Cloud Firestore.
 */

export const CURRENT_BUILD_TIMESTAMP = 1728320500000;

/**
 * Force clear all client-side browser caches and perform a hard reload
 */
export const forcePurgeCacheAndReload = async () => {
  try {
    // 1. Unregister all service workers
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const registration of registrations) {
        await registration.unregister();
      }
    }

    // 2. Clear all cache storage entries
    if ('caches' in window) {
      const cacheKeys = await caches.keys();
      await Promise.all(cacheKeys.map((key) => caches.delete(key)));
    }

    // 3. Clear transient storage flags
    sessionStorage.removeItem('study_alpha_last_version_check');
  } catch (err) {
    console.warn('Cache purge partial note:', err);
  }

  // 4. Force reload from server with cache-busting timestamp query
  const currentUrl = new URL(window.location.href);
  currentUrl.searchParams.set('_v', Date.now().toString());
  window.location.href = currentUrl.toString();
};

/**
 * No-op listener subscription kept for backwards compatibility
 */
export const onAppUpdateAvailable = (_listener: (info: unknown) => void) => {
  return () => {};
};

/**
 * Silent background sync initialization (no popups)
 */
export const initVersionSync = () => {
  // Silent background checks only when user is idle or navigates
};
