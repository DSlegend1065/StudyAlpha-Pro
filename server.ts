import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  GeminiManagerError,
  diagnoseGlitchDualGemini,
  getDualGeminiManagerStatus,
  isGeminiConfigured,
  optimizeRuntimeDualGemini,
  orchestrateStreamRecoveryDualGemini,
  runAdminSystemAuditDualGemini
} from './server/dualGeminiManager';
import {
  getMultiCloudPlatformsStatus,
  getShardJobProgress,
  handleIngestComplete,
  handleIngestInit,
  handleIngestPiece,
  handleMeshStreamRequest,
  loadMeshManifest,
  makeMeshIdForFileId,
  shardStreamToMultiCloudMesh
} from './server/multiCloudMesh';
import { mountHlsVodRoutes } from './server/hlsEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const FIREBASE_AUTH_TARGET = 'https://jovial-archive-442604-g0.firebaseapp.com';

let FIREBASE_PROJECT_ID = 'jovial-archive-442604-g0';
let FIREBASE_DATABASE_ID = 'ai-studio-studypulseapp-6f0470ef-a3bd-4e16-9b4a-cfa848aefb6a';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (parsedCfg.projectId) FIREBASE_PROJECT_ID = parsedCfg.projectId;
    if (parsedCfg.firestoreDatabaseId) FIREBASE_DATABASE_ID = parsedCfg.firestoreDatabaseId;
  }
} catch {}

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
const INITIAL_RANGE_CHUNK_BYTES = 1024 * 1024; // 1 MB fast startup chunk
const MAX_RANGE_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MB steady-state chunk for fast seek & throughput
const STREAM_AHEAD_PREFETCH_BYTES = 4 * 1024 * 1024; // 4 MB stream-ahead lookahead buffer
const STREAM_AHEAD_MAX_TOTAL_BYTES = 64 * 1024 * 1024; // Hard cap: 64 MB RAM across all prefetched chunks
const STREAM_AHEAD_CHUNK_TTL_MS = 180 * 1000;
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

type DriveFailureReason =
  | 'quota_exceeded'
  | 'permission_denied'
  | 'login_wall'
  | 'not_found'
  | 'unstreamable';

const GDRIVE_STREAM_CACHE = new Map<string, CachedDriveStream>();
const GDRIVE_INFLIGHT_RESOLVES = new Map<string, Promise<CachedDriveStream | null>>();
const GDRIVE_QUALITY_MAP_CACHE = new Map<
  string,
  { entries: DriveQualityEntry[]; hlsUrl?: string; expiresAt: number }
>();
const GDRIVE_FAILURE_REASON_CACHE = new Map<string, { reason: DriveFailureReason; at: number }>();
const RECENT_DRIVE_FAILURES: Array<{ fileId: string; reason: DriveFailureReason; at: number }> = [];
const GDRIVE_OAUTH_SESSIONS = new Map<string, { accessToken: string; expiresAt: number }>();
const STREAM_AHEAD_CHUNK_CACHE = new Map<string, CachedStreamChunk>();
const STREAM_AHEAD_INFLIGHT = new Map<string, Promise<CachedStreamChunk | null>>();
let streamAheadTotalBytes = 0;

function recordDriveFailure(fileId: string, reason: DriveFailureReason): void {
  const now = Date.now();
  GDRIVE_FAILURE_REASON_CACHE.set(fileId, { reason, at: now });
  const existingIdx = RECENT_DRIVE_FAILURES.findIndex((f) => f.fileId === fileId);
  if (existingIdx >= 0) {
    RECENT_DRIVE_FAILURES.splice(existingIdx, 1);
  }
  RECENT_DRIVE_FAILURES.unshift({ fileId, reason, at: now });
  if (RECENT_DRIVE_FAILURES.length > 25) {
    RECENT_DRIVE_FAILURES.length = 25;
  }
}

function getCachedDriveFailureReason(fileId: string): DriveFailureReason | undefined {
  const entry = GDRIVE_FAILURE_REASON_CACHE.get(fileId);
  if (!entry) return undefined;
  if (Date.now() - entry.at > 3 * 60 * 1000) {
    GDRIVE_FAILURE_REASON_CACHE.delete(fileId);
    return undefined;
  }
  return entry.reason;
}

function classifyDriveHtmlReason(html: string, finalUrl: string, status: number): DriveFailureReason {
  const lower = (html || '').toLowerCase();
  const urlLower = (finalUrl || '').toLowerCase();
  if (status === 404 || lower.includes('sorry, the file you have requested does not exist')) {
    return 'not_found';
  }
  if (
    lower.includes('too many users have viewed or downloaded') ||
    lower.includes('quota exceeded') ||
    lower.includes('download quota')
  ) {
    return 'quota_exceeded';
  }
  if (
    urlLower.includes('accounts.google.com') ||
    lower.includes('servicelogin') ||
    lower.includes('sign in to continue')
  ) {
    return 'login_wall';
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('you need access') ||
    lower.includes('request access') ||
    lower.includes('no permission')
  ) {
    return 'permission_denied';
  }
  return 'unstreamable';
}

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

