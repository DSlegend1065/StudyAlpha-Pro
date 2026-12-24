import { resolveSafePdfProxyBase } from './pdfCacheService';

export interface ProtonSessionResult {
  ok: boolean;
  ticket?: string;
  filename?: string;
  mimeType?: string;
  sizeBytes?: number;
  isPdf?: boolean;
  downloadUrl?: string;
  streamUrl?: string;
  code?: string;
  passwordRequired?: boolean;
  error?: string;
}

const protonSessionCache = new Map<string, { result: ProtonSessionResult; expiresAt: number }>();

function buildAbsoluteOrSameOriginUrl(pathOrUrl: string): string {
  const base = resolveSafePdfProxyBase();
  if (!base) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${base}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
}

export async function createProtonDownloadSession(
  protonUrl: string,
  options: { filename?: string; password?: string; bypassCache?: boolean } = {}
): Promise<ProtonSessionResult> {
  const cleanUrl = (protonUrl || '').trim();
  const cacheKey = `${cleanUrl}::${options.password || ''}`;

  if (!options.bypassCache) {
    const cached = protonSessionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && cached.result.ok) {
      return cached.result;
    }
  }

  const base = resolveSafePdfProxyBase();
  const endpoint = `${base}/api/proton/session`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: base ? 'omit' : 'same-origin',
      body: JSON.stringify({
        url: cleanUrl,
        filename: options.filename || undefined,
        password: options.password || undefined
      })
    });

    const data = (await response.json().catch(() => null)) as ProtonSessionResult | null;
    if (!response.ok || !data?.ok || !data.downloadUrl) {
      return {
        ok: false,
        code: data?.code || `HTTP_${response.status}`,
        passwordRequired: Boolean(data?.passwordRequired),
        error:
          data?.error ||
          'Could not connect to Proton Drive to start the direct download.'
      };
    }

    const hydrated: ProtonSessionResult = {
      ...data,
      downloadUrl: buildAbsoluteOrSameOriginUrl(data.downloadUrl),
      streamUrl: data.streamUrl ? buildAbsoluteOrSameOriginUrl(data.streamUrl) : undefined
    };

    // Cache valid opaque ticket briefly (8 min, server TTL is 10 min) so repeat taps are 0ms
    protonSessionCache.set(cacheKey, {
      result: hydrated,
      expiresAt: Date.now() + 8 * 60 * 1000
    });

    return hydrated;
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: 'Could not reach the download server. Please check your connection and try again.'
    };
  }
}

export function clearCachedProtonSession(protonUrl: string, password = ''): void {
  protonSessionCache.delete(`${(protonUrl || '').trim()}::${password}`);
}

/**
 * Triggers a direct same-origin file download into the browser's native Download Manager.
 * Never opens an external tab, never navigates away, and never uses window.open().
 */
export function triggerSameOriginFileDownload(url: string, filename: string): void {
  if (typeof document === 'undefined' || !url) return;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename || 'Study-Material.pdf';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
