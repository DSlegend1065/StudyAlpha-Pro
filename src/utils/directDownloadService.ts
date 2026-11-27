import { StudyMaterial } from '../types';
import {
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from './cloudFileStorage';
import {
  extractDriveFileId,
  extractGoogleDriveResourceKey,
  resolveMediaUrl
} from './driveUtils';
import {
  buildPdfStreamProxyUrl,
  extractGoogleDocKind,
  isBackendPdfProxyAvailable,
  markBackendPdfProxyAvailable,
  markBackendPdfProxyUnavailable
} from './pdfCacheService';

export interface DirectDownloadResult {
  ok: boolean;
  status: 'started' | 'auth_required' | 'unavailable' | 'invalid';
  filename?: string;
  message?: string;
}

function buildSafeDownloadFilename(title: string, fallbackExt: string): string {
  const safeExt = /^\.[a-z0-9]{1,8}$/i.test(fallbackExt) ? fallbackExt.toLowerCase() : '.pdf';
  const cleaned = String(title || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const base = cleaned || 'StudyAlphaPro_Document';
  if (/\.[a-z0-9]{2,6}$/i.test(base)) {
    return base;
  }
  return `${base}${safeExt}`;
}

function inferDefaultExtension(material: Pick<StudyMaterial, 'type' | 'subFolderId' | 'driveUrl' | 'pdfUrl'>): string {
  const raw = (material.driveUrl || material.pdfUrl || '').toLowerCase();
  if (material.type === 'video' || material.subFolderId === 'lecture' || /\.(mp4|webm|mkv|mov)(\?|#|$)/.test(raw)) {
    return '.mp4';
  }
  if (material.type === 'photo' || material.subFolderId === 'photos' || /\.(png|jpe?g|webp)(\?|#|$)/.test(raw)) {
    return raw.includes('.png') ? '.png' : '.jpg';
  }
  return '.pdf';
}

function isSafeDownloadHref(href: string): boolean {
  if (!href) return false;
  return (
    href.startsWith('/') ||
    href.startsWith('blob:') ||
    href.startsWith('https://') ||
    href.startsWith('http://') ||
    href.startsWith('data:application/pdf') ||
    href.startsWith('data:image/')
  );
}

/**
 * Triggers a direct file save using a same-tab anchor click (never target="_blank" to drive.google.com/view),
 * preventing Android/browser Google Drive app interception and "Choose a Gmail account to continue" prompts.
 */
function triggerAnchorDownload(href: string, filename: string): void {
  if (!isSafeDownloadHref(href) || typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    try {
      link.remove();
    } catch {}
  }, 1500);
}

function buildDirectDriveNoGmailFallbackUrl(
  fileId: string,
  docType: 'file' | 'document' | 'spreadsheets' | 'presentation',
  resourceKey?: string
): string {
  if (docType === 'document' || docType === 'spreadsheets' || docType === 'presentation') {
    return `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf`;
  }
  const params = new URLSearchParams({
    id: fileId,
    export: 'download',
    confirm: 't'
  });
  if (resourceKey) params.set('resourcekey', resourceKey);
  return `https://drive.usercontent.google.com/download?${params.toString()}`;
}

async function probeSameOriginProxy(
  proxyUrl: string
): Promise<'ok' | 'auth_required' | 'static_host' | 'error'> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(proxyUrl, {
      method: 'HEAD',
      credentials: 'same-origin',
      signal: controller.signal
    });
    window.clearTimeout(timer);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      markBackendPdfProxyUnavailable();
      return 'static_host';
    }
    if (resp.status === 401 || resp.status === 403) {
      markBackendPdfProxyAvailable();
      return 'auth_required';
    }
    if (resp.ok) {
      markBackendPdfProxyAvailable();
      return 'ok';
    }
    return 'error';
  } catch {
    return 'error';
  }
}

/**
 * Downloads any StudyMaterial directly to the user's device without opening Google Drive
 * or triggering Google's "Choose an account / Gmail" prompt.
 */