function decodeJsEscapedString(input: string): string {
  return input
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&');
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
    const decoded = decodeJsEscapedString(jsonDownloadMatch[1]);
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
    const rawHref = decodeJsEscapedString(hrefConfirm[1]);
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
  const cleaned = decodeJsEscapedString(rawFmtMap);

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
        const unescaped = decodeJsEscapedString(match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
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
        const cleaned = decodeJsEscapedString(match[1]);
        for (const item of cleaned.split(',')) {
          const itemParams = new URLSearchParams(item);
          const streamUrl = decodeJsEscapedString(itemParams.get('url') || '');
          const itag = Number(itemParams.get('itag') || '0');
          const quality = ITAG_TO_QUALITY[itag];
          if (quality && streamUrl.startsWith('http')) {
            mergeQualityEntry(entries, { quality, itag, url: streamUrl, cookies });
          }
        }
      }
    }
  }

  // Fallback parser 2: Direct escaped googlevideo.com/videoplayback URLs embedded in HTML (handles \x26, \x3d, \u0026, \u003d)
  if (entries.length === 0) {
    const normalizedHtml = decodeJsEscapedString(html);
    const videoPlaybackRegex =
      /https?:\/\/[^"'\s<>]*googlevideo\.com\/videoplayback[^"'\s<>]*/gi;
    let match: RegExpExecArray | null;
    while ((match = videoPlaybackRegex.exec(normalizedHtml)) !== null) {
      const cleanedUrl = decodeJsEscapedString(match[0]).replace(/\\+/g, '');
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

function extractHlsUrlFromText(rawText: string): string | undefined {
  const decoded = decodeJsEscapedString(rawText);
  const hlsvpParamMatch = decoded.match(/(?:^|[&?])hlsvp=([^&\s"'<>]+)/i);
  if (hlsvpParamMatch?.[1]) {
    try {
      const candidate = decodeURIComponent(hlsvpParamMatch[1]);
      if (candidate.startsWith('http')) return candidate;
    } catch {}
  }
  const m3u8Match = decoded.match(/https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/i);
  return m3u8Match?.[0];
}

async function discoverDriveQualityStreams(
  fileId: string,
  resourceKey: string | undefined,
  signal: AbortSignal
): Promise<{ entries: DriveQualityEntry[]; hlsUrl?: string }> {
  const qCacheKey = `${fileId}:${resourceKey || ''}`;
  const cached = GDRIVE_QUALITY_MAP_CACHE.get(qCacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { entries: cached.entries, hlsUrl: cached.hlsUrl };
  }

  const rkPreview = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const rkAndParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const discovered: DriveQualityEntry[] = [];
  const seenQualities = new Set<string>();
  let discoveredHlsUrl: string | undefined;

  const addEntries = (items: DriveQualityEntry[]) => {
    for (const item of items) {
      if (!seenQualities.has(item.quality)) {
        seenQualities.add(item.quality);
        discovered.push(item);
      }
    }
  };

  const probeHtmlPage = async (pageUrl: string): Promise<{ entries: DriveQualityEntry[]; hlsUrl?: string }> => {
    const { response: viewResp, finalUrl, cookies } = await fetchFollowWithCookies(
      pageUrl,
      {
        'User-Agent': CHROME_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Dest': 'document'
      },
      '',
      signal,
      7000
    );
    const html = await viewResp.text().catch(() => '');
    if (!viewResp.ok) {
      return { entries: [] };
    }
    if (finalUrl.includes('accounts.google.com') || html.includes('ServiceLogin')) {
      return { entries: [] };
    }
    return {
      entries: extractFmtStreamMapsFromHtml(html, cookies),
      hlsUrl: extractHlsUrlFromText(html)
    };
  };

  const probeVideoInfo = async (infoUrl: string): Promise<{ entries: DriveQualityEntry[]; hlsUrl?: string }> => {
    const { response: infoResp, cookies } = await fetchFollowWithCookies(
      infoUrl,
      {
        'User-Agent': CHROME_UA,
        Accept: '*/*',
        Referer: 'https://drive.google.com/'
      },
      '',
      signal,
      6500
    );
    if (!infoResp.ok) {
      try {
        await infoResp.body?.cancel();
      } catch {}
      return { entries: [] };
    }
    const bodyText = await infoResp.text().catch(() => '');
    if (!bodyText || bodyText.includes('status=fail')) {
      return { entries: [] };
    }
    const params = new URLSearchParams(bodyText);
    const fmtMap = params.get('fmt_stream_map') || '';
    const urlEncodedFmtMap = params.get('url_encoded_fmt_stream_map') || '';
    const hlsvp = params.get('hlsvp') || extractHlsUrlFromText(bodyText);
    const entries: DriveQualityEntry[] = [];
    if (fmtMap) {
      for (const item of parseFmtStreamMapEntries(fmtMap, cookies)) {
        mergeQualityEntry(entries, item);
      }
    }
    if (entries.length === 0 && urlEncodedFmtMap) {
      for (const item of urlEncodedFmtMap.split(',')) {
        const itemParams = new URLSearchParams(item);
        const streamUrl = itemParams.get('url') || '';
        const itag = Number(itemParams.get('itag') || '0');
        const quality = ITAG_TO_QUALITY[itag];
        if (quality && streamUrl.startsWith('http')) {
          mergeQualityEntry(entries, { quality, itag, url: streamUrl, cookies });
        }
      }
    }
    return {
      entries,
      hlsUrl: hlsvp && hlsvp.startsWith('http') ? hlsvp : undefined
    };
  };

  // Probe Drive /preview, /view, Docs /preview, and get_video_info endpoints IN PARALLEL
  const results = await Promise.allSettled([
    probeHtmlPage(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview${rkPreview}`),
    probeHtmlPage(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view${rkPreview}`),
    probeHtmlPage(`https://docs.google.com/file/d/${encodeURIComponent(fileId)}/preview${rkPreview}`),
    probeVideoInfo(`https://drive.google.com/get_video_info?docid=${encodeURIComponent(fileId)}${rkAndParam}`),
    probeVideoInfo(`https://docs.google.com/get_video_info?docid=${encodeURIComponent(fileId)}${rkAndParam}`)
  ]);

  for (const r of results) {
    if (r.status === 'fulfilled') {
      if (r.value.entries.length > 0) {
        addEntries(r.value.entries);
      }
      if (!discoveredHlsUrl && r.value.hlsUrl) {
        discoveredHlsUrl = r.value.hlsUrl;
      }
    }
  }

  GDRIVE_QUALITY_MAP_CACHE.set(qCacheKey, {
    entries: discovered,
    hlsUrl: discoveredHlsUrl,
    expiresAt: Date.now() + (discovered.length > 0 || discoveredHlsUrl ? STREAM_CACHE_TTL_MS : 60 * 1000)
  });
  return { entries: discovered, hlsUrl: discoveredHlsUrl };
}

async function resolveDriveTranscodedStream(
  fileId: string,
  resourceKey: string | undefined,
  requestedQuality: string | undefined,
  signal: AbortSignal
): Promise<CachedDriveStream | null> {
  const { entries: rawEntries } = await discoverDriveQualityStreams(fileId, resourceKey, signal);
  const entries: DriveQualityEntry[] = [...rawEntries];
  if (!entries.some((e) => e.quality === '720p')) {
    entries.push({
      quality: '720p',
      itag: 22,
      url: `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=m22`,
      cookies: ''
    });
  }
  if (!entries.some((e) => e.quality === '360p')) {
    entries.push({
      quality: '360p',
      itag: 18,
      url: `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=m18`,
      cookies: ''
    });
  }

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

  const candidateQualities = priorityOrder
    .map((q) => entries.find((e) => e.quality === q))
    .filter((c): c is DriveQualityEntry => Boolean(c));

  const topPair = candidateQualities.slice(0, 2);
  const probeCandidate = async (candidate: DriveQualityEntry): Promise<CachedDriveStream | null> => {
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
        5500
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
    return null;
  };

  if (topPair.length > 0) {
    const topResults = await Promise.all(topPair.map((c) => probeCandidate(c)));
    for (const r of topResults) {
      if (r) return r;
    }
  }

  for (const candidate of candidateQualities.slice(2)) {
    const res = await probeCandidate(candidate);
    if (res) return res;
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
      GDRIVE_FAILURE_REASON_CACHE.delete(fileId);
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
    GDRIVE_FAILURE_REASON_CACHE.delete(fileId);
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

  if (confirmHtml) {
    const htmlReason = classifyDriveHtmlReason(confirmHtml, finalUrl, resp.status);
    if (htmlReason !== 'unstreamable') {
      recordDriveFailure(fileId, htmlReason);
    }
  } else if (resp.status === 403 || resp.status === 401 || resp.status === 404 || resp.status === 429) {
    recordDriveFailure(
      fileId,
      resp.status === 404 ? 'not_found' : resp.status === 429 ? 'quota_exceeded' : 'permission_denied'
    );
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
        // 1. If OAuth token is active, try Google API v3 directly first (single hop, <250ms, no quota wall).
        if (accessToken) {
          resolved = await resolveDriveOAuthStream(fileId, accessToken, resolveCtrl.signal);
        }
        // 2. Otherwise race fast-start HD transcoded MP4 AND direct Drive stream in parallel,
        //    returning the first valid range-capable winner immediately instead of blocking on the slowest branch.
        if (!resolved) {
          const txPromise = resolveDriveTranscodedStream(
            fileId,
            resourceKey,
            '720p',
            resolveCtrl.signal
          ).catch(() => null);
          const directPromise = resolveDriveDirectStream(
            fileId,
            resourceKey,
            resolveCtrl.signal,
            accessToken
          ).catch(() => null);

          resolved = await new Promise<CachedDriveStream | null>((resolveWinner) => {
            let settled = false;
            let remaining = 2;
            let fallbackCandidate: CachedDriveStream | null = null;

            const checkFinish = () => {
              if (!settled && remaining <= 0) {
                settled = true;
                resolveWinner(fallbackCandidate);
              }
            };

            txPromise.then((res) => {
              remaining -= 1;
              if (!settled && res && res.supportsRange) {
                settled = true;
                resolveWinner(res);
                return;
              }
              if (res && !fallbackCandidate) fallbackCandidate = res;
              checkFinish();
            });

            directPromise.then((res) => {
              remaining -= 1;
              if (!settled && res && res.supportsRange) {
                // Give txStream a brief 180ms window if still resolving since transcoded moov is byte-0 fast-start
                setTimeout(() => {
                  if (!settled) {
                    settled = true;
                    resolveWinner(res);
                  }
                }, 180);
                return;
              }
              if (res && !fallbackCandidate) fallbackCandidate = res;
              checkFinish();
            });
          });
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
  totalSize: number | null,
  skipCap = false
): string | undefined {
  if (skipCap) {
    return incomingRange;
  }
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
// so mobile & PC browsers can stream directly from Google CDN using their own residential/device IP if needed
app.get('/api/media/gdrive-confirm-url/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }
  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const rkPreview = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const fallbackUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`;
  const maskedPreviewUrl = `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview${rkPreview}${rkPreview ? '&' : '?'}rm=minimal`;
  const ctrl = new AbortController();

  try {
    const candidates = [
      fallbackUrl,
      `https://drive.usercontent.google.com/u/0/uc?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`,
      `https://drive.google.com/u/0/uc?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`,
      `https://docs.google.com/uc?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`
    ];

    let detectedReason: DriveFailureReason | undefined;

    for (const probeUrl of candidates) {
      const { response: resp, finalUrl, cookies } = await fetchFollowWithCookies(
        probeUrl,
        { 'User-Agent': CHROME_UA, Accept: 'text/html,application/xhtml+xml,*/*' },
        '',
        ctrl.signal,
        7500
      );
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const cd = resp.headers.get('content-disposition');

      if ((resp.status === 200 || resp.status === 206) && isBrowserPlayableVideoMime(ct, cd)) {
        try {
          await resp.body?.cancel();
        } catch {}
        res.status(200).json({
          directUrl: finalUrl || probeUrl,
          confirmed: true,
          maskedPreviewUrl
        });
        return;
      }

      if (ct.includes('text/html')) {
        const html = await resp.text().catch(() => '');
        const confirmed = extractDriveConfirmUrl(html, fileId, resourceKey, cookies);
        if (confirmed) {
          res.status(200).json({
            directUrl: confirmed,
            confirmed: true,
            maskedPreviewUrl
          });
          return;
        }
        const reason = classifyDriveHtmlReason(html, finalUrl, resp.status);
        if (reason !== 'unstreamable') {
          detectedReason = reason;
          recordDriveFailure(fileId, reason);
        }
      } else {
        try {
          await resp.body?.cancel();
        } catch {}
      }
    }

    res.status(200).json({
      directUrl: fallbackUrl,
      confirmed: false,
      reason: detectedReason || getCachedDriveFailureReason(fileId),
      maskedPreviewUrl
    });
  } catch {
    res.status(200).json({
      directUrl: fallbackUrl,
      confirmed: false,
      reason: getCachedDriveFailureReason(fileId),
      maskedPreviewUrl
    });
  }
});

// Unified Google Drive Probe + Bypass Matrix Resolver (single parallel call for CustomVideoPlayer recovery)
app.get('/api/media/gdrive-resolve-all/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }
  const resourceKey =
    typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : undefined;
  const sid = typeof req.query.sid === 'string' ? req.query.sid.trim() : undefined;
  const accessToken = getOAuthTokenForSession(sid);
  const rkPreview = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const maskedPreviewUrl = `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview${rkPreview}${rkPreview ? '&' : '?'}rm=minimal`;
  const browserFallbackUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t${rkParam}`;
  const ctrl = new AbortController();

  try {
    const [qualityProbe, directTarget] = await Promise.allSettled([
      discoverDriveQualityStreams(fileId, resourceKey, ctrl.signal),
      resolveDriveDirectStream(fileId, resourceKey, ctrl.signal, accessToken)
    ]);

    const qVal = qualityProbe.status === 'fulfilled' ? qualityProbe.value : { entries: [], hlsUrl: undefined };
    const dVal = directTarget.status === 'fulfilled' ? directTarget.value : null;
    const failureReason = dVal ? undefined : getCachedDriveFailureReason(fileId);

    res.status(200).json({
      fileId,
      oauthActive: Boolean(accessToken),
      proxyStreamable: Boolean(dVal || qVal.entries.length > 0),
      directBrowserUrl:
        dVal && !dVal.authHeader && dVal.resolvedUrl.startsWith('http')
          ? dVal.resolvedUrl
          : browserFallbackUrl,
      directConfirmed: Boolean(dVal),
      hlsUrl: qVal.hlsUrl ? `/api/media/hls-manifest?url=${encodeURIComponent(qVal.hlsUrl)}` : undefined,
      detectedQualities: qVal.entries.map((e) => e.quality),
      failureReason,
      maskedPreviewUrl
    });
  } catch {
    res.status(200).json({
      fileId,
      oauthActive: Boolean(accessToken),
      proxyStreamable: false,
      directBrowserUrl: browserFallbackUrl,
      directConfirmed: false,
      detectedQualities: [],
      failureReason: getCachedDriveFailureReason(fileId) || 'unstreamable',
      maskedPreviewUrl
    });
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
    const { entries, hlsUrl } = await discoverDriveQualityStreams(fileId, resourceKey, ctrl.signal);
    const ordered: string[] = ['auto', 'original'];
    for (const q of ['1080p', '720p', '480p', '360p'] as const) {
      if (entries.some((e) => e.quality === q)) {
        ordered.push(q);
      }
    }
    res.status(200).json({
      qualities: ordered,
      detectedTranscodes: entries.map((e) => e.quality),
      hlsUrl: hlsUrl ? `/api/media/hls-manifest?url=${encodeURIComponent(hlsUrl)}` : undefined,
      failureReason: getCachedDriveFailureReason(fileId),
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
      const reason = getCachedDriveFailureReason(fileId) || 'unstreamable';
      res.setHeader('X-Drive-Failure-Reason', reason);
      res.status(422).json({
        error: 'gdrive_unstreamable',
        reason,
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

    const isFullStream = req.query.full === '1';
    const incomingRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const parsedIncomingRange = parseByteRange(incomingRange);

    // Check Stream-Ahead 10 MB RAM cache (skip cache slice shortcut when FFmpeg wants full continuous stream)
    if (!isFullStream && parsedIncomingRange && target.supportsRange) {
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
      ? buildCappedRangeHeader(incomingRange, target.totalSize, isFullStream)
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
        const reason = getCachedDriveFailureReason(fileId) || 'unstreamable';
        res.setHeader('X-Drive-Failure-Reason', reason);
        res.status(422).json({
          error: 'gdrive_unstreamable',
          reason,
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
      const reason: DriveFailureReason =
        upstream.status === 404
          ? 'not_found'
          : upstream.status === 429
          ? 'quota_exceeded'
          : upstream.status === 401 || upstream.status === 403
          ? 'permission_denied'
          : getCachedDriveFailureReason(fileId) || 'unstreamable';
      recordDriveFailure(fileId, reason);
      res.setHeader('X-Drive-Failure-Reason', reason);
      res.status(upstream.status === 404 ? 404 : 422).json({
        error: 'gdrive_fetch_failed',
        reason,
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

// ============================================================================
// MULTI-SITE STREAMING ENGINE:
// 1. SSRF-Safe Public URL Validator
// 2. Multi-Host Stream Resolver (Internet Archive, Streamable, Dropbox, OneDrive, Direct CDN MP4/WebM)
// 3. Universal Backend HTTP 206 Range Proxy + 10 MB Stream-Ahead RAM Buffer
// 4. Adaptive HLS (.m3u8) Manifest Proxy (rewrites CORS-restricted playlists cleanly)
// 5. Firestore Cloud-Chunk Range Streamer (/api/media/cloud-stream/:fileId)
// ============================================================================

const EXTERNAL_STREAM_CACHE = new Map<string, CachedDriveStream & { provider: string }>();
const EXTERNAL_INFLIGHT_RESOLVES = new Map<
  string,
  Promise<(CachedDriveStream & { provider: string }) | null>
>();

const CLOUD_FILE_META_CACHE = new Map<
  string,
  {
    fileId: string;
    mimeType: string;
    totalChunks: number;
    byteSize: number | null;
    expiresAt: number;
  }
>();
const CLOUD_CHUNK_DECODED_CACHE = new Map<
  string,
  { data: Buffer; lastAccessedAt: number; expiresAt: number }
>();
const CLOUD_CHUNK_INFLIGHT = new Map<string, Promise<Buffer | null>>();
const CLOUD_CHUNK_MAX_RAM_BYTES = 64 * 1024 * 1024;
let cloudChunkTotalRamBytes = 0;

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateSafePublicHttpUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return null;
  }
  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host) ? null : parsed;
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved || resolved.length === 0) return null;
    for (const rec of resolved) {
      if (isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function normalizeExternalUrlForStream(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host.includes('dropbox.com') && !host.includes('dropboxusercontent.com')) {
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return u.toString();
    }
    if (host === 'onedrive.live.com' && u.pathname.includes('embed')) {
      u.pathname = u.pathname.replace('/embed', '/download');
      return u.toString();
    }
  } catch {}
  return rawUrl.trim();
}

async function safeFetchFollowRedirects(
  initialUrl: string,
  baseHeaders: Record<string, string>,
  initialCookies: string,
  signal: AbortSignal,
  timeoutMs = 14000,
  maxHops = 6
): Promise<{ response: Response; finalUrl: string; cookies: string } | null> {
  let currentUrl = initialUrl;
  let cookies = initialCookies;

  for (let hop = 0; hop <= maxHops; hop++) {
    const safeUrl = await validateSafePublicHttpUrl(currentUrl);
    if (!safeUrl) return null;

    const headers: Record<string, string> = {
      'User-Agent': CHROME_UA,
      Accept: '*/*',
      ...baseHeaders
    };
    if (cookies) headers.Cookie = cookies;

    const resp = await fetchWithTimeout(
      safeUrl.toString(),
      { method: 'GET', headers, redirect: 'manual' },
      signal,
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
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    return { response: resp, finalUrl: safeUrl.toString(), cookies };
  }

  return null;
}

async function resolveExternalVideoTarget(
  rawInputUrl: string,
  signal: AbortSignal
): Promise<(CachedDriveStream & { provider: string }) | null> {
  const normalizedInput = normalizeExternalUrlForStream(rawInputUrl);
  const cached = EXTERNAL_STREAM_CACHE.get(normalizedInput);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const inflight = EXTERNAL_INFLIGHT_RESOLVES.get(normalizedInput);
  if (inflight) {
    return inflight;
  }

  const task = (async (): Promise<(CachedDriveStream & { provider: string }) | null> => {
    try {
      const validated = await validateSafePublicHttpUrl(normalizedInput);
      if (!validated) return null;

      const host = validated.hostname.toLowerCase();
      let targetUrl = validated.toString();
      let provider = 'direct_cdn';

      if (host.includes('dropbox.com') || host.includes('dropboxusercontent.com')) {
        provider = 'dropbox';
      } else if (host === 'archive.org' || host.endsWith('.archive.org')) {
        provider = 'archive_org';
        const archMatch = validated.pathname.match(/^\/(?:details|embed)\/([^/?#]+)/i);
        if (archMatch?.[1]) {
          const itemId = archMatch[1];
          const metaResp = await fetchWithTimeout(
            `https://archive.org/metadata/${encodeURIComponent(itemId)}`,
            { headers: { 'User-Agent': CHROME_UA, Accept: 'application/json' } },
            signal,
            10000
          );
          if (metaResp.ok) {
            const metaJson = (await metaResp.json().catch(() => null)) as {
              files?: Array<{ name?: string; format?: string; size?: string }>;
            } | null;
            const files = Array.isArray(metaJson?.files) ? metaJson!.files : [];
            const mp4Candidate =
              files.find((f) => f.name && /\.mp4$/i.test(f.name) && /h\.?264|mpeg4/i.test(f.format || '')) ||
              files.find((f) => f.name && /\.(mp4|m4v|webm)$/i.test(f.name));
            if (mp4Candidate?.name) {
              const encodedPath = mp4Candidate.name
                .split('/')
                .map((seg) => encodeURIComponent(seg))
                .join('/');
              targetUrl = `https://archive.org/download/${encodeURIComponent(itemId)}/${encodedPath}`;
            }
          }
        }
      } else if (host === 'streamable.com' || host.endsWith('.streamable.com')) {
        provider = 'streamable';
        const codeMatch = validated.pathname.match(/^\/(?:e\/|o\/)?([a-zA-Z0-9]{4,16})/i);
        if (codeMatch?.[1]) {
          const apiResp = await fetchWithTimeout(
            `https://api.streamable.com/videos/${encodeURIComponent(codeMatch[1])}`,
            { headers: { 'User-Agent': CHROME_UA, Accept: 'application/json' } },
            signal,
            9000
          );
          if (apiResp.ok) {
            const data = (await apiResp.json().catch(() => null)) as {
              files?: Record<string, { url?: string }>;
            } | null;
            const rawMp4 = data?.files?.mp4?.url || data?.files?.['mp4-mobile']?.url || '';
            if (rawMp4) {
              targetUrl = rawMp4.startsWith('//') ? `https:${rawMp4}` : rawMp4;
            }
          }
        }
      } else if (host === '1drv.ms' || host === 'onedrive.live.com') {
        provider = 'onedrive';
      }

      const probe = await safeFetchFollowRedirects(
        targetUrl,
        { Range: 'bytes=0-1023' },
        '',
        signal,
        14000
      );
      if (!probe) return null;

      let { response: resp, finalUrl, cookies } = probe;
      let ct = (resp.headers.get('content-type') || '').toLowerCase();
      const cd = resp.headers.get('content-disposition');
      try {
        await resp.body?.cancel();
      } catch {}

      // OneDrive sometimes returns HTML page until download=1 is appended after resolving 1drv.ms redirect
      if (provider === 'onedrive' && ct.includes('text/html') && finalUrl.includes('onedrive.live.com')) {
        const dlUrl = new URL(finalUrl);
        dlUrl.searchParams.set('download', '1');
        const retryProbe = await safeFetchFollowRedirects(
          dlUrl.toString(),
          { Range: 'bytes=0-1023' },
          cookies,
          signal,
          12000
        );
        if (retryProbe) {
          resp = retryProbe.response;
          finalUrl = retryProbe.finalUrl;
          cookies = retryProbe.cookies;
          ct = (resp.headers.get('content-type') || '').toLowerCase();
          try {
            await resp.body?.cancel();
          } catch {}
        }
      }

      if ((resp.status !== 206 && !resp.ok) || ct.includes('text/html')) {
        return null;
      }

      const inferredMime = (() => {
        if (ct && !ct.includes('octet-stream') && !ct.includes('download') && ct.startsWith('video/')) {
          return resp.headers.get('content-type') || 'video/mp4';
        }
        if (/\.webm(?:$|\?)/i.test(finalUrl)) return 'video/webm';
        if (/\.m3u8(?:$|\?)/i.test(finalUrl)) return 'application/vnd.apple.mpegurl';
        if (/\.ts(?:$|\?)/i.test(finalUrl)) return 'video/mp2t';
        if (isBrowserPlayableVideoMime(ct, cd) || /\.(mp4|m4v|mov|mkv)(?:$|\?)/i.test(finalUrl)) {
          return 'video/mp4';
        }
        return ct || 'video/mp4';
      })();

      const totalSize =
        parseTotalSizeFromContentRange(resp.headers.get('content-range')) ||
        (resp.status === 200 && resp.headers.get('content-length')
          ? Number(resp.headers.get('content-length'))
          : null);

      const resolved: CachedDriveStream & { provider: string } = {
        resolvedUrl: finalUrl || targetUrl,
        cookies,
        contentType: inferredMime,
        totalSize: totalSize && Number.isFinite(totalSize) ? totalSize : null,
        supportsRange: resp.status === 206 || resp.headers.get('accept-ranges') === 'bytes',
        qualityLabel: 'original',
        provider,
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS
      };

      EXTERNAL_STREAM_CACHE.set(normalizedInput, resolved);
      return resolved;
    } finally {
      EXTERNAL_INFLIGHT_RESOLVES.delete(normalizedInput);
    }
  })();

  EXTERNAL_INFLIGHT_RESOLVES.set(normalizedInput, task);
  return task;
}

// Resolve Multi-Host Streaming Site URL metadata cleanly
app.get('/api/media/resolve-stream', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }
  const ctrl = new AbortController();
  try {
    const resolved = await resolveExternalVideoTarget(rawUrl, ctrl.signal);
    if (!resolved) {
      res.status(422).json({ error: 'stream_unresolvable' });
      return;
    }
    res.status(200).json({
      provider: resolved.provider,
      resolvedUrl: resolved.resolvedUrl,
      contentType: resolved.contentType,
      totalSize: resolved.totalSize,
      supportsRange: resolved.supportsRange,
      proxyUrl: `/api/media/proxy-stream?url=${encodeURIComponent(rawUrl)}`
    });
  } catch {
    res.status(502).json({ error: 'resolve_stream_failed' });
  }
});

