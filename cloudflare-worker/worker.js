/**
 * StudyAlpha PRO — Zero-Limit Cloudflare Worker Video Streaming Proxy
 * File: cloudflare-worker/worker.js
 *
 * Deploy free on Cloudflare Workers (100,000 req/day free tier).
 * Endpoint: https://<your-worker>.workers.dev/?id=<GOOGLE_DRIVE_FILE_ID>[&rk=<RESOURCE_KEY>]
 * Optional Worker Env Var: GOOGLE_DRIVE_API_KEY (for Drive v3 API alt=media streaming)
 *
 * Features:
 * - Full CORS & OPTIONS preflight support for cross-origin HTML5 <video> playback
 * - 6 MB chunked HTTP 206 Partial Content byte-range responses for instant scrubbing on 1GB+ lectures
 * - Drive v3 API alt=media support (when GOOGLE_DRIVE_API_KEY is configured) + automatic >100MB virus-scan HTML bypass
 * - Direct ReadableStream piping with zero RAM buffering
 */

const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,80}$/;
const RESOURCE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_PATTERN = /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i;
const SAFE_TOKEN_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB byte-range chunk cap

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
    headers: buildCorsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    })
  });
}

function isBinaryMediaResponse(response) {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }
  return (
    ct.startsWith('video/') ||
    ct.startsWith('audio/') ||
    ct.includes('octet-stream') ||
    ct.includes('mp4') ||
    ct.includes('webm') ||
    ct.includes('matroska') ||
    ct.includes('quicktime')
  );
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
    } catch {
      // Ignore cancel error
    }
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

async function fetchDriveVideo(fileId, resourceKey, rangeHeader, method, apiKey) {
  const effectiveMethod = method === 'HEAD' ? 'GET' : method;
  const effectiveRange = method === 'HEAD' ? 'bytes=0-0' : rangeHeader;
  const baseHeaders = {
    'User-Agent': USER_AGENT,
    Accept: '*/*',
    Range: effectiveRange
  };

  // Attempt 0: Direct Google Drive v3 API alt=media when GOOGLE_DRIVE_API_KEY is configured in Worker env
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
    if (isBinaryMediaResponse(apiResp)) {
      return apiResp;
    }
    try {
      await apiResp.body?.cancel();
    } catch {
      // Fall through cleanly to public download endpoint bypass
    }
  }

  // Attempt 1: Primary direct endpoint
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

  if (isBinaryMediaResponse(firstResp)) {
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
    if (isBinaryMediaResponse(openResp)) {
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
    } catch {
      // Ignore
    }
  }

  // Attempt 2: Retry drive.usercontent.google.com with >100MB virus-scan confirm + uuid + cookies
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

    const retryHeaders = { ...baseHeaders };
    if (firstCookies) retryHeaders.Cookie = firstCookies;

    const confirmedResp = await fetch(confirmedUrl, {
      method: effectiveMethod,
      redirect: 'follow',
      headers: retryHeaders
    });

    if (isBinaryMediaResponse(confirmedResp)) {
      return confirmedResp;
    }

    try {
      await confirmedResp.body?.cancel();
    } catch {
      // Ignore
    }
  }

  // Attempt 3: Fallback to docs.google.com/uc direct endpoint
  const fallbackUrl = buildDriveUrl('docs', {
    export: 'download',
    confirm: confirmToken || 't',
    id: fileId,
    resourcekey: resourceKey
  });

  const fallbackHeaders = { ...baseHeaders };
  if (firstCookies) fallbackHeaders.Cookie = firstCookies;

  const fallbackResp = await fetch(fallbackUrl, {
    method: effectiveMethod,
    redirect: 'follow',
    headers: fallbackHeaders
  });

  if (isBinaryMediaResponse(fallbackResp)) {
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

    const finalHeaders = { ...baseHeaders };
    if (mergedCookies) finalHeaders.Cookie = mergedCookies;

    return fetch(finalUrl, {
      method: effectiveMethod,
      redirect: 'follow',
      headers: finalHeaders
    });
  }

  return fallbackResp;
}

export default {
  async fetch(request, env = {}) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders({ 'Access-Control-Max-Age': '86400' })
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse(405, { error: 'METHOD_NOT_ALLOWED' });
    }

    const url = new URL(request.url);
    const fileId = (url.searchParams.get('id') || '').trim();
    const resourceKey = (url.searchParams.get('rk') || '').trim();

    if (!fileId && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse(200, {
        ok: true,
        service: 'StudyAlpha PRO Cloudflare Video Streamer',
        chunkSizeBytes: CHUNK_SIZE_BYTES,
        usage: '/?id=GOOGLE_DRIVE_FILE_ID'
      });
    }

    if (!FILE_ID_PATTERN.test(fileId)) {
      return jsonResponse(400, {
        error: 'INVALID_FILE_ID',
        message: 'Provide a valid Google Drive file ID via ?id=FILE_ID'
      });
    }

    if (resourceKey && !RESOURCE_KEY_PATTERN.test(resourceKey)) {
      return jsonResponse(400, {
        error: 'INVALID_RESOURCE_KEY',
        message: 'Invalid Google Drive resource key format.'
      });
    }

    const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
    const safeRange = clampRangeHeader(request.headers.get('Range') || '', method);
    const apiKey = String(env?.GOOGLE_DRIVE_API_KEY || env?.DRIVE_API_KEY || '').trim();

    try {
      const driveResponse = await fetchDriveVideo(
        fileId,
        resourceKey,
        safeRange,
        method,
        apiKey
      );

      if (!isBinaryMediaResponse(driveResponse)) {
        const upstreamStatus = driveResponse.status || 502;
        try {
          await driveResponse.body?.cancel();
        } catch {
          // Ignore
        }
        return jsonResponse(upstreamStatus === 404 ? 404 : 422, {
          error: 'DRIVE_STREAM_UNAVAILABLE',
          message:
            'Google Drive did not return a binary video stream. Confirm the file is shared as Anyone with the link.',
          upstreamStatus
        });
      }

      const upstreamCt = (driveResponse.headers.get('content-type') || '').toLowerCase();
      const contentType =
        !upstreamCt || upstreamCt.includes('octet-stream') ? 'video/mp4' : upstreamCt;

      const responseHeaders = buildCorsHeaders({
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      });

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
          responseHeaders['Content-Length'] = totalMatch[1];
        } else if (contentLength) {
          responseHeaders['Content-Length'] = contentLength;
        }
        return new Response(null, { status: 200, headers: responseHeaders });
      }

      if (contentRange) responseHeaders['Content-Range'] = contentRange;
      if (contentLength) responseHeaders['Content-Length'] = contentLength;
      if (etag) responseHeaders.ETag = etag;
      if (lastModified) responseHeaders['Last-Modified'] = lastModified;

      const status = driveResponse.status === 206 || Boolean(contentRange) ? 206 : 200;

      return new Response(driveResponse.body, {
        status,
        headers: responseHeaders
      });
    } catch {
      return jsonResponse(502, {
        error: 'UPSTREAM_STREAM_FAILED',
        message: 'Unable to connect to Google Drive streaming servers.'
      });
    }
  }
};
