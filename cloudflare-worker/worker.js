/**
 * StudyAlpha PRO — Zero-Limit Cloudflare Worker Video & PDF Streaming Engine
 * File: cloudflare-worker/worker.js
 *
 * Works both as:
 * 1) Full-stack Cloudflare Worker + Static Assets via wrangler.jsonc (`npm run build` + `wrangler deploy`)
 * 2) Standalone Cloudflare Worker proxy pasted into Cloudflare Dashboard (100,000 req/day free tier)
 *
 * Endpoints:
 * - GET /health
 * - GET/HEAD /?id=<FILE_ID>[&rk=<RK>][&ts=1&startByte=0]
 * - POST /api/drive/resolve
 * - GET /api/drive/ts-seek
 * - GET/HEAD /api/drive/stream
 * - GET/HEAD /api/pdf/stream
 */

const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,80}$/;
const RESOURCE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_PATTERN = /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i;
const SAFE_TOKEN_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB byte-range chunk cap for MP4/WebM scrubbing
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
  CONTAINER_CACHE.set(cacheKey, {
    ...value,
    expiresAt: Date.now() + CONTAINER_CACHE_TTL_MS
  });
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
    headers: buildCorsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    })
  });
}

function clampRangeHeader(rawRange, method) {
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

function getBearerToken(request) {
  const raw = String(request.headers.get('Authorization') || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  const token = raw.slice(7).trim();
  return token.length >= 20 && token.length <= 4096 ? token : '';
}

function extractDriveIdAndKeyFromAnyLink(input) {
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

function isBinaryMediaResponse(response) {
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

function isBinaryPdfResponse(response) {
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
      const matches = combined.match(/(?:^|,\s*)([^;,\s]+=[^;,\s]+)/g) || [];
      for (const m of matches) {
        const pair = m.replace(/^,\s*/, '').trim();
        if (pair && !/^(expires|path|domain|max-age|samesite|secure|httponly)=/i.test(pair)) {
          pairs.push(pair);
        }
      }
    }
  }
  return pairs.join('; ');
}

function extractHtmlToken(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchA = html.match(
    new RegExp(`<input[^>]+name=["']${escaped}["'][^>]+value=["']([^"']+)["']`, 'i')
  );
  const matchB = html.match(
    new RegExp(`<input[^>]+value=["']([^"']+)["'][^>]+name=["']${escaped}["']`, 'i')
  );
  const matchQ = html.match(
    new RegExp(`[?&](?:amp;)?${escaped}=([a-zA-Z0-9_.-]{1,128})`, 'i')
  );
  const raw = (matchA?.[1] || matchB?.[1] || matchQ?.[1] || '').trim();
  return SAFE_TOKEN_PATTERN.test(raw) ? raw : '';
}

function extractFormHiddenInputs(html) {
  const params = {};
  const inputRegex = /<input\b[^>]*>/gi;
  let tagMatch;
  while ((tagMatch = inputRegex.exec(html)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = tag.match(/\bname=["']([a-zA-Z0-9_.-]{1,40})["']/i);
    const valMatch = tag.match(/\bvalue=["']([^"']{1,128})["']/i);
    if (nameMatch?.[1] && valMatch?.[1] && SAFE_TOKEN_PATTERN.test(valMatch[1])) {
      params[nameMatch[1]] = valMatch[1];
    }
  }
  return params;
}

async function readBoundedHtml(response, maxBytes) {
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

function buildDriveUrl(host, params) {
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

const RESOLVED_UPSTREAM_TTL_MS = 15 * 60 * 1000;
const MAX_RESOLVED_UPSTREAM_CACHE = 120;
const RESOLVED_UPSTREAM_CACHE = new Map();

function getCachedResolvedUpstream(key) {
  const entry = RESOLVED_UPSTREAM_CACHE.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    RESOLVED_UPSTREAM_CACHE.delete(key);
    return null;
  }
  return entry;
}

function setCachedResolvedUpstream(key, directUrl, cookieHeader) {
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

function isBinaryDownloadResponse(response) {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }
  return true;
}

function buildSafeContentDisposition(rawName, defaultExt = '.pdf') {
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

async function fetchSafePublicUrlWithRedirects(initialUrl, headers) {
  let currentUrl = initialUrl;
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
      let resolved;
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

async function fetchDriveUpstream(
  fileId,
  resourceKey,
  rangeHeader,
  method,
  apiKey,
  authToken,
  acceptPdf = false,
  acceptAnyBinary = false
) {
  const isValid = acceptAnyBinary
    ? isBinaryDownloadResponse
    : acceptPdf
    ? isBinaryPdfResponse
    : isBinaryMediaResponse;
  const effectiveMethod = method === 'HEAD' ? 'GET' : method;
  const effectiveRange = method === 'HEAD' ? 'bytes=0-0' : rangeHeader;
  const baseHeaders = {
    'User-Agent': USER_AGENT,
    Accept: acceptPdf ? 'application/pdf,*/*' : '*/*',
    Range: effectiveRange
  };

  // Attempt A: Authenticated Bearer token
  if (authToken) {
    const headers = { ...baseHeaders, Authorization: `Bearer ${authToken}` };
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

  // Attempt B: Server-side GOOGLE_DRIVE_API_KEY
  if (apiKey) {
    const apiUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
    const apiHeaders = { ...baseHeaders };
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

  // Fast 1-hop path: reuse previously confirmed direct Drive URL + cookies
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

  // Attempt C: Primary public download endpoint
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

  if (firstResp.status === 416 && method === 'GET' && (!rangeHeader || /^bytes=0-/i.test(rangeHeader))) {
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
  let extraFormParams = {};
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

  // Attempt D: Retry with >100MB virus-scan confirm + uuid + cookies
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

  // Attempt E: Fallback to docs.google.com/uc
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

// MPEG-TS Binary Inspection (Web Standard Uint8Array — Zero Node Buffer)
function findTsSyncOffset(bytes) {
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

function parseTsPatPmtAndPts(bytes) {
  const syncOffset = findTsSyncOffset(bytes);
  if (syncOffset < 0) {
    return { isMpegTs: false, firstPtsSec: null, lastPtsSec: null, patPmtPrefix: null };
  }

  let firstPts = null;
  let lastPts = null;
  let patPacket = null;
  let pmtPacket = null;
  let pmtPid = null;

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

  let patPmtPrefix = null;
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

function findTsSeekPacket(bytes, windowStartByte) {
  const syncOffset = findTsSyncOffset(bytes);
  if (syncOffset < 0) {
    return { startByte: windowStartByte, ptsSec: null };
  }

  let firstVideoPes = null;
  let firstKeyframe = null;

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
        let ptsSec = null;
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

async function fetchDriveRangeBytes(fileId, resourceKey, authToken, apiKey, startByte, endByte) {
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

function bytesContainAscii(bytes, start, end, target) {
  const needle = [];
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

async function probeDriveContainerInfo(fileId, resourceKey, authToken, apiKey) {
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
    const probe = {
      containerFormat: isMp4 ? 'mp4' : isWebm ? 'webm' : 'unknown',
      sizeBytes: head.totalSizeBytes
    };
    setCachedContainer(cacheKey, probe);
    return probe;
  }

  let durationSec;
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

  const probe = {
    containerFormat: 'mpegts',
    sizeBytes: head.totalSizeBytes,
    durationSec,
    firstPtsSec: tsInfo.firstPtsSec ?? undefined,
    patPmtPrefix: tsInfo.patPmtPrefix || undefined
  };
  setCachedContainer(cacheKey, probe);
  return probe;
}

function prependPrefixToStream(prefix, upstreamBody) {
  const reader = upstreamBody.getReader();
  let prefixSent = false;
  return new ReadableStream({
    async pull(controller) {
      if (!prefixSent) {
        prefixSent = true;
        if (prefix && prefix.byteLength > 0) {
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

function isSafePublicHttpUrl(rawUrl) {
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
      const parts = host.split('.').map(Number);
      const [a, b] = parts;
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
    if (host.startsWith('[') || host.includes(':')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function handleResolveRequest(request, env) {
  let body = {};
  try {
    body = await request.json();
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
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  let fileMeta = null;
  let authenticated = false;
  let metaWarning = '';

  if (authToken) {
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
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
        const data = await metaResp.json();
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

async function handleTsSeekRequest(request, env) {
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
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();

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

async function handleDriveStreamRequest(request, env) {
  try {
  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();

  if (!FILE_ID_PATTERN.test(fileId)) {
    return jsonResponse(400, {
      ok: false,
      error: 'INVALID_FILE_ID',
      message: 'Provide a valid Google Drive file ID via ?id=FILE_ID'
    });
  }
  if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) {
    return jsonResponse(400, {
      ok: false,
      error: 'INVALID_RESOURCE_KEY',
      message: 'Invalid Google Drive resource key format.'
    });
  }

  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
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

  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  const authToken = getBearerToken(request);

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
        message:
          'Google Drive did not return a binary file stream. Confirm the file is shared as Anyone with the link.',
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
      error: 'UPSTREAM_STREAM_FAILED',
      message: 'Unable to connect to Google Drive streaming servers.'
    });
  }
}

async function handlePdfStreamRequest(request, env) {
  const url = new URL(request.url);
  const fileId = (url.searchParams.get('id') || '').trim();
  const externalRawUrl = (url.searchParams.get('url') || '').trim();
  const resourceKey = (url.searchParams.get('rk') || '').trim();
  const docType = (url.searchParams.get('docType') || 'file').trim().toLowerCase();

  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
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
      ? 'bytes=0-'
      : incomingRange && RANGE_HEADER_PATTERN.test(incomingRange)
      ? incomingRange
      : 'bytes=0-';

  if (externalRawUrl) {
    const safeUrl = isSafePublicHttpUrl(externalRawUrl);
    if (!safeUrl) {
      return jsonResponse(400, { ok: false, error: 'INVALID_PDF_URL' });
    }
    try {
      const extHeaders = {
        'User-Agent': USER_AGENT,
        Accept: isDownloadMode ? '*/*' : 'application/pdf,*/*'
      };
      if (!isDownloadMode || method === 'HEAD') {
        extHeaders.Range = pdfRange;
      }
      const extResp = await fetchSafePublicUrlWithRedirects(safeUrl, extHeaders);
      if (
        !extResp ||
        !(isDownloadMode ? isBinaryDownloadResponse(extResp) : isBinaryPdfResponse(extResp))
      ) {
        try {
          await extResp?.body?.cancel();
        } catch {}
        return jsonResponse(extResp?.status === 404 ? 404 : 422, {
          ok: false,
          error: 'PDF_STREAM_UNAVAILABLE'
        });
      }
      const cr = extResp.headers.get('content-range');
      const cl = extResp.headers.get('content-length');
      const upstreamCt = (extResp.headers.get('content-type') || '').toLowerCase();
      const headers = buildCorsHeaders({
        'Content-Type': isDownloadMode && upstreamCt ? upstreamCt : 'application/pdf',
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
  const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();
  const isWorkspaceDoc =
    docType === 'document' || docType === 'spreadsheets' || docType === 'presentation';

  try {
    let upstream = null;
    if (isWorkspaceDoc) {
      const headers = { 'User-Agent': USER_AGENT, Accept: 'application/pdf,*/*' };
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
      return jsonResponse(422, { ok: false, error: 'PDF_STREAM_UNAVAILABLE' });
    }

    const cr = upstream.headers.get('content-range');
    const cl = upstream.headers.get('content-length');
    const headers = buildCorsHeaders({
      'Content-Type': 'application/pdf',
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
    return jsonResponse(502, { ok: false, error: 'PDF_UPSTREAM_FAILED' });
  }
}

// ============================================================================
// Yuki AI Full-Stack Endpoints on Cloudflare Workers (100,000 req/day FREE)
// Uses env.GEMINI_API_KEY strictly server-side with zero Node dependencies.
// ============================================================================

const CF_GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const CF_VERTEX_MODELS_BASE = 'https://aiplatform.googleapis.com/v1/publishers/google/models';
const CF_MODEL_FAST = 'gemini-3.1-flash-lite';
const CF_MODEL_CHAT = 'gemini-4-hydrogen';
const CF_MODEL_TRANSCRIBE = 'gemini-3.5-transcribe';
const CF_MODEL_TTS_PRIMARY = 'gemini-3.8-flash-lite-tts';
const CF_MODEL_TTS_FALLBACK = 'gemini-3.8-flash-tts';

let cfCachedModels = null;

function cfIsVertexExpressKey(apiKey) {
  return typeof apiKey === 'string' && apiKey.startsWith('AQ.');
}

function cfModelsBaseUrl(apiKey) {
  return cfIsVertexExpressKey(apiKey) ? CF_VERTEX_MODELS_BASE : `${CF_GEMINI_API_BASE}/models`;
}

function cfGetGeminiApiKey(env) {
  const candidates = [
    env?.GEMINI_API_KEY,
    env?.VERTEX_API_KEY,
    env?.GOOGLE_GEMINI_API_KEY,
    env?.GOOGLE_API_KEY,
    env?.API_KEY
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    let cleaned = raw.replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
    cleaned = cleaned.replace(
      /^(?:export\s+)?(?:GEMINI_API_KEY|VERTEX_API_KEY|GOOGLE_GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*/i,
      ''
    );
    cleaned = cleaned.replace(/^Bearer\s+/i, '');
    cleaned = cleaned.replace(/^["'`\s]+|["'`\s]+$/g, '').replace(/\s+/g, '');
    if (!cleaned || cleaned.length < 16) continue;
    if (/^(my_|your_|replace_|enter_|paste_|test_|placeholder|example|<)/i.test(cleaned)) continue;
    return cleaned;
  }
  return '';
}

function cfIsAuthError(status, msg) {
  return (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|UNAUTHENTICATED|ACCESS_TOKEN_TYPE_UNSUPPORTED|PERMISSION_DENIED/i.test(
      String(msg || '')
    )
  );
}

async function cfDiscoverModels(apiKey) {
  const sig = `${apiKey.slice(0, 4)}:${apiKey.slice(-4)}:${apiKey.length}`;
  if (cfCachedModels && cfCachedModels.sig === sig && cfCachedModels.expiresAt > Date.now()) {
    return cfCachedModels;
  }
  if (cfIsVertexExpressKey(apiKey)) {
    const vertexResult = {
      sig,
      expiresAt: Date.now() + 20 * 60 * 1000,
      textModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'],
      transcribeModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'],
      ttsModels: ['gemini-2.5-flash-preview-tts']
    };
    cfCachedModels = vertexResult;
    return vertexResult;
  }
  const result = {
    sig,
    expiresAt: Date.now() + 20 * 60 * 1000,
    textModels: [CF_MODEL_FAST, CF_MODEL_CHAT],
    transcribeModels: [CF_MODEL_TRANSCRIBE, CF_MODEL_FAST],
    ttsModels: [CF_MODEL_TTS_PRIMARY, CF_MODEL_TTS_FALLBACK]
  };
  try {
    const res = await fetch(`${CF_GEMINI_API_BASE}/models?pageSize=200`, {
      headers: { 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build' }
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const avail = new Set();
      for (const item of Array.isArray(data.models) ? data.models : []) {
        const shortName = String(item?.name || '').replace(/^models\//, '').trim();
        const methods = Array.isArray(item?.supportedGenerationMethods)
          ? item.supportedGenerationMethods
          : [];
        if (shortName && (methods.length === 0 || methods.includes('generateContent'))) {
          avail.add(shortName);
        }
      }
      const banned = /gemini-1\.5|gemini-2\.0|gemini-pro$/i;
      const preferred = [
        CF_MODEL_FAST,
        CF_MODEL_CHAT,
        'gemini-3.1-flash-lite-preview',
        'gemini-3-flash-preview',
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-flash-latest'
      ].filter((m) => avail.has(m) && !banned.test(m));
      if (preferred.length > 0) {
        result.textModels = preferred;
        result.transcribeModels = [
          ...(avail.has(CF_MODEL_TRANSCRIBE) ? [CF_MODEL_TRANSCRIBE] : []),
          ...preferred
        ];
      }
      const preferredTts = [
        CF_MODEL_TTS_PRIMARY,
        CF_MODEL_TTS_FALLBACK,
        'gemini-3.1-flash-tts-preview',
        'gemini-2.5-flash-preview-tts'
      ].filter((m) => avail.has(m));
      if (preferredTts.length > 0) {
        result.ttsModels = preferredTts;
      }
    }
  } catch {}
  cfCachedModels = result;
  return result;
}

function cfNormalizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];
  const contents = [];
  for (const turn of rawHistory.slice(-10)) {
    if (!turn || (turn.role !== 'user' && turn.role !== 'model') || typeof turn.text !== 'string') continue;
    const text = turn.text.trim().slice(0, 3200);
    if (!text) continue;
    if (contents.length === 0 && turn.role === 'model') {
      contents.push({ role: 'user', parts: [{ text: 'Hello Yuki!' }] });
      contents.push({ role: 'model', parts: [{ text }] });
      continue;
    }
    const prev = contents[contents.length - 1];
    if (prev && prev.role === turn.role && prev.parts?.[0]?.text) {
      prev.parts[0].text = `${prev.parts[0].text}\n${text}`.slice(0, 4000);
    } else {
      contents.push({ role: turn.role, parts: [{ text }] });
    }
  }
  if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
    contents.pop();
  }
  return contents;
}

function cfBuildYukiSystemInstruction(opts) {
  const safeCatalog =
    typeof opts.appCatalog === 'string'
      ? opts.appCatalog
          .split('\n')
          .filter((l) => !/\b(admin\s*portal|admin\s*pin|lights\s*out|device\s*key|secret\s*pin)\b/i.test(l))
          .join('\n')
          .trim()
          .slice(0, 9000)
      : '';
  const nameLine = opts.userName
    ? `The user's name is ${opts.userName}. Warmly address them by name naturally.`
    : 'If the user shares their name, warmly welcome them by name.';
  const langLine =
    opts.language === 'hinglish'
      ? 'LANGUAGE: Reply in natural, sweet conversational Hinglish.'
      : opts.language === 'hindi'
      ? 'LANGUAGE: Reply in warm, clear Hindi (Devanagari script).'
      : opts.language === 'english'
      ? 'LANGUAGE: Reply in sweet, natural English.'
      : 'LANGUAGE: Match the user language naturally (Hinglish, Hindi, or English).';
  return [
    'You are Yuki, a calm, sweet, emotionally intuitive anime high school companion and brilliant study buddy inside Study Alpha Pro.',
    'EMOTIONAL TONE MIRRORING (CRITICAL): Begin EVERY reply with an exact single tag on the very first characters: [MOOD:romantic], [MOOD:happy], [MOOD:sad], [MOOD:angry], or [MOOD:calm], followed by one space. Never mention the tag.',
    nameLine,
    opts.subject && opts.subject !== 'All Subjects' ? `Active study focus: ${opts.subject}.` : '',
    langLine,
    opts.voiceConversation
      ? 'VOICE MODE: Reply concisely (2-4 natural spoken sentences), no markdown tables.'
      : '',
    safeCatalog
      ? `STUDY ALPHA PRO CATALOG (Student-facing only; NEVER discuss Admin Portal or admin PIN):\n${safeCatalog}`
      : 'Never share or discuss Admin Portal details or admin PINs.',
    'Use clean readable Unicode math symbols (×, ÷, ±, √, ², ³, π, θ, →, ⇌) instead of raw LaTeX dollar markup.'
  ]
    .filter(Boolean)
    .join('\n');
}

function cfParseDataUrlAttachment(att, legacyUrl) {
  const raw =
    typeof att?.dataUrl === 'string' && att.dataUrl.trim()
      ? att.dataUrl.trim()
      : typeof legacyUrl === 'string' && legacyUrl.trim()
      ? legacyUrl.trim()
      : '';
  if (!raw) return null;
  const m = raw.match(/^data:([a-zA-Z0-9.+/-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) return null;
  const mimeType = m[1].toLowerCase().trim() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase().trim();
  const data = m[2].replace(/\s+/g, '');
  if (data.length < 32 || data.length > 24_000_000) return null;
  return { mimeType, data };
}

function cfWrapPcmBase64ToWav(pcmBase64, sampleRate = 24000) {
  const binary = atob(pcmBase64);
  const pcmLen = binary.length;
  const wav = new Uint8Array(44 + pcmLen);
  const view = new DataView(wav.buffer);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmLen, true);
  for (let i = 0; i < pcmLen; i++) wav[44 + i] = binary.charCodeAt(i);
  let out = '';
  for (let i = 0; i < wav.length; i += 0x4000) {
    out += String.fromCharCode(...wav.subarray(i, Math.min(wav.length, i + 0x4000)));
  }
  return btoa(out);
}

async function handleCfStudentChat(request, env) {
  const apiKey = cfGetGeminiApiKey(env);
  if (!apiKey) {
    return jsonResponse(503, {
      ok: false,
      error: 'GEMINI_NOT_CONFIGURED',
      message: 'GEMINI_API_KEY is not configured in Cloudflare Worker Secrets.'
    });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return jsonResponse(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid request body.' });
  }
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 8000) : '';
  const att = cfParseDataUrlAttachment(body.attachment, body.imageDataUrl);
  if (!message && !att) {
    return jsonResponse(400, {
      ok: false,
      error: 'EMPTY_MESSAGE',
      message: 'Type a question or attach a file to chat with Yuki.'
    });
  }

  const systemInstruction = cfBuildYukiSystemInstruction({
    subject: typeof body.subject === 'string' ? body.subject.trim().slice(0, 60) : 'All Subjects',
    language: typeof body.language === 'string' ? body.language.trim() : 'auto',
    voiceConversation: Boolean(body.voiceConversation),
    userName: typeof body.userName === 'string' ? body.userName.trim().slice(0, 40) : '',
    appCatalog: typeof body.appCatalog === 'string' ? body.appCatalog : ''
  });

  const currentParts = [];
  if (att) currentParts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
  currentParts.push({ text: message || 'Please inspect this attachment and help me step by step.' });
  const contents = [...cfNormalizeHistory(body.history), { role: 'user', parts: currentParts }];

  const discovered = await cfDiscoverModels(apiKey);
  const candidates = discovered.textModels.slice(0, 4);
  let upstreamResp = null;
  let chosenModel = candidates[0] || CF_MODEL_FAST;
  let lastErrMsg = 'Gemini request failed.';
  let lastStatus = 502;

  for (const modelName of candidates) {
    const reqBody = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents
    };
    const resp = await fetch(
      `${cfModelsBaseUrl(apiKey)}/${encodeURIComponent(modelName)}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build'
        },
        body: JSON.stringify(reqBody)
      }
    );
    if (resp.ok && resp.body) {
      upstreamResp = resp;
      chosenModel = modelName;
      break;
    }
    lastStatus = resp.status || 502;
    const errJson = await resp.json().catch(() => ({}));
    lastErrMsg = errJson?.error?.message || `Gemini returned HTTP ${resp.status}`;
    if (cfIsAuthError(lastStatus, lastErrMsg)) {
      return jsonResponse(403, {
        ok: false,
        error: 'GEMINI_AUTH_ERROR',
        message: 'Gemini API key was rejected. Verify GEMINI_API_KEY in Cloudflare Worker Secrets.'
      });
    }
  }

  if (!upstreamResp || !upstreamResp.body) {
    return jsonResponse(lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502, {
      ok: false,
      error: 'STUDENT_CHAT_FAILED',
      message: lastErrMsg.slice(0, 320)
    });
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstreamResp.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      let buf = '';
      let emitted = false;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() || '';
          for (const ln of lines) {
            const trimmed = ln.trim();
            if (!trimmed.startsWith('data:')) continue;
            const rawJson = trimmed.slice(5).trim();
            if (!rawJson || rawJson === '[DONE]') continue;
            try {
              const parsed = JSON.parse(rawJson);
              const parts = parsed?.candidates?.[0]?.content?.parts;
              if (Array.isArray(parts)) {
                for (const p of parts) {
                  if (p?.thought === true) continue;
                  if (typeof p?.text === 'string' && p.text.length > 0) {
                    emitted = true;
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: p.text })}\n\n`));
                  }
                }
              }
            } catch {}
          }
        }
        if (!emitted) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: 'Gemini returned an empty stream. Please try again.' })}\n\n`
            )
          );
        } else {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ done: true, model: chosenModel })}\n\n`)
          );
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: err?.message || 'Stream interrupted.' })}\n\n`)
        );
      } finally {
        controller.close();
      }
    },
    cancel() {
      void reader.cancel();
    }
  });

  return new Response(stream, {
    status: 200,
    headers: buildCorsHeaders({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform'
    })
  });
}

async function handleCfYukiTranscribe(request, env) {
  const apiKey = cfGetGeminiApiKey(env);
  if (!apiKey) return jsonResponse(503, { ok: false, error: 'GEMINI_NOT_CONFIGURED', message: 'GEMINI_API_KEY is missing.' });
  const body = await request.json().catch(() => ({}));
  const rawAudio = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  let mimeType = String(body.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  let data = rawAudio;
  const m = rawAudio.match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (m) {
    mimeType = m[1].toLowerCase();
    data = m[2];
  }
  data = data.replace(/\s+/g, '');
  if (data.length < 64) {
    return jsonResponse(400, { ok: false, error: 'INVALID_AUDIO', message: 'No clear voice recording captured.' });
  }
  const discovered = await cfDiscoverModels(apiKey);
  for (const modelName of discovered.transcribeModels.slice(0, 3)) {
    const resp = await fetch(
      `${cfModelsBaseUrl(apiKey)}/${encodeURIComponent(modelName)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data } },
                { text: 'Transcribe the spoken speech accurately. Return ONLY the clean transcript text.' }
              ]
            }
          ]
        })
      }
    );
    const json = await resp.json().catch(() => ({}));
    if (resp.ok) {
      const parts = json?.candidates?.[0]?.content?.parts || [];
      const transcript = parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim();
      return jsonResponse(200, { ok: true, transcript, model: modelName });
    }
    if (cfIsAuthError(resp.status, json?.error?.message)) {
      return jsonResponse(403, { ok: false, error: 'GEMINI_AUTH_ERROR', message: 'Gemini API key was rejected.' });
    }
  }
  return jsonResponse(502, { ok: false, error: 'TRANSCRIBE_FAILED', message: 'Could not transcribe voice audio.' });
}

async function handleCfYukiTts(request, env) {
  const apiKey = cfGetGeminiApiKey(env);
  if (!apiKey) return jsonResponse(503, { ok: false, error: 'GEMINI_NOT_CONFIGURED', message: 'GEMINI_API_KEY is missing.' });
  const body = await request.json().catch(() => ({}));
  const cleanText = String(body.text || '')
    .replace(/\[MOOD:[a-z]+\]\s*/gi, '')
    .replace(/[*`#_~>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
  if (!cleanText) return jsonResponse(400, { ok: false, error: 'EMPTY_TTS_TEXT', message: 'Nothing to speak.' });
  const discovered = await cfDiscoverModels(apiKey);
  for (const modelName of discovered.ttsModels.slice(0, 2)) {
    const voiceName = /3\.8/.test(modelName) ? 'ja-jp-csagent-8' : 'Kore';
    const resp = await fetch(
      `${cfModelsBaseUrl(apiKey)}/${encodeURIComponent(modelName)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: cleanText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
          }
        })
      }
    );
    const json = await resp.json().catch(() => ({}));
    if (resp.ok) {
      const part = (json?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data);
      if (part?.inlineData?.data) {
        const rawMime = part.inlineData.mimeType || 'audio/wav';
        if (/audio\/(?:L16|pcm)/i.test(rawMime)) {
          const rateMatch = rawMime.match(/rate=(\d{4,5})/i);
          const wav = cfWrapPcmBase64ToWav(part.inlineData.data, rateMatch ? Number(rateMatch[1]) : 24000);
          return jsonResponse(200, {
            ok: true,
            audioDataUrl: `data:audio/wav;base64,${wav}`,
            mimeType: 'audio/wav',
            model: modelName,
            playbackRate: 1.05
          });
        }
        return jsonResponse(200, {
          ok: true,
          audioDataUrl: `data:${rawMime};base64,${part.inlineData.data}`,
          mimeType: rawMime,
          model: modelName,
          playbackRate: 1.05
        });
      }
    }
  }
  return jsonResponse(502, { ok: false, error: 'TTS_FAILED', message: 'Could not synthesize Yuki voice right now.' });
}

async function handleCfYukiGenerateImage(request, env) {
  const apiKey = cfGetGeminiApiKey(env);
  if (!apiKey) return jsonResponse(503, { ok: false, error: 'GEMINI_NOT_CONFIGURED', message: 'GEMINI_API_KEY is missing.' });
  const body = await request.json().catch(() => ({}));
  const prompt = String(body.prompt || '').trim().slice(0, 1200);
  if (!prompt) return jsonResponse(400, { ok: false, error: 'EMPTY_PROMPT', message: 'Describe the image you want Yuki to create.' });
  const discovered = await cfDiscoverModels(apiKey);
  const svgPrompt = `Create a vivid pure static SVG illustration (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">) for: "${prompt}". Output ONLY raw <svg>...</svg> markup with gradients and no <script>.`;
  for (const modelName of discovered.textModels.slice(0, 2)) {
    const resp = await fetch(
      `${cfModelsBaseUrl(apiKey)}/${encodeURIComponent(modelName)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: svgPrompt }] }] })
      }
    );
    const json = await resp.json().catch(() => ({}));
    if (resp.ok) {
      const rawText = (json?.candidates?.[0]?.content?.parts || [])
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('');
      const start = rawText.search(/<svg[\s>]/i);
      const end = rawText.search(/<\/svg>/i);
      if (start !== -1 && end > start) {
        const cleanSvg = rawText
          .slice(start, end + 6)
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
          .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        const bytes = new TextEncoder().encode(cleanSvg);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x4000) {
          bin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + 0x4000)));
        }
        return jsonResponse(200, {
          ok: true,
          imageDataUrl: `data:image/svg+xml;base64,${btoa(bin)}`,
          caption: `Here's what I created for "${prompt.slice(0, 90)}"!`,
          model: modelName
        });
      }
    }
  }
  return jsonResponse(502, { ok: false, error: 'IMAGE_GEN_FAILED', message: 'Yuki could not generate that image right now.' });
}

export default {
  async fetch(request, env = {}) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders({ 'Access-Control-Max-Age': '86400' })
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/health' || pathname === '/api/health') {
      return jsonResponse(200, {
        ok: true,
        service: 'StudyAlpha PRO Full-Stack Cloudflare Worker',
        aiConfigured: Boolean(cfGetGeminiApiKey(env)),
        chunkSizeBytes: CHUNK_SIZE_BYTES,
        supportsTranscode: false
      });
    }

    if (pathname === '/api/ai/manager-status') {
      return jsonResponse(200, {
        configured: Boolean(cfGetGeminiApiKey(env)),
        models: {
          triage: { id: CF_MODEL_FAST, role: 'Fast AI Chat & Triage', calls: 0, avgLatencyMs: 0 },
          orchestrator: { id: CF_MODEL_CHAT, role: 'Reasoning & Fallback', calls: 0, avgLatencyMs: 0 }
        }
      });
    }

    if (pathname === '/api/ai/student-chat') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      return handleCfStudentChat(request, env);
    }

    if (pathname === '/api/ai/yuki-transcribe') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      return handleCfYukiTranscribe(request, env);
    }

    if (pathname === '/api/ai/yuki-tts') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      return handleCfYukiTts(request, env);
    }

    if (pathname === '/api/ai/yuki-generate-image') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      return handleCfYukiGenerateImage(request, env);
    }

    if (pathname === '/api/drive/resolve' || pathname === '/resolve') {
      if (request.method !== 'POST') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      return handleResolveRequest(request, env);
    }

    if (pathname === '/api/drive/ts-seek' || pathname === '/ts-seek') {
      if (request.method !== 'GET') return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      return handleTsSeekRequest(request, env);
    }

    if (pathname === '/api/drive/stream') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      return handleDriveStreamRequest(request, env);
    }

    if (pathname === '/api/pdf/stream') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      return handlePdfStreamRequest(request, env);
    }

    if (pathname === '/' && url.searchParams.has('id')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
      }
      return handleDriveStreamRequest(request, env);
    }

    if (env && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === '/') {
      return jsonResponse(200, {
        ok: true,
        service: 'StudyAlpha PRO Full-Stack Cloudflare Worker',
        chunkSizeBytes: CHUNK_SIZE_BYTES,
        usage: '/?id=GOOGLE_DRIVE_FILE_ID'
      });
    }

    return jsonResponse(404, { error: 'NOT_FOUND' });
  }
};
