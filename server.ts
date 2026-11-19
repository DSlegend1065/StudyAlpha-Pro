import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const FIREBASE_AUTH_TARGET = 'https://jovial-archive-442604-g0.firebaseapp.com';

interface OptimizationProfile {
  animationTier: 'full' | 'balanced' | 'calm';
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  viewportRootMargin: '60px 0px' | '140px 0px' | '240px 0px';
  prefetchBatchSize: number;
  videoPreloadStrategy: 'none' | 'metadata' | 'auto';
  notesSyncDebounceMs: number;
  healingDirectives: Array<{
    target: 'media' | 'notes' | 'images' | 'cache' | 'ui';
    action: string;
    reason: string;
  }>;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const RUNTIME_CACHE = new Map<string, CacheEntry<OptimizationProfile>>();
const DIAGNOSIS_CACHE = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function computeDeterministicRuntimeProfile(
  device: Record<string, unknown>,
  context: Record<string, unknown>,
  errors: unknown[]
): OptimizationProfile {
  const mem = typeof device.deviceMemoryGb === 'number' ? device.deviceMemoryGb : null;
  const cores = typeof device.hardwareConcurrency === 'number' ? device.hardwareConcurrency : 4;
  const effectiveType = String(device.effectiveType || '4g').toLowerCase();
  const saveData = Boolean(device.saveData);
  const isTouch = Boolean(device.isTouchDevice);
  const prefersReducedMotion = Boolean(device.prefersReducedMotion);
  const slowNet = effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g';

  const isCalm =
    prefersReducedMotion ||
    saveData ||
    slowNet ||
    (mem !== null && mem <= 3) ||
    (isTouch && cores <= 4);

  const isFull =
    !isCalm &&
    !isTouch &&
    cores >= 6 &&
    (mem === null || mem >= 6) &&
    effectiveType === '4g';

  const animationTier: 'full' | 'balanced' | 'calm' = isCalm
    ? 'calm'
    : isFull
    ? 'full'
    : 'balanced';

  const healingDirectives: OptimizationProfile['healingDirectives'] = [];
  const errJoined = errors.map((e) => String(e || '').toLowerCase()).join(' ');
  if (errJoined.includes('quota') || errJoined.includes('storage')) {
    healingDirectives.push({
      target: 'cache',
      action: 'compact_notes_storage',
      reason: 'Prune stale browser storage keys after storage pressure'
    });
  }
  if (errJoined.includes('scroll') || errJoined.includes('modal')) {
    healingDirectives.push({
      target: 'ui',
      action: 'reset_scroll_lock',
      reason: 'Ensure body scroll lock is cleared cleanly'
    });
  }

  return {
    animationTier,
    enableBackdropBlur: !isCalm,
    enableAmbientOrbs: animationTier === 'full',
    viewportRootMargin: isCalm ? '60px 0px' : isFull ? '240px 0px' : '140px 0px',
    prefetchBatchSize: isCalm ? 2 : isFull ? 5 : 3,
    videoPreloadStrategy: saveData || slowNet || isCalm ? 'none' : context.activeMaterialType === 'video' ? 'auto' : 'metadata',
    notesSyncDebounceMs: isCalm ? 320 : isFull ? 140 : 200,
    healingDirectives
  };
}

function computeDeterministicGlitchDiagnosis(category: string, message: string) {
  const lower = message.toLowerCase();
  if (lower.includes('quota') || lower.includes('storage')) {
    return {
      recoveryAction: 'compact_notes_storage',
      shouldDowngradeEffects: false,
      retryDelayMs: 500,
      rootCause: 'Local browser storage nearing capacity'
    };
  }
  if (category === 'media' || lower.includes('video') || lower.includes('media') || lower.includes('iframe')) {
    return {
      recoveryAction: 'switch_direct_viewer',
      shouldDowngradeEffects: false,
      retryDelayMs: 800,
      rootCause: 'Embedded media source unavailable or interrupted'
    };
  }
  if (category === 'images' || lower.includes('image')) {
    return {
      recoveryAction: 'reload_image_fallback',
      shouldDowngradeEffects: false,
      retryDelayMs: 400,
      rootCause: 'Image variant decode failed; use standard fallback'
    };
  }
  if (lower.includes('memory') || lower.includes('gpu') || lower.includes('webgl') || lower.includes('context lost')) {
    return {
      recoveryAction: 'downgrade_animations',
      shouldDowngradeEffects: true,
      retryDelayMs: 1000,
      rootCause: 'Device graphics pressure detected'
    };
  }
  return {
    recoveryAction: 'noop',
    shouldDowngradeEffects: false,
    retryDelayMs: 1200,
    rootCause: 'Transient client event'
  };
}

const app = express();
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, status: 'healthy', timestamp: Date.now() });
});

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const INITIAL_RANGE_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB fast-start probe chunk
const MAX_RANGE_CHUNK_BYTES = 10 * 1024 * 1024; // 10 MB steady-state chunk (smooth buffer, safely under Cloud Run 32 MB cap)
const STREAM_AHEAD_PREFETCH_BYTES = 10 * 1024 * 1024; // 10 MB stream-ahead lookahead buffer
const STREAM_AHEAD_MAX_TOTAL_BYTES = 40 * 1024 * 1024; // Hard cap: 40 MB RAM across all prefetched chunks
const STREAM_AHEAD_CHUNK_TTL_MS = 90 * 1000;
const STREAM_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedDriveStream {
  resolvedUrl: string;
  cookies: string;
  authHeader?: string;
  contentType: string;
  totalSize: number | null;
  supportsRange: boolean;
  qualityLabel?: string;
  expiresAt: number;
}

interface DriveQualityEntry {
  quality: '1080p' | '720p' | '480p' | '360p';
  itag: number;
  url: string;
  cookies: string;
}

interface CachedStreamChunk {
  key: string;
  streamKey: string;
  start: number;
  end: number;
  totalSize: number | null;
  contentType: string;
  data: Buffer;
  expiresAt: number;
  lastAccessedAt: number;
}

const GDRIVE_STREAM_CACHE = new Map<string, CachedDriveStream>();
const GDRIVE_INFLIGHT_RESOLVES = new Map<string, Promise<CachedDriveStream | null>>();
const GDRIVE_QUALITY_MAP_CACHE = new Map<
  string,
  { entries: DriveQualityEntry[]; expiresAt: number }
>();
const GDRIVE_OAUTH_SESSIONS = new Map<string, { accessToken: string; expiresAt: number }>();
const STREAM_AHEAD_CHUNK_CACHE = new Map<string, CachedStreamChunk>();
const STREAM_AHEAD_INFLIGHT = new Map<string, Promise<CachedStreamChunk | null>>();
let streamAheadTotalBytes = 0;

function getOAuthTokenForSession(sid: string | undefined): string | undefined {
  if (!sid) return undefined;
  const entry = GDRIVE_OAUTH_SESSIONS.get(sid);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    GDRIVE_OAUTH_SESSIONS.delete(sid);
    return undefined;
  }
  return entry.accessToken;
}

