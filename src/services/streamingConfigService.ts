import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';

export const STREAM_WORKER_STORAGE_KEY = 'sapro_cf_worker_url_v1';
export const DEFAULT_WORKER_EXAMPLE_URL = 'https://studyalpha-stream.workers.dev';

const STREAMING_CONFIG_DOC_ID = 'streamingEngine';

/**
 * Strictly validates and normalizes a Cloudflare Worker HTTPS base URL.
 * Blocks javascript:, data:, non-HTTPS, and malformed URLs.
 */
export function normalizeAndValidateWorkerUrl(rawInput: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid HTTPS Worker URL (e.g. https://studyalpha-stream.workers.dev).'
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalized: '',
      error: 'Worker URL must use HTTPS (https://...).'
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host)
  ) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a public HTTPS domain such as your *.workers.dev URL.'
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const normalized = `${parsed.origin}${cleanPath === '/' ? '' : cleanPath}`;
  if (normalized.length > 320) {
    return {
      valid: false,
      normalized: '',
      error: 'Worker URL is too long.'
    };
  }

  return { valid: true, normalized };
}

export function getStoredWorkerBaseUrl(): string {
  try {
    const raw = localStorage.getItem(STREAM_WORKER_STORAGE_KEY) || '';
    const check = normalizeAndValidateWorkerUrl(raw);
    return check.valid ? check.normalized : '';
  } catch {
    return '';
  }
}

export function cacheWorkerBaseUrlLocally(url: string): void {
  try {
    if (url) {
      localStorage.setItem(STREAM_WORKER_STORAGE_KEY, url);
    } else {
      localStorage.removeItem(STREAM_WORKER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Real-time Firebase Firestore listener on `liveMaterialsConfig/streamingEngine`
 * so updating the Cloudflare Worker URL in Admin Portal syncs instantly to all students.
 */
export function subscribeToWorkerBaseUrl(
  onUpdate: (workerBaseUrl: string) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', STREAMING_CONFIG_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { workerBaseUrl?: unknown } | undefined;
      if (typeof data?.workerBaseUrl === 'string') {
        const check = normalizeAndValidateWorkerUrl(data.workerBaseUrl);
        if (check.valid) {
          cacheWorkerBaseUrlLocally(check.normalized);
          onUpdate(check.normalized);
        }
      }
    },
    () => {
      // Silently preserve localStorage value if offline
    }
  );
}

const WORKER_HEALTH_CACHE = new Map<
  string,
  { ok: boolean; checkedAt: number; reason?: string }
>();
const WORKER_HEALTH_OK_TTL_MS = 5 * 60 * 1000;
const WORKER_HEALTH_FAIL_TTL_MS = 60 * 1000;

/**
 * Verifies that a saved Worker base URL actually points to a live StudyAlpha Cloudflare Worker
 * returning CORS-enabled JSON `{ ok: true }` (rejecting arbitrary HTML sites like moviplayer.com).
 */
export async function probeWorkerHealth(
  rawUrl: string
): Promise<{ ok: boolean; reason?: string }> {
  const check = normalizeAndValidateWorkerUrl(rawUrl);
  if (!check.valid || !check.normalized) {
    return { ok: false, reason: check.error || 'Invalid Worker URL' };
  }

  const normalized = check.normalized;
  const now = Date.now();
  const cached = WORKER_HEALTH_CACHE.get(normalized);
  if (cached) {
    const ttl = cached.ok ? WORKER_HEALTH_OK_TTL_MS : WORKER_HEALTH_FAIL_TTL_MS;
    if (now - cached.checkedAt < ttl) {
      return { ok: cached.ok, reason: cached.reason };
    }
  }

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 3000);
  try {
    const resp = await fetch(`${normalized}/health`, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      signal: ctrl.signal
    });
    window.clearTimeout(timer);

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) {
      const reason = `Endpoint returned HTTP ${resp.status} (${ct || 'unknown'}) instead of Worker JSON.`;
      WORKER_HEALTH_CACHE.set(normalized, { ok: false, checkedAt: now, reason });
      return { ok: false, reason };
    }

    const payload = (await resp.json().catch(() => null)) as { ok?: unknown } | null;
    if (payload?.ok === true) {
      WORKER_HEALTH_CACHE.set(normalized, { ok: true, checkedAt: now });
      return { ok: true };
    }

    const reason = 'Worker JSON response missing ok: true.';
    WORKER_HEALTH_CACHE.set(normalized, { ok: false, checkedAt: now, reason });
    return { ok: false, reason };
  } catch {
    window.clearTimeout(timer);
    const reason = 'Worker did not pass CORS health check.';
    WORKER_HEALTH_CACHE.set(normalized, { ok: false, checkedAt: now, reason });
    return { ok: false, reason };
  }
}

