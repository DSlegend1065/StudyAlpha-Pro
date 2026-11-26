import { db } from '../firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const CHUNK_CHAR_SIZE = 450000; // ~450 KB per Firestore chunk document (well below 800 KB rule & 1 MB limit)
const IDB_NAME = 'sapro_cloud_files_idb_v1';
const IDB_STORE = 'files';

const memoryObjectUrlCache = new Map<string, string>();
const memoryBlobCache = new Map<string, Blob>();
const inflightResolves = new Map<
  string,
  Promise<{ objectUrl: string; mimeType: string; fileType: 'video' | 'photo' | 'pdf' }>
>();

function parseCloudFileDescriptor(cloudUrl: string): {
  fileId: string;
  mimeType: string;
  totalChunks: number;
  rawType: string;
} {
  const clean = cloudUrl.trim();
  const withoutScheme = clean.replace(/^cloudfile:\/\//i, '');
  const [rawFileId, queryString = ''] = withoutScheme.split('?');
  const fileId = rawFileId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const params = new URLSearchParams(queryString);
  return {
    fileId,
    mimeType: params.get('mime') || 'application/pdf',
    totalChunks: parseInt(params.get('chunks') || '0', 10),
    rawType: params.get('type') || ''
  };
}

export function getCloudFileObjectUrlSync(cloudUrl?: string | null): {
  objectUrl: string;
  mimeType: string;
  fileType: 'video' | 'photo' | 'pdf';
} | null {
  if (!cloudUrl || !isCloudFileUrl(cloudUrl)) return null;
  const { fileId, mimeType, rawType } = parseCloudFileDescriptor(cloudUrl);
  const inferType = (mime: string): 'video' | 'photo' | 'pdf' => {
    if (rawType === 'video' || mime.startsWith('video/')) return 'video';
    if (rawType === 'photo' || mime.startsWith('image/')) return 'photo';
    return 'pdf';
  };

  const cachedUrl = memoryObjectUrlCache.get(fileId);
  if (cachedUrl) {
    const cachedBlob = memoryBlobCache.get(fileId);
    const finalMime = cachedBlob?.type || mimeType;
    return { objectUrl: cachedUrl, mimeType: finalMime, fileType: inferType(finalMime) };
  }

  const cachedBlob = memoryBlobCache.get(fileId);
  if (cachedBlob) {
    const finalMime = cachedBlob.type || mimeType;
    const objUrl = URL.createObjectURL(cachedBlob);
    memoryObjectUrlCache.set(fileId, objUrl);
    return { objectUrl: objUrl, mimeType: finalMime, fileType: inferType(finalMime) };
  }

  return null;
}

function openCloudFilesIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getBlobFromIdb(fileId: string): Promise<Blob | null> {
  const database = await openCloudFilesIdb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(fileId);
      getReq.onsuccess = () => {
        const res = getReq.result;
        resolve(res instanceof Blob ? res : null);
      };
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveBlobToIdb(fileId: string, blob: Blob): Promise<void> {
  const database = await openCloudFilesIdb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(blob, fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function formatFileBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function isCloudFileUrl(url?: string | null): boolean {
  return Boolean(url && url.trim().startsWith('cloudfile://'));
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file from device'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses an image file onto a canvas so photos/thumbnails load and sync rapidly across all devices.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension: number = 1080,
  quality: number = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawDataUrl = String(ev.target?.result || '');
      if (!rawDataUrl) {
        reject(new Error('Empty image data'));
        return;
      }
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width || 800;
        let h = img.height || 600;
        if (w > maxDimension || h > maxDimension) {
          if (w > h) {
            h = Math.round((h * maxDimension) / w);
            w = maxDimension;
          } else {
            w = Math.round((w * maxDimension) / h);
            h = maxDimension;
          }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64Data: string, mimeType: string): Blob {
  const byteString = window.atob(base64Data);
  const len = byteString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

/**
 * Uploads a local file (Photo, PDF, or Document) from the user's device directly
 * into Cloud Firestore (`cloudFiles` collection) in chunks so it goes live to every device in real time.
 */
export async function uploadFileToCloudFirestore(
  file: File,
  onProgress?: (percent: number, statusText: string) => void
): Promise<{
  cloudUrl: string;
  sizeFormatted: string;
  fileType: 'video' | 'photo' | 'pdf';
}> {
  const sizeFormatted = formatFileBytes(file.size);
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v)$/i.test(file.name);
  const fileType: 'video' | 'photo' | 'pdf' = isVideo ? 'video' : isImage ? 'photo' : 'pdf';

  // Fast path for images/photos: compress to a clean JPEG data URL (< 220 KB) so it fits directly in studyMaterials
  if (isImage) {
    onProgress?.(25, 'Optimizing photo for instant cross-device sync...');
    const compressedDataUrl = await compressImageFileToDataUrl(file, 1080, 0.8);
    if (compressedDataUrl.length <= 380000) {
      onProgress?.(100, 'Photo ready for live cloud sync!');
      return {
        cloudUrl: compressedDataUrl,
        sizeFormatted,
        fileType: 'photo'
      };
    }
  }

  // Max practical size for Firestore chunked upload (~25 MB)
  const MAX_BYTES = 26 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    throw new Error(
      `File is ${sizeFormatted} (over 25 MB direct cloud limit). For large full-length videos, please host the video externally and paste the link.`
    );
  }

  onProgress?.(5, 'Reading file from device...');
  const fullDataUrl = await readFileAsDataUrl(file);
  const commaIdx = fullDataUrl.indexOf(',');
  const header = commaIdx >= 0 ? fullDataUrl.slice(0, commaIdx) : '';
  const base64Body = commaIdx >= 0 ? fullDataUrl.slice(commaIdx + 1) : fullDataUrl;
  const mimeMatch = header.match(/data:([^;]+);/);
  const mimeType =
    mimeMatch?.[1] ||
    file.type ||
    (isVideo ? 'video/mp4' : isImage ? 'image/jpeg' : 'application/pdf');

  // If the entire file is tiny (<= 300 KB base64) and is a photo/PDF, it can also be stored as chunks for reliability
  const fileId = `cf_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const totalChunks = Math.max(1, Math.ceil(base64Body.length / CHUNK_CHAR_SIZE));

  // Cache local Blob in IndexedDB + memory immediately for the uploader
  await saveBlobToIdb(fileId, file).catch(() => {});
  memoryBlobCache.set(fileId, file);
  const localObjUrl = URL.createObjectURL(file);
  memoryObjectUrlCache.set(fileId, localObjUrl);

  // 1. Write metadata document
  onProgress?.(10, `Uploading to Cloud (0/${totalChunks} chunks)...`);
  await setDoc(doc(db, 'cloudFiles', `${fileId}_meta`), {
    fileId,
    fileName: file.name.slice(0, 200),
    mimeType: mimeType.slice(0, 100),
    totalChunks,
    byteSize: file.size,
    createdAt: new Date().toISOString()
  });

  // 2. Upload chunks in parallel batches of 3 for fast throughput
  const batchSize = 3;
  for (let i = 0; i < totalChunks; i += batchSize) {
    const batchPromises: Promise<void>[] = [];
    for (let j = i; j < Math.min(i + batchSize, totalChunks); j++) {
      const chunkStr = base64Body.slice(j * CHUNK_CHAR_SIZE, (j + 1) * CHUNK_CHAR_SIZE);
      const chunkDocId = `${fileId}_chunk_${j}`;
      batchPromises.push(
        setDoc(doc(db, 'cloudFiles', chunkDocId), {
          fileId,
          chunkIndex: j,
          totalChunks,
          data: chunkStr
        })
      );
    }
    await Promise.all(batchPromises);
    const doneCount = Math.min(i + batchSize, totalChunks);
    const pct = Math.min(98, Math.round(10 + (doneCount / totalChunks) * 88));
    onProgress?.(pct, `Uploading live to Cloud (${doneCount}/${totalChunks})...`);
  }

  onProgress?.(100, 'File uploaded live to Cloud!');

  const cloudUrl = `cloudfile://${fileId}?mime=${encodeURIComponent(mimeType)}&chunks=${totalChunks}&type=${fileType}&name=${encodeURIComponent(
    file.name.slice(0, 80)
  )}`;

  return {
    cloudUrl,
    sizeFormatted,
    fileType
  };
}

/**
 * Resolves a `cloudfile://{fileId}...` URL on ANY device by fetching and reassembling chunks
 * from Cloud Firestore (`cloudFiles`) and returning a native playable `blob:` URL.
 */
export async function resolveCloudFileToObjectUrl(
  cloudUrl: string,
  onProgress?: (percent: number) => void,
  forceNewObjectUrl: boolean = false
): Promise<{ objectUrl: string; mimeType: string; fileType: 'video' | 'photo' | 'pdf' }> {
  const descriptor = parseCloudFileDescriptor(cloudUrl);
  const { fileId, rawType } = descriptor;
  let { mimeType, totalChunks } = descriptor;

  const inferType = (mime: string): 'video' | 'photo' | 'pdf' => {
    if (rawType === 'video' || mime.startsWith('video/')) return 'video';
    if (rawType === 'photo' || mime.startsWith('image/')) return 'photo';
    return 'pdf';
  };

  if (forceNewObjectUrl) {
    memoryObjectUrlCache.delete(fileId);
  }

  // 1. Check in-memory ObjectURL / Blob cache synchronously
  if (!forceNewObjectUrl) {
    const syncHit = getCloudFileObjectUrlSync(cloudUrl);
    if (syncHit) {
      onProgress?.(100);
      return syncHit;
    }
  } else {
    const memBlob = memoryBlobCache.get(fileId);
    if (memBlob) {
      const finalMime = memBlob.type || mimeType;
      const objUrl = URL.createObjectURL(memBlob);
      memoryObjectUrlCache.set(fileId, objUrl);
      onProgress?.(100);
      return { objectUrl: objUrl, mimeType: finalMime, fileType: inferType(finalMime) };
    }
  }

  // Share an existing inflight download between prefetch and user tap
  const existingPromise = inflightResolves.get(fileId);
  if (existingPromise) {
    return existingPromise;
  }

  const resolvePromise = (async (): Promise<{
    objectUrl: string;
    mimeType: string;
    fileType: 'video' | 'photo' | 'pdf';
  }> => {
    // 2. Check device IndexedDB cache
    const cachedBlob = await getBlobFromIdb(fileId);
    if (cachedBlob) {
      const finalMime = cachedBlob.type || mimeType;
      memoryBlobCache.set(fileId, cachedBlob);
      const objUrl = URL.createObjectURL(cachedBlob);
      memoryObjectUrlCache.set(fileId, objUrl);
      onProgress?.(100);
      return { objectUrl: objUrl, mimeType: finalMime, fileType: inferType(finalMime) };
    }

    // 3. Fetch metadata from Firestore if totalChunks wasn't in query string
    if (!totalChunks || isNaN(totalChunks) || totalChunks <= 0) {
      const metaSnap = await getDoc(doc(db, 'cloudFiles', `${fileId}_meta`));
      if (!metaSnap.exists()) {
        throw new Error('Cloud file metadata not found.');
      }
      const metaData = metaSnap.data() as Record<string, unknown>;
      totalChunks = Number(metaData.totalChunks || 1);
      if (metaData.mimeType) mimeType = String(metaData.mimeType);
    }

    // 4. Download chunks from Firestore in parallel batches of 8
    const chunkParts: string[] = new Array(totalChunks).fill('');
    const batchSize = 8;
    for (let i = 0; i < totalChunks; i += batchSize) {
      const batchPromises: Promise<void>[] = [];
      for (let j = i; j < Math.min(i + batchSize, totalChunks); j++) {
        const idx = j;
        batchPromises.push(
          getDoc(doc(db, 'cloudFiles', `${fileId}_chunk_${idx}`)).then((snap) => {
            if (!snap.exists()) {
              throw new Error(`Missing cloud file chunk ${idx + 1}/${totalChunks}`);
            }
            chunkParts[idx] = String((snap.data() as Record<string, unknown>)?.data || '');
          })
        );
      }
      await Promise.all(batchPromises);
      const done = Math.min(i + batchSize, totalChunks);
      onProgress?.(Math.round((done / totalChunks) * 100));
    }

    // Decode aligned chunks directly into Uint8Array slices to avoid multi-MB base64 string concat overhead
    let blob: Blob;
    const allIntermediateAligned = chunkParts
      .slice(0, -1)
      .every((part) => part.length > 0 && part.length % 4 === 0);

    if (allIntermediateAligned && chunkParts.length > 0) {
      const byteSlices: BlobPart[] = chunkParts.map((part) => {
        const bin = window.atob(part);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          arr[i] = bin.charCodeAt(i);
        }
        return arr;
      });
      blob = new Blob(byteSlices, { type: mimeType || 'application/octet-stream' });
    } else {
      blob = base64ToBlob(chunkParts.join(''), mimeType);
    }

    memoryBlobCache.set(fileId, blob);
    void saveBlobToIdb(fileId, blob).catch(() => {});
    const objectUrl = URL.createObjectURL(blob);
    memoryObjectUrlCache.set(fileId, objectUrl);

    return {
      objectUrl,
      mimeType,
      fileType: inferType(mimeType)
    };
  })();

  inflightResolves.set(fileId, resolvePromise);
  try {
    return await resolvePromise;
  } finally {
    inflightResolves.delete(fileId);
  }
}