// Stream-Ahead Prefetch Endpoint for External Streaming Sites
app.get('/api/media/proxy-stream/prefetch', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ ok: false, error: 'Missing url parameter' });
    return;
  }

  const rawStart = Number(req.query.start ?? INITIAL_RANGE_CHUNK_BYTES);
  const startByte = Number.isFinite(rawStart) && rawStart >= 0 ? Math.floor(rawStart) : INITIAL_RANGE_CHUNK_BYTES;
  const rawLength = Number(req.query.length ?? STREAM_AHEAD_PREFETCH_BYTES);
  const lengthBytes =
    Number.isFinite(rawLength) && rawLength > 0
      ? Math.min(Math.floor(rawLength), STREAM_AHEAD_PREFETCH_BYTES)
      : STREAM_AHEAD_PREFETCH_BYTES;

  const ctrl = new AbortController();
  try {
    const target = await resolveExternalVideoTarget(rawUrl, ctrl.signal);
    if (!target) {
      res.status(422).json({ ok: false, error: 'external_unstreamable' });
      return;
    }
    const streamKey = `ext:${crypto.createHash('sha1').update(normalizeExternalUrlForStream(rawUrl)).digest('hex')}`;
    const chunk = await prefetchDriveChunk(streamKey, target, startByte, lengthBytes);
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

// Universal HTTP 206 Range Proxy + 10 MB Stream-Ahead RAM Cache for Dropbox, Internet Archive, Streamable, OneDrive, R2, B2, CDN MP4s
app.all('/api/media/proxy-stream', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }

  const cacheKey = `ext:${crypto.createHash('sha1').update(normalizeExternalUrlForStream(rawUrl)).digest('hex')}`;
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', onClose);

  try {
    let target = await resolveExternalVideoTarget(rawUrl, controller.signal);
    if (!target) {
      res.status(422).json({ error: 'external_unstreamable', message: 'Could not resolve playable media stream.' });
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

    const isFullStream = req.query.full === '1';
    const incomingRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const parsedIncomingRange = parseByteRange(incomingRange);

    if (!isFullStream && parsedIncomingRange && target.supportsRange) {
      let cachedChunk = findCoveringStreamAheadChunk(cacheKey, parsedIncomingRange.start);
      if (!cachedChunk) {
        const inflight = findInflightStreamAheadPromise(cacheKey, parsedIncomingRange.start);
        if (inflight) cachedChunk = await inflight;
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
        res.off('close', onClose);
        res.end(sliceBuf);

        const nextChunkStart = requestedEnd + 1;
        if (!totalSize || nextChunkStart < totalSize) {
          void prefetchDriveChunk(cacheKey, target, nextChunkStart, STREAM_AHEAD_PREFETCH_BYTES);
        }
        return;
      }
    }

    const upstreamRange = target.supportsRange
      ? buildCappedRangeHeader(incomingRange, target.totalSize, isFullStream)
      : incomingRange;

    const reqHeaders: Record<string, string> = {};
    if (upstreamRange) reqHeaders.Range = upstreamRange;
    let fetchResult = await safeFetchFollowRedirects(
      target.resolvedUrl,
      reqHeaders,
      target.cookies,
      controller.signal,
      20000
    );

    if (!fetchResult) {
      res.status(403).json({ error: 'blocked_or_invalid_url' });
      return;
    }

    let upstream = fetchResult.response;
    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    if ((!upstream.ok && upstream.status !== 206) || ct.includes('text/html')) {
      try {
        await upstream.body?.cancel();
      } catch {}
      EXTERNAL_STREAM_CACHE.delete(normalizeExternalUrlForStream(rawUrl));
      target = await resolveExternalVideoTarget(rawUrl, controller.signal);
      if (!target) {
        res.status(422).json({ error: 'external_unstreamable' });
        return;
      }
      fetchResult = await safeFetchFollowRedirects(
        target.resolvedUrl,
        reqHeaders,
        target.cookies,
        controller.signal,
        20000
      );
      if (!fetchResult) {
        res.status(403).json({ error: 'blocked_or_invalid_url' });
        return;
      }
      upstream = fetchResult.response;
    }

    if (upstream.status === 416) {
      try {
        await upstream.body?.cancel();
      } catch {}
      res.status(416);
      res.setHeader('Content-Range', target.totalSize ? `bytes */${target.totalSize}` : 'bytes */*');
      res.end();
      return;
    }

    const finalCt = (upstream.headers.get('content-type') || '').toLowerCase();
    if ((!upstream.ok && upstream.status !== 206) || finalCt.includes('text/html')) {
      try {
        await upstream.body?.cancel();
      } catch {}
      res.status(upstream.status === 404 ? 404 : 422).json({ error: 'external_fetch_failed' });
      return;
    }

    res.status(upstream.status === 206 ? 206 : 200);
    res.setHeader(
      'Content-Type',
      !finalCt || finalCt.includes('octet-stream') ? target.contentType || 'video/mp4' : upstream.headers.get('content-type') || 'video/mp4'
    );
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
      const bounds = parseContentRangeBounds(contentRange);
      if (bounds) {
        if (bounds.total && !target.totalSize) target.totalSize = bounds.total;
        const nextStart = bounds.end + 1;
        const span = bounds.end - bounds.start + 1;
        if (target.supportsRange && span >= 256 * 1024 && (!bounds.total || nextStart < bounds.total)) {
          void prefetchDriveChunk(cacheKey, target, nextStart, STREAM_AHEAD_PREFETCH_BYTES);
        }
      }
    }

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
    if (!res.headersSent) res.status(502).json({ error: 'external_proxy_error' });
    else if (!res.writableEnded) res.end();
  }
});

