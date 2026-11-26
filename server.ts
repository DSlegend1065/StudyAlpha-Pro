import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import net from 'node:net';
import dns from 'node:dns/promises';
import { Readable } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  GeminiManagerError,
  diagnoseGlitchDualGemini,
  getDualGeminiManagerStatus,
  isGeminiConfigured,
  optimizeRuntimeDualGemini,
  runAdminSystemAuditDualGemini
} from './server/dualGeminiManager.ts';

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
  _context: Record<string, unknown>,
  errors: unknown[]
): OptimizationProfile {
  const mem = typeof device.deviceMemoryGb === 'number' ? device.deviceMemoryGb : null;
  const cores = typeof device.hardwareConcurrency === 'number' ? device.hardwareConcurrency : 4;
  const effectiveType = String(device.effectiveType || '4g').toLowerCase();
  const saveData = Boolean(device.saveData);
  const prefersReducedMotion = Boolean(device.prefersReducedMotion);
  const slowNet = effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g';

  const isCalm =
    prefersReducedMotion ||
    saveData ||
    slowNet ||
    (mem !== null && mem <= 2) ||
    cores <= 2;

  const isFull =
    !isCalm &&
    cores >= 4 &&
    (mem === null || mem >= 4);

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
  if (category === 'media' || lower.includes('media') || lower.includes('iframe')) {
    return {
      recoveryAction: 'switch_direct_viewer',
      shouldDowngradeEffects: false,
      retryDelayMs: 600,
      rootCause: 'Embedded document viewer interrupted; open external link if needed'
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

// ============================================================================
// GOOGLE DRIVE CLOUD EXTRACTION, VERIFICATION & 206 RANGE STREAMING PIPELINE
// ============================================================================

const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const DRIVE_RK_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_REGEX = /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i;
const SAFE_CONFIRM_TOKEN_REGEX = /^[a-zA-Z0-9_.-]{1,128}$/;
const DRIVE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const DRIVE_CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB chunk cap for instant scrubbing
const STREAM_TICKET_TTL_MS = 30 * 60 * 1000;
const MAX_STREAM_TICKETS = 200;

interface DriveStreamTicketEntry {
  accessToken: string;
  email: string;
  expiresAt: number;
}

const DRIVE_STREAM_TICKETS = new Map<string, DriveStreamTicketEntry>();

interface DriveContainerProbe {
  containerFormat: 'mpegts' | 'mp4' | 'webm' | 'unknown';
  sizeBytes?: number;
  durationSec?: number;
  firstPtsSec?: number;
  patPmtPrefix?: Buffer;
  expiresAt: number;
}

const DRIVE_CONTAINER_CACHE = new Map<string, DriveContainerProbe>();
const DRIVE_CONTAINER_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_DRIVE_CONTAINER_CACHE = 200;

function getCachedDriveContainer(cacheKey: string): DriveContainerProbe | null {
  const entry = DRIVE_CONTAINER_CACHE.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    DRIVE_CONTAINER_CACHE.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCachedDriveContainer(cacheKey: string, value: Omit<DriveContainerProbe, 'expiresAt'>) {
  while (DRIVE_CONTAINER_CACHE.size >= MAX_DRIVE_CONTAINER_CACHE) {
    const oldest = DRIVE_CONTAINER_CACHE.keys().next().value;
    if (!oldest) break;
    DRIVE_CONTAINER_CACHE.delete(oldest);
  }
  DRIVE_CONTAINER_CACHE.set(cacheKey, {
    ...value,
    expiresAt: Date.now() + DRIVE_CONTAINER_CACHE_TTL_MS
  });
}

function findTsSyncOffset(buf: Buffer): number {
  const limit = Math.min(buf.length - 564, 2048);
  for (let i = 0; i <= limit; i++) {
    if (buf[i] === 0x47 && buf[i + 188] === 0x47 && buf[i + 376] === 0x47 && buf[i + 564] === 0x47) {
      return i;
    }
  }
  return -1;
}

function parseTsPatPmtAndPts(buf: Buffer): {
  isMpegTs: boolean;
  firstPtsSec: number | null;
  lastPtsSec: number | null;
  patPmtPrefix?: Buffer;
} {
  const syncOffset = findTsSyncOffset(buf);
  if (syncOffset < 0) {
    return { isMpegTs: false, firstPtsSec: null, lastPtsSec: null };
  }

  let firstPts: number | null = null;
  let lastPts: number | null = null;
  let patPacket: Buffer | null = null;
  let pmtPacket: Buffer | null = null;
  let pmtPid: number | null = null;

  for (let i = syncOffset; i + 188 <= buf.length; i += 188) {
    if (buf[i] !== 0x47) continue;
    const pusi = (buf[i + 1] & 0x40) !== 0;
    const pid = ((buf[i + 1] & 0x1f) << 8) | buf[i + 2];
    const afc = (buf[i + 3] >> 4) & 0x03;
    let pos = i + 4;
    if (afc === 0 || afc === 2) continue;
    if (afc === 3) {
      const afLen = buf[pos];
      pos += 1 + afLen;
    }
    if (pos >= i + 188) continue;

    // Capture first PAT packet (PID 0x0000) and derive PMT PID
    if (pid === 0x0000 && pusi && !patPacket) {
      patPacket = Buffer.from(buf.subarray(i, i + 188));
      const pointer = buf[pos];
      const tableStart = pos + 1 + pointer;
      if (tableStart + 12 <= i + 188 && buf[tableStart] === 0x00) {
        const secLen = ((buf[tableStart + 1] & 0x0f) << 8) | buf[tableStart + 2];
        const progStart = tableStart + 8;
        const progEnd = Math.min(i + 188, tableStart + 3 + secLen - 4);
        for (let p = progStart; p + 4 <= progEnd; p += 4) {
          const progNum = (buf[p] << 8) | buf[p + 1];
          const candPid = ((buf[p + 2] & 0x1f) << 8) | buf[p + 3];
          if (progNum !== 0 && candPid > 0) {
            pmtPid = candPid;
            break;
          }
        }
      }
    } else if (pmtPid !== null && pid === pmtPid && pusi && !pmtPacket) {
      pmtPacket = Buffer.from(buf.subarray(i, i + 188));
    }

    if (pusi && pos + 14 <= i + 188) {
      if (buf[pos] === 0x00 && buf[pos + 1] === 0x00 && buf[pos + 2] === 0x01) {
        const streamId = buf[pos + 3];
        if (streamId >= 0xc0 && streamId <= 0xef) {
          const ptsDtsFlags = (buf[pos + 7] >> 6) & 0x03;
          if (ptsDtsFlags >= 2) {
            const p0 = buf[pos + 9];
            const p1 = buf[pos + 10];
            const p2 = buf[pos + 11];
            const p3 = buf[pos + 12];
            const p4 = buf[pos + 13];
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

  const patPmtPrefix =
    patPacket && pmtPacket ? Buffer.concat([patPacket, pmtPacket]) : undefined;

  return {
    isMpegTs: true,
    firstPtsSec: firstPts !== null ? firstPts / 90000 : null,
    lastPtsSec: lastPts !== null ? lastPts / 90000 : null,
    patPmtPrefix
  };
}

function findTsSeekPacket(
  buf: Buffer,
  windowStartByte: number
): { startByte: number; ptsSec: number | null } {
  const syncOffset = findTsSyncOffset(buf);
  if (syncOffset < 0) {
    return { startByte: windowStartByte, ptsSec: null };
  }

  let firstVideoPes: { offset: number; ptsSec: number | null } | null = null;
  let firstKeyframe: { offset: number; ptsSec: number | null } | null = null;

  for (let i = syncOffset; i + 188 <= buf.length; i += 188) {
    if (buf[i] !== 0x47) continue;
    const pusi = (buf[i + 1] & 0x40) !== 0;
    const afc = (buf[i + 3] >> 4) & 0x03;
    let pos = i + 4;
    let hasRandomAccess = false;
    if (afc === 0 || afc === 2) continue;
    if (afc === 3) {
      const afLen = buf[pos];
      if (afLen >= 1 && pos + 1 < i + 188) {
        hasRandomAccess = (buf[pos + 1] & 0x40) !== 0;
      }
      pos += 1 + afLen;
    }
    if (!pusi || pos + 14 > i + 188) continue;
    if (buf[pos] === 0x00 && buf[pos + 1] === 0x00 && buf[pos + 2] === 0x01) {
      const streamId = buf[pos + 3];
      if (streamId >= 0xe0 && streamId <= 0xef) {
        let ptsSec: number | null = null;
        const ptsDtsFlags = (buf[pos + 7] >> 6) & 0x03;
        if (ptsDtsFlags >= 2) {
          const p0 = buf[pos + 9];
          const p1 = buf[pos + 10];
          const p2 = buf[pos + 11];
          const p3 = buf[pos + 12];
          const p4 = buf[pos + 13];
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
          const pesHeaderLen = buf[pos + 8] || 0;
          const payloadStart = pos + 9 + pesHeaderLen;
          for (let k = payloadStart; k + 4 < i + 188; k++) {
            if (buf[k] === 0x00 && buf[k + 1] === 0x00 && buf[k + 2] === 0x01) {
              const nalType = buf[k + 3] & 0x1f;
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

function clampDriveRangeHeader(incomingRange: string, method: 'GET' | 'HEAD'): string {
  const trimmed = (incomingRange || '').trim();
  if (!trimmed || !RANGE_HEADER_REGEX.test(trimmed)) {
    return method === 'GET' ? `bytes=0-${DRIVE_CHUNK_SIZE_BYTES - 1}` : 'bytes=0-';
  }
  const singleMatch = trimmed.match(/^bytes=(\d+)-(\d*)$/i);
  if (!singleMatch) return trimmed;
  const start = Number(singleMatch[1]);
  if (!Number.isFinite(start) || start < 0) {
    return method === 'GET' ? `bytes=0-${DRIVE_CHUNK_SIZE_BYTES - 1}` : 'bytes=0-';
  }
  if (!singleMatch[2]) {
    if (method !== 'GET') return `bytes=${start}-`;
    return `bytes=${start}-${start + DRIVE_CHUNK_SIZE_BYTES - 1}`;
  }
  const requestedEnd = Number(singleMatch[2]);
  if (!Number.isFinite(requestedEnd) || requestedEnd < start) {
    return `bytes=${start}-${start + DRIVE_CHUNK_SIZE_BYTES - 1}`;
  }
  const cappedEnd = Math.min(requestedEnd, start + DRIVE_CHUNK_SIZE_BYTES - 1);
  return `bytes=${start}-${cappedEnd}`;
}

function pruneExpiredDriveTickets() {
  const now = Date.now();
  for (const [key, entry] of DRIVE_STREAM_TICKETS.entries()) {
    if (entry.expiresAt <= now) {
      DRIVE_STREAM_TICKETS.delete(key);
    }
  }
  while (DRIVE_STREAM_TICKETS.size > MAX_STREAM_TICKETS) {
    const oldestKey = DRIVE_STREAM_TICKETS.keys().next().value;
    if (!oldestKey) break;
    DRIVE_STREAM_TICKETS.delete(oldestKey);
  }
}

function getBearerTokenFromReq(req: express.Request): string {
  const raw = String(req.headers.authorization || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  const token = raw.slice(7).trim();
  return token.length >= 20 && token.length <= 4096 ? token : '';
}

function extractDriveIdAndKeyFromAnyLink(input: string): { fileId: string; resourceKey: string } {
  const cleaned = String(input || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'<(\s]+|["'>)\s]+$/g, '');
  if (!cleaned) return { fileId: '', resourceKey: '' };

  if (DRIVE_FILE_ID_REGEX.test(cleaned) && !cleaned.includes('/') && !cleaned.includes('.')) {
    return { fileId: cleaned, resourceKey: '' };
  }

  if (/\/folders\//i.test(cleaned)) {
    return { fileId: '', resourceKey: '' };
  }

  const rkMatch = cleaned.match(/[?&](?:resourcekey|rk)=([a-zA-Z0-9_-]{1,80})/i);
  const resourceKey = rkMatch?.[1] && DRIVE_RK_REGEX.test(rkMatch[1]) ? rkMatch[1] : '';

  const patterns = [
    /googleapis\.com\/drive\/v3\/files\/([a-zA-Z0-9_-]{10,80})/i,
    /\/(?:file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,80})/i,
    /\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]{10,80})/i,
    /\/d\/([a-zA-Z0-9_-]{25,80})/i,
    /[?&]id=([a-zA-Z0-9_-]{10,80})/i
  ];

  for (const pattern of patterns) {
    const match = cleaned.match(pattern);
    if (match?.[1] && DRIVE_FILE_ID_REGEX.test(match[1])) {
      return { fileId: match[1], resourceKey };
    }
  }

  return { fileId: '', resourceKey: '' };
}

function setStreamCorsHeaders(
  res: express.Response,
  req?: express.Request,
  isAuthenticated = false
) {
  if (isAuthenticated) {
    const reqOrigin = String(req?.headers.origin || '').trim();
    const publicOrigin = req ? getRequestPublicOrigin(req) : '';
    if (reqOrigin && publicOrigin && reqOrigin === publicOrigin) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-TS-Start-Seconds, X-TS-Duration-Seconds'
  );
  res.setHeader('Vary', 'Origin, Range');
}

function isBinaryMediaUpstream(response: Response): boolean {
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

function isBinaryPdfUpstream(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }
  return ct.includes('application/pdf') || ct.includes('octet-stream') || ct.includes('x-pdf');
}

function extractSetCookieHeader(headers: Headers): string {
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

function extractConfirmHtmlToken(html: string, name: string): string {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mA = html.match(new RegExp(`<input[^>]+name=["']${esc}["'][^>]+value=["']([^"']+)["']`, 'i'));
  const mB = html.match(new RegExp(`<input[^>]+value=["']([^"']+)["'][^>]+name=["']${esc}["']`, 'i'));
  const mQ = html.match(new RegExp(`[?&](?:amp;)?${esc}=([a-zA-Z0-9_.-]{1,128})`, 'i'));
  const raw = (mA?.[1] || mB?.[1] || mQ?.[1] || '').trim();
  return SAFE_CONFIRM_TOKEN_REGEX.test(raw) ? raw : '';
}

function extractFormHiddenInputs(html: string): Record<string, string> {
  const params: Record<string, string> = {};
  const inputRegex = /<input\b[^>]*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = inputRegex.exec(html)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = tag.match(/\bname=["']([a-zA-Z0-9_.-]{1,40})["']/i);
    const valMatch = tag.match(/\bvalue=["']([^"']{1,128})["']/i);
    if (nameMatch?.[1] && valMatch?.[1] && SAFE_CONFIRM_TOKEN_REGEX.test(valMatch[1])) {
      params[nameMatch[1]] = valMatch[1];
    }
  }
  return params;
}

function isGoogleLoginOrAccessHtml(html: string, finalUrl?: string): boolean {
  if (finalUrl && /accounts\.google\.com/i.test(finalUrl)) return true;
  return /ServiceLogin|accounts\.google\.com\/v3\/signin|You need access|Request access/i.test(html);
}

async function readBoundedConfirmHtml(response: Response, maxBytes: number): Promise<string> {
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
    // Ignore abort cleanly
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
  return text;
}

function buildPublicDriveDownloadUrl(host: 'usercontent' | 'docs', params: Record<string, string>): string {
  const base =
    host === 'docs'
      ? 'https://docs.google.com/uc'
      : 'https://drive.usercontent.google.com/download';
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) query.set(k, v);
  }
  return `${base}?${query.toString()}`;
}

async function fetchPublicDriveStream(
  fileId: string,
  resourceKey: string,
  rangeHeader: string,
  method: 'GET' | 'HEAD',
  signal: AbortSignal,
  acceptPdf = false
): Promise<{ response: Response; authRequired: boolean }> {
  const isValidUpstream = acceptPdf ? isBinaryPdfUpstream : isBinaryMediaUpstream;
  const effectiveMethod: 'GET' = 'GET';
  const effectiveRange = method === 'HEAD' ? 'bytes=0-0' : rangeHeader;
  const baseHeaders: Record<string, string> = {
    'User-Agent': DRIVE_USER_AGENT,
    Accept: '*/*',
    Range: effectiveRange
  };

  const primaryUrl = buildPublicDriveDownloadUrl('usercontent', {
    id: fileId,
    export: 'download',
    confirm: 't',
    resourcekey: resourceKey
  });

  const firstResp = await fetch(primaryUrl, {
    method: effectiveMethod,
    redirect: 'follow',
    headers: baseHeaders,
    signal
  });

  if (isValidUpstream(firstResp)) {
    return { response: firstResp, authRequired: false };
  }

  if (firstResp.status === 416 && method === 'GET') {
    try {
      await firstResp.body?.cancel();
    } catch {}
    const openResp = await fetch(primaryUrl, {
      method: effectiveMethod,
      redirect: 'follow',
      headers: { ...baseHeaders, Range: 'bytes=0-' },
      signal
    });
    if (isValidUpstream(openResp)) {
      return { response: openResp, authRequired: false };
    }
    try {
      await openResp.body?.cancel();
    } catch {}
  }

  let confirm = 't';
  let uuid = '';
  let at = '';
  let extraFormParams: Record<string, string> = {};
  let authRequired = firstResp.status === 401 || firstResp.status === 403;
  const cookies = extractSetCookieHeader(firstResp.headers);
  const ct = (firstResp.headers.get('content-type') || '').toLowerCase();

  if (ct.includes('text/html')) {
    const html = await readBoundedConfirmHtml(firstResp, MAX_CONFIRM_HTML_BYTES);
    if (isGoogleLoginOrAccessHtml(html, firstResp.url)) {
      authRequired = true;
    }
    extraFormParams = extractFormHiddenInputs(html);
    confirm = extraFormParams.confirm || extractConfirmHtmlToken(html, 'confirm') || 't';
    uuid = extraFormParams.uuid || extractConfirmHtmlToken(html, 'uuid');
    at = extraFormParams.at || extractConfirmHtmlToken(html, 'at');
  } else {
    try {
      await firstResp.body?.cancel();
    } catch {}
  }

  if (uuid || at || cookies || confirm !== 't') {
    const retryHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
    const confirmedResp = await fetch(
      buildPublicDriveDownloadUrl('usercontent', {
        ...extraFormParams,
        id: fileId,
        export: 'download',
        confirm,
        uuid,
        at,
        resourcekey: resourceKey
      }),
      { method: effectiveMethod, redirect: 'follow', headers: retryHeaders, signal }
    );
    if (isValidUpstream(confirmedResp)) {
      return { response: confirmedResp, authRequired: false };
    }
    if (confirmedResp.status === 401 || confirmedResp.status === 403) authRequired = true;
    try {
      await confirmedResp.body?.cancel();
    } catch {}
  }

  const fbHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
  const fbResp = await fetch(
    buildPublicDriveDownloadUrl('docs', {
      export: 'download',
      confirm,
      id: fileId,
      resourcekey: resourceKey
    }),
    { method: effectiveMethod, redirect: 'follow', headers: fbHeaders, signal }
  );
  if (isValidUpstream(fbResp)) {
    return { response: fbResp, authRequired: false };
  }
  if (fbResp.status === 401 || fbResp.status === 403) authRequired = true;

  const fbCt = (fbResp.headers.get('content-type') || '').toLowerCase();
  const merged = [cookies, extractSetCookieHeader(fbResp.headers)].filter(Boolean).join('; ');
  if (fbCt.includes('text/html')) {
    const html = await readBoundedConfirmHtml(fbResp, MAX_CONFIRM_HTML_BYTES);
    if (isGoogleLoginOrAccessHtml(html, fbResp.url)) {
      authRequired = true;
    }
    const nextExtra = extractFormHiddenInputs(html);
    const nextConfirm = nextExtra.confirm || extractConfirmHtmlToken(html, 'confirm') || 't';
    const nextUuid = nextExtra.uuid || extractConfirmHtmlToken(html, 'uuid');
    const nextAt = nextExtra.at || extractConfirmHtmlToken(html, 'at');
    const finalHeaders = merged ? { ...baseHeaders, Cookie: merged } : baseHeaders;
    const finalResp = await fetch(
      buildPublicDriveDownloadUrl(nextUuid ? 'usercontent' : 'docs', {
        ...nextExtra,
        id: fileId,
        export: 'download',
        confirm: nextConfirm,
        uuid: nextUuid,
        at: nextAt,
        resourcekey: resourceKey
      }),
      { method: effectiveMethod, redirect: 'follow', headers: finalHeaders, signal }
    );
    if (finalResp.status === 401 || finalResp.status === 403) authRequired = true;
    return { response: finalResp, authRequired };
  }

  return { response: fbResp, authRequired };
}

function getRequestPublicOrigin(req: express.Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]?.trim();
  return host ? `${proto}://${host}` : '';
}

async function fetchDriveRangeBuffer(
  fileId: string,
  resourceKey: string,
  authToken: string,
  startByte: number,
  endByte: number,
  signal: AbortSignal
): Promise<{ buffer: Buffer; totalSizeBytes?: number } | null> {
  const rangeHeader = `bytes=${Math.max(0, startByte)}-${Math.max(startByte, endByte)}`;
  let resp: Response | null = null;

  if (authToken) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${authToken}`,
      Range: rangeHeader,
      Accept: '*/*'
    };
    if (resourceKey) {
      headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
    }
    const r = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      { method: 'GET', headers, signal }
    );
    if (r.ok && isBinaryMediaUpstream(r)) {
      resp = r;
    } else {
      try {
        await r.body?.cancel();
      } catch {}
    }
  }

  const serverDriveApiKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
  if (!resp && serverDriveApiKey) {
    const headers: Record<string, string> = { Range: rangeHeader, Accept: '*/*' };
    if (resourceKey) {
      headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
    }
    const r = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(serverDriveApiKey)}`,
      { method: 'GET', headers, signal }
    );
    if (r.ok && isBinaryMediaUpstream(r)) {
      resp = r;
    } else {
      try {
        await r.body?.cancel();
      } catch {}
    }
  }

  if (!resp) {
    const pub = await fetchPublicDriveStream(fileId, resourceKey, rangeHeader, 'GET', signal);
    if (isBinaryMediaUpstream(pub.response)) {
      resp = pub.response;
    } else {
      try {
        await pub.response.body?.cancel();
      } catch {}
    }
  }

  if (!resp) return null;
  const cr = resp.headers.get('content-range') || '';
  const totalMatch = cr.match(/\/(\d+)$/);
  const totalSizeBytes = totalMatch?.[1] ? Number(totalMatch[1]) : undefined;
  const arr = await resp.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    totalSizeBytes: Number.isFinite(totalSizeBytes) ? totalSizeBytes : undefined
  };
}

async function probeDriveContainerInfo(
  fileId: string,
  resourceKey: string,
  authToken: string,
  signal: AbortSignal
): Promise<Omit<DriveContainerProbe, 'expiresAt'> | null> {
  const cacheKey = `${fileId}:${resourceKey || ''}`;
  const cached = getCachedDriveContainer(cacheKey);
  if (cached) {
    return {
      containerFormat: cached.containerFormat,
      sizeBytes: cached.sizeBytes,
      durationSec: cached.durationSec,
      firstPtsSec: cached.firstPtsSec,
      patPmtPrefix: cached.patPmtPrefix
    };
  }

  const head = await fetchDriveRangeBuffer(fileId, resourceKey, authToken, 0, 65535, signal);
  if (!head || head.buffer.length < 16) return null;

  const tsInfo = parseTsPatPmtAndPts(head.buffer);
  if (!tsInfo.isMpegTs) {
    const isMp4 = head.buffer.subarray(4, 16).toString('latin1').includes('ftyp');
    const isWebm =
      head.buffer[0] === 0x1a &&
      head.buffer[1] === 0x45 &&
      head.buffer[2] === 0xdf &&
      head.buffer[3] === 0xa3;
    const probeResult: Omit<DriveContainerProbe, 'expiresAt'> = {
      containerFormat: isMp4 ? 'mp4' : isWebm ? 'webm' : 'unknown',
      sizeBytes: head.totalSizeBytes
    };
    setCachedDriveContainer(cacheKey, probeResult);
    return probeResult;
  }

  let durationSec: number | undefined;
  if (
    head.totalSizeBytes &&
    head.totalSizeBytes > 131072 &&
    tsInfo.firstPtsSec !== null
  ) {
    const tailStart = Math.max(0, head.totalSizeBytes - 131072);
    const tail = await fetchDriveRangeBuffer(
      fileId,
      resourceKey,
      authToken,
      tailStart,
      head.totalSizeBytes - 1,
      signal
    ).catch(() => null);
    if (tail && tail.buffer.length >= 188) {
      const tailTs = parseTsPatPmtAndPts(tail.buffer);
      if (tailTs.lastPtsSec !== null && tailTs.lastPtsSec > tsInfo.firstPtsSec) {
        durationSec = Math.round((tailTs.lastPtsSec - tsInfo.firstPtsSec) * 100) / 100;
      }
    }
  }

  const probeResult: Omit<DriveContainerProbe, 'expiresAt'> = {
    containerFormat: 'mpegts',
    sizeBytes: head.totalSizeBytes,
    durationSec,
    firstPtsSec: tsInfo.firstPtsSec ?? undefined,
    patPmtPrefix: tsInfo.patPmtPrefix
  };
  setCachedDriveContainer(cacheKey, probeResult);
  return probeResult;
}

// Mint a short-lived opaque stream ticket from an authenticated client-side Google Drive Bearer token
app.post('/api/drive/stream-session', async (req, res) => {
  const accessToken = getBearerTokenFromReq(req);
  if (!accessToken) {
    res.status(401).json({ ok: false, error: 'MISSING_DRIVE_TOKEN' });
    return;
  }

  try {
    const aboutResp = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!aboutResp.ok) {
      res.status(401).json({ ok: false, error: 'INVALID_DRIVE_TOKEN' });
      return;
    }
    const aboutData = (await aboutResp.json()) as {
      user?: { emailAddress?: string; displayName?: string };
    };
    const email = String(aboutData?.user?.emailAddress || '').trim();

    pruneExpiredDriveTickets();
    const ticket = crypto.randomBytes(32).toString('base64url');
    DRIVE_STREAM_TICKETS.set(ticket, {
      accessToken,
      email,
      expiresAt: Date.now() + STREAM_TICKET_TTL_MS
    });

    res.status(200).json({
      ok: true,
      ticket,
      email,
      expiresInSec: Math.floor(STREAM_TICKET_TTL_MS / 1000)
    });
  } catch {
    res.status(502).json({ ok: false, error: 'DRIVE_AUTH_CHECK_FAILED' });
  }
});

app.delete('/api/drive/stream-session', (req, res) => {
  const ticket = String(req.query.ticket || (req.body as { ticket?: string })?.ticket || '').trim();
  if (ticket) {
    DRIVE_STREAM_TICKETS.delete(ticket);
  }
  res.status(200).json({ ok: true });
});

// Step 1 & 2: Extract Drive File ID from ANY clicked link format, verify on Google Drive Cloud, and return ready stream URL
app.post('/api/drive/resolve', async (req, res) => {
  const body = (req.body || {}) as { url?: string; ticket?: string };
  const rawUrl = String(body.url || '').trim();
  if (!rawUrl || rawUrl.length > 2048) {
    res.status(400).json({ ok: false, error: 'INVALID_URL', message: 'Provide a valid Google Drive link or file ID.' });
    return;
  }

  const { fileId, resourceKey } = extractDriveIdAndKeyFromAnyLink(rawUrl);
  if (!fileId) {
    res.status(400).json({
      ok: false,
      error: 'UNSUPPORTED_DRIVE_LINK',
      message: 'Could not extract a Google Drive file ID from this link.'
    });
    return;
  }

  const bearerToken = getBearerTokenFromReq(req);
  let activeTicket = String(body.ticket || '').trim();
  let effectiveToken = bearerToken;
  let accountEmail = '';

  pruneExpiredDriveTickets();
  if (activeTicket && DRIVE_STREAM_TICKETS.has(activeTicket)) {
    const entry = DRIVE_STREAM_TICKETS.get(activeTicket)!;
    if (!effectiveToken) effectiveToken = entry.accessToken;
    accountEmail = entry.email;
  } else {
    activeTicket = '';
  }

  let fileMeta: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    thumbnailLink?: string;
    width?: number;
    height?: number;
    durationMillis?: string;
  } | null = null;
  let authenticated = false;
  let metaWarning = '';

  if (effectiveToken) {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${effectiveToken}`
      };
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

        if (!activeTicket) {
          if (!accountEmail) {
            try {
              const aboutResp = await fetch(
                'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
                { headers: { Authorization: `Bearer ${effectiveToken}` } }
              );
              if (aboutResp.ok) {
                const about = (await aboutResp.json()) as { user?: { emailAddress?: string } };
                accountEmail = String(about?.user?.emailAddress || '');
              }
            } catch {}
          }
          activeTicket = crypto.randomBytes(32).toString('base64url');
          DRIVE_STREAM_TICKETS.set(activeTicket, {
            accessToken: effectiveToken,
            email: accountEmail,
            expiresAt: Date.now() + STREAM_TICKET_TTL_MS
          });
        }
      } else if (metaResp.status === 401) {
        metaWarning = 'Google Drive session expired. Please sign in with Google again.';
      } else if (metaResp.status === 403 || metaResp.status === 404) {
        metaWarning = 'File not found in signed-in Google Drive; attempting public stream fallback.';
      }
    } catch {
      metaWarning = 'Could not verify file metadata via Google Drive API; using direct stream.';
    }
  }

  const publicStreamParams = new URLSearchParams({ id: fileId });
  if (resourceKey) publicStreamParams.set('rk', resourceKey);

  const streamParams = new URLSearchParams(publicStreamParams);
  if (activeTicket && authenticated) streamParams.set('ticket', activeTicket);

  const relativeStreamUrl = `/api/drive/stream?${streamParams.toString()}`;
  const publicRelativeStreamUrl = `/api/drive/stream?${publicStreamParams.toString()}`;
  const origin = getRequestPublicOrigin(req);
  const absoluteStreamUrl = origin ? `${origin}${relativeStreamUrl}` : relativeStreamUrl;
  const publicAbsoluteStreamUrl = origin
    ? `${origin}${publicRelativeStreamUrl}`
    : publicRelativeStreamUrl;

  const probeCtrl = new AbortController();
  const probeTimer = setTimeout(() => probeCtrl.abort(), 5500);
  const containerProbe = await probeDriveContainerInfo(
    fileId,
    resourceKey,
    effectiveToken,
    probeCtrl.signal
  ).catch(() => null);
  clearTimeout(probeTimer);

  res.status(200).json({
    ok: true,
    fileId,
    resourceKey: resourceKey || undefined,
    authenticated,
    supportsTranscode: true,
    accountEmail: accountEmail || undefined,
    ticket: authenticated ? activeTicket : undefined,
    file: fileMeta,
    containerFormat: containerProbe?.containerFormat,
    sizeBytes: containerProbe?.sizeBytes,
    durationSec: containerProbe?.durationSec,
    firstPtsSec: containerProbe?.firstPtsSec,
    warning: metaWarning || undefined,
    streamUrl: relativeStreamUrl,
    absoluteStreamUrl,
    onlinePlayerCloudUrl: 'https://onlineplayer.app/en/cloud-player',
    onlinePlayerAutoloadUrl: origin
      ? `https://onlineplayer.app/en/player?autoload=${encodeURIComponent(publicAbsoluteStreamUrl)}&theme=dark`
      : 'https://onlineplayer.app/en/cloud-player'
  });
});

// Fast MPEG-TS IDR Keyframe Seek Resolver (sub-second scrubbing across huge .ts Drive lectures)
app.get('/api/drive/ts-seek', async (req, res) => {
  const fileId = String(req.query.id || '').trim();
  const resourceKey = String(req.query.rk || '').trim();
  const ticket = String(req.query.ticket || '').trim();
  const targetSec = Math.max(0, Number(req.query.targetSec || 0));
  setStreamCorsHeaders(res, req, Boolean(ticket || getBearerTokenFromReq(req)));

  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    res.status(400).json({ ok: false, error: 'INVALID_FILE_ID' });
    return;
  }

  pruneExpiredDriveTickets();
  const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
  const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);
  const abortCtrl = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) abortCtrl.abort();
  });

  try {
    const info = await probeDriveContainerInfo(fileId, resourceKey, authToken, abortCtrl.signal);
    if (!info || info.containerFormat !== 'mpegts' || !info.sizeBytes || !info.durationSec) {
      res.status(200).json({
        ok: true,
        startByte: 0,
        actualStartSec: 0,
        durationSec: info?.durationSec || 0
      });
      return;
    }

    if (targetSec <= 1.5) {
      res.status(200).json({
        ok: true,
        startByte: 0,
        actualStartSec: 0,
        durationSec: info.durationSec
      });
      return;
    }

    const ratio = Math.max(0, Math.min(0.995, targetSec / info.durationSec));
    const approxByte = Math.floor((ratio * info.sizeBytes) / 188) * 188;
    const windowEnd = Math.min(info.sizeBytes - 1, approxByte + 262143);
    const slice = await fetchDriveRangeBuffer(
      fileId,
      resourceKey,
      authToken,
      approxByte,
      windowEnd,
      abortCtrl.signal
    );

    if (!slice) {
      res.status(200).json({
        ok: true,
        startByte: approxByte,
        actualStartSec: targetSec,
        durationSec: info.durationSec
      });
      return;
    }

    const found = findTsSeekPacket(slice.buffer, approxByte);
    const actualStartSec =
      found.ptsSec !== null && info.firstPtsSec !== undefined
        ? Math.max(0, Math.round((found.ptsSec - info.firstPtsSec) * 100) / 100)
        : targetSec;

    res.status(200).json({
      ok: true,
      startByte: found.startByte,
      actualStartSec,
      durationSec: info.durationSec
    });
  } catch {
    res.status(502).json({ ok: false, error: 'TS_SEEK_FAILED' });
  }
});

