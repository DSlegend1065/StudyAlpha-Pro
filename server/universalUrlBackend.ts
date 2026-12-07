import type { Express, Request, Response } from 'express';
import { Readable } from 'node:stream';

export type SafeUrlValidator = (rawUrl: string) => Promise<URL | null>;

interface UrlInspectResult {
  ok: true;
  originalUrl: string;
  finalUrl: string;
  contentType: string;
  contentLength: number | null;
  detectedKind: 'video' | 'hls' | 'audio' | 'image' | 'pdf' | 'html' | 'binary';
  canEmbed: boolean;
  title?: string;
  thumbnailUrl?: string;
  mediaUrl?: string;
}

const INSPECT_CACHE = new Map<string, { expiresAt: number; data: UrlInspectResult }>();
const INSPECT_CACHE_TTL_MS = 10 * 60 * 1000;
const INSPECT_CACHE_MAX_ITEMS = 200;
const MAX_REDIRECT_HOPS = 6;
const MAX_HLS_PLAYLIST_BYTES = 512 * 1024;
const MAX_HTML_PEEK_BYTES = 48 * 1024;
const UPSTREAM_HEADER_TIMEOUT_MS = 14_000;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function getCachedInspect(key: string): UrlInspectResult | null {
  const entry = INSPECT_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    INSPECT_CACHE.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedInspect(key: string, data: UrlInspectResult): void {
  if (INSPECT_CACHE.size >= INSPECT_CACHE_MAX_ITEMS) {
    const oldestKey = INSPECT_CACHE.keys().next().value;
    if (oldestKey) INSPECT_CACHE.delete(oldestKey);
  }
  INSPECT_CACHE.set(key, { expiresAt: Date.now() + INSPECT_CACHE_TTL_MS, data });
}

async function fetchWithValidatedRedirects(
  initialUrl: URL,
  assertSafePublicHttpUrl: SafeUrlValidator,
  options: {
    method: 'GET' | 'HEAD';
    headers: Record<string, string>;
    signal: AbortSignal;
    headerTimeoutMs?: number;
  }
): Promise<{ response: globalThis.Response; finalUrl: URL } | null> {
  let currentUrl = initialUrl;
  const timeoutMs = options.headerTimeoutMs ?? UPSTREAM_HEADER_TIMEOUT_MS;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const hopCtrl = new AbortController();
    const onParentAbort = () => hopCtrl.abort();
    if (options.signal.aborted) return null;
    options.signal.addEventListener('abort', onParentAbort, { once: true });
    const headerTimer = setTimeout(() => hopCtrl.abort(), timeoutMs);

    let resp: globalThis.Response;
    try {
      resp = await fetch(currentUrl.toString(), {
        method: options.method,
        redirect: 'manual',
        headers: options.headers,
        signal: hopCtrl.signal
      });
    } catch {
      clearTimeout(headerTimer);
      options.signal.removeEventListener('abort', onParentAbort);
      return null;
    }
    clearTimeout(headerTimer);

    if (resp.status >= 300 && resp.status < 400) {
      options.signal.removeEventListener('abort', onParentAbort);
      const location = resp.headers.get('location');
      try {
        await resp.body?.cancel();
      } catch {}
      if (!location) return null;
      let resolvedNext: string;
      try {
        resolvedNext = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      const safeNext = await assertSafePublicHttpUrl(resolvedNext);
      if (!safeNext) return null;
      currentUrl = safeNext;
      continue;
    }
    return { response: resp, finalUrl: currentUrl };
  }
  return null;
}

async function fetchWithHotlinkRetry(
  initialUrl: URL,
  assertSafePublicHttpUrl: SafeUrlValidator,
  options: {
    method: 'GET' | 'HEAD';
    headers: Record<string, string>;
    signal: AbortSignal;
    headerTimeoutMs?: number;
  }
): Promise<{ response: globalThis.Response; finalUrl: URL } | null> {
  const primary = await fetchWithValidatedRedirects(initialUrl, assertSafePublicHttpUrl, options);
  if (!primary) return null;

  // Many external video CDNs block direct hotlinks with 403/401 unless same-origin Referer is sent
  if (
    (primary.response.status === 403 || primary.response.status === 401) &&
    !options.headers.Referer &&
    !options.signal.aborted
  ) {
    try {
      await primary.response.body?.cancel();
    } catch {}
    const retryTarget = primary.finalUrl || initialUrl;
    const retryHeaders: Record<string, string> = {
      ...options.headers,
      Referer: `${retryTarget.origin}/`,
      Origin: retryTarget.origin
    };
    const retried = await fetchWithValidatedRedirects(initialUrl, assertSafePublicHttpUrl, {
      ...options,
      headers: retryHeaders
    });
    if (retried) return retried;
  }

  return primary;
}

function sniffMediaKindFromBytes(bytes: Uint8Array): {
  kind: UrlInspectResult['detectedKind'] | null;
  contentType?: string;
} {
  if (!bytes || bytes.byteLength < 8) return { kind: null };
  // #EXTM3U HLS playlist
  const headAscii = Buffer.from(bytes.subarray(0, Math.min(64, bytes.byteLength)))
    .toString('utf8')
    .trimStart();
  if (headAscii.startsWith('#EXTM3U')) {
    return { kind: 'hls', contentType: 'application/vnd.apple.mpegurl' };
  }
  // PDF (%PDF-)
  if (headAscii.startsWith('%PDF-')) {
    return { kind: 'pdf', contentType: 'application/pdf' };
  }
  // MP4 / MOV ISO BMFF ('ftyp' at bytes 4..7)
  if (
    bytes.byteLength >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return { kind: 'video', contentType: 'video/mp4' };
  }
  // WebM / Matroska EBML header (1A 45 DF A3)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: 'video', contentType: 'video/webm' };
  }
  // MPEG-TS sync bytes (0x47 every 188 bytes)
  const maxTsOff = Math.min(564, bytes.byteLength - 377);
  for (let off = 0; off <= maxTsOff; off++) {
    if (bytes[off] === 0x47 && bytes[off + 188] === 0x47 && bytes[off + 376] === 0x47) {
      return { kind: 'video', contentType: 'video/mp2t' };
    }
  }
  return { kind: null };
}