// Adaptive HLS VOD Packager + Fast Segment/Manifest Proxies (FFmpeg + hls.js)
mountHlsVodRoutes(app, {
  port: PORT,
  validateSafePublicHttpUrl,
  safeFetchFollowRedirects
});

// Firestore Cloud-Chunk HTTP 206 Range Streamer (/api/media/cloud-stream/:fileId)
// Enables instant <0.5s playback + seeking for uploaded device videos stored in Firestore `cloudFiles`
const CLOUD_RAW_BYTES_PER_FULL_CHUNK = 337500; // 450,000 base64 chars -> 337,500 exact bytes per chunk

function evictCloudChunkRamIfNeeded(incomingBytes = 0): void {
  const now = Date.now();
  for (const [k, v] of CLOUD_CHUNK_DECODED_CACHE.entries()) {
    if (v.expiresAt <= now) {
      cloudChunkTotalRamBytes -= v.data.length;
      CLOUD_CHUNK_DECODED_CACHE.delete(k);
    }
  }
  while (cloudChunkTotalRamBytes + incomingBytes > CLOUD_CHUNK_MAX_RAM_BYTES && CLOUD_CHUNK_DECODED_CACHE.size > 0) {
    let oldestKey: string | null = null;
    let oldestTs = Infinity;
    for (const [k, v] of CLOUD_CHUNK_DECODED_CACHE.entries()) {
      if (v.lastAccessedAt < oldestTs) {
        oldestTs = v.lastAccessedAt;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    const rem = CLOUD_CHUNK_DECODED_CACHE.get(oldestKey);
    if (rem) {
      cloudChunkTotalRamBytes -= rem.data.length;
      CLOUD_CHUNK_DECODED_CACHE.delete(oldestKey);
    }
  }
  if (cloudChunkTotalRamBytes < 0) cloudChunkTotalRamBytes = 0;
}

async function fetchFirestoreDocFields(docId: string, signal: AbortSignal): Promise<Record<string, any> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/cloudFiles/${encodeURIComponent(docId)}`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, signal, 12000);
  if (!resp.ok) {
    try {
      await resp.body?.cancel();
    } catch {}
    return null;
  }
  const json = (await resp.json().catch(() => null)) as {
    fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number }>;
  } | null;
  return json?.fields || null;
}

async function getCloudChunkBuffer(fileId: string, idx: number, _signal?: AbortSignal): Promise<Buffer | null> {
  const cacheKey = `${fileId}:${idx}`;
  const cached = CLOUD_CHUNK_DECODED_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    cached.lastAccessedAt = Date.now();
    return cached.data;
  }

  const inflight = CLOUD_CHUNK_INFLIGHT.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const task = (async (): Promise<Buffer | null> => {
    try {
      const fields = await fetchFirestoreDocFields(`${fileId}_chunk_${idx}`, AbortSignal.timeout(12000));
      const b64 = fields?.data?.stringValue;
      if (!b64) return null;
      const buf = Buffer.from(b64, 'base64');
      evictCloudChunkRamIfNeeded(buf.length);
      CLOUD_CHUNK_DECODED_CACHE.set(cacheKey, {
        data: buf,
        lastAccessedAt: Date.now(),
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS
      });
      cloudChunkTotalRamBytes += buf.length;
      return buf;
    } catch {
      return null;
    } finally {
      CLOUD_CHUNK_INFLIGHT.delete(cacheKey);
    }
  })();

  CLOUD_CHUNK_INFLIGHT.set(cacheKey, task);
  return task;
}

function prewarmCloudChunks(fileId: string, totalChunks: number, fromIdx: number, count: number): void {
  const maxIdx = Math.min(totalChunks - 1, fromIdx + count - 1);
  for (let idx = Math.max(0, fromIdx); idx <= maxIdx; idx++) {
    const key = `${fileId}:${idx}`;
    if (!CLOUD_CHUNK_DECODED_CACHE.has(key) && !CLOUD_CHUNK_INFLIGHT.has(key)) {
      void getCloudChunkBuffer(fileId, idx);
    }
  }
}

app.all('/api/media/cloud-stream/:fileId', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{4,100}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid cloud file ID' });
    return;
  }

  const ctrl = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) ctrl.abort();
  };
  res.on('close', onClose);

  try {
    let meta = CLOUD_FILE_META_CACHE.get(fileId);
    if (!meta || meta.expiresAt <= Date.now()) {
      const fields = await fetchFirestoreDocFields(`${fileId}_meta`, ctrl.signal);
      if (!fields) {
        res.status(404).json({ error: 'cloud_file_not_found' });
        return;
      }
      const totalChunks = Number(fields.totalChunks?.integerValue || fields.totalChunks?.doubleValue || 1);
      const rawByteSize = Number(fields.byteSize?.integerValue || fields.byteSize?.doubleValue || 0);
      const mimeType =
        fields.mimeType?.stringValue ||
        (typeof req.query.mime === 'string' && req.query.mime) ||
        'video/mp4';

      let exactByteSize: number | null = rawByteSize > 0 ? rawByteSize : null;
      if (!exactByteSize && totalChunks > 0) {
        const lastBuf = await getCloudChunkBuffer(fileId, totalChunks - 1, ctrl.signal);
        if (lastBuf) {
          exactByteSize = (totalChunks - 1) * CLOUD_RAW_BYTES_PER_FULL_CHUNK + lastBuf.length;
        }
      }

      meta = {
        fileId,
        mimeType,
        totalChunks: Math.max(1, totalChunks),
        byteSize: exactByteSize,
        expiresAt: Date.now() + STREAM_CACHE_TTL_MS
      };
      CLOUD_FILE_META_CACHE.set(fileId, meta);
    }

    if (!meta.byteSize || meta.byteSize <= 0) {
      res.status(422).json({ error: 'cloud_file_size_unknown' });
      return;
    }

    if (req.method === 'HEAD') {
      res.status(200);
      res.setHeader('Content-Type', meta.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(meta.byteSize));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.end();
      return;
    }

    const totalSize = meta.byteSize;
    const incomingRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const parsedRange = parseByteRange(incomingRange);

    const startByte = parsedRange ? parsedRange.start : 0;
    if (startByte >= totalSize) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }

    const isFullStream = req.query.full === '1';
    const isOpenStartup = startByte === 0 && (!parsedRange || parsedRange.end === null);
    const maxSlice = isOpenStartup
      ? 2 * CLOUD_RAW_BYTES_PER_FULL_CHUNK
      : 12 * CLOUD_RAW_BYTES_PER_FULL_CHUNK;
    const requestedEnd =
      isFullStream && (!parsedRange || parsedRange.end === null)
        ? totalSize - 1
        : parsedRange && parsedRange.end !== null
        ? Math.min(totalSize - 1, parsedRange.end, isFullStream ? totalSize - 1 : startByte + maxSlice - 1)
        : Math.min(totalSize - 1, startByte + maxSlice - 1);

    if (isFullStream) {
      const responseLen = requestedEnd - startByte + 1;
      res.status(parsedRange ? 206 : 200);
      res.setHeader('Content-Type', meta.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      if (parsedRange) {
        res.setHeader('Content-Range', `bytes ${startByte}-${requestedEnd}/${totalSize}`);
      }
      res.setHeader('Content-Length', String(responseLen));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const startChunkIdx = Math.floor(startByte / CLOUD_RAW_BYTES_PER_FULL_CHUNK);
      const endChunkIdx = Math.min(
        meta.totalChunks - 1,
        Math.floor(requestedEnd / CLOUD_RAW_BYTES_PER_FULL_CHUNK)
      );
      for (let idx = startChunkIdx; idx <= endChunkIdx; idx++) {
        if (ctrl.signal.aborted || res.writableEnded) break;
        const buf = await getCloudChunkBuffer(fileId, idx, ctrl.signal);
        if (!buf) break;
        const chunkGlobalStart = idx * CLOUD_RAW_BYTES_PER_FULL_CHUNK;
        const sliceStart = Math.max(0, startByte - chunkGlobalStart);
        const sliceEnd = Math.min(buf.length - 1, requestedEnd - chunkGlobalStart);
        if (sliceEnd >= sliceStart && sliceStart < buf.length) {
          const ok = res.write(buf.subarray(sliceStart, sliceEnd + 1));
          if (!ok && !res.writableEnded && !ctrl.signal.aborted) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      }
      res.off('close', onClose);
      if (!res.writableEnded) res.end();
      return;
    }

    const startChunkIdx = Math.floor(startByte / CLOUD_RAW_BYTES_PER_FULL_CHUNK);
    const endChunkIdx = Math.floor(requestedEnd / CLOUD_RAW_BYTES_PER_FULL_CHUNK);

    const chunkIndices: number[] = [];
    for (let idx = startChunkIdx; idx <= Math.min(endChunkIdx, meta.totalChunks - 1); idx++) {
      chunkIndices.push(idx);
    }

    const chunkBuffers = await Promise.all(
      chunkIndices.map((idx) => getCloudChunkBuffer(fileId, idx, ctrl.signal))
    );

    const pieces: Buffer[] = [];
    for (let i = 0; i < chunkIndices.length; i++) {
      const idx = chunkIndices[i];
      const buf = chunkBuffers[i];
      if (!buf) {
        res.status(422).json({ error: 'cloud_chunk_missing', chunk: idx });
        return;
      }
      const chunkGlobalStart = idx * CLOUD_RAW_BYTES_PER_FULL_CHUNK;
      const chunkGlobalEnd = chunkGlobalStart + buf.length - 1;
      const sliceStart = Math.max(0, startByte - chunkGlobalStart);
      const sliceEnd = Math.min(buf.length - 1, requestedEnd - chunkGlobalStart);
      if (sliceEnd >= sliceStart && sliceStart < buf.length && chunkGlobalEnd >= startByte) {
        pieces.push(buf.subarray(sliceStart, sliceEnd + 1));
      }
    }

    // Background read-ahead: warm next 6 chunks + EOF moov chunks (when starting from 0)
    prewarmCloudChunks(fileId, meta.totalChunks, endChunkIdx + 1, 6);
    if (startChunkIdx === 0 && meta.totalChunks > 3) {
      prewarmCloudChunks(fileId, meta.totalChunks, Math.max(2, meta.totalChunks - 2), 2);
    }

    const combined = Buffer.concat(pieces);
    res.status(parsedRange || requestedEnd < totalSize - 1 ? 206 : 200);
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Range', `bytes ${startByte}-${startByte + combined.length - 1}/${totalSize}`);
    res.setHeader('Content-Length', String(combined.length));
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.off('close', onClose);
    res.end(combined);
  } catch {
    res.off('close', onClose);
    if (!res.headersSent) res.status(502).json({ error: 'cloud_stream_error' });
    else if (!res.writableEnded) res.end();
  }
});

// ============================================================================
// MULTI-CLOUD FREE-TIER PIECE SLICING & STREAMING MESH ROUTES
// ============================================================================

function parseDriveFileIdAndRk(rawUrlOrId: string): { fileId: string; resourceKey?: string } | null {
  const raw = rawUrlOrId.trim();
  if (/^[a-zA-Z0-9_-]{20,80}$/.test(raw)) {
    return { fileId: raw };
  }
  const rkMatch = raw.match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
  const resourceKey = rkMatch?.[1];
  const fileMatch = raw.match(/\/(?:file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) return { fileId: fileMatch[1], resourceKey };
  const mobileMatch = raw.match(/\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]+)/i);
  if (mobileMatch?.[1]) return { fileId: mobileMatch[1], resourceKey };
  const queryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (queryMatch?.[1] && /google|drive|usercontent/i.test(raw)) {
    return { fileId: queryMatch[1], resourceKey };
  }
  return null;
}

app.get('/api/mesh/platforms', (_req, res) => {
  res.status(200).json({
    platforms: getMultiCloudPlatformsStatus()
  });
});

app.get(['/api/media/mesh-status/:fileId', '/api/mesh/shard-status/:fileId'], async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!fileId || fileId.length < 4) {
    res.status(400).json({ error: 'Invalid file ID' });
    return;
  }
  const job = getShardJobProgress(fileId);
  const manifest = await loadMeshManifest(
    { projectId: FIREBASE_PROJECT_ID, databaseId: FIREBASE_DATABASE_ID },
    fileId
  );
  if (!manifest && !job) {
    res.status(200).json({ exists: false, meshId: makeMeshIdForFileId(fileId) });
    return;
  }
  res.status(200).json({
    exists: Boolean(manifest),
    meshId: manifest?.meshId || job?.meshId || makeMeshIdForFileId(fileId),
    status: manifest?.status || job?.status || 'unknown',
    streamUrl:
      manifest?.status === 'ready' ? `/api/media/mesh-stream/${manifest.meshId}` : undefined,
    totalBytes: manifest?.totalBytes || job?.totalBytes || 0,
    totalPieces: manifest?.totalPieces || job?.piecesStored || 0,
    platformsUsed: manifest?.platformsUsed || job?.platformsActive || [],
    aiPlan: manifest?.aiPlan || job?.aiPlan || null,
    job
  });
});

app.post('/api/mesh/shard-drive', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const rawFileId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : undefined;
  const sid = typeof body.sid === 'string' ? body.sid.trim() : undefined;

  const parsedDrive = parseDriveFileIdAndRk(rawFileId || rawUrl);
  const sourceFileId =
    parsedDrive?.fileId ||
    `url_${crypto.createHash('sha1').update(rawUrl || String(Date.now())).digest('hex').slice(0, 20)}`;

  if (!rawUrl && !parsedDrive) {
    res.status(400).json({ ok: false, error: 'Missing Drive URL or MP4 URL to shard.' });
    return;
  }

  const cfg = { projectId: FIREBASE_PROJECT_ID, databaseId: FIREBASE_DATABASE_ID };
  const existing = await loadMeshManifest(cfg, sourceFileId);
  if (existing && existing.status === 'ready' && existing.totalPieces > 0) {
    res.status(200).json({
      ok: true,
      alreadySharded: true,
      meshId: existing.meshId,
      streamUrl: `/api/media/mesh-stream/${existing.meshId}`,
      manifest: {
        meshId: existing.meshId,
        totalBytes: existing.totalBytes,
        totalPieces: existing.totalPieces,
        platformsUsed: existing.platformsUsed,
        aiPlan: existing.aiPlan
      }
    });
    return;
  }

  try {
    let resolvedFetchUrl = rawUrl;
    let resolvedHeaders: Record<string, string> = {};
    let resolvedMimeType = 'video/mp4';
    const accessToken = getOAuthTokenForSession(sid);
    let driveFailureReason: string | undefined;

    if (parsedDrive) {
      const target =
        (await resolveDriveStreamTarget(
          parsedDrive.fileId,
          parsedDrive.resourceKey,
          'raw',
          'original',
          accessToken
        )) ||
        (await resolveDriveStreamTarget(
          parsedDrive.fileId,
          parsedDrive.resourceKey,
          'smart',
          'auto',
          accessToken
        ));

      if (!target) {
        driveFailureReason = getCachedDriveFailureReason(parsedDrive.fileId) || 'quota_exceeded';
        res.status(422).json({
          ok: false,
          needsBrowserPush: true,
          fileId: parsedDrive.fileId,
          resourceKey: parsedDrive.resourceKey,
          reason: driveFailureReason,
          message:
            'Google Drive blocked Cloud Run datacenter fetch. Unlock with Google OAuth to slice from your browser IP into Multi-Cloud Pieces!'
        });
        return;
      }

      resolvedFetchUrl = target.resolvedUrl;
      resolvedMimeType = target.contentType || 'video/mp4';
      if (target.cookies) resolvedHeaders.Cookie = target.cookies;
      if (accessToken && resolvedFetchUrl.includes('googleapis.com')) {
        resolvedHeaders.Authorization = `Bearer ${accessToken}`;
      }
    } else {
      const ctrl = new AbortController();
      const extTarget = await resolveExternalVideoTarget(rawUrl, ctrl.signal);
      if (!extTarget) {
        res.status(422).json({
          ok: false,
          error: 'external_unresolvable',
          message: 'Could not read MP4 stream from that URL.'
        });
        return;
      }
      resolvedFetchUrl = extTarget.resolvedUrl;
      resolvedMimeType = extTarget.contentType || 'video/mp4';
      if (extTarget.cookies) resolvedHeaders.Cookie = extTarget.cookies;
    }

    const result = await shardStreamToMultiCloudMesh({
      cfg,
      sourceFileId,
      sourceUrl: rawUrl || `https://drive.google.com/file/d/${sourceFileId}/view`,
      title,
      resolvedFetchUrl,
      resolvedHeaders,
      resolvedMimeType,
      hasOAuth: Boolean(accessToken),
      driveFailureReason
    });

    res.status(200).json({
      ok: true,
      meshId: result.manifest.meshId,
      streamUrl: `/api/media/mesh-stream/${result.manifest.meshId}`,
      aiWarning: result.aiWarning,
      manifest: {
        meshId: result.manifest.meshId,
        totalBytes: result.manifest.totalBytes,
        totalPieces: result.manifest.totalPieces,
        platformsUsed: result.manifest.platformsUsed,
        aiPlan: result.aiPlan
      }
    });
  } catch (err) {
    const job = getShardJobProgress(sourceFileId);
    res.status(422).json({
      ok: false,
      needsBrowserPush: Boolean(parsedDrive),
      fileId: parsedDrive?.fileId,
      resourceKey: parsedDrive?.resourceKey,
      error: job?.errorCode || 'SHARD_FAILED',
      message: (err as Error)?.message || 'Failed to slice MP4 into multi-cloud pieces.'
    });
  }
});

