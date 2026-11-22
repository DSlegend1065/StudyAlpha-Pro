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
  return ct.startsWith('video/') || ct.startsWith('audio/') || ct.includes('octet-stream') || ct.includes('mp4') || ct.includes('webm');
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

async function fetchDriveVideo(fileId, resourceKey, rangeHeader, method) {
  const baseHeaders = { 'User-Agent': USER_AGENT, Accept: '*/*', Range: rangeHeader };
  const firstResp = await fetch(buildDriveUrl('usercontent', { id: fileId, export: 'download', confirm: 't', resourcekey: resourceKey }), { method, redirect: 'follow', headers: baseHeaders });
  if (isBinaryMediaResponse(firstResp)) return firstResp;

  let confirm = 't', uuid = '', at = '';
  const cookies = extractCookies(firstResp.headers);
  const ct = (firstResp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html') && method === 'GET') {
    const html = await readBoundedHtml(firstResp, MAX_CONFIRM_HTML_BYTES);
    confirm = extractHtmlToken(html, 'confirm') || 't';
    uuid = extractHtmlToken(html, 'uuid');
    at = extractHtmlToken(html, 'at');
  } else { try { await firstResp.body?.cancel(); } catch {} }

  if (uuid || at || cookies || confirm !== 't') {
    const retryHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
    const confirmedResp = await fetch(buildDriveUrl('usercontent', { id: fileId, export: 'download', confirm, uuid, at, resourcekey: resourceKey }), { method, redirect: 'follow', headers: retryHeaders });
    if (isBinaryMediaResponse(confirmedResp)) return confirmedResp;
    try { await confirmedResp.body?.cancel(); } catch {}
  }

  const fbHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
  const fbResp = await fetch(buildDriveUrl('docs', { export: 'download', confirm, id: fileId, resourcekey: resourceKey }), { method, redirect: 'follow', headers: fbHeaders });
  if (isBinaryMediaResponse(fbResp)) return fbResp;

  const fbCt = (fbResp.headers.get('content-type') || '').toLowerCase();
  const merged = [cookies, extractCookies(fbResp.headers)].filter(Boolean).join('; ');
  if (fbCt.includes('text/html') && method === 'GET') {
    const html = await readBoundedHtml(fbResp, MAX_CONFIRM_HTML_BYTES);
    const nextConfirm = extractHtmlToken(html, 'confirm') || 't';
    const nextUuid = extractHtmlToken(html, 'uuid');
    const nextAt = extractHtmlToken(html, 'at');
    const finalHeaders = merged ? { ...baseHeaders, Cookie: merged } : baseHeaders;
    return fetch(buildDriveUrl(nextUuid ? 'usercontent' : 'docs', { id: fileId, export: 'download', confirm: nextConfirm, uuid: nextUuid, at: nextAt, resourcekey: resourceKey }), { method, redirect: 'follow', headers: finalHeaders });
  }
  return fbResp;
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: buildCorsHeaders({ 'Access-Control-Max-Age': '86400' }) });
    if (request.method !== 'GET' && request.method !== 'HEAD') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });

    const url = new URL(request.url);
    const fileId = (url.searchParams.get('id') || '').trim();
    const rk = (url.searchParams.get('rk') || '').trim();
    if (!fileId && (url.pathname === '/' || url.pathname === '/health')) return jsonResponse(200, { ok: true, service: 'StudyAlpha PRO Cloudflare Video Streamer' });
    if (!FILE_ID_PATTERN.test(fileId)) return jsonResponse(400, { error: 'INVALID_FILE_ID' });
    if (rk && !RESOURCE_KEY_PATTERN.test(rk)) return jsonResponse(400, { error: 'INVALID_RESOURCE_KEY' });

    const incomingRange = (request.headers.get('Range') || '').trim();
    const safeRange = incomingRange && RANGE_HEADER_PATTERN.test(incomingRange) ? incomingRange : 'bytes=0-';

    try {
      const driveResponse = await fetchDriveVideo(fileId, rk, safeRange, request.method === 'HEAD' ? 'HEAD' : 'GET');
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
      if (cr) headers['Content-Range'] = cr;
      if (cl) headers['Content-Length'] = cl;
      return new Response(request.method === 'HEAD' ? null : driveResponse.body, { status: driveResponse.status === 206 || Boolean(cr) ? 206 : 200, headers });
    } catch {
      return jsonResponse(502, { error: 'UPSTREAM_STREAM_FAILED' });
    }
  }
};`;