// Step 3: Zero-RAM HTTP 206 Partial Content Byte-Range Video Streamer (Authenticated Drive API OR Public Drive)
app.options('/api/drive/stream', (req, res) => {
  const hasAuthParam = Boolean(String(req.query.ticket || '').trim() || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthParam);
  res.setHeader('Access-Control-Max-Age', '86400');
  res.status(204).end();
});

const handleDriveStreamRequest = async (req: express.Request, res: express.Response) => {
  const fileId = String(req.query.id || '').trim();
  const resourceKey = String(req.query.rk || '').trim();
  const ticket = String(req.query.ticket || '').trim();
  const hasAuthAttempt = Boolean(ticket || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthAttempt);

  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    res.status(400).json({ ok: false, error: 'INVALID_FILE_ID' });
    return;
  }
  if (resourceKey && !DRIVE_RK_REGEX.test(resourceKey)) {
    res.status(400).json({ ok: false, error: 'INVALID_RESOURCE_KEY' });
    return;
  }

  const incomingRange = String(req.headers.range || '').trim();
  const method: 'GET' | 'HEAD' = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const isTsStream = String(req.query.ts || '') === '1';
  const isRawStream = String(req.query.raw || '') === '1';
  const transmuxFormat = String(req.query.transmux || '').toLowerCase();
  const requestedQuality = String(req.query.quality || '').toLowerCase();
  const rawStartByte = Number(req.query.startByte || 0);
  const startByte =
    Number.isFinite(rawStartByte) && rawStartByte > 0
      ? Math.floor(rawStartByte / 188) * 188
      : 0;

  const QUALITY_PRESETS: Record<
    string,
    { height: number; crf: string; maxrate: string; bufsize: string; audioBitrate: string }
  > = {
    '240p': { height: 240, crf: '29', maxrate: '350k', bufsize: '700k', audioBitrate: '64k' },
    '360p': { height: 360, crf: '27', maxrate: '650k', bufsize: '1300k', audioBitrate: '96k' },
    '480p': { height: 480, crf: '25', maxrate: '1100k', bufsize: '2200k', audioBitrate: '96k' },
    '720p': { height: 720, crf: '23', maxrate: '2200k', bufsize: '4400k', audioBitrate: '128k' },
    '1080p': { height: 1080, crf: '22', maxrate: '4200k', bufsize: '8400k', audioBitrate: '128k' }
  };

  const qualityPreset = QUALITY_PRESETS[requestedQuality];
  if (qualityPreset && method === 'GET') {
    const seekSec = Math.max(0, Number(req.query.ss || 0));
    const localParams = new URLSearchParams({ id: fileId });
    if (resourceKey) localParams.set('rk', resourceKey);
    if (ticket) localParams.set('ticket', ticket);

    const cachedInfo = getCachedDriveContainer(`${fileId}:${resourceKey || ''}`);
    const isTsSource = cachedInfo?.containerFormat === 'mpegts' || String(req.query.srcFormat || '') === 'ts';

    let ffInputArgs: string[] = [];
    if (isTsSource && startByte > 0) {
      localParams.set('ts', '1');
      localParams.set('startByte', String(startByte));
      ffInputArgs = ['-i', `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`];
    } else {
      if (isTsSource) {
        localParams.set('ts', '1');
      } else {
        localParams.set('raw', '1');
      }
      ffInputArgs = [
        ...(seekSec > 0 ? ['-ss', String(seekSec)] : []),
        '-i',
        `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`
      ];
    }

    const ffArgs = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...ffInputArgs,
      '-vf',
      `scale=-2:'min(ih,${qualityPreset.height})':flags=fast_bilinear`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      qualityPreset.crf,
      '-maxrate',
      qualityPreset.maxrate,
      '-bufsize',
      qualityPreset.bufsize,
      '-g',
      '48',
      '-c:a',
      'aac',
      '-b:a',
      qualityPreset.audioBitrate,
      '-f',
      'mp4',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    ];

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200);
    const ff = spawn('ffmpeg', ffArgs);
    res.on('close', () => {
      if (!res.writableFinished) {
        try {
          ff.kill('SIGKILL');
        } catch {}
      }
    });
    ff.stdout.pipe(res);
    ff.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    ff.on('close', () => {
      if (!res.writableFinished) res.end();
    });
    return;
  }

  if (transmuxFormat === 'mp4' && method === 'GET') {
    const seekSec = Math.max(0, Number(req.query.ss || 0));
    const localParams = new URLSearchParams({ id: fileId, ts: '1' });
    if (resourceKey) localParams.set('rk', resourceKey);
    if (ticket) localParams.set('ticket', ticket);
    const localTsUrl = `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`;
    const ffArgs = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...(seekSec > 0 ? ['-ss', String(seekSec)] : []),
      '-i',
      localTsUrl,
      '-c',
      'copy',
      '-bsf:a',
      'aac_adtstoasc',
      '-f',
      'mp4',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    ];
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200);
    const ff = spawn('ffmpeg', ffArgs);
    res.on('close', () => {
      if (!res.writableFinished) {
        try {
          ff.kill('SIGKILL');
        } catch {}
      }
    });
    ff.stdout.pipe(res);
    ff.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    ff.on('close', () => {
      if (!res.writableFinished) res.end();
    });
    return;
  }

  let safeRange = clampDriveRangeHeader(incomingRange, method);
  if (isRawStream) {
    safeRange =
      incomingRange && RANGE_HEADER_REGEX.test(incomingRange) ? incomingRange : 'bytes=0-';
  } else if (isTsStream) {
    if (method === 'HEAD') {
      safeRange = `bytes=${startByte}-${startByte}`;
    } else if (!incomingRange || !RANGE_HEADER_REGEX.test(incomingRange)) {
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

  const abortCtrl = new AbortController();
  let activeNodeStream: Readable | null = null;
  res.on('close', () => {
    if (!res.writableFinished) {
      abortCtrl.abort();
      if (activeNodeStream) {
        activeNodeStream.destroy();
      }
    }
  });

  try {
    pruneExpiredDriveTickets();
    let upstream: Response | null = null;
    let authRequired = false;

    // Path A: Authenticated Google Drive API v3 alt=media streaming (supports private Drive videos + 206 Range!)
    const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
    const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);

    if (authToken) {
      const authHeaders: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
        Range: method === 'HEAD' ? 'bytes=0-0' : safeRange,
        Accept: '*/*'
      };
      if (resourceKey) {
        authHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }

      const driveApiResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?alt=media&supportsAllDrives=true`,
        {
          method: 'GET',
          headers: authHeaders,
          signal: abortCtrl.signal
        }
      );

      if (driveApiResp.ok && isBinaryMediaUpstream(driveApiResp)) {
        upstream = driveApiResp;
      } else {
        if (driveApiResp.status === 401 || driveApiResp.status === 403) {
          authRequired = true;
        }
        try {
          await driveApiResp.body?.cancel();
        } catch {}
      }
    }

    // Path B1: Server-side Google Drive v3 API key alt=media (if configured in environment)
    const serverDriveApiKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
    if (!upstream && serverDriveApiKey) {
      const apiHeaders: Record<string, string> = {
        Range: method === 'HEAD' ? 'bytes=0-0' : safeRange,
        Accept: '*/*'
      };
      if (resourceKey) {
        apiHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }

      const keyApiResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(serverDriveApiKey)}`,
        {
          method: 'GET',
          headers: apiHeaders,
          signal: abortCtrl.signal
        }
      );

      if (keyApiResp.ok && isBinaryMediaUpstream(keyApiResp)) {
        upstream = keyApiResp;
      } else {
        try {
          await keyApiResp.body?.cancel();
        } catch {}
      }
    }

    // Path B2: Public / Shared Google Drive direct download with automatic >100MB virus-scan bypass
    if (!upstream) {
      const publicResult = await fetchPublicDriveStream(
        fileId,
        resourceKey,
        safeRange,
        method,
        abortCtrl.signal
      );
      upstream = publicResult.response;
      if (publicResult.authRequired) {
        authRequired = true;
      }
    }

    if (!upstream || !isBinaryMediaUpstream(upstream)) {
      const status = upstream?.status || 422;
      try {
        await upstream?.body?.cancel();
      } catch {}
      if (status === 404) {
        res.status(404).json({
          ok: false,
          error: 'NOT_FOUND',
          message: 'Video file not found on Google Drive.'
        });
        return;
      }
      if (authRequired || status === 401 || status === 403) {
        res.status(403).json({
          ok: false,
          error: 'DRIVE_AUTH_REQUIRED',
          message: 'This Google Drive lecture is restricted. Connect your Google Drive account to stream.'
        });
        return;
      }
      res.status(422).json({
        ok: false,
        error: 'DRIVE_STREAM_UNAVAILABLE',
        message:
          'Google Drive did not return a playable video stream. Sign in with your Google Drive account or verify link sharing.'
      });
      return;
    }

    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
    const contentType = isTsStream
      ? 'video/mp2t'
      : !upstreamCt || upstreamCt.includes('octet-stream')
      ? 'video/mp4'
      : upstreamCt;
    const contentRange = upstream.headers.get('content-range');
    const contentLength = upstream.headers.get('content-length');
    const etag = upstream.headers.get('etag');
    const lastModified = upstream.headers.get('last-modified');

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', ticketEntry ? 'private, max-age=300' : 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (method === 'HEAD') {
      try {
        await upstream.body?.cancel();
      } catch {}
      const totalMatch = contentRange ? contentRange.match(/\/(\d+)$/) : null;
      if (totalMatch?.[1]) {
        const total = Number(totalMatch[1]);
        res.setHeader('Content-Length', String(Math.max(0, total - startByte)));
      } else if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      res.status(200).end();
      return;
    }

    const cachedContainer =
      isTsStream && startByte > 0
        ? getCachedDriveContainer(`${fileId}:${resourceKey || ''}`)
        : null;
    const patPmtPrefix =
      isTsStream && startByte > 0 && (!incomingRange || /^bytes=0-/i.test(incomingRange))
        ? cachedContainer?.patPmtPrefix || null
        : null;

    if (!isTsStream) {
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (etag) res.setHeader('ETag', etag);
      if (lastModified) res.setHeader('Last-Modified', lastModified);
      const status = upstream.status === 206 || Boolean(contentRange) ? 206 : 200;
      res.status(status);
    } else if (incomingRange && startByte === 0) {
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const status = upstream.status === 206 || Boolean(contentRange) ? 206 : 200;
      res.status(status);
    } else {
      // Continuous TS stream from startByte (with optional PAT/PMT prepend) -> chunked 200 OK
      res.status(200);
    }

    if (!upstream.body) {
      res.end();
      return;
    }

    if (patPmtPrefix && patPmtPrefix.length > 0) {
      res.write(patPmtPrefix);
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    activeNodeStream = nodeStream;
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({
        ok: false,
        error: 'UPSTREAM_STREAM_FAILED',
        message: 'Could not reach Google Drive video servers.'
      });
    } else {
      res.end();
    }
  }
};