app.post('/api/mesh/ingest-init', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const sourceFileId = String(body.sourceFileId || '').trim();
    if (!sourceFileId) {
      res.status(400).json({ ok: false, error: 'Missing sourceFileId' });
      return;
    }
    const result = await handleIngestInit(
      { projectId: FIREBASE_PROJECT_ID, databaseId: FIREBASE_DATABASE_ID },
      {
        sourceFileId,
        sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'video/mp4',
        totalBytes: Number(body.totalBytes || 0),
        totalPieces: Number(body.totalPieces || 0),
        pieceSize: Number(body.pieceSize || 337500)
      }
    );
    res.status(200).json({
      ok: true,
      meshId: result.manifest.meshId,
      streamUrl: `/api/media/mesh-stream/${result.manifest.meshId}`,
      platformsUsed: result.manifest.platformsUsed,
      aiPlan: result.aiPlan,
      aiWarning: result.aiWarning
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error)?.message || 'ingest_init_failed' });
  }
});

app.post('/api/mesh/ingest-piece', express.json({ limit: '1mb' }), async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const meshId = String(body.meshId || '').trim();
    const pieceIndex = Number(body.pieceIndex ?? -1);
    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
    if (!meshId || pieceIndex < 0 || !dataBase64) {
      res.status(400).json({ ok: false, error: 'Invalid piece payload' });
      return;
    }
    const out = await handleIngestPiece(
      { projectId: FIREBASE_PROJECT_ID, databaseId: FIREBASE_DATABASE_ID },
      { meshId, pieceIndex, dataBase64 }
    );
    res.status(200).json(out);
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error)?.message || 'ingest_piece_failed' });
  }
});