function evictStreamAheadCacheIfNeeded(incomingBytes = 0): void {
  const now = Date.now();
  for (const [k, entry] of STREAM_AHEAD_CHUNK_CACHE.entries()) {
    if (entry.expiresAt <= now) {
      streamAheadTotalBytes -= entry.data.length;
      STREAM_AHEAD_CHUNK_CACHE.delete(k);
    }
  }
  while (
    streamAheadTotalBytes + incomingBytes > STREAM_AHEAD_MAX_TOTAL_BYTES &&
    STREAM_AHEAD_CHUNK_CACHE.size > 0
  ) {
    let oldestKey: string | null = null;
    let oldestAccess = Infinity;
    for (const [k, entry] of STREAM_AHEAD_CHUNK_CACHE.entries()) {
      if (entry.lastAccessedAt < oldestAccess) {
        oldestAccess = entry.lastAccessedAt;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    const evicted = STREAM_AHEAD_CHUNK_CACHE.get(oldestKey);
    if (evicted) {
      streamAheadTotalBytes -= evicted.data.length;
      STREAM_AHEAD_CHUNK_CACHE.delete(oldestKey);
    }
  }
  if (streamAheadTotalBytes < 0) streamAheadTotalBytes = 0;
}

function findCoveringStreamAheadChunk(
  streamKey: string,
  requestedStart: number
): CachedStreamChunk | null {
  const now = Date.now();
  for (const [k, entry] of STREAM_AHEAD_CHUNK_CACHE.entries()) {
    if (entry.expiresAt <= now) {
      streamAheadTotalBytes -= entry.data.length;
      STREAM_AHEAD_CHUNK_CACHE.delete(k);
      continue;
    }
    if (
      entry.streamKey === streamKey &&
      requestedStart >= entry.start &&
      requestedStart <= entry.end
    ) {
      entry.lastAccessedAt = now;
      return entry;
    }
  }
  return null;
}

function findInflightStreamAheadPromise(
  streamKey: string,
  requestedStart: number
): Promise<CachedStreamChunk | null> | null {
  for (const [k, promise] of STREAM_AHEAD_INFLIGHT.entries()) {
    if (!k.startsWith(`${streamKey}|`)) continue;
    const parts = k.split('|');
    const s = Number(parts[1]);
    const e = Number(parts[2]);
    if (Number.isFinite(s) && Number.isFinite(e) && requestedStart >= s && requestedStart <= e) {
      return promise;
    }
  }
  return null;
}

function parseByteRange(
  rangeHeader: string | undefined
): { start: number; end: number | null } | null {
  if (!rangeHeader) return null;
  const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  if (!Number.isFinite(start) || start < 0) return null;
  const end = match[2] ? Number(match[2]) : null;
  if (end !== null && (!Number.isFinite(end) || end < start)) return null;
  return { start, end };
}

function parseContentRangeBounds(
  contentRange: string | null
): { start: number; end: number; total: number | null } | null {
  if (!contentRange) return null;
  const m = contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  const total = m[3] === '*' ? null : Number(m[3]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return {
    start,
    end,
    total: total !== null && Number.isFinite(total) ? total : null
  };
}

function extractDriveConfirmUrl(
  html: string,
  fileId: string,
  resourceKey?: string,
  cookies = ''
): string | null {
  const formMatch = html.match(/<form[^>]*id=["']download-form["'][^>]*>([\s\S]*?)<\/form>/i) ||
    html.match(/<form[^>]*action=["'][^"']*(?:usercontent\.google\.com|drive\.google\.com)[^"']*["'][^>]*>([\s\S]*?)<\/form>/i);
  const searchArea = formMatch ? formMatch[0] : html;

  const actionMatch = searchArea.match(
    /action=["']([^"']*(?:usercontent\.google\.com|drive\.google\.com)[^"']*)["']/i
  );

  // Extract ALL hidden input name/value pairs dynamically (quoted or unquoted attributes)
  const hiddenParams = new Map<string, string>();
  const inputTags = searchArea.match(/<input\b[^>]*>/gi) || [];
  for (const tag of inputTags) {
    const nameMatch = tag.match(/\bname=(?:["']([^"']+)["']|([^\s>]+))/i);
    const valueMatch = tag.match(/\bvalue=(?:["']([^"']*)["']|([^\s>]+))/i);
    const nameVal = nameMatch?.[1] ?? nameMatch?.[2];
    const valStr = valueMatch?.[1] ?? valueMatch?.[2];
    if (nameVal && valStr !== undefined) {
      hiddenParams.set(nameVal, valStr.replace(/&amp;/g, '&'));
    }
  }

  if (hiddenParams.size > 0 && (hiddenParams.has('uuid') || hiddenParams.has('confirm') || actionMatch?.[1])) {
    const base =
      actionMatch?.[1]?.replace(/&amp;/g, '&') || 'https://drive.usercontent.google.com/download';
    const url = new URL(base);
    for (const [k, v] of hiddenParams.entries()) {
      url.searchParams.set(k, v);
    }
    if (!url.searchParams.has('id')) url.searchParams.set('id', fileId);
    if (!url.searchParams.has('export')) url.searchParams.set('export', 'download');
    if (!url.searchParams.has('confirm')) url.searchParams.set('confirm', 't');
    if (resourceKey && !url.searchParams.has('resourcekey')) {
      url.searchParams.set('resourcekey', resourceKey);
    }
    return url.toString();
  }

  // Fallback: JSON downloadUrl embedded in Drive HTML
  const jsonDownloadMatch = html.match(/"downloadUrl"\s*:\s*"([^"]+)"/i);
  if (jsonDownloadMatch?.[1]) {
    const decoded = jsonDownloadMatch[1]
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=')
      .replace(/\\\//g, '/');
    if (decoded.startsWith('http')) return decoded;
  }

  // Fallback: check download_warning cookie issued by drive.google.com/uc
  const warningCookie = cookies.match(/download_warning[^=]*=([^;\s]+)/i);
  if (warningCookie?.[1]) {
    const url = new URL('https://drive.usercontent.google.com/download');
    url.searchParams.set('id', fileId);
    url.searchParams.set('export', 'download');
    url.searchParams.set('confirm', warningCookie[1]);
    if (resourceKey) url.searchParams.set('resourcekey', resourceKey);
    return url.toString();
  }

  const hrefConfirm = html.match(/href=["']([^"']*confirm=[^"']+)["']/i);
  if (hrefConfirm?.[1]) {
    const rawHref = hrefConfirm[1].replace(/&amp;/g, '&');
    return rawHref.startsWith('http') ? rawHref : `https://drive.google.com${rawHref}`;
  }

  return null;
}

function collectCookies(headers: Headers, existing = ''): string {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList =
    typeof getSetCookie === 'function'
      ? getSetCookie.call(headers)
      : headers.get('set-cookie')
      ? [headers.get('set-cookie') as string]
      : [];

  const jar = new Map<string, string>();
  for (const part of existing.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      jar.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
  for (const entry of rawList) {
    const pair = entry.split(';')[0]?.trim();
    if (!pair) continue;
    const idx = pair.indexOf('=');
    if (idx > 0) {
      jar.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
    }
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function parseTotalSizeFromContentRange(contentRange: string | null): number | null {
  if (!contentRange) return null;
  const match = contentRange.match(/\/(\d+)$/);
  if (!match?.[1]) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isBrowserPlayableVideoMime(
  contentType: string,
  contentDisposition?: string | null
): boolean {
  const ct = contentType.toLowerCase();
  if (
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain') ||
    ct.includes('application/pdf') ||
    ct.startsWith('image/')
  ) {
    return false;
  }
  if (
    ct.includes('video/mp4') ||
    ct.includes('video/webm') ||
    ct.includes('video/ogg') ||
    ct.includes('video/quicktime') ||
    ct.includes('application/octet-stream') ||
    ct.includes('binary/octet-stream') ||
    ct.includes('application/force-download') ||
    ct.includes('application/download') ||
    ct.includes('application/x-download') ||
    ct.startsWith('video/')
  ) {
    return true;
  }
  // Accept attachment downloads whose filename is a video container
  if (
    contentDisposition &&
    /filename\*?=.*\.(mp4|webm|m4v|mov|ogg|mkv)/i.test(contentDisposition)
  ) {
    return true;
  }
  return false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  parentSignal: AbortSignal,
  timeoutMs = 15000
): Promise<Response> {
  const timeoutCtrl = new AbortController();
  const onParentAbort = () => timeoutCtrl.abort();
  if (parentSignal.aborted) {
    timeoutCtrl.abort();
  } else {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => timeoutCtrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: timeoutCtrl.signal });
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

async function fetchFollowWithCookies(
  initialUrl: string,
  baseHeaders: Record<string, string>,
  initialCookies: string,
  parentSignal: AbortSignal,
  timeoutMs = 12000,
  maxHops = 6
): Promise<{ response: Response; finalUrl: string; cookies: string }> {
  let currentUrl = initialUrl;
  let cookies = initialCookies;

  for (let hop = 0; hop <= maxHops; hop++) {
    const headers: Record<string, string> = { ...baseHeaders };
    if (cookies) headers.Cookie = cookies;

    const resp = await fetchWithTimeout(
      currentUrl,
      { method: 'GET', headers, redirect: 'manual' },
      parentSignal,
      timeoutMs
    );
    cookies = collectCookies(resp.headers, cookies);

    const location = resp.headers.get('location');
    if (
      location &&
      (resp.status === 301 ||
        resp.status === 302 ||
        resp.status === 303 ||
        resp.status === 307 ||
        resp.status === 308)
    ) {
      try {
        await resp.body?.cancel();
      } catch {}
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return { response: resp, finalUrl: currentUrl, cookies };
  }

  throw new Error('Too many redirects from Google Drive');
}

const ITAG_TO_QUALITY: Record<number, '1080p' | '720p' | '480p' | '360p'> = {
  37: '1080p',
  46: '1080p',
  22: '720p',
  45: '720p',
  59: '480p',
  44: '480p',
  18: '360p',
  43: '360p'
};

const MP4_ITAGS = new Set<number>([37, 22, 59, 18]);

function buildUpstreamMediaHeaders(
  targetUrl: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Accept: '*/*',
    ...extra
  };
  if (
    targetUrl.includes('googlevideo.com') ||
    targetUrl.includes('googleusercontent.com') ||
    targetUrl.includes('drive.google.com')
  ) {
    headers.Referer = 'https://drive.google.com/';
    headers.Origin = 'https://drive.google.com';
  }
  return headers;
}

function mergeQualityEntry(
  entries: DriveQualityEntry[],
  candidate: DriveQualityEntry
): void {
  const existingIdx = entries.findIndex((e) => e.quality === candidate.quality);
  if (existingIdx === -1) {
    entries.push(candidate);
    return;
  }
  // Prefer MP4 itag over WebM itag for the same resolution (best cross-browser compatibility)
  const existing = entries[existingIdx];
  if (!MP4_ITAGS.has(existing.itag) && MP4_ITAGS.has(candidate.itag)) {
    entries[existingIdx] = candidate;
  }
}

function parseFmtStreamMapEntries(rawFmtMap: string, cookies: string): DriveQualityEntry[] {
  const entries: DriveQualityEntry[] = [];
  const cleaned = rawFmtMap
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/');

  for (const item of cleaned.split(',')) {
    const pipeIdx = item.indexOf('|');
    if (pipeIdx <= 0) continue;
    const itag = Number(item.slice(0, pipeIdx));
    const quality = ITAG_TO_QUALITY[itag];
    const streamUrl = item.slice(pipeIdx + 1).trim();
    if (quality && streamUrl.startsWith('http')) {
      mergeQualityEntry(entries, { quality, itag, url: streamUrl, cookies });
    }
  }
  return entries;
}

function extractFmtStreamMapsFromHtml(html: string, cookies: string): DriveQualityEntry[] {
  const entries: DriveQualityEntry[] = [];
  const fmtPatterns = [
    /"fmt_stream_map"\s*[,:]\s*"([^"]+)"/gi,
    /\\"fmt_stream_map\\"\s*[,:]\s*\\"([^"\\]+(?:\\.[^"\\]*)*)\\"/gi
  ];
  for (const regex of fmtPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      if (match[1]) {
        const unescaped = match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        for (const item of parseFmtStreamMapEntries(unescaped, cookies)) {
          mergeQualityEntry(entries, item);
        }
      }
    }
  }

  // Fallback parser 1: url_encoded_fmt_stream_map inside Drive preview/view HTML
  if (entries.length === 0) {
    const urlEncodedPatterns = [
      /"url_encoded_fmt_stream_map"\s*[,:]\s*"([^"]+)"/gi,
      /\\"url_encoded_fmt_stream_map\\"\s*[,:]\s*\\"([^"\\]+(?:\\.[^"\\]*)*)\\"/gi
    ];
    for (const regex of urlEncodedPatterns) {
      let match: RegExpExecArray | null;
      while ((match = regex.exec(html)) !== null) {
        if (!match[1]) continue;
        const cleaned = match[1]
          .replace(/\\u0026/gi, '&')
          .replace(/\\u003d/gi, '=')
          .replace(/\\\//g, '/');
        for (const item of cleaned.split(',')) {
          const itemParams = new URLSearchParams(item);
          const streamUrl = itemParams.get('url') || '';
          const itag = Number(itemParams.get('itag') || '0');
          const quality = ITAG_TO_QUALITY[itag];
          if (quality && streamUrl.startsWith('http')) {
            mergeQualityEntry(entries, { quality, itag, url: streamUrl, cookies });
          }
        }
      }
    }
  }

  // Fallback parser 2: Direct escaped googlevideo.com/videoplayback URLs embedded in HTML
  if (entries.length === 0) {
    const videoPlaybackRegex =
      /https?:\\?\/\\?\/[^"'\s<>\\]*googlevideo\.com\\?\/videoplayback[^"'\s<>]*/gi;
    let match: RegExpExecArray | null;
    while ((match = videoPlaybackRegex.exec(html)) !== null) {
      const cleanedUrl = match[0]
        .replace(/\\u0026/gi, '&')
        .replace(/\\u003d/gi, '=')
        .replace(/\\u002f/gi, '/')
        .replace(/\\\//g, '/')
        .replace(/\\+/g, '');
      try {
        const parsed = new URL(cleanedUrl);
        const itag = Number(parsed.searchParams.get('itag') || '0');
        const quality = ITAG_TO_QUALITY[itag];
        if (quality) {
          mergeQualityEntry(entries, { quality, itag, url: cleanedUrl, cookies });
        }
      } catch {}
    }
  }

  return entries;
}

async function discoverDriveQualityStreams(
  fileId: string,
  resourceKey: string | undefined,
  signal: AbortSignal
): Promise<DriveQualityEntry[]> {
  const qCacheKey = `${fileId}:${resourceKey || ''}`;
  const cached = GDRIVE_QUALITY_MAP_CACHE.get(qCacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.entries;
  }

  const rkQuery = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const rkPreview = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const discovered: DriveQualityEntry[] = [];
  const seenQualities = new Set<string>();

  const addEntries = (items: DriveQualityEntry[]) => {
    for (const item of items) {
      if (!seenQualities.has(item.quality)) {
        seenQualities.add(item.quality);
        discovered.push(item);
      }
    }
  };

  // Probe get_video_info AND /preview page IN PARALLEL so transcode discovery takes ~1-2s instead of 8-10s
  const probeInfoEndpoint = async (endpoint: string): Promise<DriveQualityEntry[]> => {
    const { response: resp, cookies } = await fetchFollowWithCookies(
      endpoint,
      { 'User-Agent': CHROME_UA, Accept: '*/*' },
      '',
      signal,
      5500
    );
    if (!resp.ok) {
      try {
        await resp.body?.cancel();
      } catch {}
      return [];
    }
    const bodyText = await resp.text();
    const params = new URLSearchParams(bodyText);
    if (params.get('status') === 'fail') return [];

    const out: DriveQualityEntry[] = [];
    const fmtMapRaw = params.get('fmt_stream_map') || '';
    if (fmtMapRaw) {
      out.push(...parseFmtStreamMapEntries(fmtMapRaw, cookies));
    }
    if (out.length === 0) {
      const urlEncodedMap = params.get('url_encoded_fmt_stream_map') || '';
      for (const item of urlEncodedMap.split(',')) {
        const itemParams = new URLSearchParams(item);
        const streamUrl = itemParams.get('url') || '';
        const itag = Number(itemParams.get('itag') || '0');
        const quality = ITAG_TO_QUALITY[itag];
        if (quality && streamUrl.startsWith('http')) {
          out.push({ quality, itag, url: streamUrl, cookies });
        }
      }
    }
    return out;
  };

  const probeHtmlPage = async (pageUrl: string): Promise<DriveQualityEntry[]> => {
    const { response: viewResp, cookies } = await fetchFollowWithCookies(
      pageUrl,
      { 'User-Agent': CHROME_UA, Accept: 'text/html,*/*' },
      '',
      signal,
      6000
    );
    if (!viewResp.ok) {
      try {
        await viewResp.body?.cancel();
      } catch {}
      return [];
    }
    const html = await viewResp.text();
    return extractFmtStreamMapsFromHtml(html, cookies);
  };

  const results = await Promise.allSettled([
    probeInfoEndpoint(`https://drive.google.com/get_video_info?docid=${encodeURIComponent(fileId)}${rkQuery}`),
    probeHtmlPage(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview${rkPreview}`),
    probeHtmlPage(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view${rkPreview}`)
  ]);

  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.length > 0) {
      addEntries(r.value);
    }
  }

  GDRIVE_QUALITY_MAP_CACHE.set(qCacheKey, {
    entries: discovered,
    expiresAt: Date.now() + (discovered.length > 0 ? STREAM_CACHE_TTL_MS : 60 * 1000)
  });
  return discovered;
}

async function resolveDriveTranscodedStream(
  fileId: string,
  resourceKey: string | undefined,
  requestedQuality: string | undefined,
  signal: AbortSignal
): Promise<CachedDriveStream | null> {
  const entries = await discoverDriveQualityStreams(fileId, resourceKey, signal);
  if (entries.length === 0) return null;

  const priorityOrder: Array<'1080p' | '720p' | '480p' | '360p'> =
    requestedQuality === '1080p'
      ? ['1080p', '720p', '480p', '360p']
      : requestedQuality === '720p'
      ? ['720p', '480p', '1080p', '360p']
      : requestedQuality === '480p'
      ? ['480p', '360p', '720p', '1080p']
      : requestedQuality === '360p'
      ? ['360p', '480p', '720p', '1080p']
      : ['720p', '360p', '480p', '1080p'];

  for (const q of priorityOrder) {
    const candidate = entries.find((e) => e.quality === q);
    if (!candidate) continue;
    try {
      const {
        response: probe,
        finalUrl,
        cookies: finalCookies
      } = await fetchFollowWithCookies(
        candidate.url,
        buildUpstreamMediaHeaders(candidate.url, { Range: 'bytes=0-1023' }),
        candidate.cookies,
        signal,
        10000
      );
      const probeCt = (probe.headers.get('content-type') || '').toLowerCase();
      try {
        await probe.body?.cancel();
      } catch {}

      if ((probe.status === 206 || probe.ok) && !probeCt.includes('text/html')) {
        const totalSize =
          parseTotalSizeFromContentRange(probe.headers.get('content-range')) ||
          (probe.status === 200 && probe.headers.get('content-length')
            ? Number(probe.headers.get('content-length'))
            : null);

        return {
          resolvedUrl: finalUrl || candidate.url,
          cookies: finalCookies,
          contentType: probeCt.includes('webm') ? 'video/webm' : 'video/mp4',
          totalSize: totalSize && Number.isFinite(totalSize) ? totalSize : null,
          supportsRange: probe.status === 206 || probe.headers.get('accept-ranges') === 'bytes',
          qualityLabel: candidate.quality,
          expiresAt: Date.now() + STREAM_CACHE_TTL_MS
        };
      }
    } catch {}
  }

  return null;
}

async function resolveDriveOAuthStream(
  fileId: string,
  accessToken: string,
  signal: AbortSignal
): Promise<CachedDriveStream | null> {
  const apiUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&acknowledgeAbuse=true&supportsAllDrives=true`;
  const authHeader = `Bearer ${accessToken}`;
  try {
    const resp = await fetchWithTimeout(
      apiUrl,
      {
        method: 'GET',
        headers: {
          'User-Agent': CHROME_UA,
          Accept: '*/*',
          Authorization: authHeader,
          Range: 'bytes=0-1023'
        },
        redirect: 'follow'
      },
      signal,
      10000
    );
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const cd = resp.headers.get('content-disposition');
    try {
      await resp.body?.cancel();
    } catch {}

    if ((resp.status === 206 || resp.ok) && isBrowserPlayableVideoMime(ct, cd)) {
      const totalSize =
        parseTotalSizeFromContentRange(resp.headers.get('content-range')) ||
        (resp.status === 200 && resp.headers.get('content-length')
          ? Number(resp.headers.get('content-length'))
          : null);
      return {
        resolvedUrl: apiUrl,
        cookies: '',
        authHeader,
        contentType: !ct || ct.includes('octet-stream') ? 'video/mp4' : resp.headers.get('content-type') || 'video/mp4',
        totalSize: totalSize && Number.isFinite(totalSize) ? totalSize : null,
        supportsRange: resp.status === 206 || resp.headers.get('accept-ranges') === 'bytes',
        qualityLabel: 'original',
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS
      };
    }
  } catch {}
  return null;
}

async function resolveDriveDirectStream(
  fileId: string,
  resourceKey: string | undefined,
  signal: AbortSignal,
  accessToken?: string
): Promise<CachedDriveStream | null> {
  // Tier 0: Official Google Drive API v3 when user OAuth token is present (no virus-scan or quota wall)
  if (accessToken) {
    const oauthResolved = await resolveDriveOAuthStream(fileId, accessToken, signal);
    if (oauthResolved) return oauthResolved;
  }

  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const primaryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`;
  const rangeProbeHeaders: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Accept: '*/*',
    Range: 'bytes=0-1023'
  };
  const htmlFetchHeaders: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Accept: 'text/html,application/xhtml+xml,*/*'
  };

  // Attempt 1: Fast ranged probe on drive.usercontent.google.com (instant for <100MB public files)
  let {
    response: resp,
    finalUrl,
    cookies
  } = await fetchFollowWithCookies(primaryUrl, rangeProbeHeaders, '', signal, 12000);
  let ct = (resp.headers.get('content-type') || '').toLowerCase();
  let cd = resp.headers.get('content-disposition');

  if ((resp.status === 206 || resp.ok) && isBrowserPlayableVideoMime(ct, cd)) {
    try {
      await resp.body?.cancel();
    } catch {}
    const totalSize =
      parseTotalSizeFromContentRange(resp.headers.get('content-range')) ||
      (resp.status === 200 && resp.headers.get('content-length')
        ? Number(resp.headers.get('content-length'))
        : null);
    return {
      resolvedUrl: finalUrl || primaryUrl,
      cookies,
      contentType:
        !ct || ct.includes('octet-stream') || ct.includes('force-download') || ct.includes('download')
          ? 'video/mp4'
          : resp.headers.get('content-type') || 'video/mp4',
      totalSize: totalSize && Number.isFinite(totalSize) ? totalSize : null,
      supportsRange: resp.status === 206 || resp.headers.get('accept-ranges') === 'bytes',
      qualityLabel: 'original',
      expiresAt: Date.now() + STREAM_CACHE_TTL_MS
    };
  }

  // Attempt 2: Unranged virus-scan confirmation discovery!
  // Accept both 200 and 206 HTML responses in case Google replies to our probe with virus-scan HTML
  let confirmHtml = '';
  if (ct.includes('text/html') && (resp.status === 200 || resp.status === 206)) {
    try {
      confirmHtml = await resp.text();
    } catch {}
  } else {
    try {
      await resp.body?.cancel();
    } catch {}
  }

  let confirmUrl = confirmHtml
    ? extractDriveConfirmUrl(confirmHtml, fileId, resourceKey, cookies)
    : null;

  // If Google returned a 206 truncated HTML or quota/login page without form, also try unranged download page
  if (!confirmUrl && resp.status === 206 && ct.includes('text/html')) {
    const fullHtmlResult = await fetchFollowWithCookies(
      primaryUrl,
      htmlFetchHeaders,
      cookies,
      signal,
      10000
    );
    cookies = fullHtmlResult.cookies;
    const fCt = (fullHtmlResult.response.headers.get('content-type') || '').toLowerCase();
    if (fCt.includes('text/html')) {
      try {
        confirmHtml = await fullHtmlResult.response.text();
        confirmUrl = extractDriveConfirmUrl(confirmHtml, fileId, resourceKey, cookies);
      } catch {}
    } else {
      try {
        await fullHtmlResult.response.body?.cancel();
      } catch {}
    }
  }

  if (!confirmUrl) {
    // Fetch drive.google.com/uc WITHOUT Range so Google issues the full confirmation form & download_warning cookie
    const ucUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}${rkParam}`;
    const ucResult = await fetchFollowWithCookies(ucUrl, htmlFetchHeaders, cookies, signal, 12000);
    resp = ucResult.response;
    finalUrl = ucResult.finalUrl;
    cookies = ucResult.cookies;
    ct = (resp.headers.get('content-type') || '').toLowerCase();
    cd = resp.headers.get('content-disposition');

    if ((resp.status === 206 || resp.ok) && isBrowserPlayableVideoMime(ct, cd)) {
      try {
        await resp.body?.cancel();
      } catch {}
      // Re-probe with Range: bytes=0-1023 to check seekability & exact totalSize
      const rangedCheck = await fetchFollowWithCookies(
        finalUrl,
        rangeProbeHeaders,
        cookies,
        signal,
        10000
      );
      const rCt = (rangedCheck.response.headers.get('content-type') || '').toLowerCase();
      const rCd = rangedCheck.response.headers.get('content-disposition');
      try {
        await rangedCheck.response.body?.cancel();
      } catch {}
      if ((rangedCheck.response.status === 206 || rangedCheck.response.ok) && isBrowserPlayableVideoMime(rCt, rCd)) {
        const totalSize =
          parseTotalSizeFromContentRange(rangedCheck.response.headers.get('content-range')) ||
          (rangedCheck.response.status === 200 && rangedCheck.response.headers.get('content-length')
            ? Number(rangedCheck.response.headers.get('content-length'))
            : null);
        return {
          resolvedUrl: rangedCheck.finalUrl || finalUrl,
          cookies: rangedCheck.cookies || cookies,
          contentType:
            !rCt || rCt.includes('octet-stream') || rCt.includes('download')
              ? 'video/mp4'
              : rangedCheck.response.headers.get('content-type') || 'video/mp4',
          totalSize: totalSize && Number.isFinite(totalSize) ? totalSize : null,
          supportsRange:
            rangedCheck.response.status === 206 ||
            rangedCheck.response.headers.get('accept-ranges') === 'bytes',
          qualityLabel: 'original',
          expiresAt: Date.now() + STREAM_CACHE_TTL_MS
        };
      }
    } else if (ct.includes('text/html')) {
      try {
        confirmHtml = await resp.text();
      } catch {}
      confirmUrl = extractDriveConfirmUrl(confirmHtml, fileId, resourceKey, cookies);
    } else {
      try {
        await resp.body?.cancel();
      } catch {}
    }
  }

  // Follow extracted confirmation URL (with uuid/confirm tokens)
  if (confirmUrl) {
    const confirmedResult = await fetchFollowWithCookies(
      confirmUrl,
      rangeProbeHeaders,
      cookies,
      signal,
      14000
    );
    resp = confirmedResult.response;
    finalUrl = confirmedResult.finalUrl;
    cookies = confirmedResult.cookies;
    ct = (resp.headers.get('content-type') || '').toLowerCase();
    cd = resp.headers.get('content-disposition');
    try {
      await resp.body?.cancel();
    } catch {}

    if ((resp.status === 206 || resp.ok) && isBrowserPlayableVideoMime(ct, cd)) {
      const totalSize =
        parseTotalSizeFromContentRange(resp.headers.get('content-range')) ||
        (resp.status === 200 && resp.headers.get('content-length')
          ? Number(resp.headers.get('content-length'))
          : null);
      return {
        resolvedUrl: finalUrl || confirmUrl,
        cookies,
        contentType:
          !ct || ct.includes('octet-stream') || ct.includes('download')
            ? 'video/mp4'
            : resp.headers.get('content-type') || 'video/mp4',
        totalSize: totalSize && Number.isFinite(totalSize) ? totalSize : null,
        supportsRange: resp.status === 206 || resp.headers.get('accept-ranges') === 'bytes',
        qualityLabel: 'original',
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS
      };
    }
  }

  console.warn(`[gdrive-stream] Direct resolve failed for ${fileId}: status=${resp.status} ct=${ct}`);
  return null;
}

async function resolveDriveStreamTarget(
  fileId: string,
  resourceKey: string | undefined,
  mode: 'smart' | 'transcode' | 'raw',
  requestedQuality?: string,
  accessToken?: string
): Promise<CachedDriveStream | null> {
  const qNorm = (requestedQuality || 'auto').toLowerCase();
  const authTag = accessToken ? 'auth' : 'pub';
  const cacheKey = `${fileId}:${resourceKey || ''}:${mode}:${qNorm}:${authTag}`;
  const cached = GDRIVE_STREAM_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const existingInflight = GDRIVE_INFLIGHT_RESOLVES.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const resolveCtrl = new AbortController();
  const resolvePromise = (async () => {
    try {
      let resolved: CachedDriveStream | null = null;
      const wantsSpecificTranscode = ['1080p', '720p', '480p', '360p'].includes(qNorm);

      if (mode === 'transcode' || wantsSpecificTranscode) {
        resolved =
          (await resolveDriveTranscodedStream(
            fileId,
            resourceKey,
            wantsSpecificTranscode ? qNorm : undefined,
            resolveCtrl.signal
          )) ||
          (await resolveDriveDirectStream(fileId, resourceKey, resolveCtrl.signal, accessToken));
      } else if (mode === 'raw' || qNorm === 'original') {
        resolved = await resolveDriveDirectStream(
          fileId,
          resourceKey,
          resolveCtrl.signal,
          accessToken
        );
        if (!resolved) {
          resolved = await resolveDriveTranscodedStream(
            fileId,
            resourceKey,
            '1080p',
            resolveCtrl.signal
          );
        }
      } else {
        // SMART ZERO-BUFFER MODE (default):
        // Probe fast-start HD transcoded MP4 AND confirmed direct Drive stream IN PARALLEL!
        // Fast-start HD transcoded MP4 starts in <0.5s with moov atom at byte 0 and bypasses
        // Google Drive >100MB virus-scan & download-quota walls; if OAuth direct is available or
        // transcode isn't ready yet, seamlessly return the confirmed direct stream!
        const [txResult, directResult] = await Promise.allSettled([
          resolveDriveTranscodedStream(fileId, resourceKey, '720p', resolveCtrl.signal),
          resolveDriveDirectStream(fileId, resourceKey, resolveCtrl.signal, accessToken)
        ]);
        const txStream = txResult.status === 'fulfilled' ? txResult.value : null;
        const directStream = directResult.status === 'fulfilled' ? directResult.value : null;

        if (accessToken && directStream && directStream.supportsRange) {
          resolved = directStream;
        } else if (txStream && txStream.supportsRange) {
          resolved = txStream;
        } else if (directStream) {
          resolved = directStream;
        } else {
          resolved = txStream;
        }
      }

      if (resolved) {
        GDRIVE_STREAM_CACHE.set(cacheKey, resolved);
      }
      return resolved;
    } finally {
      GDRIVE_INFLIGHT_RESOLVES.delete(cacheKey);
    }
  })();

  GDRIVE_INFLIGHT_RESOLVES.set(cacheKey, resolvePromise);
  return resolvePromise;
}

function buildCappedRangeHeader(
  incomingRange: string | undefined,
  totalSize: number | null
): string | undefined {
  if (!incomingRange) {
    // Cap initial non-range GET on large files so Cloud Run's 32 MB response cap is never hit
    if (totalSize && totalSize > MAX_RANGE_CHUNK_BYTES) {
      const end = Math.min(totalSize - 1, INITIAL_RANGE_CHUNK_BYTES - 1);
      return `bytes=0-${end}`;
    }
    return undefined;
  }

  const match = incomingRange.match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) return incomingRange;

  const start = Number(match[1]);
  if (!Number.isFinite(start) || start < 0) return incomingRange;

  const requestedEnd = match[2] ? Number(match[2]) : null;
  const maxWindow = start === 0 && requestedEnd === null ? INITIAL_RANGE_CHUNK_BYTES : MAX_RANGE_CHUNK_BYTES;

  let end: number;
  if (requestedEnd !== null && Number.isFinite(requestedEnd) && requestedEnd >= start) {
    end = Math.min(requestedEnd, start + MAX_RANGE_CHUNK_BYTES - 1);
  } else {
    end = start + maxWindow - 1;
  }

  if (totalSize && totalSize > 0) {
    end = Math.min(end, totalSize - 1);
    if (start >= totalSize) {
      return `bytes=${Math.max(0, totalSize - 1024)}-${totalSize - 1}`;
    }
  }

  return `bytes=${start}-${end}`;
}

async function prefetchDriveChunk(
  streamKey: string,
  target: CachedDriveStream,
  startByte: number,
  lengthBytes = STREAM_AHEAD_PREFETCH_BYTES
): Promise<CachedStreamChunk | null> {
  if (!target.supportsRange) return null;
  if (target.totalSize !== null && startByte >= target.totalSize) return null;

  const clampedLength = Math.min(Math.max(256 * 1024, lengthBytes), STREAM_AHEAD_PREFETCH_BYTES);
  const endByte =
    target.totalSize !== null
      ? Math.min(target.totalSize - 1, startByte + clampedLength - 1)
      : startByte + clampedLength - 1;
  if (endByte < startByte) return null;

  const existing = findCoveringStreamAheadChunk(streamKey, startByte);
  if (existing && existing.end >= Math.min(endByte, startByte + 512 * 1024)) {
    return existing;
  }

  const inflightKey = `${streamKey}|${startByte}|${endByte}`;
  const existingInflight =
    STREAM_AHEAD_INFLIGHT.get(inflightKey) || findInflightStreamAheadPromise(streamKey, startByte);
  if (existingInflight) {
    return existingInflight;
  }

  const ctrl = new AbortController();
  const task = (async (): Promise<CachedStreamChunk | null> => {
    try {
      const headers = buildUpstreamMediaHeaders(target.resolvedUrl, {
        Range: `bytes=${startByte}-${endByte}`
      });
      if (target.authHeader) headers.Authorization = target.authHeader;

      const result = await fetchFollowWithCookies(
        target.resolvedUrl,
        headers,
        target.cookies,
        ctrl.signal,
        22000
      );

      if (result.finalUrl && result.finalUrl !== target.resolvedUrl) {
        target.resolvedUrl = result.finalUrl;
      }
      if (result.cookies && result.cookies !== target.cookies) {
        target.cookies = result.cookies;
      }

      const resp = result.response;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if ((resp.status !== 206 && !resp.ok) || ct.includes('text/html')) {
        try {
          await resp.body?.cancel();
        } catch {}
        return null;
      }

      const arrBuf = await resp.arrayBuffer();
      const buf = Buffer.from(arrBuf);
      if (buf.length === 0 || buf.length > STREAM_AHEAD_PREFETCH_BYTES + 65536) {
        return null;
      }

      const cr = parseContentRangeBounds(resp.headers.get('content-range'));
      const actualStart = cr ? cr.start : startByte;
      const actualEnd = cr ? cr.end : actualStart + buf.length - 1;
      const totalSize = cr?.total ?? target.totalSize;
      if (totalSize && !target.totalSize) {
        target.totalSize = totalSize;
      }

      const chunkEntry: CachedStreamChunk = {
        key: `${streamKey}|${actualStart}|${actualEnd}`,
        streamKey,
        start: actualStart,
        end: actualEnd,
        totalSize,
        contentType:
          !ct || ct.includes('octet-stream')
            ? target.contentType || 'video/mp4'
            : resp.headers.get('content-type') || 'video/mp4',
        data: buf,
        expiresAt: Date.now() + STREAM_AHEAD_CHUNK_TTL_MS,
        lastAccessedAt: Date.now()
      };

      evictStreamAheadCacheIfNeeded(buf.length);
      const prev = STREAM_AHEAD_CHUNK_CACHE.get(chunkEntry.key);
      if (prev) {
        streamAheadTotalBytes -= prev.data.length;
      }
      STREAM_AHEAD_CHUNK_CACHE.set(chunkEntry.key, chunkEntry);
      streamAheadTotalBytes += buf.length;
      return chunkEntry;
    } catch {
      return null;
    } finally {
      STREAM_AHEAD_INFLIGHT.delete(inflightKey);
    }
  })();

  STREAM_AHEAD_INFLIGHT.set(inflightKey, task);
  return task;
}

// Ephemeral OAuth session registration so authenticated Google users can stream Drive files
// via Google Drive API v3 without exposing access tokens in URLs
app.post('/api/media/gdrive-auth-session', (req, res) => {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || token.length < 20) {
    res.status(400).json({ error: 'Missing bearer token' });
    return;
  }
  const now = Date.now();
  for (const [k, v] of GDRIVE_OAUTH_SESSIONS.entries()) {
    if (v.expiresAt <= now) GDRIVE_OAUTH_SESSIONS.delete(k);
  }
  const sid = crypto.randomBytes(16).toString('hex');
  GDRIVE_OAUTH_SESSIONS.set(sid, { accessToken: token, expiresAt: now + 15 * 60 * 1000 });
  res.status(200).json({ sid });
});

// Resolve fresh confirmed direct download URL (including uuid token for >100MB Drive videos)
// so mobile browsers can stream directly from Google CDN using their own device IP if needed
app.get('/api/media/gdrive-confirm-url/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }
  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const fallbackUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`;
  const ctrl = new AbortController();

  try {
    // Try drive.usercontent.google.com first (issues modern uuid virus-scan form for >100MB files)
    const candidates = [
      fallbackUrl,
      `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}${rkParam}`
    ];

    for (const probeUrl of candidates) {
      const { response: resp, finalUrl, cookies } = await fetchFollowWithCookies(
        probeUrl,
        { 'User-Agent': CHROME_UA, Accept: 'text/html,application/xhtml+xml,*/*' },
        '',
        ctrl.signal,
        8000
      );
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const cd = resp.headers.get('content-disposition');

      if ((resp.status === 200 || resp.status === 206) && isBrowserPlayableVideoMime(ct, cd)) {
        try {
          await resp.body?.cancel();
        } catch {}
        res.status(200).json({ directUrl: finalUrl || probeUrl, confirmed: true });
        return;
      }

      if (ct.includes('text/html')) {
        const html = await resp.text();
        const confirmed = extractDriveConfirmUrl(html, fileId, resourceKey, cookies);
        if (confirmed) {
          res.status(200).json({ directUrl: confirmed, confirmed: true });
          return;
        }
        const lowerHtml = html.toLowerCase();
        if (
          lowerHtml.includes('too many users have viewed or downloaded') ||
          lowerHtml.includes('quota exceeded')
        ) {
          res.status(200).json({ directUrl: fallbackUrl, confirmed: false, reason: 'quota_exceeded' });
          return;
        }
        if (
          finalUrl.includes('accounts.google.com') ||
          lowerHtml.includes('you need access') ||
          lowerHtml.includes('request access')
        ) {
          res.status(200).json({ directUrl: fallbackUrl, confirmed: false, reason: 'permission_denied' });
          return;
        }
      } else {
        try {
          await resp.body?.cancel();
        } catch {}
      }
    }

    res.status(200).json({ directUrl: fallbackUrl, confirmed: false });
  } catch {
    res.status(200).json({ directUrl: fallbackUrl, confirmed: false });
  }
});

// Same-origin Google Drive PDF proxy (bypasses virus-scan & cross-origin cookie walls for HD Canvas PDF rendering)
app.get('/api/media/gdrive-pdf/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }
  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : undefined;
  const accessToken = getOAuthTokenForSession(sid);
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';

  const ctrl = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) ctrl.abort();
  };
  res.on('close', onClose);

  try {
    let resp: Response | null = null;
    if (accessToken) {
      const apiUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&acknowledgeAbuse=true&supportsAllDrives=true`;
      const oauthResp = await fetchWithTimeout(
        apiUrl,
        {
          method: 'GET',
          headers: { 'User-Agent': CHROME_UA, Authorization: `Bearer ${accessToken}` },
          redirect: 'follow'
        },
        ctrl.signal,
        18000
      );
      if (oauthResp.ok && !(oauthResp.headers.get('content-type') || '').includes('text/html')) {
        resp = oauthResp;
      } else {
        try {
          await oauthResp.body?.cancel();
        } catch {}
      }
    }

    if (!resp) {
      const primaryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`;
      const r1 = await fetchFollowWithCookies(
        primaryUrl,
        { 'User-Agent': CHROME_UA, Accept: 'application/pdf,*/*' },
        '',
        ctrl.signal,
        15000
      );
      const ct1 = (r1.response.headers.get('content-type') || '').toLowerCase();
      if (r1.response.ok && !ct1.includes('text/html')) {
        resp = r1.response;
      } else {
        let html = '';
        if (ct1.includes('text/html')) {
          try {
            html = await r1.response.text();
          } catch {}
        } else {
          try {
            await r1.response.body?.cancel();
          } catch {}
        }
        const confirmUrl = html
          ? extractDriveConfirmUrl(html, fileId, resourceKey, r1.cookies)
          : null;
        if (confirmUrl) {
          const r2 = await fetchFollowWithCookies(
            confirmUrl,
            { 'User-Agent': CHROME_UA, Accept: 'application/pdf,*/*' },
            r1.cookies,
            ctrl.signal,
            18000
          );
          const ct2 = (r2.response.headers.get('content-type') || '').toLowerCase();
          if (r2.response.ok && !ct2.includes('text/html')) {
            resp = r2.response;
          } else {
            try {
              await r2.response.body?.cancel();
            } catch {}
          }
        }
      }
    }

    if (!resp || !resp.body) {
      res.off('close', onClose);
      res.status(422).json({
        error: 'gdrive_pdf_unavailable',
        message: 'Could not download PDF directly. Use Google Drive native reader.'
      });
      return;
    }

    const ct = resp.headers.get('content-type') || 'application/pdf';
    res.status(200);
    res.setHeader('Content-Type', ct.includes('octet-stream') ? 'application/pdf' : ct);
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const cl = resp.headers.get('content-length');
    const ce = resp.headers.get('content-encoding');
    if (cl && !ce) res.setHeader('Content-Length', cl);

    const nodeStream = Readable.fromWeb(
      resp.body as unknown as import('node:stream/web').ReadableStream
    );
    const cleanup = () => res.off('close', onClose);
    nodeStream.on('error', () => {
      cleanup();
      if (!res.headersSent) res.status(502).end();
      else if (!res.writableEnded) res.end();
    });
    res.on('finish', cleanup);
    nodeStream.on('close', cleanup);
    nodeStream.pipe(res);
  } catch {
    res.off('close', onClose);
    if (!res.headersSent) {
      res.status(502).json({ error: 'gdrive_pdf_proxy_error' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

// Discover available stream quality options for a Google Drive video
app.get('/api/media/gdrive-stream/:fileId/qualities', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }
  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const ctrl = new AbortController();
  try {
    const entries = await discoverDriveQualityStreams(fileId, resourceKey, ctrl.signal);
    const ordered: string[] = ['auto', 'original'];
    for (const q of ['1080p', '720p', '480p', '360p'] as const) {
      if (entries.some((e) => e.quality === q)) {
        ordered.push(q);
      }
    }
    res.status(200).json({
      qualities: ordered,
      detectedTranscodes: entries.map((e) => e.quality),
      defaultQuality: 'auto'
    });
  } catch {
    res.status(200).json({
      qualities: ['auto', 'original'],
      detectedTranscodes: [],
      defaultQuality: 'auto'
    });
  }
});

// Stream-Ahead Prefetch Endpoint: warms the next 10 MB chunk in server RAM
// so the <video> element's subsequent Range request completes in <2ms with zero stall
app.get('/api/media/gdrive-stream/:fileId/prefetch', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }

  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const rawMode = typeof req.query.mode === 'string' ? req.query.mode.trim().toLowerCase() : '';
  const streamMode: 'smart' | 'transcode' | 'raw' =
    rawMode === 'transcode' ? 'transcode' : rawMode === 'raw' ? 'raw' : 'smart';
  const requestedQuality =
    typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim().toLowerCase() : 'auto';
  const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : undefined;
  const accessToken = getOAuthTokenForSession(sid);
  const authTag = accessToken ? 'auth' : 'pub';
  const cacheKey = `${fileId}:${resourceKey || ''}:${streamMode}:${requestedQuality}:${authTag}`;

  const rawStart = Number(req.query.start ?? INITIAL_RANGE_CHUNK_BYTES);
  const startByte = Number.isFinite(rawStart) && rawStart >= 0 ? Math.floor(rawStart) : INITIAL_RANGE_CHUNK_BYTES;
  const rawLength = Number(req.query.length ?? STREAM_AHEAD_PREFETCH_BYTES);
  const lengthBytes =
    Number.isFinite(rawLength) && rawLength > 0
      ? Math.min(Math.floor(rawLength), STREAM_AHEAD_PREFETCH_BYTES)
      : STREAM_AHEAD_PREFETCH_BYTES;

  try {
    const target = await resolveDriveStreamTarget(
      fileId,
      resourceKey,
      streamMode,
      requestedQuality,
      accessToken
    );
    if (!target) {
      res.status(422).json({ ok: false, error: 'gdrive_unstreamable' });
      return;
    }

    const chunk = await prefetchDriveChunk(cacheKey, target, startByte, lengthBytes);
    res.status(200).json({
      ok: Boolean(chunk),
      totalSize: chunk?.totalSize ?? target.totalSize,
      cachedStart: chunk?.start ?? startByte,
      cachedEnd: chunk?.end ?? startByte,
      cachedBytes: chunk?.data.length ?? 0
    });
  } catch {
    res.status(502).json({ ok: false, error: 'prefetch_failed' });
  }
});

// Same-origin Google Drive video streaming proxy with Cloud Run–safe chunked HTTP Range support
// + 10 MB Stream-Ahead buffer cache so playback starts and continues without stalls
app.all('/api/media/gdrive-stream/:fileId', async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }

  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const rawMode = typeof req.query.mode === 'string' ? req.query.mode.trim().toLowerCase() : '';
  const streamMode: 'smart' | 'transcode' | 'raw' =
    rawMode === 'transcode' ? 'transcode' : rawMode === 'raw' ? 'raw' : 'smart';
  const requestedQuality =
    typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim().toLowerCase() : 'auto';
  const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : undefined;
  const accessToken = getOAuthTokenForSession(sid);
  const authTag = accessToken ? 'auth' : 'pub';
  const cacheKey = `${fileId}:${resourceKey || ''}:${streamMode}:${requestedQuality}:${authTag}`;

  const controller = new AbortController();
  const handleResponseClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', handleResponseClose);

  try {
    let target = await resolveDriveStreamTarget(
      fileId,
      resourceKey,
      streamMode,
      requestedQuality,
      accessToken
    );

    if (!target) {
      res.status(422).json({
        error: 'gdrive_unstreamable',
        message: 'Could not resolve a direct video stream for this Google Drive file.'
      });
      return;
    }

    if (req.method === 'HEAD') {
      res.status(200);
      res.setHeader('Content-Type', target.contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      if (target.totalSize) res.setHeader('Content-Length', String(target.totalSize));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end();
      return;
    }

    const incomingRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const parsedIncomingRange = parseByteRange(incomingRange);

    // Check Stream-Ahead 10 MB RAM cache (or join an in-flight prefetch) before hitting Google Drive
    if (parsedIncomingRange && target.supportsRange) {
      let cachedChunk = findCoveringStreamAheadChunk(cacheKey, parsedIncomingRange.start);
      if (!cachedChunk) {
        const inflight = findInflightStreamAheadPromise(cacheKey, parsedIncomingRange.start);
        if (inflight) {
          cachedChunk = await inflight;
        }
      }

      if (
        cachedChunk &&
        parsedIncomingRange.start >= cachedChunk.start &&
        parsedIncomingRange.start <= cachedChunk.end
      ) {
        const sliceStartOffset = parsedIncomingRange.start - cachedChunk.start;
        const requestedEnd =
          parsedIncomingRange.end !== null
            ? Math.min(parsedIncomingRange.end, cachedChunk.end)
            : cachedChunk.end;
        const sliceEndExclusive = requestedEnd - cachedChunk.start + 1;
        const sliceBuf = cachedChunk.data.subarray(sliceStartOffset, sliceEndExclusive);
        const totalSize = cachedChunk.totalSize ?? target.totalSize;

        res.status(206);
        res.setHeader('Content-Type', cachedChunk.contentType || target.contentType || 'video/mp4');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader(
          'Content-Range',
          `bytes ${parsedIncomingRange.start}-${requestedEnd}/${totalSize ?? '*'}`
        );
        res.setHeader('Content-Length', String(sliceBuf.length));
        res.setHeader('Cache-Control', 'private, max-age=1800');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Stream-Ahead', 'HIT');
        res.off('close', handleResponseClose);
        res.end(sliceBuf);

        // Immediately trigger background Stream-Ahead for the NEXT 10 MB chunk
        const nextChunkStart = requestedEnd + 1;
        if (!totalSize || nextChunkStart < totalSize) {
          void prefetchDriveChunk(cacheKey, target, nextChunkStart, STREAM_AHEAD_PREFETCH_BYTES);
        }
        return;
      }
    }

    const upstreamRange = target.supportsRange
      ? buildCappedRangeHeader(incomingRange, target.totalSize)
      : incomingRange;

    const fetchChunk = async (streamTarget: CachedDriveStream): Promise<Response> => {
      const headers = buildUpstreamMediaHeaders(streamTarget.resolvedUrl);
      if (upstreamRange) headers.Range = upstreamRange;
      if (streamTarget.authHeader) headers.Authorization = streamTarget.authHeader;
      const result = await fetchFollowWithCookies(
        streamTarget.resolvedUrl,
        headers,
        streamTarget.cookies,
        controller.signal,
        20000
      );
      // Persist redirected edge CDN URL & cookies so next range chunk skips redirect hops
      if (result.finalUrl && result.finalUrl !== streamTarget.resolvedUrl) {
        streamTarget.resolvedUrl = result.finalUrl;
      }
      if (result.cookies && result.cookies !== streamTarget.cookies) {
        streamTarget.cookies = result.cookies;
      }
      return result.response;
    };

    let upstream = await fetchChunk(target);

    if (upstream.status === 416) {
      try {
        await upstream.body?.cancel();
      } catch {}
      const cr =
        upstream.headers.get('content-range') ||
        (target.totalSize ? `bytes */${target.totalSize}` : 'bytes */*');
      res.status(416);
      res.setHeader('Content-Range', cr);
      res.end();
      return;
    }

    // If cached Google signed URL expired (403/410) or returned HTML, invalidate cache and re-resolve once
    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
    if ((!upstream.ok && upstream.status !== 206) || upstreamCt.includes('text/html')) {
      try {
        await upstream.body?.cancel();
      } catch {}
      GDRIVE_STREAM_CACHE.delete(cacheKey);
      target = await resolveDriveStreamTarget(
        fileId,
        resourceKey,
        streamMode,
        requestedQuality,
        accessToken
      );
      if (!target) {
        res.status(422).json({
          error: 'gdrive_unstreamable',
          message: 'Google Drive stream link expired or requires public sharing permission.'
        });
        return;
      }
      upstream = await fetchChunk(target);
    }

    const finalCt = (upstream.headers.get('content-type') || '').toLowerCase();
    if ((!upstream.ok && upstream.status !== 206) || finalCt.includes('text/html')) {
      try {
        await upstream.body?.cancel();
      } catch {}
      res.status(upstream.status === 404 ? 404 : 422).json({
        error: 'gdrive_fetch_failed',
        status: upstream.status
      });
      return;
    }

    const isPartial = upstream.status === 206;
    res.status(isPartial ? 206 : 200);

    const resolvedContentType =
      !finalCt || finalCt.includes('octet-stream')
        ? target.contentType || 'video/mp4'
        : upstream.headers.get('content-type') || 'video/mp4';

    res.setHeader('Content-Type', resolvedContentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
      // Automatically warm the NEXT 10 MB chunk in the background while streaming this chunk
      const bounds = parseContentRangeBounds(contentRange);
      if (bounds) {
        if (bounds.total && !target.totalSize) {
          target.totalSize = bounds.total;
        }
        const nextStart = bounds.end + 1;
        // Skip lookahead on tiny end-of-file moov header probes (e.g. near EOF) or 2-byte Safari probes
        const chunkSpan = bounds.end - bounds.start + 1;
        if (
          target.supportsRange &&
          chunkSpan >= 256 * 1024 &&
          (!bounds.total || nextStart < bounds.total)
        ) {
          void prefetchDriveChunk(cacheKey, target, nextStart, STREAM_AHEAD_PREFETCH_BYTES);
        }
      }
    }

    // Only forward Content-Length when upstream is NOT compressed (fetch auto-decompresses)
    const contentEncoding = upstream.headers.get('content-encoding');
    const contentLength = upstream.headers.get('content-length');
    if (contentLength && !contentEncoding) {
      res.setHeader('Content-Length', contentLength);
    }

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(
      upstream.body as unknown as import('node:stream/web').ReadableStream
    );

    const cleanup = () => {
      res.off('close', handleResponseClose);
    };

    nodeStream.on('error', () => {
      cleanup();
      if (!res.headersSent) {
        res.status(502).end();
      } else if (!res.writableEnded) {
        res.end();
      }
    });
    res.on('finish', cleanup);
    nodeStream.on('close', cleanup);

    nodeStream.pipe(res);
  } catch (err: unknown) {
    res.off('close', handleResponseClose);
    if ((err as { name?: string })?.name === 'AbortError') {
      if (!res.headersSent && !res.writableEnded) {
        res.status(504).json({ error: 'gdrive_timeout' });
      }
      return;
    }
    if (!res.headersSent) {
      res.status(502).json({ error: 'gdrive_proxy_error' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

// Silent background runtime & device-adaptive UX optimization endpoint (instant deterministic tuning)
app.post('/api/bg/optimize-runtime', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const device = (body.device || {}) as Record<string, unknown>;
  const context = (body.context || {}) as Record<string, unknown>;
  const errors = Array.isArray(body.errors) ? body.errors.slice(0, 8) : [];

  const cacheKey = JSON.stringify({
    mem: device.deviceMemoryGb ?? 'u',
    cores: device.hardwareConcurrency ?? 'u',
    conn: device.effectiveType ?? 'u',
    save: Boolean(device.saveData),
    touch: Boolean(device.isTouchDevice),
    reduced: Boolean(device.prefersReducedMotion),
    uiMode: context.uiMode ?? 'varom',
    errCount: errors.length > 0 ? 1 : 0,
    media: context.activeMaterialType ?? 'none'
  });

  const cached = RUNTIME_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && errors.length === 0) {
    res.json(cached.data);
    return;
  }

  const profile = computeDeterministicRuntimeProfile(device, context, errors);
  RUNTIME_CACHE.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: profile
  });
  res.json(profile);
});

// Silent background glitch / media playback / notes recovery endpoint (instant deterministic recovery)
app.post('/api/bg/diagnose-glitch', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const category = String(body.category || 'runtime');
  const message = String(body.message || '').slice(0, 500);

  const diagKey = `${category}:${message}`;
  const cached = DIAGNOSIS_CACHE.get(diagKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  const diagnosis = computeDeterministicGlitchDiagnosis(category, message);
  DIAGNOSIS_CACHE.set(diagKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: diagnosis
  });
  res.json(diagnosis);
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    // Proxy Firebase Auth & Hosting helpers in production
    app.use(['/__/auth', '/__/firebase'], async (req, res) => {
      try {
        const targetUrl = `${FIREBASE_AUTH_TARGET}${req.originalUrl}`;
        const headers: Record<string, string> = {};
        if (req.headers['content-type']) headers['content-type'] = String(req.headers['content-type']);
        const upstream = await fetch(targetUrl, {
          method: req.method,
          headers
        });
        res.status(upstream.status);
        upstream.headers.forEach((value, key) => {
          if (key.toLowerCase() !== 'content-encoding' && key.toLowerCase() !== 'transfer-encoding') {
            res.setHeader(key, value);
          }
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      } catch {
        res.status(502).send('Bad Gateway');
      }
    });

    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '30d',
        setHeaders(res, filePath) {
          if (/\.(avif|webp|png|jpe?g|svg|woff2|js|css)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );

    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Alpha pro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failure:', err);
  process.exit(1);
});
