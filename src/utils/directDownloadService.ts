import { StudyMaterial } from '../types';
import {
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from './cloudFileStorage';
import {
  buildDirectDriveDownloadUrl,
  extractDriveFileId,
  extractGoogleDriveResourceKey,
  getGoogleDriveAltThumbnail,
  getGoogleDriveThumbnail,
  isDirectVideoFileUrl,
  isProtonDriveUrl,
  normalizeCloudStorageDirectUrl,
  sanitizeInputUrl
} from './driveUtils';
import {
  buildPdfStreamProxyUrl,
  extractGoogleDocKind,
  fetchPdfMeta,
  getCachedPdfMetaSync,
  isBackendPdfProxyAvailable,
  resolveSafePdfProxyBase,
  unwrapLegacyNetlifyProxyUrl
} from './pdfCacheService';
import { getStoredWorkerBaseUrl } from '../services/streamingConfigService';
import {
  createProtonDownloadSession,
  triggerSameOriginFileDownload
} from './protonDownloadClient';

/**
 * INSTANT STREAMING DOWNLOAD SERVICE
 * - For PDFs, Books, Modules, Notes, and Videos: triggers an IMMEDIATE, SYNCHRONOUS
 *   same-origin attachment stream (`/api/pdf/stream?...&download=1&filename=...` or
 *   `/api/drive/stream?...&download=1&filename=...`) right inside the user click gesture.
 *   This hands the file directly to the browser's native Download Manager with:
 *   - 0 MB JS RAM buffering (works reliably for 20 MB–500 MB+ books like Brahmastra Booklet)
 *   - Zero mobile user-gesture expiration (Chrome/Android/Safari never block the download)
 *   - Instant OS download progress bar & automatic server-side virus-scan bypass + fallback
 * - For `cloudfile://` assets: resolves from local/cloud object store into a Blob URL.
 */

export interface DirectDownloadOptions {
  /** Optional pre-created backend PDF stream ticket (if already issued) */
  ticket?: string;
  /** Optional download progress callback (0 to 100) */
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void;
  /** Optional status callback for UI toast notifications */
  onStatus?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export interface DirectDownloadResult {
  ok: boolean;
  filename: string;
  blobDownloaded?: boolean;
  sizeBytes?: number;
  passwordRequired?: boolean;
  message?: string;
}

const MAX_IN_MEMORY_BLOB_BYTES = 64 * 1024 * 1024;
const prefetchedPdfStreamSet = new Set<string>();

function normalizeMaterialDownloadUrl(raw: string | undefined | null): string {
  const sanitized = sanitizeInputUrl(raw || '');
  if (!sanitized) return '';
  if (isCloudFileUrl(sanitized)) return sanitized;
  const unwrapped = unwrapLegacyNetlifyProxyUrl(sanitized);
  return normalizeCloudStorageDirectUrl(unwrapped);
}

function isDisallowedLegacyNetlifyHref(url: string): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (typeof window !== 'undefined') {
    const currentHost = (window.location.hostname || '').toLowerCase();
    if (currentHost.endsWith('.netlify.app') || currentHost.endsWith('.netlify.com')) {
      return false;
    }
  }
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith('.netlify.app') || host.endsWith('.netlify.com');
  } catch {
    return false;
  }
}

function isSafeDownloadHref(url: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  return (
    clean.startsWith('/') ||
    clean.startsWith('blob:') ||
    /^https?:\/\//i.test(clean)
  );
}

/**
 * Warm up the backend PDF byte-stream proxy on card hover/focus so opening or
 * downloading a PDF starts with zero cold-start latency.
 */
export function prefetchPdfStream(rawUrl: string | undefined | null): void {
  const clean = normalizeMaterialDownloadUrl(rawUrl);
  if (!clean || isCloudFileUrl(clean) || prefetchedPdfStreamSet.has(clean)) return;
  if (isBackendPdfProxyAvailable() === false) return;

  prefetchedPdfStreamSet.add(clean);
  void fetchPdfMeta(clean).catch(() => {
    prefetchedPdfStreamSet.delete(clean);
  });
}

/**
 * Build a direct no-auth Google Docs / Sheets / Slides / Drive export URL.
 */