app.post('/api/mesh/ingest-complete', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const meshId = String(body.meshId || '').trim();
    if (!meshId) {
      res.status(400).json({ ok: false, error: 'Missing meshId' });
      return;
    }
    const manifest = await handleIngestComplete(
      { projectId: FIREBASE_PROJECT_ID, databaseId: FIREBASE_DATABASE_ID },
      {
        meshId,
        totalBytes: typeof body.totalBytes === 'number' ? body.totalBytes : undefined,
        totalPieces: typeof body.totalPieces === 'number' ? body.totalPieces : undefined
      }
    );
    res.status(200).json({
      ok: true,
      meshId: manifest.meshId,
      streamUrl: `/api/media/mesh-stream/${manifest.meshId}`,
      platformsUsed: manifest.platformsUsed,
      totalBytes: manifest.totalBytes,
      totalPieces: manifest.totalPieces
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error)?.message || 'ingest_complete_failed' });
  }
});

app.all('/api/media/mesh-stream/:meshId', (req, res) => {
  void handleMeshStreamRequest(
    { projectId: FIREBASE_PROJECT_ID, databaseId: FIREBASE_DATABASE_ID },
    req,
    res
  );
});

// ============================================================================
// DUAL-GEMINI API ROUTES (gemini-3.1-flash-lite + gemini-4-hydrogen)
// ============================================================================

