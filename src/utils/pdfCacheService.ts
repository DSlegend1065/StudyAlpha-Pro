import { isCloudFileUrl } from './cloudFileStorage';
import {
  extractDriveFileId,
  extractGoogleDriveResourceKey,
  isProtonDriveUrl
} from './driveUtils';
import { resolveLiveVoiceApiBase } from './liveVoiceClient';
import { getStoredWorkerBaseUrl } from '../services/streamingConfigService';

// Remember whether the host provides the /api/pdf/stream proxy (static hosts serve index.html)
let backendPdfProxyState: boolean | null = null;
// Track /api/pdf/meta separately so an older deployment without /api/pdf/meta never disables /api/pdf/stream
let backendPdfMetaState: boolean | null = null;
let backendPdfProbePromise: Promise<boolean> | null = null;

export function isBackendPdfProxyAvailable(): boolean | null {
  return backendPdfProxyState;
}

export function markBackendPdfProxyAvailable(): void {
  backendPdfProxyState = true;
}

export function markBackendPdfProxyUnavailable(): void {
  backendPdfProxyState = false;
}

function isLegacyNetlifyUrlString(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return host.endsWith('.netlify.app') || host.endsWith('.netlify.com');
  } catch {
    return false;
  }
}

function isRunningOnNetlifyHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = (window.location.hostname || '').toLowerCase();
  return host.endsWith('.netlify.app') || host.endsWith('.netlify.com');
}

/**
 * Unwraps any previously stored legacy Netlify proxy links
 * (e.g. `https://*.netlify.app/api/pdf/stream?id=...` or `?url=...`)
 * back into their clean Google Drive / direct PDF URL so downloads on Wasmer
 * NEVER navigate to Netlify.
 */
export function unwrapLegacyNetlifyProxyUrl(raw: string | undefined | null): string {
  const clean = (raw || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return clean;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    const isProxyPath =
      parsed.pathname === '/api/pdf/stream' ||
      parsed.pathname === '/api/drive/stream' ||
      parsed.pathname.endsWith('/api/pdf/stream') ||
      parsed.pathname.endsWith('/api/drive/stream');
    if (
      !isProxyPath ||
      (!host.endsWith('.netlify.app') && !host.endsWith('.netlify.com'))
    ) {
      return clean;
    }
    const innerUrl = (parsed.searchParams.get('url') || '').trim();
    if (innerUrl && /^https?:\/\//i.test(innerUrl)) {
      return innerUrl;
    }
    const innerId = (parsed.searchParams.get('id') || '').trim();
    if (innerId) {
      const rk = (parsed.searchParams.get('rk') || '').trim();
      const docType = (parsed.searchParams.get('docType') || 'file').trim().toLowerCase();
      const rkQuery = rk ? `?resourcekey=${encodeURIComponent(rk)}` : '';
      if (docType === 'document' || docType === 'spreadsheets' || docType === 'presentation') {
        return `https://docs.google.com/${docType}/d/${encodeURIComponent(innerId)}/edit${rkQuery}`;
      }
      return `https://drive.google.com/file/d/${encodeURIComponent(innerId)}/view${rkQuery}`;
    }
  } catch {
    // Keep original URL if unparseable
  }
  return clean;
}

/**
 * Resolves the safe API origin for PDF/file streaming on Wasmer.
 * Always prefers same-origin ('') on Wasmer Express and strictly blocks
 * stale `.netlify.app` redirects when running on non-Netlify hosts.
 */
export function resolveSafePdfProxyBase(): string {
  const apiBase = (resolveLiveVoiceApiBase() || '').trim().replace(/\/+$/, '');
  if (apiBase) {
    if (!isRunningOnNetlifyHost() && isLegacyNetlifyUrlString(apiBase)) {
      return '';
    }
    return apiBase;
  }
  return '';
}

/**
 * Silently probes `/api/health` once per session so static-only deployments
 * know immediately whether the Wasmer Node Express `/api/pdf/stream` proxy is active.
 */
