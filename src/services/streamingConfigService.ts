import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { syncAdminSiteStateRequest } from './adminServerSync';

export const STREAM_WORKER_STORAGE_KEY = 'sapro_cf_worker_url_v1';
export const DEFAULT_WORKER_EXAMPLE_URL = 'https://studyalpha-stream.workers.dev';

const STREAMING_CONFIG_DOC_ID = 'streamingEngine';

const BLOCKED_NON_WORKER_HOSTS = new Set([
  'moviplayer.com',
  'www.moviplayer.com',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'drive.google.com',
  'docs.google.com',
  'onlineplayer.app',
  'www.onlineplayer.app'
]);

/**
 * Strictly validates and normalizes a Cloudflare Worker HTTPS base URL.
 * Blocks javascript:, data:, non-HTTPS, non-worker domains, and malformed URLs.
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
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    BLOCKED_NON_WORKER_HOSTS.has(host)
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
    if (!raw) return '';
    const check = normalizeAndValidateWorkerUrl(raw);
    if (!check.valid || !check.normalized) {
      localStorage.removeItem(STREAM_WORKER_STORAGE_KEY);
      return '';
    }
    return check.normalized;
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
 * Synchronous lookup for recently verified Worker health so video players mount at 0ms without re-probing.
 */
export function getCachedWorkerHealthSync(rawUrl: string): {
  checked: boolean;
  ok: boolean;
  normalized: string;
} {
  const check = normalizeAndValidateWorkerUrl(rawUrl);
  if (!check.valid || !check.normalized) {
    return { checked: true, ok: false, normalized: '' };
  }
  const cached = WORKER_HEALTH_CACHE.get(check.normalized);
  if (!cached) {
    return { checked: false, ok: false, normalized: check.normalized };
  }
  const ttl = cached.ok ? WORKER_HEALTH_OK_TTL_MS : WORKER_HEALTH_FAIL_TTL_MS;
  if (Date.now() - cached.checkedAt >= ttl) {
    return { checked: false, ok: false, normalized: check.normalized };
  }
  return { checked: true, ok: cached.ok, normalized: check.normalized };
}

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
  const timer = window.setTimeout(() => ctrl.abort(), 1200);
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

  void syncAdminSiteStateRequest('/api/site-state/config', {
    workerBaseUrl: check.normalized,
    updatedBy: updatedBy.slice(0, 120)
  }).catch(() => {});

  let firestoreSynced = false;
  let firestoreError: string | undefined;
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
    firestoreSynced = true;
  } catch (err: any) {
    firestoreSynced = false;
    firestoreError = err?.message || 'Cloud sync failed. Check internet connection.';
  }

  return {
    ok: firestoreSynced,
    normalized: check.normalized,
    syncedCloud: firestoreSynced,
    error: firestoreError
  };
}

/**
 * Standalone, zero-dependency Cloudflare Worker script mirrored for 1-click copy in Admin Portal.
 */
