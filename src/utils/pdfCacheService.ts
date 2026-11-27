import { isCloudFileUrl } from './cloudFileStorage';
import { extractDriveFileId, extractGoogleDriveResourceKey } from './driveUtils';

// Remember whether the host provides the /api/pdf/stream proxy (static hosts serve index.html)
let backendPdfProxyState: boolean | null = null;

export function isBackendPdfProxyAvailable(): boolean | null {
  return backendPdfProxyState;
}

export function markBackendPdfProxyAvailable(): void {
  backendPdfProxyState = true;
}

export function markBackendPdfProxyUnavailable(): void {
  backendPdfProxyState = false;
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
  const clean = (rawUrl || '').trim();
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

export function buildPdfStreamProxyUrl(
  rawUrl: string | undefined | null,
  options?: {
    fileId?: string;
    resourceKey?: string;
    ticket?: string;
  }
): string {
  if (backendPdfProxyState === false) return '';
  const clean = (rawUrl || '').trim();
  if (!clean || isCloudFileUrl(clean) || /\/folders\//i.test(clean)) return '';

  const driveId = (options?.fileId || extractDriveFileId(clean) || '').trim();
  if (driveId) {
    const docType = extractGoogleDocKind(clean);
    const rk = (options?.resourceKey || extractGoogleDriveResourceKey(clean) || '').trim();
    const params = new URLSearchParams({ id: driveId, docType });
    if (rk) params.set('rk', rk);
    if (options?.ticket?.trim()) params.set('ticket', options.ticket.trim());
    return `/api/pdf/stream?${params.toString()}`;
  }

  if (/^https?:\/\//i.test(clean)) {
    const params = new URLSearchParams({ url: clean });
    return `/api/pdf/stream?${params.toString()}`;
  }

  return '';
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