app.get('/api/drive/stream', handleDriveStreamRequest);
app.head('/api/drive/stream', handleDriveStreamRequest);

// ============================================================================
// ULTRA-FAST PDF STREAMING & BOUNDED LRU RAM CACHE (/api/pdf/stream)
// ============================================================================

const MAX_PDF_CACHE_ITEM_BYTES = 10 * 1024 * 1024; // Cache PDFs <= 10 MB in RAM
const MAX_PDF_CACHE_TOTAL_BYTES = 64 * 1024 * 1024; // 64 MB global RAM cap
const PDF_CACHE_TTL_MS = 20 * 60 * 1000;
const PDF_CACHE = new Map<string, { buffer: Buffer; expiresAt: number }>();
const PDF_WARMING_INFLIGHT = new Set<string>();
let pdfCacheTotalBytes = 0;

function getPdfFromCache(key: string): Buffer | null {
  const entry = PDF_CACHE.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pdfCacheTotalBytes -= entry.buffer.byteLength;
    PDF_CACHE.delete(key);
    return null;
  }
  // Refresh LRU recency
  PDF_CACHE.delete(key);
  PDF_CACHE.set(key, entry);
  return entry.buffer;
}

function storePdfInCache(key: string, buffer: Buffer) {
  if (!buffer.byteLength || buffer.byteLength > MAX_PDF_CACHE_ITEM_BYTES) return;
  const existing = PDF_CACHE.get(key);
  if (existing) {
    pdfCacheTotalBytes -= existing.buffer.byteLength;
    PDF_CACHE.delete(key);
  }
  while (pdfCacheTotalBytes + buffer.byteLength > MAX_PDF_CACHE_TOTAL_BYTES && PDF_CACHE.size > 0) {
    const oldestKey = PDF_CACHE.keys().next().value;
    if (!oldestKey) break;
    const oldEntry = PDF_CACHE.get(oldestKey);
    if (oldEntry) pdfCacheTotalBytes -= oldEntry.buffer.byteLength;
    PDF_CACHE.delete(oldestKey);
  }
  PDF_CACHE.set(key, { buffer, expiresAt: Date.now() + PDF_CACHE_TTL_MS });
  pdfCacheTotalBytes += buffer.byteLength;
}