export async function triggerDirectMaterialDownload(
  material: Pick<StudyMaterial, 'id' | 'title' | 'type' | 'subFolderId' | 'driveUrl' | 'pdfUrl'>,
  options?: {
    ticket?: string;
  }
): Promise<DirectDownloadResult> {
  const rawUrl = (material.driveUrl || material.pdfUrl || '').trim();
  if (!rawUrl) {
    return { ok: false, status: 'invalid', message: 'Download link is unavailable.' };
  }

  const defaultExt = inferDefaultExtension(material);
  const filename = buildSafeDownloadFilename(material.title || 'StudyAlphaPro_Document', defaultExt);

  // 1. Direct Firestore CloudFile (cloudfile://) -> resolve Blob and download natively
  if (isCloudFileUrl(rawUrl)) {
    try {
      const resolvedCloud = await resolveCloudFileToObjectUrl(rawUrl);
      triggerAnchorDownload(resolvedCloud.objectUrl, filename);
      return { ok: true, status: 'started', filename };
    } catch {
      return { ok: false, status: 'unavailable', message: 'Could not prepare cloud file for download.' };
    }
  }

  // 2. Embedded Data URL (compressed photo/PDF)
  if (rawUrl.startsWith('data:')) {
    triggerAnchorDownload(rawUrl, filename);
    return { ok: true, status: 'started', filename };
  }

  const resolved = resolveMediaUrl(rawUrl);
  const isVideoOrPhoto =
    material.type === 'video' ||
    material.type === 'photo' ||
    material.subFolderId === 'lecture' ||
    material.subFolderId === 'photos';

  // 3. Google Drive file / Google Docs / Sheets / Slides -> Direct same-origin attachment proxy (ZERO Gmail picker!)
  const driveId = (resolved.fileId || extractDriveFileId(rawUrl) || '').trim();
  if (driveId) {
    const docType = extractGoogleDocKind(rawUrl);
    const rk = (resolved.resourceKey || extractGoogleDriveResourceKey(rawUrl) || '').trim();
    const useVideoDriveEndpoint = isVideoOrPhoto && docType === 'file';

    const params = new URLSearchParams({
      id: driveId,
      download: '1',
      filename
    });
    if (!useVideoDriveEndpoint) {
      params.set('docType', docType);
    }
    if (rk) params.set('rk', rk);
    if (options?.ticket?.trim()) params.set('ticket', options.ticket.trim());

    const proxyPath = useVideoDriveEndpoint ? '/api/drive/stream' : '/api/pdf/stream';
    const proxyDownloadUrl = `${proxyPath}?${params.toString()}`;

    const knownProxyState = isBackendPdfProxyAvailable();
    if (knownProxyState === true) {
      triggerAnchorDownload(proxyDownloadUrl, filename);
      return { ok: true, status: 'started', filename };
    }

    if (knownProxyState === null) {
      const probeResult = await probeSameOriginProxy(proxyDownloadUrl);
      if (probeResult === 'ok') {
        triggerAnchorDownload(proxyDownloadUrl, filename);
        return { ok: true, status: 'started', filename };
      }
      if (probeResult === 'auth_required') {
        return {
          ok: false,
          status: 'auth_required',
          message: 'This file is restricted by the uploader and requires permission.'
        };
      }
      if (probeResult === 'error') {
        // Still attempt direct attachment download via proxy if HEAD was blocked/timed out
        triggerAnchorDownload(proxyDownloadUrl, filename);
        return { ok: true, status: 'started', filename };
      }
    }

    // Pure static host fallback (no /api/* server): use direct drive.usercontent binary endpoint, NEVER drive.google.com/.../view
    const directNoGmailUrl = buildDirectDriveNoGmailFallbackUrl(driveId, docType, rk);
    triggerAnchorDownload(directNoGmailUrl, filename);
    return { ok: true, status: 'started', filename };
  }

  // 4. Direct external HTTP(S) file URL -> route through same-origin attachment proxy so Content-Disposition forces direct save
  if (/^https?:\/\//i.test(rawUrl) && !/\/folders\//i.test(rawUrl)) {
    const proxyParams = new URLSearchParams({
      url: rawUrl,
      download: '1',
      filename
    });
    const proxyDownloadUrl = `/api/pdf/stream?${proxyParams.toString()}`;
    const knownProxyState = isBackendPdfProxyAvailable();

    if (knownProxyState === true) {
      triggerAnchorDownload(proxyDownloadUrl, filename);
      return { ok: true, status: 'started', filename };
    }

    if (knownProxyState === null) {
      const probeResult = await probeSameOriginProxy(proxyDownloadUrl);
      if (probeResult === 'ok') {
        triggerAnchorDownload(proxyDownloadUrl, filename);
        return { ok: true, status: 'started', filename };
      }
    }

    triggerAnchorDownload(rawUrl, filename);
    return { ok: true, status: 'started', filename };
  }

  return {
    ok: false,
    status: 'unavailable',
    message: 'Direct download is not available for this item.'
  };
}