export function buildDirectGoogleExportUrl(
  rawUrl: string,
  format: 'pdf' = 'pdf'
): string {
  const fileId = extractDriveFileId(rawUrl);
  if (!fileId) return '';
  const resourceKey = extractGoogleDriveResourceKey(rawUrl) || undefined;
  const docKind = extractGoogleDocKind(rawUrl);
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';

  if (docKind === 'document' || docKind === 'spreadsheets' || docKind === 'presentation') {
    return `https://docs.google.com/${docKind}/d/${encodeURIComponent(fileId)}/export?format=${format}${rkParam}`;
  }
  return buildDirectDriveDownloadUrl(fileId, resourceKey);
}

/**
 * Build a clean, filesystem-safe filename with the proper extension.
 */
export function buildSafeDownloadFilename(
  title: string,
  defaultExtension: 'pdf' | 'mp4' | 'jpg' = 'pdf'
): string {
  const cleaned = (title || 'Study-Material')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);

  const safeBase = cleaned || 'Study-Material';
  if (/\.(pdf|mp4|webm|mkv|mov|jpg|jpeg|png|webp|zip|rar|epub|docx|pptx|xlsx)$/i.test(safeBase)) {
    return safeBase;
  }
  return `${safeBase}.${defaultExtension}`;
}

function getMimeTypeForExtension(ext: 'pdf' | 'mp4' | 'jpg'): string {
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'mp4') return 'video/mp4';
  return 'image/jpeg';
}

function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Trigger a hidden `<a download>` click synchronously in the current document
 * so mobile Chrome / Android / Safari immediately hand the stream to the OS Download Manager.
 */
function triggerHiddenAnchorDownload(
  url: string,
  filename: string,
  openInNewTab = false
): void {
  if (typeof document === 'undefined' || !isSafeDownloadHref(url)) return;
  const anchor = document.createElement('a');
  anchor.href = url;
  if (openInNewTab) {
    anchor.target = '_blank';
  } else {
    anchor.download = filename;
  }
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Create a Blob Object URL, trigger a programmatic `<a download>` click,
 * and revoke the Object URL cleanly after the browser claims the download.
 */
function triggerBlobObjectDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerHiddenAnchorDownload(objectUrl, filename);
  } finally {
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup errors
      }
    }, 45_000);
  }
}

/**
 * Inspect first bytes of a downloaded buffer to ensure we didn't receive an HTML
 * login/error page or SPA index.html fallback instead of the requested binary asset.
 */
function isHtmlPayloadBuffer(firstChunk: Uint8Array, contentType: string): boolean {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    return true;
  }
  if (!firstChunk || firstChunk.byteLength === 0) return true;
  const sampleLen = Math.min(firstChunk.byteLength, 96);
  let ascii = '';
  for (let i = 0; i < sampleLen; i++) {
    ascii += String.fromCharCode(firstChunk[i]);
  }
  const trimmed = ascii.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<script')
  );
}

/**
 * Stream a `fetch` response into a `Blob` (used for small local/photo assets).
 */
async function fetchUrlAsVerifiedBlob(
  url: string,
  expectedExt: 'pdf' | 'mp4' | 'jpg',
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void
): Promise<{ blob: Blob; sizeBytes: number } | null> {
  if (!url) return null;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: url.startsWith('/') ? 'same-origin' : 'omit',
      cache: 'default',
      signal: controller.signal
    });

    if (!response.ok) {
      return null;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const totalHeader = Number(
      response.headers.get('x-pdf-total-bytes') ||
        response.headers.get('content-length') ||
        '0'
    );

    if (totalHeader > MAX_IN_MEMORY_BLOB_BYTES) {
      controller.abort();
      return null;
    }

    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      return null;
    }

    const resolvedMime =
      expectedExt === 'pdf'
        ? 'application/pdf'
        : contentType && !contentType.includes('octet-stream')
        ? contentType.split(';')[0].trim()
        : getMimeTypeForExtension(expectedExt);

    if (!response.body || typeof response.body.getReader !== 'function') {
      const buf = await response.arrayBuffer();
      const u8 = new Uint8Array(buf);
      if (u8.byteLength < 64 || isHtmlPayloadBuffer(u8, contentType)) {
        return null;
      }
      if (expectedExt === 'pdf') {
        const headStr = new TextDecoder('latin1').decode(
          u8.subarray(0, Math.min(1024, u8.byteLength))
        );
        if (!headStr.includes('%PDF-')) {
          return null;
        }
      }
      const blob = new Blob([u8], { type: resolvedMime });
      onProgress?.(100, u8.byteLength, u8.byteLength);
      return { blob, sizeBytes: u8.byteLength };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;
    let verifiedFirstChunk = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (!verifiedFirstChunk) {
        verifiedFirstChunk = true;
        if (isHtmlPayloadBuffer(value, contentType)) {
          await reader.cancel().catch(() => {});
          return null;
        }
        if (expectedExt === 'pdf') {
          const headStr = new TextDecoder('latin1').decode(
            value.subarray(0, Math.min(1024, value.byteLength))
          );
          if (!headStr.includes('%PDF-')) {
            await reader.cancel().catch(() => {});
            return null;
          }
        }
      }

      chunks.push(value);
      loadedBytes += value.byteLength;

      if (loadedBytes > MAX_IN_MEMORY_BLOB_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }

      if (onProgress) {
        const pct =
          totalHeader > 0
            ? Math.min(99, Math.round((loadedBytes / totalHeader) * 100))
            : Math.min(95, Math.round(loadedBytes / (256 * 1024)));
        onProgress(pct, loadedBytes, totalHeader);
      }
    }

    if (loadedBytes < 64) {
      return null;
    }

    const blob = new Blob(chunks as BlobPart[], { type: resolvedMime });
    onProgress?.(100, loadedBytes, totalHeader || loadedBytes);
    return { blob, sizeBytes: loadedBytes };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Trigger an immediate, zero-RAM-buffering real-time streaming download directly
 * to the user's device via the backend attachment stream (or direct Drive export).
 * Runs 100% synchronously inside the tap gesture so mobile Chrome / Safari never block it.
 */