app.get('/api/ai/manager-status', (_req, res) => {
  res.status(200).json({
    ...getDualGeminiManagerStatus(),
    multiCloudPlatforms: getMultiCloudPlatformsStatus(),
    streamInfra: {
      gdriveCachedStreams: GDRIVE_STREAM_CACHE.size,
      externalCachedStreams: EXTERNAL_STREAM_CACHE.size,
      streamAheadBytes: streamAheadTotalBytes,
      cloudChunkRamBytes: cloudChunkTotalRamBytes,
      activeOAuthSessions: GDRIVE_OAUTH_SESSIONS.size,
      recentDriveFailures: RECENT_DRIVE_FAILURES.slice(0, 10)
    }
  });
});

app.post('/api/ai/stream-orchestrate', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await orchestrateStreamRecoveryDualGemini({
      url: typeof body.url === 'string' ? body.url.slice(0, 500) : undefined,
      fileId: typeof body.fileId === 'string' ? body.fileId.slice(0, 120) : undefined,
      provider: typeof body.provider === 'string' ? body.provider.slice(0, 80) : undefined,
      errorReason: typeof body.errorReason === 'string' ? body.errorReason.slice(0, 200) : undefined,
      currentTier: typeof body.currentTier === 'number' ? body.currentTier : 0,
      hasOAuth: Boolean(body.hasOAuth),
      hasBackupMirror: Boolean(body.hasBackupMirror),
      effectiveNetwork:
        typeof body.effectiveNetwork === 'string' ? body.effectiveNetwork.slice(0, 20) : undefined,
      isTouchDevice: Boolean(body.isTouchDevice)
    });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof GeminiManagerError) {
      res.status(err.statusCode).json({
        error: err.code,
        message: err.message,
        model: err.model,
        configured: isGeminiConfigured()
      });
      return;
    }
    res.status(502).json({
      error: 'GEMINI_ORCHESTRATION_FAILED',
      message: (err as Error)?.message || 'Dual Gemini stream orchestration failed.',
      configured: isGeminiConfigured()
    });
  }
});