function serveBufferWithRange(
  req: express.Request,
  res: express.Response,
  buf: Buffer,
  isPrivate: boolean
) {
  const total = buf.byteLength;
  const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const incomingRange = String(req.headers.range || '').trim();

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader(
    'Cache-Control',
    isPrivate ? 'private, max-age=300' : 'public, max-age=86400, stale-while-revalidate=604800'
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (method === 'HEAD') {
    res.setHeader('Content-Length', String(total));
    res.status(200).end();
    return;
  }

  const rangeMatch = incomingRange.match(/^bytes=(\d+)-(\d*)$/i);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = rangeMatch[2] ? Math.min(total - 1, Number(rangeMatch[2])) : total - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
      res.setHeader('Content-Range', `bytes */${total}`);
      res.status(416).end();
      return;
    }
    const slice = buf.subarray(start, end + 1);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(slice.byteLength));
    res.status(206).end(slice);
    return;
  }

  res.setHeader('Content-Length', String(total));
  res.status(200).end(buf);
}

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean) return true;

  if (clean.startsWith('::ffff:')) {
    return isPrivateIpAddress(clean.slice(7));
  }

  const version = net.isIP(clean);
  if (version === 6) {
    if (clean === '::1' || clean === '::') return true;
    const firstHextet = clean.split(':')[0] || '';
    const padded = firstHextet.padStart(4, '0');
    if (padded.startsWith('fc') || padded.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(padded)) return true; // Link-local fe80::/10
    if (padded.startsWith('ff')) return true; // Multicast
    return false;
  }

  if (version !== 4) return true;

  const parts = clean.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL | null> {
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
    if (net.isIP(host)) {
      return isPrivateIpAddress(host) ? null : parsed;
    }
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateIpAddress(r.address))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function warmFullDrivePdfInBackground(
  cacheKey: string,
  fileId: string,
  resourceKey: string,
  docType: string
) {
  if (PDF_WARMING_INFLIGHT.has(cacheKey) || getPdfFromCache(cacheKey)) return;
  PDF_WARMING_INFLIGHT.add(cacheKey);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  (async () => {
    try {
      let resp: Response | null = null;
      if (docType === 'document' || docType === 'spreadsheets' || docType === 'presentation') {
        const exp = await fetch(
          `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf`,
          { method: 'GET', redirect: 'follow', headers: { 'User-Agent': DRIVE_USER_AGENT }, signal: ctrl.signal }
        );
        if (isBinaryPdfUpstream(exp)) resp = exp;
        else try { await exp.body?.cancel(); } catch {}
      } else {
        const res = await fetchPublicDriveStream(
          fileId,
          resourceKey,
          `bytes=0-${MAX_PDF_CACHE_ITEM_BYTES - 1}`,
          'GET',
          ctrl.signal,
          true
        );
        if (isBinaryPdfUpstream(res.response)) resp = res.response;
        else try { await res.response.body?.cancel(); } catch {}
      }

      if (!resp || !resp.body) return;
      const cr = resp.headers.get('content-range');
      const cl = Number(resp.headers.get('content-length') || 0);
      const totalMatch = cr ? cr.match(/\/(\d+)$/) : null;
      const totalBytes = totalMatch?.[1] ? Number(totalMatch[1]) : cl;
      if (totalBytes > MAX_PDF_CACHE_ITEM_BYTES) {
        try { await resp.body.cancel(); } catch {}
        return;
      }

      const chunks: Buffer[] = [];
      let accumulated = 0;
      const reader = resp.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          accumulated += value.byteLength;
          if (accumulated > MAX_PDF_CACHE_ITEM_BYTES) {
            try { await reader.cancel(); } catch {}
            return;
          }
          chunks.push(Buffer.from(value));
        }
      }
      if (accumulated > 0) {
        storePdfInCache(cacheKey, Buffer.concat(chunks, accumulated));
      }
    } catch {
      // Ignore background cache errors cleanly
    } finally {
      clearTimeout(timer);
      PDF_WARMING_INFLIGHT.delete(cacheKey);
    }
  })();
}