export function triggerRealtimeStreamDownload(
  material: Pick<StudyMaterial, 'id' | 'title' | 'type' | 'driveUrl' | 'pdfUrl' | 'subFolderId' | 'thumbnailUrl'>,
  options: { ticket?: string; sizeBytes?: number } = {}
): DirectDownloadResult {
  const rawUrl = normalizeMaterialDownloadUrl(
    material.driveUrl || material.pdfUrl || material.thumbnailUrl || ''
  );
  const filename = buildSafeDownloadFilename(material.title, 'pdf');
  if (!rawUrl) {
    return {
      ok: false,
      filename,
      message: 'Download link is unavailable for this item.'
    };
  }

  // Google Drive folder links cannot be streamed as a single PDF binary
  if (/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?)?folders\//i.test(rawUrl)) {
    triggerHiddenAnchorDownload(rawUrl, filename, true);
    return {
      ok: true,
      filename,
      blobDownloaded: false,
      message: `Opening "${material.title}" folder to download files...`
    };
  }

  // Proton Drive links decrypt server-side via opaque ticket & stream directly to the device (no external tab!)
  if (isProtonDriveUrl(rawUrl)) {
    void createProtonDownloadSession(rawUrl, { filename }).then((session) => {
      if (session.ok && session.downloadUrl) {
        triggerSameOriginFileDownload(session.downloadUrl, session.filename || filename);
      }
    });
    return {
      ok: true,
      filename,
      blobDownloaded: false,
      message: `Starting direct download of "${material.title}"...`
    };
  }

  const fileId = extractDriveFileId(rawUrl);
  const resourceKey = extractGoogleDriveResourceKey(rawUrl) || undefined;
  let streamDownloadUrl = '';

  if (fileId || /^https?:\/\//i.test(rawUrl)) {
    streamDownloadUrl = buildPdfStreamProxyUrl(rawUrl, {
      fileId: fileId || undefined,
      resourceKey,
      ticket: options.ticket,
      download: true,
      filename
    });
  }

  if (streamDownloadUrl && isDisallowedLegacyNetlifyHref(streamDownloadUrl)) {
    streamDownloadUrl = '';
  }

  if (!streamDownloadUrl) {
    if (fileId) {
      streamDownloadUrl =
        buildDirectGoogleExportUrl(rawUrl, 'pdf') ||
        buildDirectDriveDownloadUrl(fileId, resourceKey);
    } else {
      streamDownloadUrl = rawUrl;
    }
  }

  triggerHiddenAnchorDownload(streamDownloadUrl, filename);
  const sizeLabel = options.sizeBytes ? formatBytesHuman(options.sizeBytes) : '';
  return {
    ok: true,
    filename,
    blobDownloaded: false,
    sizeBytes: options.sizeBytes,
    message: sizeLabel
      ? `Downloading "${filename}" (${sizeLabel})...`
      : `Downloading "${filename}"...`
  };
}