app.post('/api/ai/admin-analyze', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await runAdminSystemAuditDualGemini({
      totalMaterials: Number(body.totalMaterials || 0),
      driveMaterialsCount: Number(body.driveMaterialsCount || 0),
      nonDriveMaterialsCount: Number(body.nonDriveMaterialsCount || 0),
      telemetry: getDualGeminiManagerStatus(),
      recentDriveFailures: RECENT_DRIVE_FAILURES.slice(0, 12)
    });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof GeminiManagerError) {
      res.status(err.statusCode).json({
        error: err.code,
        message: err.message,
        model: err.model,
        configured: isGeminiConfigured()
      });
      return;
    }
    res.status(502).json({
      error: 'GEMINI_AUDIT_FAILED',
      message: (err as Error)?.message || 'Dual Gemini system audit failed.',
      configured: isGeminiConfigured()
    });
  }
});

// Background runtime & device-adaptive UX optimization endpoint (Dual-Gemini powered when GEMINI_API_KEY is active)
app.post('/api/bg/optimize-runtime', async (req, res) => {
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
    media: context.activeMaterialType ?? 'none',
    ai: isGeminiConfigured()
  });

  const cached = RUNTIME_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && errors.length === 0) {
    res.json(cached.data);
    return;
  }

  if (isGeminiConfigured()) {
    try {
      const aiProfile = await optimizeRuntimeDualGemini(device, context, errors);
      RUNTIME_CACHE.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: aiProfile
      });
      res.json(aiProfile);
      return;
    } catch (err) {
      const baseline = computeDeterministicRuntimeProfile(device, context, errors);
      res.json({
        ...baseline,
        aiPowered: false,
        aiStatus: 'error',
        aiError: err instanceof GeminiManagerError ? err.message : 'Gemini upstream error'
      });
      return;
    }
  }

  const profile = computeDeterministicRuntimeProfile(device, context, errors);
  RUNTIME_CACHE.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: profile
  });
  res.json({
    ...profile,
    aiPowered: false,
    aiStatus: 'unconfigured'
  });
});

// Background glitch / media playback / notes recovery endpoint (Dual-Gemini powered when GEMINI_API_KEY is active)
app.post('/api/bg/diagnose-glitch', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const category = String(body.category || 'runtime');
  const message = String(body.message || '').slice(0, 500);
  const metadata = (body.metadata || {}) as Record<string, unknown>;

  const diagKey = `${category}:${message}:${isGeminiConfigured()}`;
  const cached = DIAGNOSIS_CACHE.get(diagKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  if (isGeminiConfigured()) {
    try {
      const aiDiag = await diagnoseGlitchDualGemini(category, message, metadata);
      DIAGNOSIS_CACHE.set(diagKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: aiDiag
      });
      res.json(aiDiag);
      return;
    } catch (err) {
      const diagnosis = computeDeterministicGlitchDiagnosis(category, message);
      res.json({
        ...diagnosis,
        aiPowered: false,
        aiStatus: 'error',
        aiError: err instanceof GeminiManagerError ? err.message : 'Gemini upstream error'
      });
      return;
    }
  }

  const diagnosis = computeDeterministicGlitchDiagnosis(category, message);
  DIAGNOSIS_CACHE.set(diagKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: diagnosis
  });
  res.json({
    ...diagnosis,
    aiPowered: false,
    aiStatus: 'unconfigured'
  });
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