app.options('/api/pdf/stream', (req, res) => {
  const hasAuthParam = Boolean(String(req.query.ticket || '').trim() || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthParam);
  res.setHeader('Access-Control-Max-Age', '86400');
  res.status(204).end();
});

const handlePdfStreamRequest = async (req: express.Request, res: express.Response) => {
  const fileId = String(req.query.id || '').trim();
  const externalRawUrl = String(req.query.url || '').trim();
  const resourceKey = String(req.query.rk || '').trim();
  const docType = String(req.query.docType || 'file').trim().toLowerCase();
  const ticket = String(req.query.ticket || '').trim();
  const hasAuthAttempt = Boolean(ticket || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthAttempt);

  const method: 'GET' | 'HEAD' = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const incomingRange = String(req.headers.range || '').trim();
  const pdfRange =
    method === 'HEAD'
      ? 'bytes=0-0'
      : incomingRange && RANGE_HEADER_REGEX.test(incomingRange)
      ? incomingRange
      : 'bytes=0-';

  if (externalRawUrl) {
    const safeUrl = await assertSafePublicHttpUrl(externalRawUrl);
    if (!safeUrl) {
      res.status(400).json({ ok: false, error: 'INVALID_PDF_URL' });
      return;
    }

    const urlCacheKey = `url:${safeUrl.toString()}`;
    const cachedUrlBuf = getPdfFromCache(urlCacheKey);
    if (cachedUrlBuf) {
      serveBufferWithRange(req, res, cachedUrlBuf, false);
      return;
    }

    const abortCtrl = new AbortController();
    let activeStream: Readable | null = null;
    res.on('close', () => {
      if (!res.writableFinished) {
        abortCtrl.abort();
        activeStream?.destroy();
      }
    });

    try {
      const extResp = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': 'StudyAlphaPRO-PDFStream/1.0',
          Accept: 'application/pdf,*/*',
          Range: pdfRange
        },
        signal: abortCtrl.signal
      });

      if (!isBinaryPdfUpstream(extResp)) {
        try { await extResp.body?.cancel(); } catch {}
        res.status(extResp.status === 404 ? 404 : 422).json({
          ok: false,
          error: 'PDF_STREAM_UNAVAILABLE'
        });
        return;
      }

      const contentRange = extResp.headers.get('content-range');
      const contentLength = extResp.headers.get('content-length');
      const totalBytes = Number(contentLength || 0);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (method === 'HEAD') {
        try { await extResp.body?.cancel(); } catch {}
        const totalMatch = contentRange ? contentRange.match(/\/(\d+)$/) : null;
        if (totalMatch?.[1]) res.setHeader('Content-Length', totalMatch[1]);
        else if (contentLength) res.setHeader('Content-Length', contentLength);
        res.status(200).end();
        return;
      }

      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const status = extResp.status === 206 || Boolean(contentRange) ? 206 : 200;
      res.status(status);
      if (!extResp.body) {
        res.end();
        return;
      }
      const nodeStream = Readable.fromWeb(extResp.body as unknown as import('node:stream/web').ReadableStream);
      activeStream = nodeStream;

      const teeBuffers: Buffer[] | null =
        status === 200 && totalBytes > 0 && totalBytes <= MAX_PDF_CACHE_ITEM_BYTES ? [] : null;
      let teeSize = 0;
      if (teeBuffers) {
        nodeStream.on('data', (chunk: Buffer) => {
          if (teeSize + chunk.byteLength <= MAX_PDF_CACHE_ITEM_BYTES) {
            teeBuffers.push(Buffer.from(chunk));
            teeSize += chunk.byteLength;
          }
        });
        nodeStream.on('end', () => {
          if (teeSize > 0 && teeSize <= MAX_PDF_CACHE_ITEM_BYTES) {
            storePdfInCache(urlCacheKey, Buffer.concat(teeBuffers, teeSize));
          }
        });
      }

      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) res.status(502).json({ ok: false, error: 'PDF_UPSTREAM_FAILED' });
      else res.end();
    }
    return;
  }

  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    res.status(400).json({ ok: false, error: 'INVALID_FILE_ID' });
    return;
  }
  if (resourceKey && !DRIVE_RK_REGEX.test(resourceKey)) {
    res.status(400).json({ ok: false, error: 'INVALID_RESOURCE_KEY' });
    return;
  }

  pruneExpiredDriveTickets();
  const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
  const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);

  const publicCacheKey = `drive:${fileId}:${docType}`;
  if (!authToken) {
    const cachedBuf = getPdfFromCache(publicCacheKey);
    if (cachedBuf) {
      serveBufferWithRange(req, res, cachedBuf, false);
      return;
    }
  }

  const abortCtrl = new AbortController();
  let activeStream: Readable | null = null;
  res.on('close', () => {
    if (!res.writableFinished) {
      abortCtrl.abort();
      activeStream?.destroy();
    }
  });

  try {
    let upstream: Response | null = null;
    let authRequired = false;
    const isGoogleWorkspaceDoc =
      docType === 'document' || docType === 'spreadsheets' || docType === 'presentation';

    if (authToken) {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
        Accept: 'application/pdf,*/*'
      };
      if (!isGoogleWorkspaceDoc) {
        headers.Range = method === 'HEAD' ? 'bytes=0-0' : pdfRange;
      }
      if (resourceKey) {
        headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }

      const apiEndpoint = isGoogleWorkspaceDoc
        ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=application/pdf`
        : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}?alt=media&supportsAllDrives=true`;

      const apiResp = await fetch(apiEndpoint, {
        method: 'GET',
        headers,
        signal: abortCtrl.signal
      });
      if (apiResp.ok && isBinaryPdfUpstream(apiResp)) {
        upstream = apiResp;
      } else {
        if (apiResp.status === 401 || apiResp.status === 403) authRequired = true;
        try { await apiResp.body?.cancel(); } catch {}
      }
    }

    const serverDriveApiKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
    if (!upstream && serverDriveApiKey && !isGoogleWorkspaceDoc) {
      const apiHeaders: Record<string, string> = {
        Range: method === 'HEAD' ? 'bytes=0-0' : pdfRange,
        Accept: 'application/pdf,*/*'
      };
      if (resourceKey) {
        apiHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }
      const keyResp = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(serverDriveApiKey)}`,
        { method: 'GET', headers: apiHeaders, signal: abortCtrl.signal }
      );
      if (keyResp.ok && isBinaryPdfUpstream(keyResp)) {
        upstream = keyResp;
      } else {
        try { await keyResp.body?.cancel(); } catch {}
      }
    }

    if (!upstream && isGoogleWorkspaceDoc) {
      const expResp = await fetch(
        `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf`,
        {
          method: 'GET',
          redirect: 'follow',
          headers: { 'User-Agent': DRIVE_USER_AGENT, Accept: 'application/pdf,*/*' },
          signal: abortCtrl.signal
        }
      );
      if (isBinaryPdfUpstream(expResp)) {
        upstream = expResp;
      } else {
        if (expResp.status === 401 || expResp.status === 403) authRequired = true;
        try { await expResp.body?.cancel(); } catch {}
      }
    }

    if (!upstream && !isGoogleWorkspaceDoc) {
      const pubRes = await fetchPublicDriveStream(
        fileId,
        resourceKey,
        pdfRange,
        method,
        abortCtrl.signal,
        true
      );
      upstream = pubRes.response;
      if (pubRes.authRequired) authRequired = true;
    }

    if (!upstream || !isBinaryPdfUpstream(upstream)) {
      const status = upstream?.status || 422;
      try { await upstream?.body?.cancel(); } catch {}
      if (status === 404) {
        res.status(404).json({ ok: false, error: 'NOT_FOUND' });
        return;
      }
      if (authRequired || status === 401 || status === 403) {
        res.status(403).json({ ok: false, error: 'DRIVE_AUTH_REQUIRED' });
        return;
      }
      res.status(422).json({ ok: false, error: 'PDF_STREAM_UNAVAILABLE' });
      return;
    }

    const contentRange = upstream.headers.get('content-range');
    const contentLength = upstream.headers.get('content-length');
    const totalMatch = contentRange ? contentRange.match(/\/(\d+)$/) : null;
    const totalBytes = totalMatch?.[1] ? Number(totalMatch[1]) : Number(contentLength || 0);

    // If public PDF <= 10 MB, asynchronously warm the full file into server RAM cache so subsequent ranges are < 1ms
    if (!authToken && totalBytes > 0 && totalBytes <= MAX_PDF_CACHE_ITEM_BYTES && contentRange) {
      warmFullDrivePdfInBackground(publicCacheKey, fileId, resourceKey, docType);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader(
      'Cache-Control',
      ticketEntry ? 'private, max-age=300' : 'public, max-age=86400, stale-while-revalidate=604800'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (method === 'HEAD') {
      try { await upstream.body?.cancel(); } catch {}
      if (totalBytes > 0) res.setHeader('Content-Length', String(totalBytes));
      else if (contentLength) res.setHeader('Content-Length', contentLength);
      res.status(200).end();
      return;
    }

    if (contentRange) res.setHeader('Content-Range', contentRange);
    if (contentLength) res.setHeader('Content-Length', contentLength);

    const status = upstream.status === 206 || Boolean(contentRange) ? 206 : 200;
    res.status(status);

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    activeStream = nodeStream;

    // If upstream ignored Range and sent full 200 OK <= 10 MB, tee into RAM cache cleanly
    const teeBuffers: Buffer[] | null =
      !authToken && status === 200 && totalBytes > 0 && totalBytes <= MAX_PDF_CACHE_ITEM_BYTES
        ? []
        : null;
    let teeSize = 0;

    if (teeBuffers) {
      nodeStream.on('data', (chunk: Buffer) => {
        if (teeSize + chunk.byteLength <= MAX_PDF_CACHE_ITEM_BYTES) {
          teeBuffers.push(Buffer.from(chunk));
          teeSize += chunk.byteLength;
        }
      });
      nodeStream.on('end', () => {
        if (teeSize > 0 && teeSize <= MAX_PDF_CACHE_ITEM_BYTES) {
          storePdfInCache(publicCacheKey, Buffer.concat(teeBuffers, teeSize));
        }
      });
    }

    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ ok: false, error: 'PDF_UPSTREAM_FAILED' });
    } else {
      res.end();
    }
  }
};

app.get('/api/pdf/stream', handlePdfStreamRequest);
app.head('/api/pdf/stream', handlePdfStreamRequest);

// ============================================================================
// DUAL-GEMINI API ROUTES (gemini-3.1-flash-lite + gemini-4-hydrogen)
// ============================================================================

app.get('/api/ai/manager-status', (_req, res) => {
  res.status(200).json(getDualGeminiManagerStatus());
});

app.post('/api/ai/admin-analyze', async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await runAdminSystemAuditDualGemini({
      totalMaterials: Number(body.totalMaterials || 0),
      driveMaterialsCount: Number(body.driveMaterialsCount || 0),
      nonDriveMaterialsCount: Number(body.nonDriveMaterialsCount || 0),
      telemetry: getDualGeminiManagerStatus()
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

// Background glitch / document viewer / notes recovery endpoint (Dual-Gemini powered when GEMINI_API_KEY is active)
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