export async function saveWorkerBaseUrlToCloudAndLocal(
  rawUrl: string,
  updatedBy: string = 'admin'
): Promise<{ ok: boolean; normalized: string; syncedCloud: boolean; error?: string }> {
  const check = normalizeAndValidateWorkerUrl(rawUrl);
  if (!check.valid) {
    return {
      ok: false,
      normalized: '',
      syncedCloud: false,
      error: check.error || 'Invalid Worker URL'
    };
  }

  cacheWorkerBaseUrlLocally(check.normalized);

  try {
    const ref = doc(db, 'liveMaterialsConfig', STREAMING_CONFIG_DOC_ID);
    await setDoc(
      ref,
      {
        workerBaseUrl: check.normalized,
        updatedBy: updatedBy.slice(0, 120),
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
    return { ok: true, normalized: check.normalized, syncedCloud: true };
  } catch {
    return { ok: true, normalized: check.normalized, syncedCloud: false };
  }
}

/**
 * Standalone, zero-dependency Cloudflare Worker script mirrored for 1-click copy in Admin Portal.
 */
export const CLOUDFLARE_WORKER_SOURCE = `const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,80}$/;
const RESOURCE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_PATTERN = /^bytes=\\d*-\\d*(?:,\\s*\\d*-\\d*)*$/i;
const SAFE_TOKEN_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const CHUNK_SIZE_BYTES = 6 * 1024 * 1024;

function clampRangeHeader(rawRange, method) {
  const trimmed = (rawRange || '').trim();
  if (!trimmed || !RANGE_HEADER_PATTERN.test(trimmed)) return method === 'GET' ? \`bytes=0-\${CHUNK_SIZE_BYTES - 1}\` : 'bytes=0-';
  const m = trimmed.match(/^bytes=(\\d+)-(\\d*)$/i);
  if (!m) return trimmed;
  const start = Number(m[1]);
  if (!Number.isFinite(start) || start < 0) return method === 'GET' ? \`bytes=0-\${CHUNK_SIZE_BYTES - 1}\` : 'bytes=0-';
  if (!m[2]) return method !== 'GET' ? \`bytes=\${start}-\` : \`bytes=\${start}-\${start + CHUNK_SIZE_BYTES - 1}\`;
  const reqEnd = Number(m[2]);
  if (!Number.isFinite(reqEnd) || reqEnd < start) return \`bytes=\${start}-\${start + CHUNK_SIZE_BYTES - 1}\`;
  return \`bytes=\${start}-\${Math.min(reqEnd, start + CHUNK_SIZE_BYTES - 1)}\`;
}

function buildCorsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
    Vary: 'Origin, Range',
    ...extra
  };
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  });
}

function isBinaryMediaResponse(res) {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) return false;
  return ct.startsWith('video/') || ct.startsWith('audio/') || ct.includes('octet-stream') || ct.includes('mp4') || ct.includes('webm') || ct.includes('matroska') || ct.includes('quicktime');
}

function extractCookies(headers) {
  const pairs = [];
  if (typeof headers.getSetCookie === 'function') {
    for (const raw of headers.getSetCookie()) {
      const pair = raw.split(';')[0]?.trim();
      if (pair) pairs.push(pair);
    }
  } else {
    const combined = headers.get('set-cookie');
    if (combined) {
      for (const m of combined.match(/(?:^|,\\s*)([^;,\\s]+=[^;,\\s]+)/g) || []) {
        const pair = m.replace(/^,\\s*/, '').trim();
        if (pair && !/^(expires|path|domain|max-age|samesite|secure|httponly)=/i.test(pair)) pairs.push(pair);
      }
    }
  }
  return pairs.join('; ');
}

function extractHtmlToken(html, name) {
  const esc = name.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
  const mA = html.match(new RegExp(\`<input[^>]+name=["']\${esc}["'][^>]+value=["']([^"']+)["']\`, 'i'));
  const mB = html.match(new RegExp(\`<input[^>]+value=["']([^"']+)["'][^>]+name=["']\${esc}["']\`, 'i'));
  const mQ = html.match(new RegExp(\`[?&](?:amp;)?\${esc}=([a-zA-Z0-9_.-]{1,128})\`, 'i'));
  const raw = (mA?.[1] || mB?.[1] || mQ?.[1] || '').trim();
  return SAFE_TOKEN_PATTERN.test(raw) ? raw : '';
}

function extractFormHiddenInputs(html) {
  const params = {};
  const inputRegex = /<input\\b[^>]*>/gi;
  let tagMatch;
  while ((tagMatch = inputRegex.exec(html)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = tag.match(/\\bname=["']([a-zA-Z0-9_.-]{1,40})["']/i);
    const valMatch = tag.match(/\\bvalue=["']([^"']{1,128})["']/i);
    if (nameMatch?.[1] && valMatch?.[1] && SAFE_TOKEN_PATTERN.test(valMatch[1])) {
      params[nameMatch[1]] = valMatch[1];
    }
  }
  return params;
}

async function readBoundedHtml(res, maxBytes) {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let total = 0, text = '';
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) { total += value.byteLength; text += decoder.decode(value, { stream: true }); }
    }
    text += decoder.decode();
  } catch {} finally { try { await reader.cancel(); } catch {} }
  return text;
}

function buildDriveUrl(host, params) {
  const base = host === 'docs' ? 'https://docs.google.com/uc' : 'https://drive.usercontent.google.com/download';
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  return \`\${base}?\${q.toString()}\`;
}

async function fetchDriveVideo(fileId, resourceKey, rangeHeader, method, apiKey) {
  const effectiveMethod = method === 'HEAD' ? 'GET' : method;
  const effectiveRange = method === 'HEAD' ? 'bytes=0-0' : rangeHeader;
  const baseHeaders = { 'User-Agent': USER_AGENT, Accept: '*/*', Range: effectiveRange };
  if (apiKey) {
    const apiUrl = \`https://www.googleapis.com/drive/v3/files/\${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&key=\${encodeURIComponent(apiKey)}\`;
    const apiHeaders = resourceKey ? { ...baseHeaders, 'X-Goog-Drive-Resource-Keys': \`\${fileId}/\${resourceKey}\` } : baseHeaders;
    const apiResp = await fetch(apiUrl, { method: effectiveMethod, redirect: 'follow', headers: apiHeaders });
    if (isBinaryMediaResponse(apiResp)) return apiResp;
    try { await apiResp.body?.cancel(); } catch {}
  }

  const primaryUrl = buildDriveUrl('usercontent', { id: fileId, export: 'download', confirm: 't', resourcekey: resourceKey });
  const firstResp = await fetch(primaryUrl, { method: effectiveMethod, redirect: 'follow', headers: baseHeaders });
  if (isBinaryMediaResponse(firstResp)) return firstResp;
  if (firstResp.status === 416 && method === 'GET') {
    try { await firstResp.body?.cancel(); } catch {}
    const openResp = await fetch(primaryUrl, { method: 'GET', redirect: 'follow', headers: { ...baseHeaders, Range: 'bytes=0-' } });
    if (isBinaryMediaResponse(openResp)) return openResp;
    try { await openResp.body?.cancel(); } catch {}
  }

  let confirm = 't', uuid = '', at = '', extra = {};
  const cookies = extractCookies(firstResp.headers);
  const ct = (firstResp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    const html = await readBoundedHtml(firstResp, MAX_CONFIRM_HTML_BYTES);
    extra = extractFormHiddenInputs(html);
    confirm = extra.confirm || extractHtmlToken(html, 'confirm') || 't';
    uuid = extra.uuid || extractHtmlToken(html, 'uuid');
    at = extra.at || extractHtmlToken(html, 'at');
  } else { try { await firstResp.body?.cancel(); } catch {} }

  if (uuid || at || cookies || confirm !== 't') {
    const retryHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
    const confirmedResp = await fetch(buildDriveUrl('usercontent', { ...extra, id: fileId, export: 'download', confirm, uuid, at, resourcekey: resourceKey }), { method: effectiveMethod, redirect: 'follow', headers: retryHeaders });
    if (isBinaryMediaResponse(confirmedResp)) return confirmedResp;
    try { await confirmedResp.body?.cancel(); } catch {}
  }

  const fbHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
  const fbResp = await fetch(buildDriveUrl('docs', { export: 'download', confirm, id: fileId, resourcekey: resourceKey }), { method: effectiveMethod, redirect: 'follow', headers: fbHeaders });
  if (isBinaryMediaResponse(fbResp)) return fbResp;

  const fbCt = (fbResp.headers.get('content-type') || '').toLowerCase();
  const merged = [cookies, extractCookies(fbResp.headers)].filter(Boolean).join('; ');
  if (fbCt.includes('text/html')) {
    const html = await readBoundedHtml(fbResp, MAX_CONFIRM_HTML_BYTES);
    const nextExtra = extractFormHiddenInputs(html);
    const nextConfirm = nextExtra.confirm || extractHtmlToken(html, 'confirm') || 't';
    const nextUuid = nextExtra.uuid || extractHtmlToken(html, 'uuid');
    const nextAt = nextExtra.at || extractHtmlToken(html, 'at');
    const finalHeaders = merged ? { ...baseHeaders, Cookie: merged } : baseHeaders;
    return fetch(buildDriveUrl(nextUuid ? 'usercontent' : 'docs', { ...nextExtra, id: fileId, export: 'download', confirm: nextConfirm, uuid: nextUuid, at: nextAt, resourcekey: resourceKey }), { method: effectiveMethod, redirect: 'follow', headers: finalHeaders });
  }
  return fbResp;
}

export default {
  async fetch(request, env = {}) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: buildCorsHeaders({ 'Access-Control-Max-Age': '86400' }) });
    if (request.method !== 'GET' && request.method !== 'HEAD') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });

    const url = new URL(request.url);
    const fileId = (url.searchParams.get('id') || '').trim();
    const rk = (url.searchParams.get('rk') || '').trim();
    if (!fileId && (url.pathname === '/' || url.pathname === '/health')) return jsonResponse(200, { ok: true, service: 'StudyAlpha PRO Cloudflare Video Streamer', chunkSizeBytes: CHUNK_SIZE_BYTES });
    if (!FILE_ID_PATTERN.test(fileId)) return jsonResponse(400, { error: 'INVALID_FILE_ID' });
    if (rk && !RESOURCE_KEY_PATTERN.test(rk)) return jsonResponse(400, { error: 'INVALID_RESOURCE_KEY' });

    const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
    const safeRange = clampRangeHeader(request.headers.get('Range') || '', method);
    const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();

    try {
      const driveResponse = await fetchDriveVideo(fileId, rk, safeRange, method, apiKey);
      if (!isBinaryMediaResponse(driveResponse)) {
        try { await driveResponse.body?.cancel(); } catch {}
        return jsonResponse(driveResponse.status === 404 ? 404 : 422, { error: 'DRIVE_STREAM_UNAVAILABLE' });
      }
      const upCt = (driveResponse.headers.get('content-type') || '').toLowerCase();
      const headers = buildCorsHeaders({
        'Content-Type': !upCt || upCt.includes('octet-stream') ? 'video/mp4' : upCt,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      });
      const cr = driveResponse.headers.get('content-range');
      const cl = driveResponse.headers.get('content-length');
      if (method === 'HEAD') {
        try { await driveResponse.body?.cancel(); } catch {}
        const totalMatch = cr ? cr.match(/\\/(\\d+)$/) : null;
        if (totalMatch?.[1]) headers['Content-Length'] = totalMatch[1];
        else if (cl) headers['Content-Length'] = cl;
        return new Response(null, { status: 200, headers });
      }
      if (cr) headers['Content-Range'] = cr;
      if (cl) headers['Content-Length'] = cl;
      return new Response(driveResponse.body, { status: driveResponse.status === 206 || Boolean(cr) ? 206 : 200, headers });
    } catch {
      return jsonResponse(502, { error: 'UPSTREAM_STREAM_FAILED' });
    }
  }
};`;
