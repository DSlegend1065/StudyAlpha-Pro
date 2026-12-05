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
  isDirectVideoFileUrl
} from './driveUtils';
import {
  buildPdfStreamProxyUrl,
  extractGoogleDocKind,
  fetchPdfMeta,
  getCachedPdfMetaSync,
  isBackendPdfProxyAvailable
} from './pdfCacheService';

/**
 * DIRECT BLOB DOWNLOAD SERVICE (ZERO GOOGLE DRIVE / GMAIL AUTH FLOWS)
 * - Fetches static assets (PDFs, notes, sample papers, study diagrams, files) directly into memory
 *   using streaming `fetch()` -> `new Blob(chunks, { type })` -> `URL.createObjectURL(blob)` ->
 *   programmatic `<a href="blob:..." download="...">` click -> `URL.revokeObjectURL(objectUrl)`.
 * - Bypasses all Google Drive / Gmail OAuth prompts, account chooser dialogs, and Android Drive app
 *   intent intercepts because the browser downloads a local `blob:` URL with an explicit filename.
 * - Validates binary headers & magic bytes so Google HTML pages are never saved as corrupt `.pdf` files.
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
  message?: string;
}

const MAX_IN_MEMORY_BLOB_BYTES = 180 * 1024 * 1024; // 180 MB safe ceiling for in-memory Blob assembly
const prefetchedPdfStreamSet = new Set<string>();

/**
 * Warm up the backend PDF byte-stream proxy on card hover/focus so opening or
 * downloading a PDF starts with zero cold-start latency.
 */