function normalizeProxyContentType(
  rawCt: string,
  finalUrl: URL,
  mediaHint?: string
): string {
  const clean = (rawCt || '').trim();
  const lower = clean.split(';')[0].trim().toLowerCase();
  if (lower && lower !== 'application/octet-stream' && lower !== 'binary/octet-stream') {
    return clean;
  }
  const pathAndQuery = (finalUrl.pathname + finalUrl.search).toLowerCase();
  if (/\.mp4(?:$|[?#&%])|\.m4v(?:$|[?#&%])/i.test(pathAndQuery)) return 'video/mp4';
  if (/\.webm(?:$|[?#&%])/i.test(pathAndQuery)) return 'video/webm';
  if (/\.mov(?:$|[?#&%])/i.test(pathAndQuery)) return 'video/quicktime';
  if (/\.mkv(?:$|[?#&%])/i.test(pathAndQuery)) return 'video/x-matroska';
  if (/\.ts(?:$|[?#&%])/i.test(pathAndQuery)) return 'video/mp2t';
  if (/\.mp3(?:$|[?#&%])/i.test(pathAndQuery)) return 'audio/mpeg';
  if (/\.m4a(?:$|[?#&%])/i.test(pathAndQuery)) return 'audio/mp4';
  if (/\.pdf(?:$|[?#&%])/i.test(pathAndQuery)) return 'application/pdf';
  if (mediaHint === 'video') return 'video/mp4';
  return clean || 'application/octet-stream';
}

function parseFrameEmbedAllowed(headers: Headers): boolean {
  const xfo = (headers.get('x-frame-options') || '').trim().toLowerCase();
  if (xfo === 'deny' || xfo === 'sameorigin' || xfo.startsWith('allow-from')) {
    return false;
  }
  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  if (csp.includes('frame-ancestors')) {
    const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
    const policy = (faMatch?.[1] || '').trim();
    if (policy === "'none'" || policy === "'self'" || (policy && !policy.includes('*'))) {
      return false;
    }
  }
  return true;
}

function classifyMimeAndUrl(
  contentType: string,
  finalUrlStr: string
): UrlInspectResult['detectedKind'] {
  const ct = (contentType || '').split(';')[0].trim().toLowerCase();
  const lowerUrl = finalUrlStr.toLowerCase();

  if (
    ct === 'application/vnd.apple.mpegurl' ||
    ct === 'application/x-mpegurl' ||
    ct === 'audio/mpegurl' ||
    /\.m3u8(?:$|[?#&%])/i.test(lowerUrl)
  ) {
    return 'hls';
  }
  if (
    ct.startsWith('video/') ||
    /\.(mp4|webm|m4v|mov|ogv|mkv|ts|avi|3gp|flv)(?:$|[?#&%])/i.test(lowerUrl)
  ) {
    return 'video';
  }
  if (
    ct.startsWith('audio/') ||
    /\.(mp3|wav|m4a|aac|flac|opus|weba)(?:$|[?#&%])/i.test(lowerUrl)
  ) {
    return 'audio';
  }
  if (
    ct.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|avif|bmp|svg)(?:$|[?#&%])/i.test(lowerUrl)
  ) {
    return 'image';
  }
  if (ct === 'application/pdf' || /\.pdf(?:$|[?#&%])/i.test(lowerUrl)) {
    return 'pdf';
  }
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    return 'html';
  }
  return 'binary';
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaFromHtmlSnippet(
  html: string,
  baseUrl: URL
): { title?: string; thumbnailUrl?: string; mediaUrl?: string } {
  const result: { title?: string; thumbnailUrl?: string; mediaUrl?: string } = {};

  const ogTitle =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,240})["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']{1,240})["'][^>]+property=["']og:title["']/i)?.[1] ||
    html.match(/<title[^>]*>([^<]{1,240})<\/title>/i)?.[1];
  if (ogTitle) {
    result.title = decodeHtmlEntities(ogTitle).slice(0, 180);
  }

  const ogImage =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']{1,600})["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']{1,600})["'][^>]+property=["']og:image["']/i)?.[1];
  if (ogImage) {
    try {
      const resolvedImg = new URL(decodeHtmlEntities(ogImage), baseUrl);
      if (resolvedImg.protocol === 'https:' || resolvedImg.protocol === 'http:') {
        result.thumbnailUrl = resolvedImg.toString();
      }
    } catch {}
  }

  const ogVideo =
    html.match(
      /<meta[^>]+property=["']og:video(?::secure_url|:url)?["'][^>]+content=["']([^"']{1,800})["']/i
    )?.[1] ||
    html.match(
      /<meta[^>]+content=["']([^"']{1,800})["'][^>]+property=["']og:video(?::secure_url|:url)?["']/i
    )?.[1] ||
    html.match(/<(?:video|source)[^>]+src=["']([^"']{1,800}\.(?:mp4|webm|m3u8)(?:[?#][^"']*)?)["']/i)?.[1];
  if (ogVideo) {
    try {
      const resolvedVid = new URL(decodeHtmlEntities(ogVideo), baseUrl);
      if (
        (resolvedVid.protocol === 'https:' || resolvedVid.protocol === 'http:') &&
        /\.(mp4|webm|m3u8)(?:$|[?#])/i.test(resolvedVid.pathname + resolvedVid.search)
      ) {
        result.mediaUrl = resolvedVid.toString();
      }
    } catch {}
  }

  return result;
}

async function readBoundedBytes(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number
): Promise<Uint8Array> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= maxBytes) break;
    }
  } catch {
    // ignore partial abort
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
  return Buffer.concat(chunks);
}

async function readBoundedText(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number
): Promise<string> {
  const buf = await readBoundedBytes(body, maxBytes);
  return Buffer.from(buf).toString('utf8');
}

function rewriteHlsPlaylistUrls(playlistText: string, playlistUrl: URL): string {
  const wrapUrl = (rawRef: string): string => {
    const trimmed = rawRef.trim();
    if (!trimmed) return rawRef;
    try {
      const resolved = new URL(trimmed, playlistUrl);
      if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
        return rawRef;
      }
      return `/api/hls/proxy?url=${encodeURIComponent(resolved.toString())}`;
    } catch {
      return rawRef;
    }
  };

  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." attributes inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, etc.
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_m, uriValue: string) => {
            return `URI="${wrapUrl(uriValue)}"`;
          });
        }
        return line;
      }
      return wrapUrl(trimmed);
    })
    .join('\n');
}

export function registerUniversalUrlRoutes(
  app: Express,
  assertSafePublicHttpUrl: SafeUrlValidator
): void {
  // 1) UNIVERSAL URL INSPECTOR (/api/url/inspect)
  // Safely expands redirects, detects true MIME type (video/hls/audio/image/pdf/html), and checks embeddability.
  app.get('/api/url/inspect', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || rawUrl.length > 4096) {
      res.status(400).json({ ok: false, error: 'INVALID_URL' });
      return;
    }

    const cached = getCachedInspect(rawUrl);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(cached);
      return;
    }

    const safeInitial = await assertSafePublicHttpUrl(rawUrl);
    if (!safeInitial) {
      res.status(400).json({ ok: false, error: 'UNSAFE_OR_INVALID_URL' });
      return;
    }

    const abortCtrl = new AbortController();
    const timeout = setTimeout(() => abortCtrl.abort(), 7500);
    req.on('close', () => abortCtrl.abort());

    try {
      // Try fast HEAD first; fall back to small ranged GET if server blocks HEAD (405/403/501) or returns HTML/octet-stream
      let fetched = await fetchWithHotlinkRetry(safeInitial, assertSafePublicHttpUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': BROWSER_UA, Accept: '*/*' },
        signal: abortCtrl.signal,
        headerTimeoutMs: 6500
      });

      let needsBodyPeek = false;
      if (!fetched || fetched.response.status === 405 || fetched.response.status === 403 || fetched.response.status === 501) {
        needsBodyPeek = true;
      } else {
        const headCt = (fetched.response.headers.get('content-type') || '').toLowerCase();
        if (!headCt || headCt.includes('text/html') || headCt.includes('application/octet-stream') || headCt.includes('binary/octet-stream')) {
          needsBodyPeek = true;
        }
      }

      let meta: { title?: string; thumbnailUrl?: string; mediaUrl?: string } = {};
      let sniffedKind: UrlInspectResult['detectedKind'] | null = null;
      let sniffedCt: string | undefined;

      if (needsBodyPeek) {
        const getFetched = await fetchWithHotlinkRetry(
          fetched?.finalUrl || safeInitial,
          assertSafePublicHttpUrl,
          {
            method: 'GET',
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html,application/xhtml+xml,application/pdf,video/*,audio/*,image/*,*/*;q=0.8',
              Range: `bytes=0-${MAX_HTML_PEEK_BYTES - 1}`
            },
            signal: abortCtrl.signal,
            headerTimeoutMs: 7000
          }
        );
        if (getFetched) {
          fetched = getFetched;
          const ct = (getFetched.response.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('text/html') || ct.includes('application/xhtml') || ct.includes('text/plain')) {
            const snippet = await readBoundedText(getFetched.response.body, MAX_HTML_PEEK_BYTES);
            if (snippet.trimStart().startsWith('#EXTM3U')) {
              const hlsResult: UrlInspectResult = {
                ok: true,
                originalUrl: rawUrl,
                finalUrl: getFetched.finalUrl.toString(),
                contentType: 'application/vnd.apple.mpegurl',
                contentLength: null,
                detectedKind: 'hls',
                canEmbed: true
              };
              setCachedInspect(rawUrl, hlsResult);
              res.json(hlsResult);
              return;
            }
            meta = extractMetaFromHtmlSnippet(snippet, getFetched.finalUrl);
          } else if (!ct || ct.includes('application/octet-stream') || ct.includes('binary/octet-stream')) {
            const peekBytes = await readBoundedBytes(getFetched.response.body, 4096);
            const sniffed = sniffMediaKindFromBytes(peekBytes);
            sniffedKind = sniffed.kind;
            sniffedCt = sniffed.contentType;
          } else {
            try {
              await getFetched.response.body?.cancel();
            } catch {}
          }
        }
      }

      if (!fetched) {
        res.status(502).json({ ok: false, error: 'UPSTREAM_UNREACHABLE' });
        return;
      }

      const contentType = sniffedCt || (fetched.response.headers.get('content-type') || '').trim();
      const clHeader = fetched.response.headers.get('content-length');
      const contentLength = clHeader && /^\d+$/.test(clHeader) ? Number(clHeader) : null;
      const finalUrlStr = fetched.finalUrl.toString();
      let detectedKind = sniffedKind || classifyMimeAndUrl(contentType, finalUrlStr);
      if (detectedKind === 'html' && meta.mediaUrl) {
        detectedKind = /\.m3u8(?:$|[?#&%])/i.test(meta.mediaUrl) ? 'hls' : 'video';
      }
      const canEmbed =
        detectedKind !== 'html' ? true : parseFrameEmbedAllowed(fetched.response.headers);

      const result: UrlInspectResult = {
        ok: true,
        originalUrl: rawUrl,
        finalUrl: finalUrlStr,
        contentType,
        contentLength,
        detectedKind,
        canEmbed,
        ...(meta.title ? { title: meta.title } : {}),
        ...(meta.thumbnailUrl ? { thumbnailUrl: meta.thumbnailUrl } : {}),
        ...(meta.mediaUrl ? { mediaUrl: meta.mediaUrl } : {})
      };

      setCachedInspect(rawUrl, result);
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(result);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ ok: false, error: 'INSPECT_FAILED' });
      }
    } finally {
      clearTimeout(timeout);
    }
  });

  // 2) UNIVERSAL RANGE-SUPPORTING MEDIA PROXY (/api/media/proxy)
  // Safely streams direct video, audio, image, or PDF URLs that block browser CORS or hotlinking.
  const handleMediaProxy = async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || rawUrl.length > 4096) {
      res.status(400).json({ ok: false, error: 'INVALID_MEDIA_URL' });
      return;
    }

    const safeUrl = await assertSafePublicHttpUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ ok: false, error: 'UNSAFE_MEDIA_URL' });
      return;
    }

    const abortCtrl = new AbortController();
    req.on('close', () => abortCtrl.abort());
    req.socket?.setNoDelay?.(true);

    const mediaHint = String(req.query.hint || '').trim().toLowerCase();
    const forwardHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: '*/*'
    };
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i.test(req.headers.range)) {
      forwardHeaders.Range = req.headers.range;
    }

    try {
      const fetched = await fetchWithHotlinkRetry(safeUrl, assertSafePublicHttpUrl, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: forwardHeaders,
        signal: abortCtrl.signal
      });

      if (!fetched) {
        if (!res.headersSent) res.status(502).json({ ok: false, error: 'UPSTREAM_MEDIA_FAILED' });
        return;
      }

      const upstream = fetched.response;
      const upstreamCt = (upstream.headers.get('content-type') || 'application/octet-stream').toLowerCase();

      // Security: Never serve executable HTML/JS documents through the same-origin media proxy
      if (
        upstreamCt.includes('text/html') ||
        upstreamCt.includes('application/xhtml') ||
        upstreamCt.includes('javascript')
      ) {
        try {
          await upstream.body?.cancel();
        } catch {}
        if (!res.headersSent) {
          res.status(415).json({ ok: false, error: 'NON_MEDIA_CONTENT' });
        }
        return;
      }

      const finalContentType = normalizeProxyContentType(
        upstream.headers.get('content-type') || 'application/octet-stream',
        fetched.finalUrl,
        mediaHint
      );

      res.status(upstream.status);
      res.setHeader('Content-Type', finalContentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=300');

      if (upstreamCt.includes('svg')) {
        res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
      }

      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }

      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      res.on('close', () => {
        try {
          nodeStream.destroy();
        } catch {}
      });
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ ok: false, error: 'MEDIA_PROXY_ERROR' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };

  app.get('/api/media/proxy', handleMediaProxy);
  app.head('/api/media/proxy', handleMediaProxy);

  // 3) UNIVERSAL HLS (.m3u8 + SEGMENTS) CORS PROXY (/api/hls/proxy)
  // Rewrites variant playlists, keys, init maps, and segments through this safe proxy.
  app.get('/api/hls/proxy', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || rawUrl.length > 4096) {
      res.status(400).json({ ok: false, error: 'INVALID_HLS_URL' });
      return;
    }

    const safeUrl = await assertSafePublicHttpUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ ok: false, error: 'UNSAFE_HLS_URL' });
      return;
    }

    const abortCtrl = new AbortController();
    req.on('close', () => abortCtrl.abort());
    req.socket?.setNoDelay?.(true);

    const hlsHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: '*/*'
    };
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i.test(req.headers.range)) {
      hlsHeaders.Range = req.headers.range;
    }

    try {
      const fetched = await fetchWithHotlinkRetry(safeUrl, assertSafePublicHttpUrl, {
        method: 'GET',
        headers: hlsHeaders,
        signal: abortCtrl.signal
      });

      if (!fetched) {
        if (!res.headersSent) res.status(502).json({ ok: false, error: 'HLS_UPSTREAM_FAILED' });
        return;
      }

      const upstream = fetched.response;
      const finalUrl = fetched.finalUrl;
      const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();

      if (upstreamCt.includes('text/html') || upstreamCt.includes('application/xhtml')) {
        try {
          await upstream.body?.cancel();
        } catch {}
        if (!res.headersSent) res.status(415).json({ ok: false, error: 'HLS_NOT_PLAYLIST' });
        return;
      }

      const looksLikePlaylist =
        upstreamCt.includes('mpegurl') ||
        /\.m3u8(?:$|[?#&%])/i.test(finalUrl.pathname + finalUrl.search);

      if (looksLikePlaylist) {
        const text = await readBoundedText(upstream.body, MAX_HLS_PLAYLIST_BYTES);
        if (!text.trimStart().startsWith('#EXTM3U')) {
          res.status(415).json({ ok: false, error: 'INVALID_M3U8_HEADER' });
          return;
        }
        const rewritten = rewriteHlsPlaylistUrls(text, finalUrl);
        res.status(upstream.status);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.send(rewritten);
        return;
      }

      // Binary media segment (.ts, .m4s, .mp4, .aac, AES key)
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp2t');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=120');
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);

      if (!upstream.body) {
        res.end();
        return;
      }

      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      res.on('close', () => {
        try {
          nodeStream.destroy();
        } catch {}
      });
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ ok: false, error: 'HLS_PROXY_ERROR' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });
}