/**
 * Trigger an immediate direct download for any study material:
 * - Cloud Object Store (`cloudfile://...`) -> resolved to Blob / ObjectURL -> `<a download>`
 * - PDFs / Books / Modules / Notes / Sample Papers / Q&A -> SYNCHRONOUS same-origin
 *   `/api/pdf/stream?...&download=1&filename=...` attachment stream (0 RAM, instant native download)
 * - Videos -> SYNCHRONOUS `/api/drive/stream?...&download=1&filename=...` attachment stream
 * - Photos -> SYNCHRONOUS Drive attachment stream or verified Blob fallback
 */
export async function triggerDirectMaterialDownload(
  material: Pick<StudyMaterial, 'id' | 'title' | 'type' | 'driveUrl' | 'pdfUrl' | 'subFolderId' | 'thumbnailUrl'>,
  options: DirectDownloadOptions = {}
): Promise<DirectDownloadResult> {
  const rawUrl = normalizeMaterialDownloadUrl(
    material.driveUrl || material.pdfUrl || material.thumbnailUrl || ''
  );
  const isVideo =
    material.type === 'video' ||
    material.subFolderId === 'lecture' ||
    isDirectVideoFileUrl(rawUrl);
  const isPhoto = material.type === 'photo' || material.subFolderId === 'photos';
  const defaultExt: 'pdf' | 'mp4' | 'jpg' = isVideo ? 'mp4' : isPhoto ? 'jpg' : 'pdf';
  const filename = buildSafeDownloadFilename(material.title, defaultExt);

  if (!rawUrl) {
    const msg = 'Download link is unavailable for this item.';
    options.onStatus?.(msg, 'error');
    return {
      ok: false,
      filename,
      message: msg
    };
  }

  // 1. Cloud File Store (`cloudfile://...`) — resolve directly to a Blob URL
  if (isCloudFileUrl(rawUrl)) {
    try {
      const resolved = await resolveCloudFileToObjectUrl(rawUrl, (pct) => {
        options.onProgress?.(pct, 0, 0);
      });
      if (resolved?.objectUrl) {
        const blobResp = await fetch(resolved.objectUrl);
        const blob = await blobResp.blob();
        triggerBlobObjectDownload(blob, filename);
        const sizeLabel = formatBytesHuman(blob.size);
        const msg = sizeLabel ? `Downloaded "${filename}" (${sizeLabel})` : `Downloaded "${filename}"`;
        options.onStatus?.(msg, 'success');
        return {
          ok: true,
          filename,
          blobDownloaded: true,
          sizeBytes: blob.size,
          message: msg
        };
      }
    } catch {
      // Fall through
    }
    const errMsg = 'Cloud file could not be retrieved on this device.';
    options.onStatus?.(errMsg, 'error');
    return {
      ok: false,
      filename,
      message: errMsg
    };
  }

  // 1b. Proton Drive (`drive.proton.me/...`) — exchange URL via POST /api/proton/session & stream decrypted file straight to device
  if (isProtonDriveUrl(rawUrl)) {
    options.onStatus?.(`Starting direct download of "${material.title}"...`, 'info');
    const session = await createProtonDownloadSession(rawUrl, { filename });
    if (session.ok && session.downloadUrl) {
      const resolvedName = session.filename || filename;
      triggerSameOriginFileDownload(session.downloadUrl, resolvedName);
      const sizeLabel = session.sizeBytes ? formatBytesHuman(session.sizeBytes) : '';
      const msg = sizeLabel
        ? `Downloading "${resolvedName}" (${sizeLabel})...`
        : `Downloading "${resolvedName}"...`;
      options.onStatus?.(msg, 'success');
      return {
        ok: true,
        filename: resolvedName,
        blobDownloaded: false,
        sizeBytes: session.sizeBytes,
        message: msg
      };
    }

    const errMsg =
      session.error ||
      (session.passwordRequired
        ? 'This Proton Drive file requires a password. Tap View PDF to enter it.'
        : `Could not download "${material.title}" directly.`);
    options.onStatus?.(errMsg, 'error');
    return {
      ok: false,
      filename,
      passwordRequired: session.passwordRequired,
      message: errMsg
    };
  }

  // 2. Extract Google File ID & Resource Key (if Google Drive / Docs / Sheets / Slides link)
  const fileId = extractDriveFileId(rawUrl);
  const resourceKey = extractGoogleDriveResourceKey(rawUrl) || undefined;

  // 3. Video Material Instant Synchronous Download
  if (isVideo) {
    if (fileId) {
      const rkParam = resourceKey ? `&rk=${encodeURIComponent(resourceKey)}` : '';
      const ticketParam = options.ticket ? `&ticket=${encodeURIComponent(options.ticket)}` : '';
      const driveBase =
        isBackendPdfProxyAvailable() !== false
          ? resolveSafePdfProxyBase()
          : getStoredWorkerBaseUrl();
      const canUseDriveProxy = isBackendPdfProxyAvailable() !== false || Boolean(driveBase);
      const downloadUrl = canUseDriveProxy
        ? `${driveBase}/api/drive/stream?id=${encodeURIComponent(fileId)}&download=1&filename=${encodeURIComponent(
            filename
          )}${rkParam}${ticketParam}`
        : buildDirectDriveDownloadUrl(fileId, resourceKey);

      triggerHiddenAnchorDownload(downloadUrl, filename);
      const msg = `Downloading "${filename}"...`;
      options.onStatus?.(msg, 'success');
      return { ok: true, filename, blobDownloaded: false, message: msg };
    }

    triggerHiddenAnchorDownload(rawUrl, filename);
    const msg = `Downloading "${filename}"...`;
    options.onStatus?.(msg, 'success');
    return { ok: true, filename, blobDownloaded: false, message: msg };
  }

  // 4. Photo / Diagram Material Direct Download
  if (isPhoto) {
    const driveBase =
      isBackendPdfProxyAvailable() !== false
        ? resolveSafePdfProxyBase()
        : getStoredWorkerBaseUrl();
    if (fileId && (isBackendPdfProxyAvailable() !== false || Boolean(driveBase))) {
      const rkParam = resourceKey ? `&rk=${encodeURIComponent(resourceKey)}` : '';
      const photoStreamUrl = `${driveBase}/api/drive/stream?id=${encodeURIComponent(
        fileId
      )}&download=1&filename=${encodeURIComponent(filename)}${rkParam}`;
      triggerHiddenAnchorDownload(photoStreamUrl, filename);
      const msg = `Downloading "${filename}"...`;
      options.onStatus?.(msg, 'success');
      return { ok: true, filename, blobDownloaded: false, message: msg };
    }

    const candidateUrls: string[] = [];
    if (fileId) {
      const thumb1 = getGoogleDriveThumbnail(rawUrl, 'w2000');
      const thumb2 = getGoogleDriveAltThumbnail(rawUrl);
      if (thumb1) candidateUrls.push(thumb1);
      if (thumb2) candidateUrls.push(thumb2);
      candidateUrls.push(buildDirectDriveDownloadUrl(fileId, resourceKey));
    } else {
      candidateUrls.push(rawUrl);
    }

    for (const candidate of candidateUrls) {
      const blobRes = await fetchUrlAsVerifiedBlob(candidate, 'jpg', options.onProgress);
      if (blobRes) {
        triggerBlobObjectDownload(blobRes.blob, filename);
        const sizeLabel = formatBytesHuman(blobRes.sizeBytes);
        const msg = sizeLabel ? `Downloaded "${filename}" (${sizeLabel})` : `Downloaded "${filename}"`;
        options.onStatus?.(msg, 'success');
        return {
          ok: true,
          filename,
          blobDownloaded: true,
          sizeBytes: blobRes.sizeBytes,
          message: msg
        };
      }
    }

    const fallbackPhotoUrl = candidateUrls[0] || rawUrl;
    triggerHiddenAnchorDownload(fallbackPhotoUrl, filename);
    return { ok: true, filename, blobDownloaded: false, message: `Downloading "${filename}"...` };
  }

  // 5. PDFs, Books, Booklets, Modules, Notes, Sample Papers & Q&A Banks:
  // ALWAYS trigger an immediate, SYNCHRONOUS zero-RAM attachment stream inside the click gesture.
  // Never buffer 30MB–300MB books into JS memory (which times out & expires mobile user activation).
  const knownMeta = getCachedPdfMetaSync(rawUrl);
  const realtimeRes = triggerRealtimeStreamDownload(material, {
    ticket: options.ticket,
    sizeBytes: knownMeta?.totalBytes
  });
  options.onStatus?.(
    realtimeRes.message || `Downloading "${filename}"...`,
    realtimeRes.ok ? 'success' : 'error'
  );
  return realtimeRes;
}
