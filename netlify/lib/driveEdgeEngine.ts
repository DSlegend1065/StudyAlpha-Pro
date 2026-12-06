/**
 * Shared Web-Standard Google Drive Video & PDF Streaming Engine for Netlify Edge Functions.
 * Zero Node-only dependencies; runs natively on Deno/Web Standard Request & Response with full ReadableStream support.
 */

const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,80}$/;
const RESOURCE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_PATTERN = /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i;
const SAFE_TOKEN_PATTERN = /^[a-zA-Z0-9_.:\-+=~\/]{1,512}$/;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB range cap for MP4/WebM scrubbing
const CONTAINER_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CONTAINER_CACHE = 100;

interface ContainerProbeInfo {
  containerFormat: 'mpegts' | 'mp4' | 'webm' | 'unknown';
  sizeBytes?: number;
  durationSec?: number;
  firstPtsSec?: number;
  patPmtPrefix?: Uint8Array;
  expiresAt: number;
}

const CONTAINER_CACHE = new Map<string, ContainerProbeInfo>();
const RESOLVED_UPSTREAM_TTL_MS = 15 * 60 * 1000;
const MAX_RESOLVED_UPSTREAM_CACHE = 120;
const RESOLVED_UPSTREAM_CACHE = new Map<
  string,
  { directUrl: string; cookieHeader: string; expiresAt: number }
>();

function getCachedResolvedUpstream(key: string) {
  const entry = RESOLVED_UPSTREAM_CACHE.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    RESOLVED_UPSTREAM_CACHE.delete(key);
    return null;
  }
  return entry;
}

function setCachedResolvedUpstream(key: string, directUrl: string, cookieHeader: string) {
  if (!directUrl) return;
  while (RESOLVED_UPSTREAM_CACHE.size >= MAX_RESOLVED_UPSTREAM_CACHE) {
    const oldest = RESOLVED_UPSTREAM_CACHE.keys().next().value;
    if (!oldest) break;
    RESOLVED_UPSTREAM_CACHE.delete(oldest);
  }
  RESOLVED_UPSTREAM_CACHE.set(key, {
    directUrl,
    cookieHeader,
    expiresAt: Date.now() + RESOLVED_UPSTREAM_TTL_MS
  });
}

function getEnvVar(name: string): string {
  try {
    const netlifyGlobal = (
      globalThis as {
        Netlify?: { env?: { get?: (key: string) => string | undefined } };
      }
    ).Netlify;
    const val = netlifyGlobal?.env?.get?.(name);
    if (val) return val.trim();
  } catch {}
  return '';
}

function getCachedContainer(cacheKey: string): ContainerProbeInfo | null {
  const entry = CONTAINER_CACHE.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    CONTAINER_CACHE.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCachedContainer(
  cacheKey: string,
  value: Omit<ContainerProbeInfo, 'expiresAt'>
): void {
  while (CONTAINER_CACHE.size >= MAX_CONTAINER_CACHE) {
    const oldest = CONTAINER_CACHE.keys().next().value;
    if (!oldest) break;
    CONTAINER_CACHE.delete(oldest);
  }
  CONTAINER_CACHE.set(cacheKey, {
    ...value,
    expiresAt: Date.now() + CONTAINER_CACHE_TTL_MS
  });
}

function buildCorsHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type, Authorization',
    'Access-Control-Expose-Headers':
      'Content-Length, Content-Range, Accept-Ranges, Content-Type, Content-Disposition, X-PDF-Total-Bytes, X-TS-Start-Seconds, X-TS-Duration-Seconds',
    Vary: 'Origin, Range',
    ...extra
  };
}

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildCorsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    })
  });
}

function clampRangeHeader(rawRange: string, method: 'GET' | 'HEAD'): string {
  const trimmed = (rawRange || '').trim();
  if (!trimmed || !RANGE_HEADER_PATTERN.test(trimmed)) {
    return method === 'GET' ? `bytes=0-${CHUNK_SIZE_BYTES - 1}` : 'bytes=0-';
  }
  const singleMatch = trimmed.match(/^bytes=(\d+)-(\d*)$/i);
  if (!singleMatch) return trimmed;
  const start = Number(singleMatch[1]);
  if (!Number.isFinite(start) || start < 0) {
    return method === 'GET' ? `bytes=0-${CHUNK_SIZE_BYTES - 1}` : 'bytes=0-';
  }
  if (!singleMatch[2]) {
    if (method !== 'GET') return `bytes=${start}-`;
    return `bytes=${start}-${start + CHUNK_SIZE_BYTES - 1}`;
  }
  const requestedEnd = Number(singleMatch[2]);
  if (!Number.isFinite(requestedEnd) || requestedEnd < start) {
    return `bytes=${start}-${start + CHUNK_SIZE_BYTES - 1}`;
  }
  const cappedEnd = Math.min(requestedEnd, start + CHUNK_SIZE_BYTES - 1);
  return `bytes=${start}-${cappedEnd}`;
}

function getBearerToken(request: Request): string {
  const raw = String(request.headers.get('Authorization') || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  const token = raw.slice(7).trim();
  return token.length >= 20 && token.length <= 4096 ? token : '';
}

function extractDriveIdAndKeyFromAnyLink(input: string): {
  fileId: string;
  resourceKey: string;
} {
  const cleaned = String(input || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'<(\s]+|["'>)\s]+$/g, '');
  if (!cleaned) return { fileId: '', resourceKey: '' };

  if (FILE_ID_PATTERN.test(cleaned) && !cleaned.includes('/') && !cleaned.includes('.')) {
    return { fileId: cleaned, resourceKey: '' };
  }

  if (/\/folders\//i.test(cleaned)) {
    return { fileId: '', resourceKey: '' };
  }

  const rkMatch = cleaned.match(/[?&](?:resourcekey|rk)=([a-zA-Z0-9_-]{1,80})/i);
  const resourceKey =
    rkMatch?.[1] && RESOURCE_KEY_PATTERN.test(rkMatch[1]) ? rkMatch[1] : '';

  const patterns = [
    /googleapis\.com\/drive\/v3\/files\/([a-zA-Z0-9_-]{10,80})/i,
    /\/(?:file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,80})/i,
    /\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]{10,80})/i,
    /\/d\/([a-zA-Z0-9_-]{25,80})/i,
    /[?&]id=([a-zA-Z0-9_-]{10,80})/i
  ];

  for (const pattern of patterns) {
    const match = cleaned.match(pattern);
    if (match?.[1] && FILE_ID_PATTERN.test(match[1])) {
      return { fileId: match[1], resourceKey };
    }
  }

  return { fileId: '', resourceKey: '' };
}