export function probeBackendPdfProxyOnce(): Promise<boolean> {
  if (backendPdfProxyState !== null) {
    return Promise.resolve(backendPdfProxyState);
  }
  if (backendPdfProbePromise) {
    return backendPdfProbePromise;
  }
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return Promise.resolve(true);
  }

  const base = resolveSafePdfProxyBase();
  backendPdfProbePromise = (async () => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    try {
      const resp = await fetch(`${base}/api/health`, {
        method: 'GET',
        credentials: base ? 'omit' : 'same-origin',
        cache: 'no-store',
        signal: ctrl.signal
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && ct.includes('application/json')) {
        backendPdfProxyState = true;
        return true;
      }
      if (resp.status === 404 || resp.status === 405 || ct.includes('text/html')) {
        backendPdfProxyState = false;
        return false;
      }
      return true;
    } catch {
      return true;
    } finally {
      window.clearTimeout(timer);
    }
  })();

  return backendPdfProbePromise;
}

// Warm the backend availability check quietly in the background on app boot
if (typeof window !== 'undefined') {
  void probeBackendPdfProxyOnce();
}

export function extractGoogleDocKind(
  url: string | undefined | null
): 'file' | 'document' | 'spreadsheets' | 'presentation' {
  if (!url) return 'file';
  const m = url.match(/docs\.google\.com\/(document|spreadsheets|presentation)\//i);
  const kind = m?.[1]?.toLowerCase();
  if (kind === 'document' || kind === 'spreadsheets' || kind === 'presentation') {
    return kind;
  }
  return 'file';
}

function isLikelyExternalPdfUrl(clean: string): boolean {
  if (!/^https?:\/\//i.test(clean)) return false;
  if (/\/folders\//i.test(clean)) return false;
  if (/\.pdf(?:$|[?#&%])/i.test(clean) || /%2f[^?]*\.pdf/i.test(clean)) return true;
  return false;
}

export function buildPdfCacheKey(rawUrl: string | undefined | null): string {
  const clean = unwrapLegacyNetlifyProxyUrl(rawUrl);
  if (!clean || /\/folders\//i.test(clean)) return '';
  if (isCloudFileUrl(clean)) {
    const withoutScheme = clean.replace(/^cloudfile:\/\//i, '');
    const [rawFileId] = withoutScheme.split('?');
    return `cloud:${rawFileId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }
  const driveId = extractDriveFileId(clean);
  if (driveId) {
    const docType = extractGoogleDocKind(clean);
    return `drive:${driveId}:${docType}`;
  }
  if (isLikelyExternalPdfUrl(clean)) {
    return `url:${clean}`;
  }
  return '';
}

export interface PdfMetaInfo {
  totalBytes: number;
  supportsRanges: boolean;
  tooLargeForPreview: boolean;
  previewLimitBytes: number;
}

export const PDF_PREVIEW_LIMIT_BYTES = 24 * 1024 * 1024;
const PDF_META_CLIENT_CACHE = new Map<string, { meta: PdfMetaInfo; expiresAt: number }>();
const PDF_META_INFLIGHT = new Map<string, Promise<PdfMetaInfo | null>>();

export function buildPdfStreamProxyUrl(
  rawUrl: string | undefined | null,
  options?: {
    fileId?: string;
    resourceKey?: string;
    ticket?: string;
    download?: boolean;
    filename?: string;
  }
): string {
  const clean = unwrapLegacyNetlifyProxyUrl(rawUrl);
  if (!clean || isCloudFileUrl(clean) || isProtonDriveUrl(clean) || /\/folders\//i.test(clean)) return '';

  let apiBase = '';
  if (backendPdfProxyState === false) {
    const workerBase = getStoredWorkerBaseUrl();
    if (!workerBase) return '';
    apiBase = workerBase;
  } else {
    apiBase = resolveSafePdfProxyBase();
  }

  const driveId = (options?.fileId || extractDriveFileId(clean) || '').trim();
  if (driveId) {
    const docType = extractGoogleDocKind(clean);
    const rk = (options?.resourceKey || extractGoogleDriveResourceKey(clean) || '').trim();
    const params = new URLSearchParams({ id: driveId, docType });
    if (rk) params.set('rk', rk);
    if (options?.ticket?.trim()) params.set('ticket', options.ticket.trim());
    if (options?.download) params.set('download', '1');
    if (options?.filename?.trim()) params.set('filename', options.filename.trim());
    return `${apiBase}/api/pdf/stream?${params.toString()}`;
  }

  if (/^https?:\/\//i.test(clean)) {
    const params = new URLSearchParams({ url: clean });
    if (options?.download) params.set('download', '1');
    if (options?.filename?.trim()) params.set('filename', options.filename.trim());
    return `${apiBase}/api/pdf/stream?${params.toString()}`;
  }

  return '';
}

export function buildPdfMetaProxyUrl(
  rawUrl: string | undefined | null,
  options?: {
    fileId?: string;
    resourceKey?: string;
    ticket?: string;
  }
): string {
  if (backendPdfProxyState === false || backendPdfMetaState === false) return '';
  const clean = unwrapLegacyNetlifyProxyUrl(rawUrl);
  if (!clean || isCloudFileUrl(clean) || isProtonDriveUrl(clean) || /\/folders\//i.test(clean)) return '';

  const apiBase = resolveSafePdfProxyBase();
  const driveId = (options?.fileId || extractDriveFileId(clean) || '').trim();
  if (driveId) {
    const docType = extractGoogleDocKind(clean);
    const rk = (options?.resourceKey || extractGoogleDriveResourceKey(clean) || '').trim();
    const params = new URLSearchParams({ id: driveId, docType });
    if (rk) params.set('rk', rk);
    if (options?.ticket?.trim()) params.set('ticket', options.ticket.trim());
    return `${apiBase}/api/pdf/meta?${params.toString()}`;
  }

  if (/^https?:\/\//i.test(clean)) {
    const params = new URLSearchParams({ url: clean });
    return `${apiBase}/api/pdf/meta?${params.toString()}`;
  }

  return '';
}

export function getCachedPdfMetaSync(rawUrl: string | undefined | null): PdfMetaInfo | null {
  const key = buildPdfCacheKey(rawUrl);
  if (!key) return null;
  const cached = PDF_META_CLIENT_CACHE.get(key);
  if (!cached || cached.expiresAt <= Date.now()) {
    if (cached) PDF_META_CLIENT_CACHE.delete(key);
    return null;
  }
  return cached.meta;
}

export async function fetchPdfMeta(
  rawUrl: string | undefined | null,
  options?: {
    fileId?: string;
    resourceKey?: string;
    ticket?: string;
  }
): Promise<PdfMetaInfo | null> {
  if (backendPdfProxyState === false || backendPdfMetaState === false) return null;
  const cacheKey = buildPdfCacheKey(rawUrl);
  if (cacheKey) {
    const cached = PDF_META_CLIENT_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.meta;
    }
  }

  const metaUrl = buildPdfMetaProxyUrl(rawUrl, options);
  if (!metaUrl) return null;

  const inflightKey = cacheKey || metaUrl;
  const existing = PDF_META_INFLIGHT.get(inflightKey);
  if (existing) return existing;

  const task = (async () => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 8_000);
    try {
      const resp = await fetch(metaUrl, {
        method: 'GET',
        credentials: 'same-origin',
        signal: ctrl.signal
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !ct.includes('application/json')) {
        if (ct.includes('text/html')) {
          backendPdfMetaState = false;
        }
        return null;
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        totalBytes?: number;
        supportsRanges?: boolean;
        tooLargeForPreview?: boolean;
        previewLimitBytes?: number;
      };
      if (!data?.ok) return null;
      backendPdfMetaState = true;
      markBackendPdfProxyAvailable();
      const totalBytes = Number(data.totalBytes || 0);
      const previewLimitBytes = Number(data.previewLimitBytes || PDF_PREVIEW_LIMIT_BYTES);
      const meta: PdfMetaInfo = {
        totalBytes: Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : 0,
        supportsRanges: Boolean(data.supportsRanges),
        tooLargeForPreview: Boolean(data.tooLargeForPreview || totalBytes > previewLimitBytes),
        previewLimitBytes
      };
      if (cacheKey && meta.totalBytes > 0) {
        PDF_META_CLIENT_CACHE.set(cacheKey, {
          meta,
          expiresAt: Date.now() + 10 * 60 * 1000
        });
      }
      return meta;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
      PDF_META_INFLIGHT.delete(inflightKey);
    }
  })();

  PDF_META_INFLIGHT.set(inflightKey, task);
  return task;
}

const PDF_PAGE_STORAGE_PREFIX = 'studypulse_pdf_page:';

export function readSavedPdfPage(cacheKey: string): number {
  if (!cacheKey || typeof window === 'undefined') return 1;
  try {
    const raw = window.localStorage.getItem(`${PDF_PAGE_STORAGE_PREFIX}${cacheKey}`);
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

export function writeSavedPdfPage(cacheKey: string, page: number): void {
  if (!cacheKey || !Number.isInteger(page) || page < 1 || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PDF_PAGE_STORAGE_PREFIX}${cacheKey}`, String(page));
  } catch {}
}