export function prefetchPdfStream(rawUrl: string | undefined | null): void {
  const clean = (rawUrl || '').trim();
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
  if (/\.(pdf|mp4|webm|mkv|mov|jpg|jpeg|png|webp|zip|docx|pptx|xlsx)$/i.test(safeBase)) {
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
 * Trigger a hidden `<a download>` click in the current document without opening
 * a blank tab or navigating the top window.
 */
function triggerHiddenAnchorDownload(url: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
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
 * Stream a `fetch` response into a `Blob` with progress reporting and HTML-trap rejection.
 */
async function fetchUrlAsVerifiedBlob(
  url: string,
  expectedExt: 'pdf' | 'mp4' | 'jpg',
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void
): Promise<{ blob: Blob; sizeBytes: number } | null> {
  if (!url) return null;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 65_000);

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

function appendDownloadQueryParam(proxyUrl: string, filename?: string): string {
  if (!proxyUrl) return '';
  let next = /[?&]download=1\b/.test(proxyUrl)
    ? proxyUrl
    : `${proxyUrl}${proxyUrl.includes('?') ? '&' : '?'}download=1`;
  if (filename && !/[?&]filename=/.test(next)) {
    next = `${next}&filename=${encodeURIComponent(filename)}`;
  }
  return next;
}

/**
 * Trigger an immediate, zero-RAM-buffering real-time streaming download directly
 * to the user's device via the backend attachment stream (or direct Drive export).
 * Ideal for large PDFs (> 24 MB) that cannot be previewed in-browser.
 */
export function triggerRealtimeStreamDownload(
  material: Pick<StudyMaterial, 'id' | 'title' | 'type' | 'driveUrl' | 'pdfUrl' | 'subFolderId' | 'thumbnailUrl'>,
  options: { ticket?: string; sizeBytes?: number } = {}
): DirectDownloadResult {
  const rawUrl = (material.driveUrl || material.pdfUrl || material.thumbnailUrl || '').trim();
  const filename = buildSafeDownloadFilename(material.title, 'pdf');
  if (!rawUrl) {
    return {
      ok: false,
      filename,
      message: 'Download link is unavailable for this item.'
    };
  }

  const fileId = extractDriveFileId(rawUrl);
  const resourceKey = extractGoogleDriveResourceKey(rawUrl) || undefined;
  let streamDownloadUrl = '';

  if (isBackendPdfProxyAvailable() !== false) {
    streamDownloadUrl = buildPdfStreamProxyUrl(rawUrl, {
      fileId: fileId || undefined,
      resourceKey,
      ticket: options.ticket,
      download: true,
      filename
    });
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
      ? `Downloading ${filename} (${sizeLabel}) directly to your device...`
      : `Downloading ${filename} directly to your device...`
  };
}

/**
 * Trigger an immediate, no-auth direct binary download for any study material:
 * - Cloud Object Store (`cloudfile://...`) -> resolved to Blob / ObjectURL -> `URL.createObjectURL(blob)`
 * - Local static public assets (`/notes.pdf`, `https://.../file.pdf`) -> fetched into `Blob` -> `URL.createObjectURL(blob)`
 * - Google Drive / Docs / Sheets / Slides PDFs -> fetched via `/api/pdf/stream?id=...&download=1` or public export
 *   into a client-side `Blob` -> `URL.createObjectURL(blob)` -> instant `<a download>` click (zero Google Drive or Gmail auth)
 */
export async function triggerDirectMaterialDownload(
  material: Pick<StudyMaterial, 'id' | 'title' | 'type' | 'driveUrl' | 'pdfUrl' | 'subFolderId' | 'thumbnailUrl'>,
  options: DirectDownloadOptions = {}
): Promise<DirectDownloadResult> {
  const rawUrl = (material.driveUrl || material.pdfUrl || material.thumbnailUrl || '').trim();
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
        const msg = sizeLabel ? `Downloaded ${filename} (${sizeLabel})` : `Downloaded ${filename}`;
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

  // 2. Extract Google File ID & Resource Key (if Google Drive / Docs / Sheets / Slides link)
  const fileId = extractDriveFileId(rawUrl);
  const resourceKey = extractGoogleDriveResourceKey(rawUrl) || undefined;

  // 3. Video Material Direct Download
  if (isVideo) {
    if (fileId) {
      const rkParam = resourceKey ? `&rk=${encodeURIComponent(resourceKey)}` : '';
      const ticketParam = options.ticket ? `&ticket=${encodeURIComponent(options.ticket)}` : '';
      const downloadUrl =
        isBackendPdfProxyAvailable() !== false
          ? `/api/drive/stream?id=${encodeURIComponent(fileId)}&download=1${rkParam}${ticketParam}`
          : buildDirectDriveDownloadUrl(fileId, resourceKey);

      triggerHiddenAnchorDownload(downloadUrl, filename);
      const msg = `Downloading ${filename}...`;
      options.onStatus?.(msg, 'success');
      return { ok: true, filename, blobDownloaded: false, message: msg };
    }

    const blobResult = await fetchUrlAsVerifiedBlob(rawUrl, 'mp4', options.onProgress);
    if (blobResult) {
      triggerBlobObjectDownload(blobResult.blob, filename);
      const sizeLabel = formatBytesHuman(blobResult.sizeBytes);
      const msg = sizeLabel ? `Downloaded ${filename} (${sizeLabel})` : `Downloaded ${filename}`;
      options.onStatus?.(msg, 'success');
      return {
        ok: true,
        filename,
        blobDownloaded: true,
        sizeBytes: blobResult.sizeBytes,
        message: msg
      };
    }

    triggerHiddenAnchorDownload(rawUrl, filename);
    return { ok: true, filename, blobDownloaded: false, message: `Downloading ${filename}...` };
  }

  // 4. Photo / Diagram Material Direct Blob Download
  if (isPhoto) {
    const candidateUrls: string[] = [];
    if (fileId) {
      if (isBackendPdfProxyAvailable() !== false) {
        const rkParam = resourceKey ? `&rk=${encodeURIComponent(resourceKey)}` : '';
        candidateUrls.push(
          `/api/drive/stream?id=${encodeURIComponent(fileId)}&download=1${rkParam}`
        );
      }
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
        const msg = sizeLabel ? `Downloaded ${filename} (${sizeLabel})` : `Downloaded ${filename}`;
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
    return { ok: true, filename, blobDownloaded: false, message: `Downloading ${filename}...` };
  }

  // 5. PDF / Notes / Sample Papers / Q&A Bank Direct Download
  // For large PDFs (> 24 MB) already known via /api/pdf/meta, stream directly to disk in real time (0 RAM buffering)
  const knownMeta = getCachedPdfMetaSync(rawUrl);
  if (knownMeta?.tooLargeForPreview && isBackendPdfProxyAvailable() !== false) {
    const realtimeRes = triggerRealtimeStreamDownload(material, {
      ticket: options.ticket,
      sizeBytes: knownMeta.totalBytes
    });
    options.onStatus?.(realtimeRes.message || `Downloading ${filename}...`, 'success');
    return realtimeRes;
  }

  const pdfCandidates: string[] = [];

  if (fileId) {
    if (isBackendPdfProxyAvailable() !== false) {
      const proxyDownloadUrl = appendDownloadQueryParam(
        buildPdfStreamProxyUrl(rawUrl, {
          fileId,
          resourceKey,
          ticket: options.ticket
        }),
        filename
      );
      if (proxyDownloadUrl) {
        pdfCandidates.push(proxyDownloadUrl);
      }
    }
    const directExportUrl = buildDirectGoogleExportUrl(rawUrl, 'pdf');
    if (directExportUrl) {
      pdfCandidates.push(directExportUrl);
    }
    const directUsercontentUrl = buildDirectDriveDownloadUrl(fileId, resourceKey);
    if (directUsercontentUrl && !pdfCandidates.includes(directUsercontentUrl)) {
      pdfCandidates.push(directUsercontentUrl);
    }
  } else {
    pdfCandidates.push(rawUrl);
    if (isBackendPdfProxyAvailable() !== false && /^https?:\/\//i.test(rawUrl)) {
      const proxyUrl = appendDownloadQueryParam(
        buildPdfStreamProxyUrl(rawUrl, {
          ticket: options.ticket
        })
      );
      if (proxyUrl) {
        pdfCandidates.push(proxyUrl);
      }
    }
  }

  for (const candidateUrl of pdfCandidates) {
    const blobRes = await fetchUrlAsVerifiedBlob(candidateUrl, 'pdf', options.onProgress);
    if (blobRes) {
      triggerBlobObjectDownload(blobRes.blob, filename);
      const sizeLabel = formatBytesHuman(blobRes.sizeBytes);
      const msg = sizeLabel ? `Downloaded ${filename} (${sizeLabel})` : `Downloaded ${filename}`;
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

  // Safe attachment stream fallback (when file > 180MB or cross-origin CORS blocks fetch() on static Netlify host)
  // Always uses direct binary export / proxy attachment — never opens drive.google.com/.../view
  if (fileId) {
    const directFallbackUrl =
      isBackendPdfProxyAvailable() !== false
        ? appendDownloadQueryParam(
            buildPdfStreamProxyUrl(rawUrl, {
              fileId,
              resourceKey,
              ticket: options.ticket
            }),
            filename
          )
        : buildDirectGoogleExportUrl(rawUrl, 'pdf') ||
          buildDirectDriveDownloadUrl(fileId, resourceKey);

    if (directFallbackUrl) {
      triggerHiddenAnchorDownload(directFallbackUrl, filename);
      const msg = `Downloading ${filename}...`;
      options.onStatus?.(msg, 'success');
      return {
        ok: true,
        filename,
        blobDownloaded: false,
        message: msg
      };
    }
  }

  triggerHiddenAnchorDownload(rawUrl, filename);
  return {
    ok: true,
    filename,
    blobDownloaded: false,
    message: `Downloading ${filename}...`
  };
}