function isBinaryMediaResponse(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (
    !ct ||
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain')
  ) {
    return false;
  }
  return (
    ct.startsWith('video/') ||
    ct.startsWith('audio/') ||
    ct.includes('octet-stream') ||
    ct.includes('mp4') ||
    ct.includes('mp2t') ||
    ct.includes('webm') ||
    ct.includes('matroska') ||
    ct.includes('quicktime')
  );
}

function isBinaryPdfResponse(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (
    !ct ||
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain')
  ) {
    return false;
  }
  return ct.includes('application/pdf') || ct.includes('octet-stream') || ct.includes('x-pdf');
}

function isBinaryDownloadResponse(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (
    !ct ||
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain')
  ) {
    return false;
  }
  return true;
}

function buildSafeContentDisposition(rawName: string, defaultExt = '.pdf'): string {
  const safeExt = /^\.[a-z0-9]{1,8}$/i.test(defaultExt) ? defaultExt.toLowerCase() : '.pdf';
  const cleaned = String(rawName || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  const base = cleaned || 'StudyAlphaPro_Document';
  const safeName = /\.[a-z0-9]{2,6}$/i.test(base) ? base : `${base}${safeExt}`;
  const asciiFallback =
    safeName
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\;]/g, '_')
      .trim() || `StudyAlphaPro_Document${safeExt}`;
  const encodedUtf8 = encodeURIComponent(safeName).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

function extractCookies(headers: Headers): string {
  const pairs: string[] = [];
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === 'function') {
    for (const raw of getSetCookie.call(headers)) {
      const pair = raw.split(';')[0]?.trim();
      if (pair) pairs.push(pair);
    }
  } else {
    const combined = headers.get('set-cookie');
    if (combined) {
      for (const m of combined.match(/(?:^|,\s*)([^;,\s]+=[^;,\s]+)/g) || []) {
        const pair = m.replace(/^,\s*/, '').trim();
        if (pair && !/^(expires|path|domain|max-age|samesite|secure|httponly)=/i.test(pair)) {
          pairs.push(pair);
        }
      }
    }
  }
  return pairs.join('; ');
}

function extractHtmlToken(html: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchA = html.match(
    new RegExp(`<input[^>]+name=["']${escaped}["'][^>]+value=["']([^"']+)["']`, 'i')
  );
  const matchB = html.match(
    new RegExp(`<input[^>]+value=["']([^"']+)["'][^>]+name=["']${escaped}["']`, 'i')
  );
  const matchQ = html.match(
    new RegExp(`[?&](?:amp;)?${escaped}=([a-zA-Z0-9_.:\-+=~%]{1,512})`, 'i')
  );
  let raw = (matchA?.[1] || matchB?.[1] || matchQ?.[1] || '').trim();
  if (raw.includes('%')) {
    try {
      raw = decodeURIComponent(raw);
    } catch {}
  }
  return SAFE_TOKEN_PATTERN.test(raw) ? raw : '';
}

function extractFormHiddenInputs(html: string): Record<string, string> {
  const params: Record<string, string> = {};
  const inputRegex = /<input\b[^>]*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = inputRegex.exec(html)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = tag.match(/\bname=["']([a-zA-Z0-9_.-]{1,40})["']/i);
    const valMatch = tag.match(/\bvalue=["']([^"']{1,512})["']/i);
    if (nameMatch?.[1] && valMatch?.[1] && SAFE_TOKEN_PATTERN.test(valMatch[1])) {
      params[nameMatch[1]] = valMatch[1];
    }
  }
  return params;
}

async function readBoundedHtml(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let total = 0;
  let text = '';
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        text += decoder.decode(value, { stream: true });
      }
    }
    text += decoder.decode();
  } catch {
    // Ignore read interruption cleanly
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
  return text;
}

function buildDriveUrl(host: 'usercontent' | 'docs', params: Record<string, string>): string {
  const base =
    host === 'docs'
      ? 'https://docs.google.com/uc'
      : 'https://drive.usercontent.google.com/download';
  const query = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val) query.set(key, val);
  }
  return `${base}?${query.toString()}`;
}