export const CLOUDFLARE_WORKER_SOURCE = `const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,80}$/;
const RESOURCE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_PATTERN = /^bytes=\\d*-\\d*(?:,\\s*\\d*-\\d*)*$/i;
const SAFE_TOKEN_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const CHUNK_SIZE_BYTES = 6 * 1024 * 1024;
const CONTAINER_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CONTAINER_CACHE = 100;
const CONTAINER_CACHE = new Map();

function getCachedContainer(cacheKey) {
  const entry = CONTAINER_CACHE.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    CONTAINER_CACHE.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCachedContainer(cacheKey, value) {
  while (CONTAINER_CACHE.size >= MAX_CONTAINER_CACHE) {
    const oldest = CONTAINER_CACHE.keys().next().value;
    if (!oldest) break;
    CONTAINER_CACHE.delete(oldest);
  }
  CONTAINER_CACHE.set(cacheKey, { ...value, expiresAt: Date.now() + CONTAINER_CACHE_TTL_MS });
}

function buildCorsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type, Authorization',
    'Access-Control-Expose-Headers':
      'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-TS-Start-Seconds, X-TS-Duration-Seconds',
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

function getBearerToken(request) {
  const raw = String(request.headers.get('Authorization') || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  const token = raw.slice(7).trim();
  return token.length >= 20 && token.length <= 4096 ? token : '';
}

function extractDriveIdAndKeyFromAnyLink(input) {
  const cleaned = String(input || '').replace(/[\\u200B-\\u200D\\uFEFF]/g, '').trim().replace(/^["'<(\\s]+|["'>)\\s]+$/g, '');
  if (!cleaned) return { fileId: '', resourceKey: '' };
  if (FILE_ID_PATTERN.test(cleaned) && !cleaned.includes('/') && !cleaned.includes('.')) return { fileId: cleaned, resourceKey: '' };
  if (/\\/folders\\//i.test(cleaned)) return { fileId: '', resourceKey: '' };
  const rkMatch = cleaned.match(/[?&](?:resourcekey|rk)=([a-zA-Z0-9_-]{1,80})/i);
  const resourceKey = rkMatch?.[1] && RESOURCE_KEY_PATTERN.test(rkMatch[1]) ? rkMatch[1] : '';
  const patterns = [
    /googleapis\\.com\\/drive\\/v3\\/files\\/([a-zA-Z0-9_-]{10,80})/i,
    /\\/(?:file|document|spreadsheets|presentation)\\/(?:u\\/\\d+\\/)?d\\/([a-zA-Z0-9_-]{10,80})/i,
    /\\/drive\\/(?:u\\/\\d+\\/)?mobile\\/files\\/([a-zA-Z0-9_-]{10,80})/i,
    /\\/d\\/([a-zA-Z0-9_-]{25,80})/i,
    /[?&]id=([a-zA-Z0-9_-]{10,80})/i
  ];
  for (const pattern of patterns) {
    const match = cleaned.match(pattern);
    if (match?.[1] && FILE_ID_PATTERN.test(match[1])) return { fileId: match[1], resourceKey };
  }
  return { fileId: '', resourceKey: '' };
}

function isBinaryMediaResponse(res) {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) return false;
  return ct.startsWith('video/') || ct.startsWith('audio/') || ct.includes('octet-stream') || ct.includes('mp4') || ct.includes('mp2t') || ct.includes('webm') || ct.includes('matroska') || ct.includes('quicktime');
}

function isBinaryPdfResponse(res) {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) return false;
  return ct.includes('application/pdf') || ct.includes('octet-stream') || ct.includes('x-pdf');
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
    if (nameMatch?.[1] && valMatch?.[1] && SAFE_TOKEN_PATTERN.test(valMatch[1])) params[nameMatch[1]] = valMatch[1];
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

async function fetchDriveUpstream(fileId, resourceKey, rangeHeader, method, apiKey, authToken, acceptPdf = false) {
  const isValid = acceptPdf ? isBinaryPdfResponse : isBinaryMediaResponse;
  const effectiveMethod = method === 'HEAD' ? 'GET' : method;
  const effectiveRange = method === 'HEAD' ? 'bytes=0-0' : rangeHeader;
  const baseHeaders = { 'User-Agent': USER_AGENT, Accept: acceptPdf ? 'application/pdf,*/*' : '*/*', Range: effectiveRange };

  if (authToken) {
    const headers = { ...baseHeaders, Authorization: \`Bearer \${authToken}\` };
    if (resourceKey) headers['X-Goog-Drive-Resource-Keys'] = \`\${fileId}/\${resourceKey}\`;
    const authResp = await fetch(\`https://www.googleapis.com/drive/v3/files/\${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true\`, { method: effectiveMethod, redirect: 'follow', headers });
    if (isValid(authResp)) return authResp;
    try { await authResp.body?.cancel(); } catch {}
  }

  if (apiKey) {
    const apiUrl = \`https://www.googleapis.com/drive/v3/files/\${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&key=\${encodeURIComponent(apiKey)}\`;
    const apiHeaders = resourceKey ? { ...baseHeaders, 'X-Goog-Drive-Resource-Keys': \`\${fileId}/\${resourceKey}\` } : baseHeaders;
    const apiResp = await fetch(apiUrl, { method: effectiveMethod, redirect: 'follow', headers: apiHeaders });
    if (isValid(apiResp)) return apiResp;
    try { await apiResp.body?.cancel(); } catch {}
  }

  const primaryUrl = buildDriveUrl('usercontent', { id: fileId, export: 'download', confirm: 't', resourcekey: resourceKey });
  const firstResp = await fetch(primaryUrl, { method: effectiveMethod, redirect: 'follow', headers: baseHeaders });
  if (isValid(firstResp)) return firstResp;
  if (firstResp.status === 416 && method === 'GET' && (!rangeHeader || /^bytes=0-/i.test(rangeHeader))) {
    try { await firstResp.body?.cancel(); } catch {}
    const openResp = await fetch(primaryUrl, { method: 'GET', redirect: 'follow', headers: { ...baseHeaders, Range: 'bytes=0-' } });
    if (isValid(openResp)) return openResp;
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
    if (isValid(confirmedResp)) return confirmedResp;
    try { await confirmedResp.body?.cancel(); } catch {}
  }

  const fbHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
  const fbResp = await fetch(buildDriveUrl('docs', { export: 'download', confirm, id: fileId, resourcekey: resourceKey }), { method: effectiveMethod, redirect: 'follow', headers: fbHeaders });
  if (isValid(fbResp)) return fbResp;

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

function findTsSyncOffset(bytes) {
  const limit = Math.min(bytes.length - 565, 2048);
  for (let i = 0; i <= limit; i++) {
    if (bytes[i] === 0x47 && bytes[i + 188] === 0x47 && bytes[i + 376] === 0x47 && bytes[i + 564] === 0x47) return i;
  }
  return -1;
}

function parseTsPatPmtAndPts(bytes) {
  const syncOffset = findTsSyncOffset(bytes);
  if (syncOffset < 0) return { isMpegTs: false, firstPtsSec: null, lastPtsSec: null, patPmtPrefix: null };
  let firstPts = null, lastPts = null, patPacket = null, pmtPacket = null, pmtPid = null;
  for (let i = syncOffset; i + 188 <= bytes.length; i += 188) {
    if (bytes[i] !== 0x47) continue;
    const pusi = (bytes[i + 1] & 0x40) !== 0;
    const pid = ((bytes[i + 1] & 0x1f) << 8) | bytes[i + 2];
    const afc = (bytes[i + 3] >> 4) & 0x03;
    let pos = i + 4;
    if (afc === 0 || afc === 2) continue;
    if (afc === 3) pos += 1 + bytes[pos];
    if (pos >= i + 188) continue;
    if (pid === 0x0000 && pusi && !patPacket) {
      patPacket = bytes.slice(i, i + 188);
      const pointer = bytes[pos], tableStart = pos + 1 + pointer;
      if (tableStart + 12 <= i + 188 && bytes[tableStart] === 0x00) {
        const secLen = ((bytes[tableStart + 1] & 0x0f) << 8) | bytes[tableStart + 2];
        const progStart = tableStart + 8, progEnd = Math.min(i + 188, tableStart + 3 + secLen - 4);
        for (let p = progStart; p + 4 <= progEnd; p += 4) {
          const progNum = (bytes[p] << 8) | bytes[p + 1];
          const candPid = ((bytes[p + 2] & 0x1f) << 8) | bytes[p + 3];
          if (progNum !== 0 && candPid > 0) { pmtPid = candPid; break; }
        }
      }
    } else if (pmtPid !== null && pid === pmtPid && pusi && !pmtPacket) {
      pmtPacket = bytes.slice(i, i + 188);
    }
    if (pusi && pos + 14 <= i + 188 && bytes[pos] === 0x00 && bytes[pos + 1] === 0x00 && bytes[pos + 2] === 0x01) {
      const streamId = bytes[pos + 3];
      if (streamId >= 0xc0 && streamId <= 0xef && ((bytes[pos + 7] >> 6) & 0x03) >= 2) {
        const pts = (bytes[pos + 9] & 0x0e) * 536870912 + (bytes[pos + 10] & 0xff) * 4194304 + (bytes[pos + 11] & 0xfe) * 16384 + (bytes[pos + 12] & 0xff) * 128 + ((bytes[pos + 13] >> 1) & 0x7f);
        if (firstPts === null) firstPts = pts;
        lastPts = pts;
      }
    }
  }
  let patPmtPrefix = null;
  if (patPacket && pmtPacket) {
    patPmtPrefix = new Uint8Array(patPacket.length + pmtPacket.length);
    patPmtPrefix.set(patPacket, 0);
    patPmtPrefix.set(pmtPacket, patPacket.length);
  }
  return { isMpegTs: true, firstPtsSec: firstPts !== null ? firstPts / 90000 : null, lastPtsSec: lastPts !== null ? lastPts / 90000 : null, patPmtPrefix };
}

function findTsSeekPacket(bytes, windowStartByte) {
  const syncOffset = findTsSyncOffset(bytes);
  if (syncOffset < 0) return { startByte: windowStartByte, ptsSec: null };
  let firstVideoPes = null, firstKeyframe = null;
  for (let i = syncOffset; i + 188 <= bytes.length; i += 188) {
    if (bytes[i] !== 0x47) continue;
    const pusi = (bytes[i + 1] & 0x40) !== 0, afc = (bytes[i + 3] >> 4) & 0x03;
    let pos = i + 4, hasRandomAccess = false;
    if (afc === 0 || afc === 2) continue;
    if (afc === 3) {
      const afLen = bytes[pos];
      if (afLen >= 1 && pos + 1 < i + 188) hasRandomAccess = (bytes[pos + 1] & 0x40) !== 0;
      pos += 1 + afLen;
    }
    if (!pusi || pos + 14 > i + 188) continue;
    if (bytes[pos] === 0x00 && bytes[pos + 1] === 0x00 && bytes[pos + 2] === 0x01) {
      const streamId = bytes[pos + 3];
      if (streamId >= 0xe0 && streamId <= 0xef) {
        let ptsSec = null;
        if (((bytes[pos + 7] >> 6) & 0x03) >= 2) {
          const pts = (bytes[pos + 9] & 0x0e) * 536870912 + (bytes[pos + 10] & 0xff) * 4194304 + (bytes[pos + 11] & 0xfe) * 16384 + (bytes[pos + 12] & 0xff) * 128 + ((bytes[pos + 13] >> 1) & 0x7f);
          ptsSec = pts / 90000;
        }
        if (!firstVideoPes) firstVideoPes = { offset: i, ptsSec };
        let isIdrOrSps = hasRandomAccess;
        if (!isIdrOrSps) {
          const payloadStart = pos + 9 + (bytes[pos + 8] || 0);
          for (let k = payloadStart; k + 4 < i + 188; k++) {
            if (bytes[k] === 0x00 && bytes[k + 1] === 0x00 && bytes[k + 2] === 0x01) {
              const nalType = bytes[k + 3] & 0x1f;
              if (nalType === 7 || nalType === 5) { isIdrOrSps = true; break; }
            }
          }
        }
        if (isIdrOrSps) { firstKeyframe = { offset: i, ptsSec }; break; }
      }
    }
  }
  const chosen = firstKeyframe || firstVideoPes;
  return chosen ? { startByte: windowStartByte + chosen.offset, ptsSec: chosen.ptsSec } : { startByte: windowStartByte + syncOffset, ptsSec: null };
}

async function fetchDriveRangeBytes(fileId, resourceKey, authToken, apiKey, startByte, endByte) {
  const resp = await fetchDriveUpstream(fileId, resourceKey, \`bytes=\${Math.max(0, startByte)}-\${Math.max(startByte, endByte)}\`, 'GET', apiKey, authToken, false);
  if (!isBinaryMediaResponse(resp)) { try { await resp.body?.cancel(); } catch {} return null; }
  const cr = resp.headers.get('content-range') || '';
  const totalMatch = cr.match(/\\/(\\d+)$/);
  const totalSizeBytes = totalMatch?.[1] ? Number(totalMatch[1]) : undefined;
  return { bytes: new Uint8Array(await resp.arrayBuffer()), totalSizeBytes: Number.isFinite(totalSizeBytes) ? totalSizeBytes : undefined };
}

function bytesContainAscii(bytes, start, end, target) {
  const needle = [];
  for (let i = 0; i < target.length; i++) needle.push(target.charCodeAt(i));
  for (let i = start; i <= end - needle.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}

async function probeDriveContainerInfo(fileId, resourceKey, authToken, apiKey) {
  const cacheKey = \`\${fileId}:\${resourceKey || ''}\`;
  const cached = getCachedContainer(cacheKey);
  if (cached) return cached;
  const head = await fetchDriveRangeBytes(fileId, resourceKey, authToken, apiKey, 0, 65535).catch(() => null);
  if (!head || head.bytes.length < 16) return null;
  const tsInfo = parseTsPatPmtAndPts(head.bytes);
  if (!tsInfo.isMpegTs) {
    const isMp4 = bytesContainAscii(head.bytes, 4, Math.min(16, head.bytes.length), 'ftyp');
    const isWebm = head.bytes[0] === 0x1a && head.bytes[1] === 0x45 && head.bytes[2] === 0xdf && head.bytes[3] === 0xa3;
    const probe = { containerFormat: isMp4 ? 'mp4' : isWebm ? 'webm' : 'unknown', sizeBytes: head.totalSizeBytes };
    setCachedContainer(cacheKey, probe);
    return probe;
  }
  let durationSec;
  if (head.totalSizeBytes && head.totalSizeBytes > 131072 && tsInfo.firstPtsSec !== null) {
    const tail = await fetchDriveRangeBytes(fileId, resourceKey, authToken, apiKey, Math.max(0, head.totalSizeBytes - 131072), head.totalSizeBytes - 1).catch(() => null);
    if (tail && tail.bytes.length >= 188) {
      const tailTs = parseTsPatPmtAndPts(tail.bytes);
      if (tailTs.lastPtsSec !== null && tailTs.lastPtsSec > tsInfo.firstPtsSec) durationSec = Math.round((tailTs.lastPtsSec - tsInfo.firstPtsSec) * 100) / 100;
    }
  }
  const probe = { containerFormat: 'mpegts', sizeBytes: head.totalSizeBytes, durationSec, firstPtsSec: tsInfo.firstPtsSec ?? undefined, patPmtPrefix: tsInfo.patPmtPrefix || undefined };
  setCachedContainer(cacheKey, probe);
  return probe;
}

function prependPrefixToStream(prefix, upstreamBody) {
  const reader = upstreamBody.getReader();
  let prefixSent = false;
  return new ReadableStream({
    async pull(controller) {
      if (!prefixSent) { prefixSent = true; if (prefix && prefix.byteLength > 0) controller.enqueue(prefix); }
      const { value, done } = await reader.read();
      if (done) { controller.close(); return; }
      if (value) controller.enqueue(value);
    },
    async cancel(reason) { try { await reader.cancel(reason); } catch {} }
  });
}

function isSafePublicHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) return null;
    if (/^(\\d{1,3}\\.){3}\\d{1,3}$/.test(host)) {
      const [a, b] = host.split('.').map(Number);
      if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return null;
    }
    if (host.startsWith('[') || host.includes(':')) return null;
    return parsed;
  } catch { return null; }
}

async function handleResolveRequest(request, env) {
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { ok: false, error: 'INVALID_JSON' }); }
  const rawUrl = String(body?.url || '').trim();
  if (!rawUrl || rawUrl.length > 2048) return jsonResponse(400, { ok: false, error: 'INVALID_URL' });
  const { fileId, resourceKey } = extractDriveIdAndKeyFromAnyLink(rawUrl);
  if (!fileId) return jsonResponse(400, { ok: false, error: 'UNSUPPORTED_DRIVE_LINK' });
  const authToken = getBearerToken(request);
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  let fileMeta = null, authenticated = false, metaWarning = '';
  if (authToken) {
    try {
      const headers = { Authorization: \`Bearer \${authToken}\` };
      if (resourceKey) headers['X-Goog-Drive-Resource-Keys'] = \`\${fileId}/\${resourceKey}\`;
      const metaResp = await fetch(\`https://www.googleapis.com/drive/v3/files/\${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,thumbnailLink,videoMediaMetadata&supportsAllDrives=true\`, { headers });
      if (metaResp.ok) {
        const data = await metaResp.json();
        fileMeta = { id: data.id || fileId, name: data.name || 'Google Drive Video', mimeType: data.mimeType || 'video/mp4', size: data.size, thumbnailLink: data.thumbnailLink, width: data.videoMediaMetadata?.width, height: data.videoMediaMetadata?.height, durationMillis: data.videoMediaMetadata?.durationMillis };
        authenticated = true;
      } else if (metaResp.status === 401) metaWarning = 'Google Drive session expired.';
    } catch { metaWarning = 'Could not verify file metadata via Google Drive API.'; }
  }
  const streamParams = new URLSearchParams({ id: fileId });
  if (resourceKey) streamParams.set('rk', resourceKey);
  const url = new URL(request.url);
  const relativeStreamUrl = \`/api/drive/stream?\${streamParams.toString()}\`;
  const absoluteStreamUrl = \`\${url.origin}\${relativeStreamUrl}\`;
  const probe = await probeDriveContainerInfo(fileId, resourceKey, authToken, apiKey).catch(() => null);
  return jsonResponse(200, {
    ok: true, fileId, resourceKey: resourceKey || undefined, authenticated, supportsTranscode: false,
    file: fileMeta, containerFormat: probe?.containerFormat, sizeBytes: probe?.sizeBytes, durationSec: probe?.durationSec, firstPtsSec: probe?.firstPtsSec,
    warning: metaWarning || undefined, streamUrl: relativeStreamUrl, absoluteStreamUrl
  });
}

async function handleTsSeekRequest(request, env) {
  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();
  const targetSec = Math.max(0, Number(url.searchParams.get('targetSec') || 0));
  if (!FILE_ID_PATTERN.test(fileId)) return jsonResponse(400, { ok: false, error: 'INVALID_FILE_ID' });
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) return jsonResponse(400, { ok: false, error: 'INVALID_RESOURCE_KEY' });
  const authToken = getBearerToken(request);
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  try {
    const info = await probeDriveContainerInfo(fileId, resourceKey, authToken, apiKey);
    if (!info || info.containerFormat !== 'mpegts' || !info.sizeBytes || !info.durationSec) return jsonResponse(200, { ok: true, startByte: 0, actualStartSec: 0, durationSec: info?.durationSec || 0 });
    if (targetSec <= 1.5) return jsonResponse(200, { ok: true, startByte: 0, actualStartSec: 0, durationSec: info.durationSec });
    const approxByte = Math.floor((Math.max(0, Math.min(0.995, targetSec / info.durationSec)) * info.sizeBytes) / 188) * 188;
    const slice = await fetchDriveRangeBytes(fileId, resourceKey, authToken, apiKey, approxByte, Math.min(info.sizeBytes - 1, approxByte + 262143));
    if (!slice) return jsonResponse(200, { ok: true, startByte: approxByte, actualStartSec: targetSec, durationSec: info.durationSec });
    const found = findTsSeekPacket(slice.bytes, approxByte);
    const actualStartSec = found.ptsSec !== null && info.firstPtsSec !== undefined ? Math.max(0, Math.round((found.ptsSec - info.firstPtsSec) * 100) / 100) : targetSec;
    return jsonResponse(200, { ok: true, startByte: found.startByte, actualStartSec, durationSec: info.durationSec });
  } catch { return jsonResponse(502, { ok: false, error: 'TS_SEEK_FAILED' }); }
}

async function handleDriveStreamRequest(request, env) {
  try {
  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();
  if (!FILE_ID_PATTERN.test(fileId)) return jsonResponse(400, { ok: false, error: 'INVALID_FILE_ID' });
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) return jsonResponse(400, { ok: false, error: 'INVALID_RESOURCE_KEY' });
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const incomingRange = (request.headers.get('Range') || '').trim();
  const isTsStream = url.searchParams.get('ts') === '1';
  const isRawStream = url.searchParams.get('raw') === '1';
  const rawStartByte = Number(url.searchParams.get('startByte') || 0);
  const startByte = Number.isFinite(rawStartByte) && rawStartByte > 0 ? Math.floor(rawStartByte / 188) * 188 : 0;
  let safeRange = clampRangeHeader(incomingRange, method);
  if (isRawStream) {
    safeRange = incomingRange && RANGE_HEADER_PATTERN.test(incomingRange) ? incomingRange : 'bytes=0-';
  } else if (isTsStream) {
    if (method === 'HEAD') safeRange = \`bytes=\${startByte}-\${startByte}\`;
    else if (!incomingRange || !RANGE_HEADER_PATTERN.test(incomingRange)) safeRange = \`bytes=\${startByte}-\`;
    else {
      const m = incomingRange.match(/^bytes=(\\d+)-(\\d*)$/i);
      safeRange = m ? (m[2] ? \`bytes=\${startByte + (Number(m[1]) || 0)}-\${startByte + Number(m[2])}\` : \`bytes=\${startByte + (Number(m[1]) || 0)}-\`) : \`bytes=\${startByte}-\`;
    }
  }
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  const authToken = getBearerToken(request);
    const driveResponse = await fetchDriveUpstream(fileId, resourceKey, safeRange, method, apiKey, authToken, false);
    if (!isBinaryMediaResponse(driveResponse)) {
      try { await driveResponse.body?.cancel(); } catch {}
      return jsonResponse(driveResponse.status === 404 ? 404 : 422, { ok: false, error: 'DRIVE_STREAM_UNAVAILABLE' });
    }
    const upCt = (driveResponse.headers.get('content-type') || '').toLowerCase();
    const contentType = isTsStream ? 'video/mp2t' : !upCt || upCt.includes('octet-stream') ? 'video/mp4' : upCt;
    const headers = buildCorsHeaders({ 'Content-Type': contentType, 'Accept-Ranges': 'bytes', 'Cache-Control': authToken ? 'private, max-age=300' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    const cr = driveResponse.headers.get('content-range');
    const cl = driveResponse.headers.get('content-length');
    if (method === 'HEAD') {
      try { await driveResponse.body?.cancel(); } catch {}
      const totalMatch = cr ? cr.match(/\\/(\\d+)$/) : null;
      if (totalMatch?.[1]) headers['Content-Length'] = String(Math.max(0, Number(totalMatch[1]) - startByte));
      else if (cl) headers['Content-Length'] = cl;
      return new Response(null, { status: 200, headers });
    }
    if (!isTsStream || (incomingRange && startByte === 0)) {
      if (cr) headers['Content-Range'] = cr;
      if (cl) headers['Content-Length'] = cl;
      return new Response(driveResponse.body, { status: driveResponse.status === 206 || Boolean(cr) ? 206 : 200, headers });
    }
    const cachedContainer = startByte > 0 ? getCachedContainer(\`\${fileId}:\${resourceKey || ''}\`) : null;
    const patPmtPrefix = startByte > 0 && (!incomingRange || /^bytes=0-/i.test(incomingRange)) ? cachedContainer?.patPmtPrefix || null : null;
    const bodyStream = patPmtPrefix && driveResponse.body ? prependPrefixToStream(patPmtPrefix, driveResponse.body) : driveResponse.body;
    return new Response(bodyStream, { status: 200, headers });
  } catch { return jsonResponse(502, { ok: false, error: 'UPSTREAM_STREAM_FAILED' }); }
}

async function handlePdfStreamRequest(request, env) {
  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const externalRawUrl = (url.searchParams.get('url') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();
  const docType = (url.searchParams.get('docType') || 'file').trim().toLowerCase();
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const incomingRange = (request.headers.get('Range') || '').trim();
  const pdfRange = method === 'HEAD' ? 'bytes=0-0' : incomingRange && RANGE_HEADER_PATTERN.test(incomingRange) ? incomingRange : 'bytes=0-';
  if (externalRawUrl) {
    const safeUrl = isSafePublicHttpUrl(externalRawUrl);
    if (!safeUrl) return jsonResponse(400, { ok: false, error: 'INVALID_PDF_URL' });
    try {
      const extResp = await fetch(safeUrl.toString(), { method: 'GET', redirect: 'follow', headers: { 'User-Agent': USER_AGENT, Accept: 'application/pdf,*/*', Range: pdfRange } });
      if (!isBinaryPdfResponse(extResp)) { try { await extResp.body?.cancel(); } catch {} return jsonResponse(extResp.status === 404 ? 404 : 422, { ok: false, error: 'PDF_STREAM_UNAVAILABLE' }); }
      const cr = extResp.headers.get('content-range'), cl = extResp.headers.get('content-length');
      const headers = buildCorsHeaders({ 'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      if (method === 'HEAD') { try { await extResp.body?.cancel(); } catch {} const m = cr ? cr.match(/\\/(\\d+)$/) : null; if (m?.[1]) headers['Content-Length'] = m[1]; else if (cl) headers['Content-Length'] = cl; return new Response(null, { status: 200, headers }); }
      if (cr) headers['Content-Range'] = cr;
      if (cl) headers['Content-Length'] = cl;
      return new Response(extResp.body, { status: extResp.status === 206 || Boolean(cr) ? 206 : 200, headers });
    } catch { return jsonResponse(502, { ok: false, error: 'PDF_UPSTREAM_FAILED' }); }
  }
  if (!FILE_ID_PATTERN.test(fileId)) return jsonResponse(400, { ok: false, error: 'INVALID_FILE_ID' });
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) return jsonResponse(400, { ok: false, error: 'INVALID_RESOURCE_KEY' });
  const authToken = getBearerToken(request);
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  const isWorkspaceDoc = docType === 'document' || docType === 'spreadsheets' || docType === 'presentation';
  try {
    let upstream = null;
    if (isWorkspaceDoc) {
      const headers = { 'User-Agent': USER_AGENT, Accept: 'application/pdf,*/*' };
      if (authToken) headers.Authorization = \`Bearer \${authToken}\`;
      const expUrl = authToken ? \`https://www.googleapis.com/drive/v3/files/\${encodeURIComponent(fileId)}/export?mimeType=application/pdf\` : \`https://docs.google.com/\${docType}/d/\${encodeURIComponent(fileId)}/export?format=pdf\`;
      const expResp = await fetch(expUrl, { method: 'GET', redirect: 'follow', headers });
      if (isBinaryPdfResponse(expResp)) upstream = expResp;
      else { try { await expResp.body?.cancel(); } catch {} }
    } else {
      const resp = await fetchDriveUpstream(fileId, resourceKey, pdfRange, method, apiKey, authToken, true);
      if (isBinaryPdfResponse(resp)) upstream = resp;
      else { try { await resp.body?.cancel(); } catch {} }
    }
    if (!upstream) return jsonResponse(422, { ok: false, error: 'PDF_STREAM_UNAVAILABLE' });
    const cr = upstream.headers.get('content-range'), cl = upstream.headers.get('content-length');
    const headers = buildCorsHeaders({ 'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes', 'Cache-Control': authToken ? 'private, max-age=300' : 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
    if (method === 'HEAD') { try { await upstream.body?.cancel(); } catch {} const m = cr ? cr.match(/\\/(\\d+)$/) : null; if (m?.[1]) headers['Content-Length'] = m[1]; else if (cl) headers['Content-Length'] = cl; return new Response(null, { status: 200, headers }); }
    if (cr) headers['Content-Range'] = cr;
    if (cl) headers['Content-Length'] = cl;
    return new Response(upstream.body, { status: upstream.status === 206 || Boolean(cr) ? 206 : 200, headers });
  } catch { return jsonResponse(502, { ok: false, error: 'PDF_UPSTREAM_FAILED' }); }
}

export default {
  async fetch(request, env = {}) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: buildCorsHeaders({ 'Access-Control-Max-Age': '86400' }) });
    const url = new URL(request.url);
    const pathname = url.pathname;
    if (pathname === '/health' || pathname === '/api/health') return jsonResponse(200, { ok: true, service: 'StudyAlpha PRO Cloudflare Video Streamer', chunkSizeBytes: CHUNK_SIZE_BYTES, supportsTranscode: false });
    if (pathname === '/api/drive/resolve' || pathname === '/resolve') return request.method === 'POST' ? handleResolveRequest(request, env) : jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
    if (pathname === '/api/drive/ts-seek' || pathname === '/ts-seek') return request.method === 'GET' ? handleTsSeekRequest(request, env) : jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
    if (pathname === '/api/drive/stream') return request.method === 'GET' || request.method === 'HEAD' ? handleDriveStreamRequest(request, env) : jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
    if (pathname === '/api/pdf/stream') return request.method === 'GET' || request.method === 'HEAD' ? handlePdfStreamRequest(request, env) : jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
    if (pathname === '/' && url.searchParams.has('id')) return request.method === 'GET' || request.method === 'HEAD' ? handleDriveStreamRequest(request, env) : jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
    if (env && env.ASSETS) return env.ASSETS.fetch(request);
    if (pathname === '/') return jsonResponse(200, { ok: true, service: 'StudyAlpha PRO Cloudflare Video Streamer', chunkSizeBytes: CHUNK_SIZE_BYTES, usage: '/?id=GOOGLE_DRIVE_FILE_ID' });
    return jsonResponse(404, { error: 'NOT_FOUND' });
  }
};`;