/**
 * Batch-downloads all downloadable documents inside a folder directly without opening Google Drive or Gmail.
 */
export async function triggerDirectFolderDownload(
  materials: StudyMaterial[],
  onItemStarted?: (index: number, total: number, title: string) => void
): Promise<{ startedCount: number; totalCount: number }> {
  const downloadable = materials.filter((m) => {
    const u = (m.driveUrl || m.pdfUrl || '').trim();
    return Boolean(u) && !/\/folders\//i.test(u);
  });
  let startedCount = 0;
  for (let i = 0; i < downloadable.length; i++) {
    const item = downloadable[i];
    const res = await triggerDirectMaterialDownload(item);
    if (res.ok) {
      startedCount += 1;
      onItemStarted?.(startedCount, downloadable.length, item.title);
    }
    if (i + 1 < downloadable.length) {
      await new Promise((r) => window.setTimeout(r, 420));
    }
  }
  return { startedCount, totalCount: downloadable.length };
}

// ============================================================================
// ULTRA-FAST PDF HOVER / INTENT PRE-WARMING
// ============================================================================

const prefetchedPdfTimestamps = new Map<string, number>();
const PREFETCH_COOLDOWN_MS = 90_000;

/**
 * Pre-warms the server Drive URL resolution + RAM cache + initial byte range when the user
 * hovers or focuses a PDF card, making subsequent PDF opening almost instantaneous.
 */
export function prefetchPdfStream(
  rawUrl: string | undefined | null,
  options?: {
    fileId?: string;
    resourceKey?: string;
    ticket?: string;
  }
): void {
  if (typeof window === 'undefined') return;
  const clean = (rawUrl || '').trim();
  if (!clean) return;

  // Pre-warm cloudfile:// into memory/IDB cache
  if (isCloudFileUrl(clean)) {
    const last = prefetchedPdfTimestamps.get(clean) || 0;
    if (Date.now() - last < PREFETCH_COOLDOWN_MS) return;
    prefetchedPdfTimestamps.set(clean, Date.now());
    void resolveCloudFileToObjectUrl(clean).catch(() => {});
    return;
  }

  if (isBackendPdfProxyAvailable() === false) return;
  const proxyUrl = buildPdfStreamProxyUrl(clean, options);
  if (!proxyUrl) return;

  const last = prefetchedPdfTimestamps.get(proxyUrl) || 0;
  if (Date.now() - last < PREFETCH_COOLDOWN_MS) return;
  prefetchedPdfTimestamps.set(proxyUrl, Date.now());

  // Fetch initial 128 KB slice with low priority so server resolves Drive direct URL & warms RAM cache
  void fetch(proxyUrl, {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Range: 'bytes=0-131071'
    }
  })
    .then((resp) => {
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        markBackendPdfProxyUnavailable();
      } else if (resp.ok) {
        markBackendPdfProxyAvailable();
      }
      return resp.body?.cancel();
    })
    .catch(() => {});
}