async function fetchDriveUpstream(
  fileId: string,
  resourceKey: string,
  rangeHeader: string,
  method: 'GET' | 'HEAD',
  apiKey: string,
  authToken: string,
  acceptPdf = false,
  acceptAnyBinary = false
): Promise<Response> {
  const isValid = acceptAnyBinary
    ? isBinaryDownloadResponse
    : acceptPdf
    ? isBinaryPdfResponse
    : isBinaryMediaResponse;
  const effectiveMethod: 'GET' = 'GET';
  const effectiveRange = method === 'HEAD' ? 'bytes=0-0' : rangeHeader;
  const baseHeaders: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: acceptAnyBinary ? '*/*' : acceptPdf ? 'application/pdf,*/*' : '*/*'
  };
  if (effectiveRange) {
    baseHeaders.Range = effectiveRange;
  }

  if (authToken) {
    const headers: Record<string, string> = {
      ...baseHeaders,
      Authorization: `Bearer ${authToken}`
    };
    if (resourceKey) {
      headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
    }
    const authResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?alt=media&supportsAllDrives=true`,
      { method: effectiveMethod, redirect: 'follow', headers }
    );
    if (isValid(authResp)) return authResp;
    try {
      await authResp.body?.cancel();
    } catch {}
  }

  if (apiKey) {
    const apiUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
    const apiHeaders: Record<string, string> = { ...baseHeaders };
    if (resourceKey) {
      apiHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
    }
    const apiResp = await fetch(apiUrl, {
      method: effectiveMethod,
      redirect: 'follow',
      headers: apiHeaders
    });
    if (isValid(apiResp)) return apiResp;
    try {
      await apiResp.body?.cancel();
    } catch {}
  }

  // Fast 1-hop path: reuse previously confirmed direct Drive URL + cookies for subsequent PDF/media chunks
  const upstreamCacheKey = `${fileId}:${resourceKey || ''}`;
  if (!authToken) {
    const cachedDirect = getCachedResolvedUpstream(upstreamCacheKey);
    if (cachedDirect) {
      const fastHeaders = cachedDirect.cookieHeader
        ? { ...baseHeaders, Cookie: cachedDirect.cookieHeader }
        : baseHeaders;
      try {
        const fastResp = await fetch(cachedDirect.directUrl, {
          method: effectiveMethod,
          redirect: 'follow',
          headers: fastHeaders
        });
        if (isValid(fastResp)) return fastResp;
        RESOLVED_UPSTREAM_CACHE.delete(upstreamCacheKey);
        try {
          await fastResp.body?.cancel();
        } catch {}
      } catch {
        RESOLVED_UPSTREAM_CACHE.delete(upstreamCacheKey);
      }
    }
  }

  const primaryUrl = buildDriveUrl('usercontent', {
    id: fileId,
    export: 'download',
    confirm: 't',
    resourcekey: resourceKey
  });

  const firstResp = await fetch(primaryUrl, {
    method: effectiveMethod,
    redirect: 'follow',
    headers: baseHeaders
  });

  if (isValid(firstResp)) {
    if (!authToken) setCachedResolvedUpstream(upstreamCacheKey, firstResp.url || primaryUrl, '');
    return firstResp;
  }

  if (firstResp.status === 416 && method === 'GET') {
    try {
      await firstResp.body?.cancel();
    } catch {}
    const openResp = await fetch(primaryUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { ...baseHeaders, Range: 'bytes=0-' }
    });
    if (isValid(openResp)) {
      if (!authToken) setCachedResolvedUpstream(upstreamCacheKey, openResp.url || primaryUrl, '');
      return openResp;
    }
    try {
      await openResp.body?.cancel();
    } catch {}
  }

  let confirmToken = 't';
  let uuidToken = '';
  let atToken = '';
  let extraFormParams: Record<string, string> = {};
  const firstCookies = extractCookies(firstResp.headers);
  const firstCt = (firstResp.headers.get('content-type') || '').toLowerCase();

  if (firstCt.includes('text/html')) {
    const html = await readBoundedHtml(firstResp, MAX_CONFIRM_HTML_BYTES);
    extraFormParams = extractFormHiddenInputs(html);
    confirmToken = extraFormParams.confirm || extractHtmlToken(html, 'confirm') || 't';
    uuidToken = extraFormParams.uuid || extractHtmlToken(html, 'uuid');
    atToken = extraFormParams.at || extractHtmlToken(html, 'at');
  } else {
    try {
      await firstResp.body?.cancel();
    } catch {}
  }

  if (uuidToken || atToken || firstCookies || confirmToken !== 't') {
    const confirmedUrl = buildDriveUrl('usercontent', {
      ...extraFormParams,
      id: fileId,
      export: 'download',
      confirm: confirmToken || 't',
      uuid: uuidToken,
      at: atToken,
      resourcekey: resourceKey
    });
    const retryHeaders = firstCookies ? { ...baseHeaders, Cookie: firstCookies } : baseHeaders;
    const confirmedResp = await fetch(confirmedUrl, {
      method: effectiveMethod,
      redirect: 'follow',
      headers: retryHeaders
    });
    if (isValid(confirmedResp)) {
      if (!authToken) {
        setCachedResolvedUpstream(upstreamCacheKey, confirmedResp.url || confirmedUrl, firstCookies);
      }
      return confirmedResp;
    }
    try {
      await confirmedResp.body?.cancel();
    } catch {}
  }

  const fallbackUrl = buildDriveUrl('docs', {
    export: 'download',
    confirm: confirmToken || 't',
    id: fileId,
    resourcekey: resourceKey
  });
  const fallbackHeaders = firstCookies ? { ...baseHeaders, Cookie: firstCookies } : baseHeaders;
  const fallbackResp = await fetch(fallbackUrl, {
    method: effectiveMethod,
    redirect: 'follow',
    headers: fallbackHeaders
  });
  if (isValid(fallbackResp)) {
    if (!authToken) {
      setCachedResolvedUpstream(upstreamCacheKey, fallbackResp.url || fallbackUrl, firstCookies);
    }
    return fallbackResp;
  }

  const fallbackCt = (fallbackResp.headers.get('content-type') || '').toLowerCase();
  const mergedCookies = [firstCookies, extractCookies(fallbackResp.headers)]
    .filter(Boolean)
    .join('; ');

  if (fallbackCt.includes('text/html')) {
    const html = await readBoundedHtml(fallbackResp, MAX_CONFIRM_HTML_BYTES);
    const nextExtra = extractFormHiddenInputs(html);
    const nextConfirm = nextExtra.confirm || extractHtmlToken(html, 'confirm') || 't';
    const nextUuid = nextExtra.uuid || extractHtmlToken(html, 'uuid');
    const nextAt = nextExtra.at || extractHtmlToken(html, 'at');

    const finalUrl = buildDriveUrl(nextUuid ? 'usercontent' : 'docs', {
      ...nextExtra,
      id: fileId,
      export: 'download',
      confirm: nextConfirm,
      uuid: nextUuid,
      at: nextAt,
      resourcekey: resourceKey
    });
    const finalHeaders = mergedCookies ? { ...baseHeaders, Cookie: mergedCookies } : baseHeaders;
    const finalResp = await fetch(finalUrl, {
      method: effectiveMethod,
      redirect: 'follow',
      headers: finalHeaders
    });
    if (isValid(finalResp) && !authToken) {
      setCachedResolvedUpstream(upstreamCacheKey, finalResp.url || finalUrl, mergedCookies);
    }
    return finalResp;
  }

  return fallbackResp;
}

function findTsSyncOffset(bytes: Uint8Array): number {
  const limit = Math.min(bytes.length - 565, 2048);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x47 &&
      bytes[i + 188] === 0x47 &&
      bytes[i + 376] === 0x47 &&
      bytes[i + 564] === 0x47
    ) {
      return i;
    }
  }
  return -1;
}

function parseTsPatPmtAndPts(bytes: Uint8Array): {
  isMpegTs: boolean;
  firstPtsSec: number | null;
  lastPtsSec: number | null;
  patPmtPrefix: Uint8Array | null;
} {
  const syncOffset = findTsSyncOffset(bytes);
  if (syncOffset < 0) {
    return { isMpegTs: false, firstPtsSec: null, lastPtsSec: null, patPmtPrefix: null };
  }

  let firstPts: number | null = null;
  let lastPts: number | null = null;
  let patPacket: Uint8Array | null = null;
  let pmtPacket: Uint8Array | null = null;
  let pmtPid: number | null = null;

  for (let i = syncOffset; i + 188 <= bytes.length; i += 188) {
    if (bytes[i] !== 0x47) continue;
    const pusi = (bytes[i + 1] & 0x40) !== 0;
    const pid = ((bytes[i + 1] & 0x1f) << 8) | bytes[i + 2];
    const afc = (bytes[i + 3] >> 4) & 0x03;
    let pos = i + 4;
    if (afc === 0 || afc === 2) continue;
    if (afc === 3) {
      const afLen = bytes[pos];
      pos += 1 + afLen;
    }
    if (pos >= i + 188) continue;

    if (pid === 0x0000 && pusi && !patPacket) {
      patPacket = bytes.slice(i, i + 188);
      const pointer = bytes[pos];
      const tableStart = pos + 1 + pointer;
      if (tableStart + 12 <= i + 188 && bytes[tableStart] === 0x00) {
        const secLen = ((bytes[tableStart + 1] & 0x0f) << 8) | bytes[tableStart + 2];
        const progStart = tableStart + 8;
        const progEnd = Math.min(i + 188, tableStart + 3 + secLen - 4);
        for (let p = progStart; p + 4 <= progEnd; p += 4) {
          const progNum = (bytes[p] << 8) | bytes[p + 1];
          const candPid = ((bytes[p + 2] & 0x1f) << 8) | bytes[p + 3];
          if (progNum !== 0 && candPid > 0) {
            pmtPid = candPid;
            break;
          }
        }
      }
    } else if (pmtPid !== null && pid === pmtPid && pusi && !pmtPacket) {
      pmtPacket = bytes.slice(i, i + 188);
    }

    if (pusi && pos + 14 <= i + 188) {
      if (bytes[pos] === 0x00 && bytes[pos + 1] === 0x00 && bytes[pos + 2] === 0x01) {
        const streamId = bytes[pos + 3];
        if (streamId >= 0xc0 && streamId <= 0xef) {
          const ptsDtsFlags = (bytes[pos + 7] >> 6) & 0x03;
          if (ptsDtsFlags >= 2) {
            const p0 = bytes[pos + 9];
            const p1 = bytes[pos + 10];
            const p2 = bytes[pos + 11];
            const p3 = bytes[pos + 12];
            const p4 = bytes[pos + 13];
            const pts =
              (p0 & 0x0e) * 536870912 +
              (p1 & 0xff) * 4194304 +
              (p2 & 0xfe) * 16384 +
              (p3 & 0xff) * 128 +
              ((p4 >> 1) & 0x7f);
            if (firstPts === null) firstPts = pts;
            lastPts = pts;
          }
        }
      }
    }
  }

  let patPmtPrefix: Uint8Array | null = null;
  if (patPacket && pmtPacket) {
    patPmtPrefix = new Uint8Array(patPacket.length + pmtPacket.length);
    patPmtPrefix.set(patPacket, 0);
    patPmtPrefix.set(pmtPacket, patPacket.length);
  }

  return {
    isMpegTs: true,
    firstPtsSec: firstPts !== null ? firstPts / 90000 : null,
    lastPtsSec: lastPts !== null ? lastPts / 90000 : null,
    patPmtPrefix
  };
}

function findTsSeekPacket(
  bytes: Uint8Array,
  windowStartByte: number
): { startByte: number; ptsSec: number | null } {
  const syncOffset = findTsSyncOffset(bytes);
  if (syncOffset < 0) {
    return { startByte: windowStartByte, ptsSec: null };
  }

  let firstVideoPes: { offset: number; ptsSec: number | null } | null = null;
  let firstKeyframe: { offset: number; ptsSec: number | null } | null = null;

  for (let i = syncOffset; i + 188 <= bytes.length; i += 188) {
    if (bytes[i] !== 0x47) continue;
    const pusi = (bytes[i + 1] & 0x40) !== 0;
    const afc = (bytes[i + 3] >> 4) & 0x03;
    let pos = i + 4;
    let hasRandomAccess = false;
    if (afc === 0 || afc === 2) continue;
    if (afc === 3) {
      const afLen = bytes[pos];
      if (afLen >= 1 && pos + 1 < i + 188) {
        hasRandomAccess = (bytes[pos + 1] & 0x40) !== 0;
      }
      pos += 1 + afLen;
    }
    if (!pusi || pos + 14 > i + 188) continue;
    if (bytes[pos] === 0x00 && bytes[pos + 1] === 0x00 && bytes[pos + 2] === 0x01) {
      const streamId = bytes[pos + 3];
      if (streamId >= 0xe0 && streamId <= 0xef) {
        let ptsSec: number | null = null;
        const ptsDtsFlags = (bytes[pos + 7] >> 6) & 0x03;
        if (ptsDtsFlags >= 2) {
          const p0 = bytes[pos + 9];
          const p1 = bytes[pos + 10];
          const p2 = bytes[pos + 11];
          const p3 = bytes[pos + 12];
          const p4 = bytes[pos + 13];
          const pts =
            (p0 & 0x0e) * 536870912 +
            (p1 & 0xff) * 4194304 +
            (p2 & 0xfe) * 16384 +
            (p3 & 0xff) * 128 +
            ((p4 >> 1) & 0x7f);
          ptsSec = pts / 90000;
        }
        if (!firstVideoPes) {
          firstVideoPes = { offset: i, ptsSec };
        }
        let isIdrOrSps = hasRandomAccess;
        if (!isIdrOrSps) {
          const pesHeaderLen = bytes[pos + 8] || 0;
          const payloadStart = pos + 9 + pesHeaderLen;
          for (let k = payloadStart; k + 4 < i + 188; k++) {
            if (bytes[k] === 0x00 && bytes[k + 1] === 0x00 && bytes[k + 2] === 0x01) {
              const nalType = bytes[k + 3] & 0x1f;
              if (nalType === 7 || nalType === 5) {
                isIdrOrSps = true;
                break;
              }
            }
          }
        }
        if (isIdrOrSps) {
          firstKeyframe = { offset: i, ptsSec };
          break;
        }
      }
    }
  }

  const chosen = firstKeyframe || firstVideoPes;
  if (!chosen) {
    return { startByte: windowStartByte + syncOffset, ptsSec: null };
  }
  return {
    startByte: windowStartByte + chosen.offset,
    ptsSec: chosen.ptsSec
  };
}

async function fetchDriveRangeBytes(
  fileId: string,
  resourceKey: string,
  authToken: string,
  apiKey: string,
  startByte: number,
  endByte: number
): Promise<{ bytes: Uint8Array; totalSizeBytes?: number } | null> {
  const rangeHeader = `bytes=${Math.max(0, startByte)}-${Math.max(startByte, endByte)}`;
  const resp = await fetchDriveUpstream(
    fileId,
    resourceKey,
    rangeHeader,
    'GET',
    apiKey,
    authToken,
    false
  );
  if (!isBinaryMediaResponse(resp)) {
    try {
      await resp.body?.cancel();
    } catch {}
    return null;
  }
  const cr = resp.headers.get('content-range') || '';
  const totalMatch = cr.match(/\/(\d+)$/);
  const totalSizeBytes = totalMatch?.[1] ? Number(totalMatch[1]) : undefined;
  const arr = await resp.arrayBuffer();
  return {
    bytes: new Uint8Array(arr),
    totalSizeBytes: Number.isFinite(totalSizeBytes) ? totalSizeBytes : undefined
  };
}

function bytesContainAscii(
  bytes: Uint8Array,
  start: number,
  end: number,
  target: string
): boolean {
  const needle: number[] = [];
  for (let i = 0; i < target.length; i++) needle.push(target.charCodeAt(i));
  for (let i = start; i <= end - needle.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (bytes[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

async function probeDriveContainerInfo(
  fileId: string,
  resourceKey: string,
  authToken: string,
  apiKey: string
): Promise<Omit<ContainerProbeInfo, 'expiresAt'> | null> {
  const cacheKey = `${fileId}:${resourceKey || ''}`;
  const cached = getCachedContainer(cacheKey);
  if (cached) return cached;

  const head = await fetchDriveRangeBytes(fileId, resourceKey, authToken, apiKey, 0, 65535).catch(
    () => null
  );
  if (!head || head.bytes.length < 16) return null;

  const tsInfo = parseTsPatPmtAndPts(head.bytes);
  if (!tsInfo.isMpegTs) {
    const isMp4 = bytesContainAscii(head.bytes, 4, Math.min(16, head.bytes.length), 'ftyp');
    const isWebm =
      head.bytes[0] === 0x1a &&
      head.bytes[1] === 0x45 &&
      head.bytes[2] === 0xdf &&
      head.bytes[3] === 0xa3;
    const probe: Omit<ContainerProbeInfo, 'expiresAt'> = {
      containerFormat: isMp4 ? 'mp4' : isWebm ? 'webm' : 'unknown',
      sizeBytes: head.totalSizeBytes
    };
    setCachedContainer(cacheKey, probe);
    return probe;
  }

  let durationSec: number | undefined;
  if (head.totalSizeBytes && head.totalSizeBytes > 131072 && tsInfo.firstPtsSec !== null) {
    const tailStart = Math.max(0, head.totalSizeBytes - 131072);
    const tail = await fetchDriveRangeBytes(
      fileId,
      resourceKey,
      authToken,
      apiKey,
      tailStart,
      head.totalSizeBytes - 1
    ).catch(() => null);
    if (tail && tail.bytes.length >= 188) {
      const tailTs = parseTsPatPmtAndPts(tail.bytes);
      if (tailTs.lastPtsSec !== null && tailTs.lastPtsSec > tsInfo.firstPtsSec) {
        durationSec = Math.round((tailTs.lastPtsSec - tsInfo.firstPtsSec) * 100) / 100;
      }
    }
  }

  const probe: Omit<ContainerProbeInfo, 'expiresAt'> = {
    containerFormat: 'mpegts',
    sizeBytes: head.totalSizeBytes,
    durationSec,
    firstPtsSec: tsInfo.firstPtsSec ?? undefined,
    patPmtPrefix: tsInfo.patPmtPrefix || undefined
  };
  setCachedContainer(cacheKey, probe);
  return probe;
}

function prependPrefixToStream(
  prefix: Uint8Array,
  upstreamBody: ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const reader = upstreamBody.getReader();
  let prefixSent = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!prefixSent) {
        prefixSent = true;
        if (prefix.byteLength > 0) {
          controller.enqueue(prefix);
        }
      }
      const { value, done } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      if (value) controller.enqueue(value);
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } catch {}
    }
  });
}

function isSafePublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return null;
    }
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
      const [a, b] = host.split('.').map(Number);
      if (
        a === 10 ||
        a === 127 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 192 && b === 168) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 100 && b >= 64 && b <= 127) ||
        a >= 224
      ) {
        return null;
      }
    }
    if (host.startsWith('[') || host.includes(':')) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchSafePublicUrlWithRedirects(
  initialUrl: URL,
  headers: Record<string, string>
): Promise<Response | null> {
  let currentUrl: URL = initialUrl;
  for (let hop = 0; hop < 6; hop++) {
    const resp = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      try {
        await resp.body?.cancel();
      } catch {}
      if (!location) return null;
      let resolved: string;
      try {
        resolved = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      const safeNext = isSafePublicHttpUrl(resolved);
      if (!safeNext) return null;
      currentUrl = safeNext;
      continue;
    }
    return resp;
  }
  return null;
}

export function handleOptionsRequest(): Response {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders({ 'Access-Control-Max-Age': '86400' })
  });
}

export async function handleEdgeDriveResolve(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptionsRequest();
  if (request.method !== 'POST') return jsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });

  let body: { url?: string } = {};
  try {
    body = (await request.json()) as { url?: string };
  } catch {
    return jsonResponse(400, { ok: false, error: 'INVALID_JSON' });
  }

  const rawUrl = String(body?.url || '').trim();
  if (!rawUrl || rawUrl.length > 2048) {
    return jsonResponse(400, {
      ok: false,
      error: 'INVALID_URL',
      message: 'Provide a valid Google Drive link or file ID.'
    });
  }

  const { fileId, resourceKey } = extractDriveIdAndKeyFromAnyLink(rawUrl);
  if (!fileId) {
    return jsonResponse(400, {
      ok: false,
      error: 'UNSUPPORTED_DRIVE_LINK',
      message: 'Could not extract a Google Drive file ID from this link.'
    });
  }

  const authToken = getBearerToken(request);
  const apiKey = getEnvVar('GOOGLE_DRIVE_API_KEY') || getEnvVar('DRIVE_API_KEY');
  let fileMeta: Record<string, unknown> | null = null;
  let authenticated = false;
  let metaWarning = '';

  if (authToken) {
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${authToken}` };
      if (resourceKey) {
        headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }
      const metaResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?fields=id,name,mimeType,size,thumbnailLink,videoMediaMetadata&supportsAllDrives=true`,
        { headers }
      );
      if (metaResp.ok) {
        const data = (await metaResp.json()) as {
          id?: string;
          name?: string;
          mimeType?: string;
          size?: string;
          thumbnailLink?: string;
          videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string };
        };
        fileMeta = {
          id: data.id || fileId,
          name: data.name || 'Google Drive Video',
          mimeType: data.mimeType || 'video/mp4',
          size: data.size,
          thumbnailLink: data.thumbnailLink,
          width: data.videoMediaMetadata?.width,
          height: data.videoMediaMetadata?.height,
          durationMillis: data.videoMediaMetadata?.durationMillis
        };
        authenticated = true;
      } else if (metaResp.status === 401) {
        metaWarning = 'Google Drive session expired.';
      }
    } catch {
      metaWarning = 'Could not verify file metadata via Google Drive API.';
    }
  }

  const streamParams = new URLSearchParams({ id: fileId });
  if (resourceKey) streamParams.set('rk', resourceKey);

  const url = new URL(request.url);
  const relativeStreamUrl = `/api/drive/stream?${streamParams.toString()}`;
  const absoluteStreamUrl = `${url.origin}${relativeStreamUrl}`;

  const probe = await probeDriveContainerInfo(fileId, resourceKey, authToken, apiKey).catch(
    () => null
  );

  return jsonResponse(200, {
    ok: true,
    fileId,
    resourceKey: resourceKey || undefined,
    authenticated,
    supportsTranscode: false,
    file: fileMeta,
    containerFormat: probe?.containerFormat,
    sizeBytes: probe?.sizeBytes,
    durationSec: probe?.durationSec,
    firstPtsSec: probe?.firstPtsSec,
    warning: metaWarning || undefined,
    streamUrl: relativeStreamUrl,
    absoluteStreamUrl,
    onlinePlayerCloudUrl: 'https://onlineplayer.app/en/cloud-player',
    onlinePlayerAutoloadUrl: `https://onlineplayer.app/en/player?autoload=${encodeURIComponent(
      absoluteStreamUrl
    )}&theme=dark`
  });
}

export async function handleEdgeDriveTsSeek(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptionsRequest();
  if (request.method !== 'GET') return jsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });

  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();
  const targetSec = Math.max(0, Number(url.searchParams.get('targetSec') || 0));

  if (!FILE_ID_PATTERN.test(fileId)) {
    return jsonResponse(400, { ok: false, error: 'INVALID_FILE_ID' });
  }
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) {
    return jsonResponse(400, { ok: false, error: 'INVALID_RESOURCE_KEY' });
  }

  const authToken = getBearerToken(request);
  const apiKey = getEnvVar('GOOGLE_DRIVE_API_KEY') || getEnvVar('DRIVE_API_KEY');

  try {
    const info = await probeDriveContainerInfo(fileId, resourceKey, authToken, apiKey);
    if (!info || info.containerFormat !== 'mpegts' || !info.sizeBytes || !info.durationSec) {
      return jsonResponse(200, {
        ok: true,
        startByte: 0,
        actualStartSec: 0,
        durationSec: info?.durationSec || 0
      });
    }

    if (targetSec <= 1.5) {
      return jsonResponse(200, {
        ok: true,
        startByte: 0,
        actualStartSec: 0,
        durationSec: info.durationSec
      });
    }

    const ratio = Math.max(0, Math.min(0.995, targetSec / info.durationSec));
    const approxByte = Math.floor((ratio * info.sizeBytes) / 188) * 188;
    const windowEnd = Math.min(info.sizeBytes - 1, approxByte + 262143);
    const slice = await fetchDriveRangeBytes(
      fileId,
      resourceKey,
      authToken,
      apiKey,
      approxByte,
      windowEnd
    );

    if (!slice) {
      return jsonResponse(200, {
        ok: true,
        startByte: approxByte,
        actualStartSec: targetSec,
        durationSec: info.durationSec
      });
    }

    const found = findTsSeekPacket(slice.bytes, approxByte);
    const actualStartSec =
      found.ptsSec !== null && info.firstPtsSec !== undefined
        ? Math.max(0, Math.round((found.ptsSec - info.firstPtsSec) * 100) / 100)
        : targetSec;

    return jsonResponse(200, {
      ok: true,
      startByte: found.startByte,
      actualStartSec,
      durationSec: info.durationSec
    });
  } catch {
    return jsonResponse(502, { ok: false, error: 'TS_SEEK_FAILED' });
  }
}

export async function handleEdgeDriveStream(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptionsRequest();
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();

  if (!FILE_ID_PATTERN.test(fileId)) {
    return jsonResponse(400, { ok: false, error: 'INVALID_FILE_ID' });
  }
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) {
    return jsonResponse(400, { ok: false, error: 'INVALID_RESOURCE_KEY' });
  }

  const method: 'GET' | 'HEAD' = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const incomingRange = (request.headers.get('Range') || '').trim();
  const isDownloadMode = url.searchParams.get('download') === '1';
  const requestedFilename = (url.searchParams.get('filename') || '').trim();
  const isTsStream = !isDownloadMode && url.searchParams.get('ts') === '1';
  const isRawStream = isDownloadMode || url.searchParams.get('raw') === '1';
  const rawStartByte = Number(url.searchParams.get('startByte') || 0);
  const startByte =
    Number.isFinite(rawStartByte) && rawStartByte > 0
      ? Math.floor(rawStartByte / 188) * 188
      : 0;

  let safeRange = clampRangeHeader(incomingRange, method);
  if (isDownloadMode) {
    safeRange = method === 'HEAD' ? 'bytes=0-0' : 'bytes=0-';
  } else if (isRawStream) {
    safeRange =
      incomingRange && RANGE_HEADER_PATTERN.test(incomingRange) ? incomingRange : 'bytes=0-';
  } else if (isTsStream) {
    if (method === 'HEAD') {
      safeRange = `bytes=${startByte}-${startByte}`;
    } else if (!incomingRange || !RANGE_HEADER_PATTERN.test(incomingRange)) {
      safeRange = `bytes=${startByte}-`;
    } else {
      const m = incomingRange.match(/^bytes=(\d+)-(\d*)$/i);
      if (m) {
        const relStart = Number(m[1]) || 0;
        const absStart = startByte + relStart;
        safeRange = m[2] ? `bytes=${absStart}-${startByte + Number(m[2])}` : `bytes=${absStart}-`;
      } else {
        safeRange = `bytes=${startByte}-`;
      }
    }
  }

  const apiKey = getEnvVar('GOOGLE_DRIVE_API_KEY') || getEnvVar('DRIVE_API_KEY');
  const authToken = getBearerToken(request);

  try {
    const driveResponse = await fetchDriveUpstream(
      fileId,
      resourceKey,
      safeRange,
      method,
      apiKey,
      authToken,
      false,
      isDownloadMode
    );

    const validResp = isDownloadMode
      ? isBinaryDownloadResponse(driveResponse)
      : isBinaryMediaResponse(driveResponse);

    if (!validResp) {
      const upstreamStatus = driveResponse.status || 502;
      try {
        await driveResponse.body?.cancel();
      } catch {}
      return jsonResponse(upstreamStatus === 404 ? 404 : 422, {
        ok: false,
        error: 'DRIVE_STREAM_UNAVAILABLE',
        upstreamStatus
      });
    }

    const upstreamCt = (driveResponse.headers.get('content-type') || '').toLowerCase();
    const contentType = isDownloadMode
      ? upstreamCt || 'application/octet-stream'
      : isTsStream
      ? 'video/mp2t'
      : !upstreamCt || upstreamCt.includes('octet-stream')
      ? 'video/mp4'
      : upstreamCt;

    const responseHeaders = buildCorsHeaders({
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': isDownloadMode
        ? 'no-store'
        : authToken
        ? 'private, max-age=300'
        : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff'
    });
    if (isDownloadMode) {
      const inferredExt = upstreamCt.includes('pdf')
        ? '.pdf'
        : upstreamCt.includes('png')
        ? '.png'
        : upstreamCt.includes('jpeg') || upstreamCt.includes('jpg')
        ? '.jpg'
        : upstreamCt.includes('webm')
        ? '.webm'
        : '.mp4';
      responseHeaders['Content-Disposition'] = buildSafeContentDisposition(
        requestedFilename,
        inferredExt
      );
    }

    const contentRange = driveResponse.headers.get('content-range');
    const contentLength = driveResponse.headers.get('content-length');
    const etag = driveResponse.headers.get('etag');
    const lastModified = driveResponse.headers.get('last-modified');

    if (method === 'HEAD') {
      try {
        await driveResponse.body?.cancel();
      } catch {}
      const totalMatch = contentRange ? contentRange.match(/\/(\d+)$/) : null;
      if (totalMatch?.[1]) {
        const total = Number(totalMatch[1]);
        responseHeaders['Content-Length'] = String(Math.max(0, total - startByte));
      } else if (contentLength) {
        responseHeaders['Content-Length'] = contentLength;
      }
      return new Response(null, { status: 200, headers: responseHeaders });
    }

    if (!isTsStream) {
      if (!isDownloadMode && contentRange) responseHeaders['Content-Range'] = contentRange;
      if (contentLength) responseHeaders['Content-Length'] = contentLength;
      if (etag) responseHeaders.ETag = etag;
      if (lastModified) responseHeaders['Last-Modified'] = lastModified;
      const status = !isDownloadMode && (driveResponse.status === 206 || Boolean(contentRange)) ? 206 : 200;
      return new Response(driveResponse.body, { status, headers: responseHeaders });
    }

    if (incomingRange && startByte === 0) {
      if (contentRange) responseHeaders['Content-Range'] = contentRange;
      if (contentLength) responseHeaders['Content-Length'] = contentLength;
      const status = driveResponse.status === 206 || Boolean(contentRange) ? 206 : 200;
      return new Response(driveResponse.body, { status, headers: responseHeaders });
    }

    const cachedContainer =
      startByte > 0 ? getCachedContainer(`${fileId}:${resourceKey || ''}`) : null;
    const patPmtPrefix =
      startByte > 0 && (!incomingRange || /^bytes=0-/i.test(incomingRange))
        ? cachedContainer?.patPmtPrefix || null
        : null;

    const bodyStream =
      patPmtPrefix && driveResponse.body
        ? prependPrefixToStream(patPmtPrefix, driveResponse.body)
        : driveResponse.body;

    return new Response(bodyStream, { status: 200, headers: responseHeaders });
  } catch {
    return jsonResponse(502, {
      ok: false,
      error: 'UPSTREAM_STREAM_FAILED'
    });
  }
}

function redirectDownloadFallback(targetUrl: string): Response {
  return new Response(null, {
    status: 302,
    headers: buildCorsHeaders({
      Location: targetUrl,
      'Cache-Control': 'no-store'
    })
  });
}

export async function handleEdgePdfStream(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptionsRequest();
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const externalRawUrl = (url.searchParams.get('url') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();
  const docType = (url.searchParams.get('docType') || 'file').trim().toLowerCase();

  const method: 'GET' | 'HEAD' = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const isDownloadMode = url.searchParams.get('download') === '1';
  const requestedFilename = (url.searchParams.get('filename') || '').trim();
  const downloadDisposition = isDownloadMode
    ? buildSafeContentDisposition(requestedFilename, '.pdf')
    : undefined;
  const incomingRange = (request.headers.get('Range') || '').trim();
  const pdfRange =
    method === 'HEAD'
      ? 'bytes=0-0'
      : isDownloadMode
      ? ''
      : incomingRange && RANGE_HEADER_PATTERN.test(incomingRange)
      ? incomingRange
      : 'bytes=0-';

  if (externalRawUrl) {
    const safeUrl = isSafePublicHttpUrl(externalRawUrl);
    if (!safeUrl) {
      return jsonResponse(400, { ok: false, error: 'INVALID_PDF_URL' });
    }
    try {
      const extHeaders: Record<string, string> = {
        'User-Agent': 'StudyAlphaPRO-PDFStream/1.0',
        Accept: isDownloadMode ? '*/*' : 'application/pdf,*/*'
      };
      if (pdfRange) {
        extHeaders.Range = pdfRange;
      }
      const extResp = await fetchSafePublicUrlWithRedirects(safeUrl, extHeaders);
      if (
        !extResp ||
        !(isDownloadMode ? isBinaryDownloadResponse(extResp) : isBinaryPdfResponse(extResp))
      ) {
        const failStatus = extResp?.status || 422;
        try {
          await extResp?.body?.cancel();
        } catch {}
        if (isDownloadMode && method === 'GET' && failStatus !== 404) {
          return redirectDownloadFallback(safeUrl.toString());
        }
        return jsonResponse(failStatus === 404 ? 404 : 422, {
          ok: false,
          error: 'PDF_STREAM_UNAVAILABLE'
        });
      }
      const cr = extResp.headers.get('content-range');
      const cl = extResp.headers.get('content-length');
      const upstreamCt = (extResp.headers.get('content-type') || '').toLowerCase();
      const headers = buildCorsHeaders({
        'Content-Type':
          isDownloadMode && upstreamCt && !upstreamCt.includes('octet-stream')
            ? upstreamCt
            : 'application/pdf',
        'Accept-Ranges': 'bytes',
        'Cache-Control': downloadDisposition ? 'no-store' : 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff'
      });
      if (downloadDisposition) {
        headers['Content-Disposition'] = downloadDisposition;
      }
      if (method === 'HEAD') {
        try {
          await extResp.body?.cancel();
        } catch {}
        const m = cr ? cr.match(/\/(\d+)$/) : null;
        if (m?.[1]) headers['Content-Length'] = m[1];
        else if (cl) headers['Content-Length'] = cl;
        return new Response(null, { status: 200, headers });
      }
      if (!isDownloadMode && cr) headers['Content-Range'] = cr;
      if (cl) headers['Content-Length'] = cl;
      return new Response(extResp.body, {
        status: !isDownloadMode && (extResp.status === 206 || Boolean(cr)) ? 206 : 200,
        headers
      });
    } catch {
      if (isDownloadMode && method === 'GET') {
        return redirectDownloadFallback(safeUrl.toString());
      }
      return jsonResponse(502, { ok: false, error: 'PDF_UPSTREAM_FAILED' });
    }
  }

  if (!FILE_ID_PATTERN.test(fileId)) {
    return jsonResponse(400, { ok: false, error: 'INVALID_FILE_ID' });
  }
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) {
    return jsonResponse(400, { ok: false, error: 'INVALID_RESOURCE_KEY' });
  }

  const authToken = getBearerToken(request);
  const apiKey = getEnvVar('GOOGLE_DRIVE_API_KEY') || getEnvVar('DRIVE_API_KEY');
  const isWorkspaceDoc =
    docType === 'document' || docType === 'spreadsheets' || docType === 'presentation';
  const directDriveFallbackUrl = isWorkspaceDoc
    ? `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf${
        resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : ''
      }`
    : buildDriveUrl('usercontent', {
        id: fileId,
        export: 'download',
        confirm: 't',
        resourcekey: resourceKey
      });

  try {
    let upstream: Response | null = null;
    if (isWorkspaceDoc) {
      const headers: Record<string, string> = {
        'User-Agent': USER_AGENT,
        Accept: 'application/pdf,*/*'
      };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const expUrl = authToken
        ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=application/pdf`
        : `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf`;
      const expResp = await fetch(expUrl, { method: 'GET', redirect: 'follow', headers });
      if (isBinaryPdfResponse(expResp)) upstream = expResp;
      else {
        try {
          await expResp.body?.cancel();
        } catch {}
      }
    } else {
      const resp = await fetchDriveUpstream(
        fileId,
        resourceKey,
        pdfRange,
        method,
        apiKey,
        authToken,
        true,
        isDownloadMode
      );
      if (isDownloadMode ? isBinaryDownloadResponse(resp) : isBinaryPdfResponse(resp)) {
        upstream = resp;
      } else {
        try {
          await resp.body?.cancel();
        } catch {}
      }
    }

    if (!upstream) {
      if (isDownloadMode && method === 'GET') {
        return redirectDownloadFallback(directDriveFallbackUrl);
      }
      return jsonResponse(422, { ok: false, error: 'PDF_STREAM_UNAVAILABLE' });
    }

    const cr = upstream.headers.get('content-range');
    const cl = upstream.headers.get('content-length');
    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
    const resolvedCt =
      isDownloadMode && upstreamCt && !upstreamCt.includes('octet-stream')
        ? upstreamCt
        : 'application/pdf';
    const headers = buildCorsHeaders({
      'Content-Type': resolvedCt,
      'Accept-Ranges': 'bytes',
      'Cache-Control': downloadDisposition
        ? 'no-store'
        : authToken
        ? 'private, max-age=300'
        : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    });
    if (downloadDisposition) {
      headers['Content-Disposition'] = downloadDisposition;
    }

    if (method === 'HEAD') {
      try {
        await upstream.body?.cancel();
      } catch {}
      const m = cr ? cr.match(/\/(\d+)$/) : null;
      if (m?.[1]) headers['Content-Length'] = m[1];
      else if (cl) headers['Content-Length'] = cl;
      return new Response(null, { status: 200, headers });
    }

    if (!isDownloadMode && cr) headers['Content-Range'] = cr;
    if (cl) headers['Content-Length'] = cl;
    return new Response(upstream.body, {
      status: !isDownloadMode && (upstream.status === 206 || Boolean(cr)) ? 206 : 200,
      headers
    });
  } catch {
    if (isDownloadMode && method === 'GET') {
      return redirectDownloadFallback(directDriveFallbackUrl);
    }
    return jsonResponse(502, { ok: false, error: 'PDF_UPSTREAM_FAILED' });
  }
}

const EDGE_PDF_PREVIEW_MAX_BYTES = 24 * 1024 * 1024;

export async function handleEdgePdfMeta(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return handleOptionsRequest();
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const headReq = new Request(request.url, {
    method: 'HEAD',
    headers: request.headers
  });

  const probe = await handleEdgePdfStream(headReq);
  if (!probe.ok) {
    return jsonResponse(probe.status || 422, {
      ok: false,
      error: 'PDF_META_UNAVAILABLE'
    });
  }

  const totalBytes = Number(probe.headers.get('content-length') || 0);
  const supportsRanges = (probe.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
  return jsonResponse(200, {
    ok: true,
    totalBytes: Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : 0,
    supportsRanges,
    tooLargeForPreview: totalBytes > EDGE_PDF_PREVIEW_MAX_BYTES,
    previewLimitBytes: EDGE_PDF_PREVIEW_MAX_BYTES
  });
}
