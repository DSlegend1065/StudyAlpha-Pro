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
  }
): Promise<{ response: globalThis.Response; finalUrl: URL } | null> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const resp = await fetch(currentUrl.toString(), {
      method: options.method,
      redirect: 'manual',
      headers: options.headers,
      signal: options.signal
    });
    if (resp.status >= 300 && resp.status < 400) {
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
    )?.[1];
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

async function readBoundedText(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number
): Promise<string> {
  if (!body) return '';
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
  return Buffer.concat(chunks).toString('utf8');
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
      // Try fast HEAD first; fall back to small ranged GET if server blocks HEAD (405/403/501) or returns HTML
      let fetched = await fetchWithValidatedRedirects(safeInitial, assertSafePublicHttpUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': BROWSER_UA, Accept: '*/*' },
        signal: abortCtrl.signal
      });

      let needsBodyPeek = false;
      if (!fetched || fetched.response.status === 405 || fetched.response.status === 403 || fetched.response.status === 501) {
        needsBodyPeek = true;
      } else {
        const headCt = (fetched.response.headers.get('content-type') || '').toLowerCase();
        if (!headCt || headCt.includes('text/html') || headCt.includes('application/octet-stream')) {
          needsBodyPeek = true;
        }
      }

      let meta: { title?: string; thumbnailUrl?: string; mediaUrl?: string } = {};
      if (needsBodyPeek) {
        const getFetched = await fetchWithValidatedRedirects(
          fetched?.finalUrl || safeInitial,
          assertSafePublicHttpUrl,
          {
            method: 'GET',
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html,application/xhtml+xml,application/pdf,video/*,audio/*,image/*,*/*;q=0.8',
              Range: `bytes=0-${MAX_HTML_PEEK_BYTES - 1}`
            },
            signal: abortCtrl.signal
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

      const contentType = (fetched.response.headers.get('content-type') || '').trim();
      const clHeader = fetched.response.headers.get('content-length');
      const contentLength = clHeader && /^\d+$/.test(clHeader) ? Number(clHeader) : null;
      const finalUrlStr = fetched.finalUrl.toString();
      const detectedKind = classifyMimeAndUrl(contentType, finalUrlStr);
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

    const forwardHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: '*/*'
    };
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i.test(req.headers.range)) {
      forwardHeaders.Range = req.headers.range;
    }

    try {
      const fetched = await fetchWithValidatedRedirects(safeUrl, assertSafePublicHttpUrl, {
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

      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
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

    try {
      const fetched = await fetchWithValidatedRedirects(safeUrl, assertSafePublicHttpUrl, {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: '*/*'
        },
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
      res.setHeader('Cache-Control', 'public, max-age=120');
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);

      if (!upstream.body) {
        res.end();
        return;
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
