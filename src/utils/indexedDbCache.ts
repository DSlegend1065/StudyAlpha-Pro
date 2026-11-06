/**
 * IndexedDB High-Performance Cache Layer
 * Stores lectures, study materials, and document metadata locally
 * Provides instantaneous availability on app load with zero network or API wait time.
 */

import { StudyMaterial } from '../types';

const DB_NAME = 'StudyAlphaProCacheDB_v1';
const DB_VERSION = 1;
const STORE_MATERIALS = 'materials_cache';
const STORE_META = 'metadata_cache';

interface CacheMetadata {
  key: string;
  updatedAt: string;
  count: number;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_MATERIALS)) {
          db.createObjectStore(STORE_MATERIALS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        console.warn('IndexedDB failed to open, falling back to localStorage');
        resolve(null);
      };
    } catch (e) {
      console.warn('IndexedDB initialization exception:', e);
      resolve(null);
    }
  });
}

/**
 * Loads all cached materials from IndexedDB instantly
 */
export async function getCachedMaterialsFromIndexedDB(): Promise<StudyMaterial[]> {
  try {
    const db = await openDatabase();
    if (!db) return [];

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_MATERIALS, 'readonly');
        const store = tx.objectStore(STORE_MATERIALS);
        const req = store.getAll();

        req.onsuccess = () => {
          resolve(Array.isArray(req.result) ? req.result : []);
        };

        req.onerror = () => {
          resolve([]);
        };
      } catch (err) {
        console.warn('IndexedDB read error:', err);
        resolve([]);
      }
    });
  } catch (err) {
    console.warn('IndexedDB get error:', err);
    return [];
  }
}

/**
 * Saves all active study materials & lectures to IndexedDB with batch transaction
 */
export async function saveMaterialsToIndexedDB(materials: StudyMaterial[]): Promise<boolean> {
  if (!Array.isArray(materials)) return false;

  try {
    const db = await openDatabase();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction([STORE_MATERIALS, STORE_META], 'readwrite');
        const materialsStore = tx.objectStore(STORE_MATERIALS);
        const metaStore = tx.objectStore(STORE_META);

        materialsStore.clear();

        for (const item of materials) {
          if (item && item.id) {
            materialsStore.put(item);
          }
        }

        const meta: CacheMetadata = {
          key: 'library_state',
          updatedAt: new Date().toISOString(),
          count: materials.length
        };
        metaStore.put(meta);

        tx.oncomplete = () => {
          resolve(true);
        };

        tx.onerror = () => {
          resolve(false);
        };
      } catch (err) {
        console.warn('IndexedDB write transaction error:', err);
        resolve(false);
      }
    });
  } catch (err) {
    console.warn('IndexedDB save error:', err);
    return false;
  }
}

/**
 * Retrieves cache metadata including last synced timestamp and count
 */
export async function getCacheMetadataFromIndexedDB(): Promise<CacheMetadata | null> {
  try {
    const db = await openDatabase();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_META, 'readonly');
        const store = tx.objectStore(STORE_META);
        const req = store.get('library_state');

        req.onsuccess = () => {
          resolve(req.result || null);
        };

        req.onerror = () => {
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}
