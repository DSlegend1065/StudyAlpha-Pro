import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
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
  resolveAdminVoiceSelection,
  runAdminSystemAuditDualGemini
} from './server/dualGeminiManager.ts';
import {
  attachLiveVoiceWebSocketServer,
  registerLiveVoiceRoutes
} from './server/liveVoiceBackend.ts';
import { registerUniversalUrlRoutes } from './server/universalUrlBackend.ts';
import { NotepadAiError, parseNotepadWithGemini } from './server/notepadAiParser.ts';
import {
  StudentChatAiError,
  generateYukiArtwork,
  streamStudentBuddyChat,
  synthesizeYukiSpeech,
  transcribeYukiVoiceAudio,
  type StudentChatHistoryTurn,
  type StudentLanguagePref,
  type StudentReasoningDepth,
  type StudentStudyMode
} from './server/studentAiChat.ts';
import { loadServerEnvFiles } from './server/geminiConfig.ts';
import { registerInstagramLiveRoutes } from './server/instagramLive.ts';
import { registerTelegramLiveRoutes } from './server/telegramLive.ts';
import { registerMaterialValidationRoutes } from './server/materialDedupeBackend.ts';
import { registerSiteStateRoutes } from './server/siteStateBackend.ts';
import { registerProtonDriveRoutes } from './server/protonDriveBackend.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_COMPILED_DIST_SERVER = path.basename(__dirname) === 'dist';
const PROJECT_ROOT = IS_COMPILED_DIST_SERVER ? path.resolve(__dirname, '..') : __dirname;
loadServerEnvFiles(PROJECT_ROOT);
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
app.disable('x-powered-by');
app.set('etag', 'weak');

const EXTRA_ALLOWED_CORS_ORIGINS = new Set(
  String(process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().toLowerCase())
    .filter(Boolean)
);

function isTrustedCrossOrigin(origin: string): boolean {
  const clean = (origin || '').trim().toLowerCase();
  if (!clean) return false;
  if (EXTRA_ALLOWED_CORS_ORIGINS.has(clean)) return true;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.wasmer.app') ||
      host.endsWith('.wasmer.io') ||
      host.endsWith('.netlify.app') ||
      host.endsWith('.run.app') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.github.io') ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com')
    );
  } catch {
    return false;
  }
}

app.use('/api', (req, res, next) => {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const hasAuthHeader = Boolean(req.headers.authorization);
  const isAuthSessionRoute =
    req.path === '/drive/stream-session' || req.path.startsWith('/proton/');

  if (reqOrigin) {
    if (isAuthSessionRoute || hasAuthHeader) {
      if (isTrustedCrossOrigin(reqOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Vary', 'Origin');
      }
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, HEAD, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Range, X-Requested-With'
    );
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Drive-File-Name, X-Drive-Total-Bytes, X-Drive-Is-Ts, X-Ts-Seek-Start-Sec, X-Ts-Seek-Start-Byte'
    );
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const defaultJsonParser = express.json({ limit: '2mb' });
app.use((req, res, next) => {
  if (
    req.path === '/api/ai/admin-voice-select' ||
    req.path === '/api/ai/live-voice/turn' ||
    req.path === '/api/ai/parse-notepad' ||
    req.path === '/api/ai/student-chat' ||
    req.path === '/api/ai/yuki-transcribe' ||
    req.path === '/api/ai/yuki-tts' ||
    req.path === '/api/ai/yuki-generate-image' ||
    req.path.startsWith('/api/materials/') ||
    req.path.startsWith('/api/site-state/') ||
    req.path === '/api/admin/unlock'
  ) {
    next();
    return;
  }
  defaultJsonParser(req, res, next);
});

// Active FFmpeg quality-transcode registry with monotonic generation guard:
// - Newer qgen immediately preempts older switches (even if older request is still awaiting Drive!)
// - Stale qgen (< active gen) is rejected before spawning FFmpeg so it can NEVER kill a newer switch
// - Same qgen allows concurrent browser media loader probes/connections without self-killing
interface ActiveQualitySessionEntry {
  gen: number;
  kills: Set<() => void>;
}
const ACTIVE_QUALITY_TRANSCODES = new Map<string, ActiveQualitySessionEntry>();
const SAFE_SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

function beginQualityTranscodeGeneration(sessionKey: string, reqGen: number): boolean {
  const existing = ACTIVE_QUALITY_TRANSCODES.get(sessionKey);
  if (existing) {
    if (reqGen > 0 && reqGen < existing.gen) {
      // Stale request from an earlier quality switch — do NOT preempt the newer stream
      return false;
    }
    if (reqGen === 0 || reqGen > existing.gen) {
      const killsToRun = Array.from(existing.kills);
      existing.kills.clear();
      existing.gen = reqGen > 0 ? reqGen : existing.gen + 1;
      for (const killFn of killsToRun) {
        try {
          killFn();
        } catch {}
      }
    }
    return true;
  }

  while (ACTIVE_QUALITY_TRANSCODES.size >= 80) {
    const oldestKey = ACTIVE_QUALITY_TRANSCODES.keys().next().value;
    if (!oldestKey) break;
    const oldest = ACTIVE_QUALITY_TRANSCODES.get(oldestKey);
    ACTIVE_QUALITY_TRANSCODES.delete(oldestKey);
    if (oldest) {
      for (const killFn of oldest.kills) {
        try {
          killFn();
        } catch {}
      }
    }
  }

  ACTIVE_QUALITY_TRANSCODES.set(sessionKey, {
    gen: reqGen > 0 ? reqGen : 1,
    kills: new Set()
  });
  return true;
}

function isQualityTranscodeGenerationCurrent(sessionKey: string, reqGen: number): boolean {
  if (reqGen <= 0) return true;
  const existing = ACTIVE_QUALITY_TRANSCODES.get(sessionKey);
  return !existing || reqGen >= existing.gen;
}

function registerActiveQualityTranscode(
  sessionKey: string,
  reqGen: number,
  killFn: () => void
): (() => void) | null {
  const existing = ACTIVE_QUALITY_TRANSCODES.get(sessionKey);
  if (existing && reqGen > 0 && reqGen < existing.gen) {
    // A newer quality switch already superseded this request while it was probing/fetching
    try {
      killFn();
    } catch {}
    return null;
  }

  if (!existing) {
    ACTIVE_QUALITY_TRANSCODES.set(sessionKey, {
      gen: reqGen > 0 ? reqGen : 1,
      kills: new Set([killFn])
    });
  } else {
    if (reqGen === 0 || reqGen > existing.gen) {
      const killsToRun = Array.from(existing.kills);
      existing.kills.clear();
      existing.gen = reqGen > 0 ? reqGen : existing.gen + 1;
      for (const prevKill of killsToRun) {
        try {
          prevKill();
        } catch {}
      }
    } else if (existing.kills.size >= 2) {
      // Cap concurrent same-gen connections to 2 so leaked probes never pile up
      const oldestSameGen = existing.kills.values().next().value;
      if (oldestSameGen) {
        existing.kills.delete(oldestSameGen);
        try {
          oldestSameGen();
        } catch {}
      }
    }
    existing.kills.add(killFn);
  }

  return () => {
    const cur = ACTIVE_QUALITY_TRANSCODES.get(sessionKey);
    if (cur) {
      cur.kills.delete(killFn);
    }
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    status: 'healthy',
    service: 'StudyAlpha Cloud Server',
    uptimeSec: Math.round(process.uptime()),
    timestamp: Date.now()
  });
});

// ============================================================================
// GOOGLE DRIVE CLOUD EXTRACTION, VERIFICATION & 206 RANGE STREAMING PIPELINE
// ============================================================================

const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const DRIVE_RK_REGEX = /^[a-zA-Z0-9_-]{1,80}$/;
const RANGE_HEADER_REGEX = /^bytes=\d*-\d*(?:,\s*\d*-\d*)*$/i;
const SAFE_CONFIRM_TOKEN_REGEX = /^[a-zA-Z0-9_.:\-+=~\/]{1,512}$/;
const DRIVE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAX_CONFIRM_HTML_BYTES = 256 * 1024;
const INITIAL_DRIVE_CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB fast initial startup + moov atom
const DRIVE_CHUNK_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB steady-state chunks to cut Drive round-trips >3x and prevent rebuffering
const LOW_NET_INITIAL_CHUNK_SIZE_BYTES = 1024 * 1024; // 1 MB startup on slow connections
const LOW_NET_DRIVE_CHUNK_SIZE_BYTES = 3 * 1024 * 1024; // 3 MB steady-state slices on low-connection devices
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

// Bounded LRU cache of resolved direct Google CDN URLs + cookies so Range fetches, tail probes, and seeks skip multi-hop confirm HTML
interface DriveResolvedUpstreamEntry {
  directUrl: string;
  cookieHeader: string;
  expiresAt: number;
}
const DRIVE_RESOLVED_UPSTREAM_CACHE = new Map<string, DriveResolvedUpstreamEntry>();
const DRIVE_RESOLVED_UPSTREAM_TTL_MS = 15 * 60 * 1000;
const MAX_DRIVE_RESOLVED_UPSTREAM = 160;

function isAllowedGoogleDriveUpstreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'drive.usercontent.google.com' ||
      host === 'docs.google.com' ||
      host === 'drive.google.com' ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.googlevideo.com')
    );
  } catch {
    return false;
  }
}

function getCachedDriveUpstream(cacheKey: string): DriveResolvedUpstreamEntry | null {
  const entry = DRIVE_RESOLVED_UPSTREAM_CACHE.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    DRIVE_RESOLVED_UPSTREAM_CACHE.delete(cacheKey);
    return null;
  }
  DRIVE_RESOLVED_UPSTREAM_CACHE.delete(cacheKey);
  DRIVE_RESOLVED_UPSTREAM_CACHE.set(cacheKey, entry);
  return entry;
}

function setCachedDriveUpstream(cacheKey: string, directUrl: string, cookieHeader: string) {
  if (!directUrl || !isAllowedGoogleDriveUpstreamUrl(directUrl)) return;
  if (DRIVE_RESOLVED_UPSTREAM_CACHE.has(cacheKey)) {
    DRIVE_RESOLVED_UPSTREAM_CACHE.delete(cacheKey);
  }
  while (DRIVE_RESOLVED_UPSTREAM_CACHE.size >= MAX_DRIVE_RESOLVED_UPSTREAM) {
    const oldest = DRIVE_RESOLVED_UPSTREAM_CACHE.keys().next().value;
    if (!oldest) break;
    DRIVE_RESOLVED_UPSTREAM_CACHE.delete(oldest);
  }
  DRIVE_RESOLVED_UPSTREAM_CACHE.set(cacheKey, {
    directUrl,
    cookieHeader,
    expiresAt: Date.now() + DRIVE_RESOLVED_UPSTREAM_TTL_MS
  });
}

function deleteCachedDriveUpstream(cacheKey: string) {
  DRIVE_RESOLVED_UPSTREAM_CACHE.delete(cacheKey);
}

// Bounded RAM head-chunk cache for public/shared videos (reuses the 256 KB probe bytes at 0ms on first playback frame!)
interface DriveHeadBufferEntry {
  buffer: Buffer;
  totalSizeBytes?: number;
  contentType: string;
  expiresAt: number;
}
const DRIVE_HEAD_BUFFER_CACHE = new Map<string, DriveHeadBufferEntry>();
const DRIVE_HEAD_BUFFER_TTL_MS = 20 * 60 * 1000;
const MAX_DRIVE_HEAD_ITEM_BYTES = 512 * 1024;
const MAX_DRIVE_HEAD_TOTAL_BYTES = 24 * 1024 * 1024; // 24 MB strict RAM cap
let driveHeadCacheTotalBytes = 0;

function getCachedDriveHead(cacheKey: string): DriveHeadBufferEntry | null {
  const entry = DRIVE_HEAD_BUFFER_CACHE.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    driveHeadCacheTotalBytes -= entry.buffer.byteLength;
    DRIVE_HEAD_BUFFER_CACHE.delete(cacheKey);
    return null;
  }
  DRIVE_HEAD_BUFFER_CACHE.delete(cacheKey);
  DRIVE_HEAD_BUFFER_CACHE.set(cacheKey, entry);
  return entry;
}

function setCachedDriveHead(
  cacheKey: string,
  buffer: Buffer,
  totalSizeBytes: number | undefined,
  contentType: string
) {
  if (!buffer.byteLength || buffer.byteLength > MAX_DRIVE_HEAD_ITEM_BYTES) return;
  const existing = DRIVE_HEAD_BUFFER_CACHE.get(cacheKey);
  if (existing) {
    driveHeadCacheTotalBytes -= existing.buffer.byteLength;
    DRIVE_HEAD_BUFFER_CACHE.delete(cacheKey);
  }
  while (
    driveHeadCacheTotalBytes + buffer.byteLength > MAX_DRIVE_HEAD_TOTAL_BYTES &&
    DRIVE_HEAD_BUFFER_CACHE.size > 0
  ) {
    const oldest = DRIVE_HEAD_BUFFER_CACHE.keys().next().value;
    if (!oldest) break;
    const oldEntry = DRIVE_HEAD_BUFFER_CACHE.get(oldest);
    if (oldEntry) driveHeadCacheTotalBytes -= oldEntry.buffer.byteLength;
    DRIVE_HEAD_BUFFER_CACHE.delete(oldest);
  }
  DRIVE_HEAD_BUFFER_CACHE.set(cacheKey, {
    buffer,
    totalSizeBytes,
    contentType,
    expiresAt: Date.now() + DRIVE_HEAD_BUFFER_TTL_MS
  });
  driveHeadCacheTotalBytes += buffer.byteLength;
}

// Deduplicate concurrent container probes (hover pre-warm + immediate click share one upstream probe)
const INFLIGHT_DRIVE_PROBES = new Map<string, Promise<Omit<DriveContainerProbe, 'expiresAt'> | null>>();

// Bounded LRU RAM cache for predictive 30-second video pre-buffered byte windows (public lectures only)
interface DrivePrebufferSegmentEntry {
  fileKey: string;
  startByte: number;
  buffer: Buffer;
  totalSizeBytes: number;
  contentType: string;
  expiresAt: number;
}
const DRIVE_PREBUFFER_SEGMENTS = new Map<string, DrivePrebufferSegmentEntry>();
const DRIVE_PREBUFFER_TTL_MS = 15 * 60 * 1000;
const MAX_DRIVE_PREBUFFER_ITEM_BYTES = 12 * 1024 * 1024; // 12 MB cap (~60s HD video)
const MAX_DRIVE_PREBUFFER_TOTAL_BYTES = 64 * 1024 * 1024; // 64 MB strict global RAM cap
let drivePrebufferTotalBytes = 0;

interface DriveTsResumePrebufferEntry {
  targetSec: number;
  startByte: number;
  actualStartSec: number;
  nextContinueByte: number;
  totalSizeBytes: number;
  durationSec: number;
  payload: Buffer;
  expiresAt: number;
}
const DRIVE_TS_RESUME_PREBUFFER = new Map<string, DriveTsResumePrebufferEntry>();
const MAX_DRIVE_TS_RESUME_TOTAL_BYTES = 32 * 1024 * 1024; // 32 MB strict RAM cap for mid-video TS resume slices
let driveTsResumeTotalBytes = 0;

const INFLIGHT_PREBUFFERS = new Map<string, Promise<{ ok: boolean; prebufferedBytes: number; startByte: number }>>();
const MAX_CONCURRENT_PREBUFFERS = 2;
let activePrebufferCount = 0;

function setPrebufferSegment(
  fileKey: string,
  startByte: number,
  buffer: Buffer,
  totalSizeBytes: number,
  contentType: string
) {
  if (!buffer.byteLength || buffer.byteLength > MAX_DRIVE_PREBUFFER_ITEM_BYTES) return;
  const segKey = `${fileKey}:${startByte}`;
  const existing = DRIVE_PREBUFFER_SEGMENTS.get(segKey);
  if (existing) {
    drivePrebufferTotalBytes -= existing.buffer.byteLength;
    DRIVE_PREBUFFER_SEGMENTS.delete(segKey);
  }
  while (
    drivePrebufferTotalBytes + buffer.byteLength > MAX_DRIVE_PREBUFFER_TOTAL_BYTES &&
    DRIVE_PREBUFFER_SEGMENTS.size > 0
  ) {
    const oldest = DRIVE_PREBUFFER_SEGMENTS.keys().next().value;
    if (!oldest) break;
    const oldEntry = DRIVE_PREBUFFER_SEGMENTS.get(oldest);
    if (oldEntry) drivePrebufferTotalBytes -= oldEntry.buffer.byteLength;
    DRIVE_PREBUFFER_SEGMENTS.delete(oldest);
  }
  DRIVE_PREBUFFER_SEGMENTS.set(segKey, {
    fileKey,
    startByte,
    buffer,
    totalSizeBytes,
    contentType,
    expiresAt: Date.now() + DRIVE_PREBUFFER_TTL_MS
  });
  drivePrebufferTotalBytes += buffer.byteLength;
}

function getPrebufferSegmentAtStart(fileKey: string): DrivePrebufferSegmentEntry | null {
  const segKey = `${fileKey}:0`;
  const entry = DRIVE_PREBUFFER_SEGMENTS.get(segKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    drivePrebufferTotalBytes -= entry.buffer.byteLength;
    DRIVE_PREBUFFER_SEGMENTS.delete(segKey);
    return null;
  }
  DRIVE_PREBUFFER_SEGMENTS.delete(segKey);
  DRIVE_PREBUFFER_SEGMENTS.set(segKey, entry);
  return entry;
}

function findPrebufferSegmentCovering(fileKey: string, reqStart: number): DrivePrebufferSegmentEntry | null {
  const now = Date.now();
  let best: DrivePrebufferSegmentEntry | null = null;
  for (const [k, entry] of DRIVE_PREBUFFER_SEGMENTS.entries()) {
    if (entry.expiresAt <= now) {
      drivePrebufferTotalBytes -= entry.buffer.byteLength;
      DRIVE_PREBUFFER_SEGMENTS.delete(k);
      continue;
    }
    if (entry.fileKey !== fileKey) continue;
    const segEndExclusive = entry.startByte + entry.buffer.byteLength;
    if (reqStart >= entry.startByte && reqStart < segEndExclusive) {
      if (!best || segEndExclusive - reqStart > best.startByte + best.buffer.byteLength - reqStart) {
        best = entry;
      }
    }
  }
  return best;
}

function setTsResumePrebuffer(fileKey: string, entry: Omit<DriveTsResumePrebufferEntry, 'expiresAt'>) {
  if (!entry.payload.byteLength || entry.payload.byteLength > MAX_DRIVE_PREBUFFER_ITEM_BYTES) return;
  const existing = DRIVE_TS_RESUME_PREBUFFER.get(fileKey);
  if (existing) {
    driveTsResumeTotalBytes -= existing.payload.byteLength;
    DRIVE_TS_RESUME_PREBUFFER.delete(fileKey);
  }
  while (
    driveTsResumeTotalBytes + entry.payload.byteLength > MAX_DRIVE_TS_RESUME_TOTAL_BYTES &&
    DRIVE_TS_RESUME_PREBUFFER.size > 0
  ) {
    const oldest = DRIVE_TS_RESUME_PREBUFFER.keys().next().value;
    if (!oldest) break;
    const oldEntry = DRIVE_TS_RESUME_PREBUFFER.get(oldest);
    if (oldEntry) driveTsResumeTotalBytes -= oldEntry.payload.byteLength;
    DRIVE_TS_RESUME_PREBUFFER.delete(oldest);
  }
  DRIVE_TS_RESUME_PREBUFFER.set(fileKey, {
    ...entry,
    expiresAt: Date.now() + DRIVE_PREBUFFER_TTL_MS
  });
  driveTsResumeTotalBytes += entry.payload.byteLength;
}

function getMatchingTsResumePrebuffer(
  fileKey: string,
  targetSec: number
): DriveTsResumePrebufferEntry | null {
  const entry = DRIVE_TS_RESUME_PREBUFFER.get(fileKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    driveTsResumeTotalBytes -= entry.payload.byteLength;
    DRIVE_TS_RESUME_PREBUFFER.delete(fileKey);
    return null;
  }
  if (Math.abs(entry.targetSec - targetSec) > 6 && Math.abs(entry.actualStartSec - targetSec) > 6) {
    return null;
  }
  DRIVE_TS_RESUME_PREBUFFER.delete(fileKey);
  DRIVE_TS_RESUME_PREBUFFER.set(fileKey, entry);
  return entry;
}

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

interface TsSeekPrefetchEntry {
  startByte: number;
  nextContinueByte: number;
  totalSizeBytes: number;
  actualStartSec: number;
  durationSec: number;
  payload: Buffer;
  expiresAt: number;
}

interface TsSeekResultMetaEntry {
  startByte: number;
  actualStartSec: number;
  durationSec: number;
  expiresAt: number;
}

const TS_SEEK_PREFETCH_CACHE = new Map<string, TsSeekPrefetchEntry>();
const TS_SEEK_RESULT_META = new Map<string, TsSeekResultMetaEntry>();
const TS_SEEK_PREFETCH_TTL_MS = 20 * 1000;
const TS_SEEK_META_TTL_MS = 30 * 1000;
const MAX_TS_SEEK_PREFETCH = 10;
const MAX_TS_SEEK_META = 120;

function getTsSeekPrefetch(key: string): TsSeekPrefetchEntry | null {
  const entry = TS_SEEK_PREFETCH_CACHE.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    TS_SEEK_PREFETCH_CACHE.delete(key);
    return null;
  }
  return entry;
}

function setTsSeekPrefetch(key: string, entry: Omit<TsSeekPrefetchEntry, 'expiresAt'>) {
  const now = Date.now();
  for (const [k, v] of TS_SEEK_PREFETCH_CACHE.entries()) {
    if (v.expiresAt <= now) TS_SEEK_PREFETCH_CACHE.delete(k);
  }
  while (TS_SEEK_PREFETCH_CACHE.size >= MAX_TS_SEEK_PREFETCH) {
    const oldest = TS_SEEK_PREFETCH_CACHE.keys().next().value;
    if (!oldest) break;
    TS_SEEK_PREFETCH_CACHE.delete(oldest);
  }
  TS_SEEK_PREFETCH_CACHE.set(key, {
    ...entry,
    expiresAt: now + TS_SEEK_PREFETCH_TTL_MS
  });
}

function setTsSeekResultMeta(seekId: string, entry: Omit<TsSeekResultMetaEntry, 'expiresAt'>) {
  if (!seekId || seekId.length > 80) return;
  const now = Date.now();
  for (const [k, v] of TS_SEEK_RESULT_META.entries()) {
    if (v.expiresAt <= now) TS_SEEK_RESULT_META.delete(k);
  }
  while (TS_SEEK_RESULT_META.size >= MAX_TS_SEEK_META) {
    const oldest = TS_SEEK_RESULT_META.keys().next().value;
    if (!oldest) break;
    TS_SEEK_RESULT_META.delete(oldest);
  }
  TS_SEEK_RESULT_META.set(seekId, {
    ...entry,
    expiresAt: now + TS_SEEK_META_TTL_MS
  });
}

function getTsSeekResultMeta(seekId: string): TsSeekResultMetaEntry | null {
  const entry = TS_SEEK_RESULT_META.get(seekId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    TS_SEEK_RESULT_META.delete(seekId);
    return null;
  }
  return entry;
}

function findTsSyncOffset(buf: Buffer): number {
  const limit = Math.min(buf.length - 564, 32768);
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
  let firstPcr: number | null = null;
  let lastPcr: number | null = null;
  let patPacket: Buffer | null = null;
  let pmtPacket: Buffer | null = null;
  let pmtPid: number | null = null;

  for (let i = syncOffset; i + 188 <= buf.length; i += 188) {
    if (buf[i] !== 0x47) continue;
    const pusi = (buf[i + 1] & 0x40) !== 0;
    const pid = ((buf[i + 1] & 0x1f) << 8) | buf[i + 2];
    const afc = (buf[i + 3] >> 4) & 0x03;
    let pos = i + 4;
    if (afc === 0 || afc === 2) {
      if (afc === 2 && i + 12 <= buf.length) {
        const afLen = buf[pos];
        if (afLen >= 7 && (buf[pos + 1] & 0x10) !== 0) {
          const pcr =
            buf[pos + 2] * 33554432 +
            buf[pos + 3] * 131072 +
            buf[pos + 4] * 512 +
            buf[pos + 5] * 2 +
            ((buf[pos + 6] >> 7) & 0x01);
          if (firstPcr === null) firstPcr = pcr;
          lastPcr = pcr;
        }
      }
      continue;
    }
    if (afc === 3) {
      const afLen = buf[pos];
      if (afLen >= 7 && pos + 7 < i + 188 && (buf[pos + 1] & 0x10) !== 0) {
        const pcr =
          buf[pos + 2] * 33554432 +
          buf[pos + 3] * 131072 +
          buf[pos + 4] * 512 +
          buf[pos + 5] * 2 +
          ((buf[pos + 6] >> 7) & 0x01);
        if (firstPcr === null) firstPcr = pcr;
        lastPcr = pcr;
      }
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

  const effectiveFirst = firstPts !== null ? firstPts : firstPcr;
  const effectiveLast = lastPts !== null ? lastPts : lastPcr;
  const patPmtPrefix =
    patPacket && pmtPacket ? Buffer.concat([patPacket, pmtPacket]) : undefined;

  return {
    isMpegTs: true,
    firstPtsSec: effectiveFirst !== null ? effectiveFirst / 90000 : null,
    lastPtsSec: effectiveLast !== null ? effectiveLast / 90000 : null,
    patPmtPrefix
  };
}

function parseMp4MvhdDurationSec(buf: Buffer): number | undefined {
  const idx = buf.indexOf(Buffer.from('mvhd', 'latin1'));
  if (idx < 4 || idx + 24 > buf.length) return undefined;
  const version = buf[idx + 4];
  if (version === 0 && idx + 24 <= buf.length) {
    const timescale = buf.readUInt32BE(idx + 16);
    const durUnits = buf.readUInt32BE(idx + 20);
    if (timescale > 0 && durUnits > 0) {
      return Math.round((durUnits / timescale) * 100) / 100;
    }
  } else if (version === 1 && idx + 36 <= buf.length) {
    const timescale = buf.readUInt32BE(idx + 24);
    const hi = buf.readUInt32BE(idx + 28);
    const lo = buf.readUInt32BE(idx + 32);
    const durUnits = hi * 4294967296 + lo;
    if (timescale > 0 && durUnits > 0) {
      return Math.round((durUnits / timescale) * 100) / 100;
    }
  }
  return undefined;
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

function clampDriveRangeHeader(
  incomingRange: string,
  method: 'GET' | 'HEAD',
  isLowNet = false
): string {
  const initialCap = isLowNet
    ? LOW_NET_INITIAL_CHUNK_SIZE_BYTES
    : INITIAL_DRIVE_CHUNK_SIZE_BYTES;
  const steadyCap = isLowNet ? LOW_NET_DRIVE_CHUNK_SIZE_BYTES : DRIVE_CHUNK_SIZE_BYTES;
  const trimmed = (incomingRange || '').trim();
  if (!trimmed || !RANGE_HEADER_REGEX.test(trimmed)) {
    return method === 'GET' ? `bytes=0-${initialCap - 1}` : 'bytes=0-';
  }
  const singleMatch = trimmed.match(/^bytes=(\d+)-(\d*)$/i);
  if (!singleMatch) return trimmed;
  const start = Number(singleMatch[1]);
  if (!Number.isFinite(start) || start < 0) {
    return method === 'GET' ? `bytes=0-${initialCap - 1}` : 'bytes=0-';
  }
  const chunkCap = start === 0 ? initialCap : steadyCap;
  if (!singleMatch[2]) {
    if (method !== 'GET') return `bytes=${start}-`;
    return `bytes=${start}-${start + chunkCap - 1}`;
  }
  const requestedEnd = Number(singleMatch[2]);
  if (!Number.isFinite(requestedEnd) || requestedEnd < start) {
    return `bytes=${start}-${start + chunkCap - 1}`;
  }
  const cappedEnd = Math.min(requestedEnd, start + steadyCap - 1);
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
    'Content-Length, Content-Range, Accept-Ranges, Content-Type, Content-Disposition, X-TS-Start-Seconds, X-TS-Duration-Seconds, X-PDF-Total-Bytes, X-PDF-Supports-Ranges'
  );
  res.setHeader('Vary', 'Origin, Range');
}

function isBinaryMediaUpstream(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (
    !ct ||
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain') ||
    ct.includes('text/xml') ||
    ct.includes('application/xml')
  ) {
    return false;
  }
  return (
    ct.startsWith('video/') ||
    ct.startsWith('audio/') ||
    ct.includes('octet-stream') ||
    ct.includes('mp4') ||
    ct.includes('webm') ||
    ct.includes('matroska') ||
    ct.includes('quicktime') ||
    ct.includes('mpeg') ||
    ct.includes('mp2t') ||
    ct.includes('msvideo') ||
    ct.includes('3gpp') ||
    ct.includes('ogg') ||
    ct.includes('application/binary') ||
    ct.includes('force-download') ||
    ct.includes('x-download') ||
    ct.includes('application/download')
  );
}

function isBinaryPdfUpstream(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (
    !ct ||
    ct.includes('text/html') ||
    ct.includes('application/json') ||
    ct.includes('text/plain') ||
    ct.includes('text/xml') ||
    ct.includes('application/xml')
  ) {
    return false;
  }
  return (
    ct.includes('application/pdf') ||
    ct.includes('octet-stream') ||
    ct.includes('x-pdf') ||
    ct.includes('application/binary') ||
    ct.includes('force-download') ||
    ct.includes('x-download') ||
    ct.includes('application/download')
  );
}

function isBinaryDownloadUpstream(response: Response): boolean {
  if (!response.ok) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (!ct || ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }
  return true;
}

function sanitizeDownloadFilename(rawName: string, defaultExt = '.pdf'): string {
  const safeExt = /^\.[a-z0-9]{1,8}$/i.test(defaultExt) ? defaultExt.toLowerCase() : '.pdf';
  const cleaned = String(rawName || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/:*?"<>|;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  const base = cleaned || `StudyAlphaPro_Document`;
  if (/\.[a-z0-9]{2,6}$/i.test(base)) {
    return base;
  }
  return `${base}${safeExt}`;
}

function buildSafeContentDisposition(rawName: string, defaultExt = '.pdf'): string {
  const safeName = sanitizeDownloadFilename(rawName, defaultExt);
  const asciiFallback = safeName
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\;]/g, '_')
    .trim() || `StudyAlphaPro_Document${defaultExt}`;
  const encodedUtf8 = encodeURIComponent(safeName).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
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
  const mQ = html.match(new RegExp(`[?&](?:amp;)?${esc}=([a-zA-Z0-9_.:\-+=~%]{1,512})`, 'i'));
  let raw = (mA?.[1] || mB?.[1] || mQ?.[1] || '').trim();
  if (raw.includes('%')) {
    try {
      raw = decodeURIComponent(raw);
    } catch {}
  }
  return SAFE_CONFIRM_TOKEN_REGEX.test(raw) ? raw : '';
}

function extractFormHiddenInputs(html: string): Record<string, string> {
  const params: Record<string, string> = {};
  const inputRegex = /<input\b[^>]*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = inputRegex.exec(html)) !== null) {
    const tag = tagMatch[0];
    const nameMatch = tag.match(/\bname=["']([a-zA-Z0-9_.-]{1,40})["']/i);
    const valMatch = tag.match(/\bvalue=["']([^"']{1,512})["']/i);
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

function isGoogleQuotaExceededHtml(html: string): boolean {
  return /too many users have viewed or downloaded|download quota exceeded|quota exceeded for this file/i.test(
    html
  );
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

const DRIVE_CACHED_CDN_TIMEOUT_MS = 6500;
const DRIVE_UPSTREAM_HEADER_TIMEOUT_MS = 14000;

async function fetchWithUpstreamTimeout(
  url: string,
  init: RequestInit,
  parentSignal: AbortSignal | undefined,
  timeoutMs: number
): Promise<Response> {
  if (parentSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal
    });
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

async function fetchPublicDriveStream(
  fileId: string,
  resourceKey: string,
  rangeHeader: string,
  method: 'GET' | 'HEAD',
  signal: AbortSignal,
  acceptPdf = false,
  acceptAnyBinary = false
): Promise<{
  response: Response;
  authRequired: boolean;
  quotaExceeded?: boolean;
  resolvedUrl?: string;
  cookieHeader?: string;
}> {
  const isValidUpstream = acceptAnyBinary
    ? isBinaryDownloadUpstream
    : acceptPdf
    ? isBinaryPdfUpstream
    : isBinaryMediaUpstream;
  const effectiveMethod: 'GET' = 'GET';
  const effectiveRange = method === 'HEAD' ? (acceptPdf ? 'bytes=0-1023' : 'bytes=0-0') : rangeHeader;
  const baseHeaders: Record<string, string> = {
    'User-Agent': DRIVE_USER_AGENT,
    Accept: '*/*'
  };
  if (effectiveRange) {
    baseHeaders.Range = effectiveRange;
  }

  // Ultra-fast 1-hop CDN path: reuse cached direct Google CDN URL + cookies (skips virus-scan confirm HTML on every Range/seek!)
  const upstreamCacheKey = `${fileId}:${resourceKey || ''}`;
  const cachedUpstream = getCachedDriveUpstream(upstreamCacheKey);
  if (cachedUpstream) {
    try {
      const fastHeaders = cachedUpstream.cookieHeader
        ? { ...baseHeaders, Cookie: cachedUpstream.cookieHeader }
        : baseHeaders;
      const fastResp = await fetchWithUpstreamTimeout(
        cachedUpstream.directUrl,
        {
          method: effectiveMethod,
          redirect: 'follow',
          headers: fastHeaders
        },
        signal,
        DRIVE_CACHED_CDN_TIMEOUT_MS
      );
      if (isValidUpstream(fastResp)) {
        const refreshedCookies = [cachedUpstream.cookieHeader, extractSetCookieHeader(fastResp.headers)]
          .filter(Boolean)
          .join('; ');
        const finalFastUrl = fastResp.url || cachedUpstream.directUrl;
        setCachedDriveUpstream(upstreamCacheKey, finalFastUrl, refreshedCookies || cachedUpstream.cookieHeader);
        return {
          response: fastResp,
          authRequired: false,
          resolvedUrl: finalFastUrl,
          cookieHeader: refreshedCookies || cachedUpstream.cookieHeader
        };
      }
      try {
        await fastResp.body?.cancel();
      } catch {}
      // Signed CDN URL expired or returned HTML -> evict and fall through to fresh resolution
      deleteCachedDriveUpstream(upstreamCacheKey);
    } catch (err) {
      if (signal.aborted) throw err;
      deleteCachedDriveUpstream(upstreamCacheKey);
    }
  }

  const primaryUrl = buildPublicDriveDownloadUrl('usercontent', {
    id: fileId,
    export: 'download',
    confirm: 't',
    resourcekey: resourceKey
  });

  const firstResp = await fetchWithUpstreamTimeout(
    primaryUrl,
    {
      method: effectiveMethod,
      redirect: 'follow',
      headers: baseHeaders
    },
    signal,
    DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
  );

  if (isValidUpstream(firstResp)) {
    const resolvedUrl = firstResp.url || primaryUrl;
    const respCookies = extractSetCookieHeader(firstResp.headers);
    setCachedDriveUpstream(upstreamCacheKey, resolvedUrl, respCookies);
    return {
      response: firstResp,
      authRequired: false,
      resolvedUrl,
      cookieHeader: respCookies
    };
  }

  if (firstResp.status === 416 && method === 'GET' && (!rangeHeader || /^bytes=0-/i.test(rangeHeader))) {
    try {
      await firstResp.body?.cancel();
    } catch {}
    const openResp = await fetchWithUpstreamTimeout(
      primaryUrl,
      {
        method: effectiveMethod,
        redirect: 'follow',
        headers: { ...baseHeaders, Range: 'bytes=0-' }
      },
      signal,
      DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
    );
    if (isValidUpstream(openResp)) {
      const resolvedUrl = openResp.url || primaryUrl;
      const respCookies = extractSetCookieHeader(openResp.headers);
      setCachedDriveUpstream(upstreamCacheKey, resolvedUrl, respCookies);
      return {
        response: openResp,
        authRequired: false,
        resolvedUrl,
        cookieHeader: respCookies
      };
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
  let quotaExceeded = firstResp.status === 429;
  const cookies = extractSetCookieHeader(firstResp.headers);
  const ct = (firstResp.headers.get('content-type') || '').toLowerCase();

  if (ct.includes('text/html')) {
    const html = await readBoundedConfirmHtml(firstResp, MAX_CONFIRM_HTML_BYTES);
    if (isGoogleLoginOrAccessHtml(html, firstResp.url)) {
      authRequired = true;
    }
    if (isGoogleQuotaExceededHtml(html)) {
      quotaExceeded = true;
      return {
        response: firstResp,
        authRequired: false,
        quotaExceeded: true,
        resolvedUrl: firstResp.url || primaryUrl,
        cookieHeader: cookies
      };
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
    const confirmedUrl = buildPublicDriveDownloadUrl('usercontent', {
      ...extraFormParams,
      id: fileId,
      export: 'download',
      confirm,
      uuid,
      at,
      resourcekey: resourceKey
    });
    const confirmedResp = await fetchWithUpstreamTimeout(
      confirmedUrl,
      {
        method: effectiveMethod,
        redirect: 'follow',
        headers: retryHeaders
      },
      signal,
      DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
    );
    if (isValidUpstream(confirmedResp)) {
      const nextCookies = [cookies, extractSetCookieHeader(confirmedResp.headers)].filter(Boolean).join('; ');
      const resolvedUrl = confirmedResp.url || confirmedUrl;
      setCachedDriveUpstream(upstreamCacheKey, resolvedUrl, nextCookies || cookies);
      return {
        response: confirmedResp,
        authRequired: false,
        resolvedUrl,
        cookieHeader: nextCookies || cookies
      };
    }
    if (confirmedResp.status === 401 || confirmedResp.status === 403) authRequired = true;
    try {
      await confirmedResp.body?.cancel();
    } catch {}
  }

  const fbHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
  const docsUrl = buildPublicDriveDownloadUrl('docs', {
    export: 'download',
    confirm,
    id: fileId,
    resourcekey: resourceKey
  });
  const fbResp = await fetchWithUpstreamTimeout(
    docsUrl,
    {
      method: effectiveMethod,
      redirect: 'follow',
      headers: fbHeaders
    },
    signal,
    DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
  );
  if (isValidUpstream(fbResp)) {
    const nextCookies = [cookies, extractSetCookieHeader(fbResp.headers)].filter(Boolean).join('; ');
    const resolvedUrl = fbResp.url || docsUrl;
    setCachedDriveUpstream(upstreamCacheKey, resolvedUrl, nextCookies || cookies);
    return {
      response: fbResp,
      authRequired: false,
      resolvedUrl,
      cookieHeader: nextCookies || cookies
    };
  }
  if (fbResp.status === 401 || fbResp.status === 403) authRequired = true;

  const fbCt = (fbResp.headers.get('content-type') || '').toLowerCase();
  const merged = [cookies, extractSetCookieHeader(fbResp.headers)].filter(Boolean).join('; ');
  if (fbCt.includes('text/html')) {
    const html = await readBoundedConfirmHtml(fbResp, MAX_CONFIRM_HTML_BYTES);
    if (isGoogleLoginOrAccessHtml(html, fbResp.url)) {
      authRequired = true;
    }
    if (isGoogleQuotaExceededHtml(html)) {
      return {
        response: fbResp,
        authRequired: false,
        quotaExceeded: true,
        resolvedUrl: fbResp.url || docsUrl,
        cookieHeader: merged || cookies
      };
    }
    const nextExtra = extractFormHiddenInputs(html);
    const nextConfirm = nextExtra.confirm || extractConfirmHtmlToken(html, 'confirm') || 't';
    const nextUuid = nextExtra.uuid || extractConfirmHtmlToken(html, 'uuid');
    const nextAt = nextExtra.at || extractConfirmHtmlToken(html, 'at');
    const finalHeaders = merged ? { ...baseHeaders, Cookie: merged } : baseHeaders;
    const finalUrl = buildPublicDriveDownloadUrl(nextUuid ? 'usercontent' : 'docs', {
      ...nextExtra,
      id: fileId,
      export: 'download',
      confirm: nextConfirm,
      uuid: nextUuid,
      at: nextAt,
      resourcekey: resourceKey
    });
    const finalResp = await fetchWithUpstreamTimeout(
      finalUrl,
      {
        method: effectiveMethod,
        redirect: 'follow',
        headers: finalHeaders
      },
      signal,
      DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
    );
    if (finalResp.status === 401 || finalResp.status === 403) authRequired = true;
    const finalCookies = [merged, extractSetCookieHeader(finalResp.headers)].filter(Boolean).join('; ');
    const resolvedUrl = finalResp.url || finalUrl;
    if (isValidUpstream(finalResp)) {
      setCachedDriveUpstream(upstreamCacheKey, resolvedUrl, finalCookies || merged);
    }
    return {
      response: finalResp,
      authRequired,
      quotaExceeded: quotaExceeded || finalResp.status === 429,
      resolvedUrl,
      cookieHeader: finalCookies || merged
    };
  }

  return {
    response: fbResp,
    authRequired,
    quotaExceeded: quotaExceeded || fbResp.status === 429,
    resolvedUrl: fbResp.url || docsUrl,
    cookieHeader: merged || cookies
  };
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
): Promise<{ buffer: Buffer; totalSizeBytes?: number; contentType?: string } | null> {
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
  let totalSizeBytes = totalMatch?.[1] ? Number(totalMatch[1]) : undefined;
  if (!totalSizeBytes && startByte === 0 && resp.status === 200) {
    const cl = Number(resp.headers.get('content-length') || 0);
    if (Number.isFinite(cl) && cl > 0) totalSizeBytes = cl;
  }
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const arr = await resp.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    totalSizeBytes: Number.isFinite(totalSizeBytes) ? totalSizeBytes : undefined,
    contentType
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
  if (cached && (cached.containerFormat !== 'mpegts' || (cached.durationSec && cached.durationSec > 0))) {
    return {
      containerFormat: cached.containerFormat,
      sizeBytes: cached.sizeBytes,
      durationSec: cached.durationSec,
      firstPtsSec: cached.firstPtsSec,
      patPmtPrefix: cached.patPmtPrefix
    };
  }

  // Deduplicate concurrent probes (hover pre-warm + click share one upstream probe without double-fetching)
  const inflightKey = `${cacheKey}:${authToken ? 'auth' : 'pub'}`;
  const existingInflight = INFLIGHT_DRIVE_PROBES.get(inflightKey);
  if (existingInflight) {
    return existingInflight;
  }

  const probePromise = (async (): Promise<Omit<DriveContainerProbe, 'expiresAt'> | null> => {
    const sharedCtrl = new AbortController();
    const sharedTimer = setTimeout(() => sharedCtrl.abort(), 7500);
    try {
      const head = await fetchDriveRangeBuffer(fileId, resourceKey, authToken, 0, 131071, sharedCtrl.signal);
      if (!head || head.buffer.length < 16) return null;

      const tsInfo = parseTsPatPmtAndPts(head.buffer);
      if (!tsInfo.isMpegTs) {
        const isMp4 = head.buffer.subarray(4, 16).toString('latin1').includes('ftyp');
        const isWebm =
          head.buffer[0] === 0x1a &&
          head.buffer[1] === 0x45 &&
          head.buffer[2] === 0xdf &&
          head.buffer[3] === 0xa3;
        const resolvedCt =
          head.contentType && !head.contentType.includes('octet-stream')
            ? head.contentType
            : isWebm
            ? 'video/webm'
            : 'video/mp4';
        if (!authToken) {
          setCachedDriveHead(cacheKey, head.buffer, head.totalSizeBytes, resolvedCt);
        }
        const mp4Dur = isMp4 ? parseMp4MvhdDurationSec(head.buffer) : undefined;
        const probeResult: Omit<DriveContainerProbe, 'expiresAt'> = {
          containerFormat: isMp4 ? 'mp4' : isWebm ? 'webm' : 'unknown',
          sizeBytes: head.totalSizeBytes,
          durationSec: mp4Dur
        };
        setCachedDriveContainer(cacheKey, probeResult);
        return probeResult;
      }

      // Cache the 128 KB MPEG-TS head bytes for instant 0ms first-frame delivery on /api/drive/stream
      if (!authToken) {
        setCachedDriveHead(cacheKey, head.buffer, head.totalSizeBytes, 'video/mp2t');
      }

      // Compute immediate bitrate-based duration estimate and cache MPEG-TS container info right away
      // so /api/drive/resolve NEVER misses containerFormat='mpegts' even if the optional tail probe exceeds its budget
      let headEstimatedDuration: number | undefined;
      if (
        head.totalSizeBytes &&
        tsInfo.firstPtsSec !== null &&
        tsInfo.lastPtsSec !== null &&
        tsInfo.lastPtsSec > tsInfo.firstPtsSec + 0.25
      ) {
        const headSpanSec = tsInfo.lastPtsSec - tsInfo.firstPtsSec;
        const estimated = (head.totalSizeBytes / Math.max(1, head.buffer.length)) * headSpanSec;
        if (Number.isFinite(estimated) && estimated > 1 && estimated < 86400) {
          headEstimatedDuration = Math.round(estimated * 100) / 100;
        }
      }

      setCachedDriveContainer(cacheKey, {
        containerFormat: 'mpegts',
        sizeBytes: head.totalSizeBytes,
        durationSec: headEstimatedDuration,
        firstPtsSec: tsInfo.firstPtsSec ?? undefined,
        patPmtPrefix: tsInfo.patPmtPrefix
      });

      let durationSec: number | undefined;
      if (
        head.totalSizeBytes &&
        head.totalSizeBytes > 196608 &&
        tsInfo.firstPtsSec !== null
      ) {
        // Fast 1.4s capped tail window hits the cached Google CDN URL in 1 hop; falls back cleanly to head bitrate estimation if slow
        const tailCtrl = new AbortController();
        const tailTimer = setTimeout(() => tailCtrl.abort(), 1400);
        const onSharedAbort = () => tailCtrl.abort();
        sharedCtrl.signal.addEventListener('abort', onSharedAbort, { once: true });
        const tailStart = Math.max(0, head.totalSizeBytes - 131072);
        const tail = await fetchDriveRangeBuffer(
          fileId,
          resourceKey,
          authToken,
          tailStart,
          head.totalSizeBytes - 1,
          tailCtrl.signal
        )
          .catch(() => null)
          .finally(() => {
            clearTimeout(tailTimer);
            sharedCtrl.signal.removeEventListener('abort', onSharedAbort);
          });
        if (tail && tail.buffer.length >= 188) {
          const tailTs = parseTsPatPmtAndPts(tail.buffer);
          if (tailTs.lastPtsSec !== null) {
            let delta = tailTs.lastPtsSec - tsInfo.firstPtsSec;
            if (delta < 0) {
              delta += 8589934592 / 90000; // 33-bit MPEG-TS PTS wrap-around
            }
            if (delta > 0 && delta < 86400) {
              durationSec = Math.round(delta * 100) / 100;
            }
          }
        }
      }

      if (!durationSec && headEstimatedDuration) {
        durationSec = headEstimatedDuration;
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
    } finally {
      clearTimeout(sharedTimer);
      INFLIGHT_DRIVE_PROBES.delete(inflightKey);
    }
  })();

  INFLIGHT_DRIVE_PROBES.set(inflightKey, probePromise);
  if (signal.aborted) return null;
  return probePromise;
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
  try {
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

  const probeCtrl = new AbortController();
  const probeTimer = setTimeout(() => probeCtrl.abort(), 9000);
  const probeTask = probeDriveContainerInfo(
    fileId,
    resourceKey,
    effectiveToken,
    probeCtrl.signal
  ).catch(() => null);

  const metaTask = (async () => {
    if (!effectiveToken) return;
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
  })();

  // Never stall /api/drive/resolve indefinitely: race probeTask against a 4.0s fast ceiling while probe continues warming RAM cache.
  // If the ceiling fires after head bytes already identified MPEG-TS, reuse the cached preliminary container info immediately!
  let fastCeilingTimer: ReturnType<typeof setTimeout> | null = null;
  const boundedProbeTask = Promise.race([
    probeTask,
    new Promise<null>((resolve) => {
      fastCeilingTimer = setTimeout(() => resolve(null), 4000);
    })
  ]);
  const [raceProbe] = await Promise.all([boundedProbeTask, metaTask]);
  if (fastCeilingTimer) clearTimeout(fastCeilingTimer);
  clearTimeout(probeTimer);
  const containerProbe = raceProbe || getCachedDriveContainer(`${fileId}:${resourceKey || ''}`);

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

  const metaDurationSec =
    fileMeta?.durationMillis && Number.isFinite(Number(fileMeta.durationMillis))
      ? Math.round((Number(fileMeta.durationMillis) / 1000) * 100) / 100
      : undefined;
  const resolvedDurationSec =
    containerProbe?.durationSec && containerProbe.durationSec > 0
      ? containerProbe.durationSec
      : metaDurationSec && metaDurationSec > 0
      ? metaDurationSec
      : undefined;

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
    sizeBytes: containerProbe?.sizeBytes || (fileMeta?.size ? Number(fileMeta.size) : undefined),
    durationSec: resolvedDurationSec,
    firstPtsSec: containerProbe?.firstPtsSec,
    warning: metaWarning || undefined,
    streamUrl: relativeStreamUrl,
    absoluteStreamUrl
  });
  } catch {
    if (!res.headersSent) {
      res.status(502).json({
        ok: false,
        error: 'DRIVE_RESOLVE_FAILED',
        message: 'Could not resolve Google Drive video stream.'
      });
    }
  }
});

// Predictive 30-Second Video Pre-Bufferer: pulls the exact next 30 seconds of a high-probability public lecture into RAM
app.post('/api/drive/prebuffer', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      url?: string;
      fileId?: string;
      resourceKey?: string;
      startSec?: number;
      windowSec?: number;
    };

    // Never mix authenticated private Drive files into the shared public RAM prebuffer pool
    if (getBearerTokenFromReq(req)) {
      res.status(200).json({ ok: true, skipped: 'authenticated' });
      return;
    }

    let fileId = String(body.fileId || '').trim();
    let resourceKey = String(body.resourceKey || '').trim();
    if (!fileId && body.url) {
      const extracted = extractDriveIdAndKeyFromAnyLink(String(body.url).slice(0, 2048));
      fileId = extracted.fileId;
      if (!resourceKey) resourceKey = extracted.resourceKey;
    }

    if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
      res.status(400).json({ ok: false, error: 'INVALID_FILE_ID' });
      return;
    }
    if (resourceKey && !DRIVE_RK_REGEX.test(resourceKey)) {
      res.status(400).json({ ok: false, error: 'INVALID_RESOURCE_KEY' });
      return;
    }

    const rawStartSec = Number(body.startSec || 0);
    const startSec = Number.isFinite(rawStartSec) && rawStartSec > 0 ? Math.min(86400, rawStartSec) : 0;
    const rawWindowSec = Number(body.windowSec || 60);
    const windowSec =
      Number.isFinite(rawWindowSec) && rawWindowSec > 0
        ? Math.max(5, Math.min(60, Math.round(rawWindowSec)))
        : 60;

    const fileKey = `${fileId}:${resourceKey || ''}`;
    const inflightKey = `${fileKey}:${startSec <= 1.5 ? 0 : Math.floor(startSec / 10) * 10}`;
    const existingTask = INFLIGHT_PREBUFFERS.get(inflightKey);
    if (existingTask) {
      const r = await existingTask;
      res.status(200).json({ ...r, deduped: true });
      return;
    }

    if (activePrebufferCount >= MAX_CONCURRENT_PREBUFFERS) {
      res.status(200).json({ ok: true, skipped: 'busy' });
      return;
    }

    const task = (async () => {
      activePrebufferCount += 1;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18_000);
      try {
        const info = await probeDriveContainerInfo(fileId, resourceKey, '', ctrl.signal);
        if (!info || !info.sizeBytes || info.sizeBytes <= 0) {
          return { ok: false, prebufferedBytes: 0, startByte: 0 };
        }

        const totalSize = info.sizeBytes;
        const estimatedBytesPerSec =
          info.durationSec && info.durationSec > 1 ? totalSize / info.durationSec : 115 * 1024;
        const targetBytes = Math.min(
          MAX_DRIVE_PREBUFFER_ITEM_BYTES,
          totalSize,
          Math.max(512 * 1024, Math.ceil(estimatedBytesPerSec * windowSec * 1.15))
        );
        const defaultCt =
          info.containerFormat === 'mpegts'
            ? 'video/mp2t'
            : info.containerFormat === 'webm'
            ? 'video/webm'
            : 'video/mp4';

        // Case A: Preload the first 60 seconds from byte 0 (next lecture in sequence)
        if (startSec <= 1.5 || !info.durationSec || info.durationSec <= 0) {
          const existingStart = getPrebufferSegmentAtStart(fileKey);
          if (existingStart && existingStart.buffer.byteLength >= Math.min(targetBytes, totalSize) * 0.9) {
            return { ok: true, prebufferedBytes: existingStart.buffer.byteLength, startByte: 0 };
          }

          const cachedHead = getCachedDriveHead(fileKey);
          const baseBuf =
            existingStart && existingStart.buffer.byteLength > (cachedHead?.buffer.byteLength || 0)
              ? existingStart.buffer
              : cachedHead?.buffer || null;
          const baseLen = baseBuf ? baseBuf.byteLength : 0;
          const baseCt = existingStart?.contentType || cachedHead?.contentType || '';
          const endByte = Math.min(totalSize - 1, targetBytes - 1);

          if (baseBuf && baseLen >= endByte + 1) {
            setPrebufferSegment(fileKey, 0, baseBuf, totalSize, baseCt || defaultCt);
            return { ok: true, prebufferedBytes: baseLen, startByte: 0 };
          }

          const fetchFrom = baseLen;
          const slice = await fetchDriveRangeBuffer(
            fileId,
            resourceKey,
            '',
            fetchFrom,
            endByte,
            ctrl.signal
          );
          if (!slice || slice.buffer.byteLength === 0) {
            return { ok: false, prebufferedBytes: baseLen, startByte: 0 };
          }

          const fullBuf = baseBuf ? Buffer.concat([baseBuf, slice.buffer]) : slice.buffer;
          const ct =
            baseCt ||
            (slice.contentType && !slice.contentType.includes('octet-stream')
              ? slice.contentType
              : defaultCt);
          setPrebufferSegment(fileKey, 0, fullBuf, totalSize, ct);
          return { ok: true, prebufferedBytes: fullBuf.byteLength, startByte: 0 };
        }

        // Case B: Mid-video resume prebuffer for MPEG-TS (exact IDR keyframe + next 30 seconds)
        if (info.containerFormat === 'mpegts') {
          const existingTs = getMatchingTsResumePrebuffer(fileKey, startSec);
          if (existingTs) {
            return {
              ok: true,
              prebufferedBytes: existingTs.payload.byteLength,
              startByte: existingTs.startByte
            };
          }

          const ratio = Math.max(0, Math.min(0.99, startSec / info.durationSec));
          const approxByte = Math.floor((ratio * totalSize) / 188) * 188;
          const windowEnd = Math.min(totalSize - 1, approxByte + targetBytes - 1);
          const slice = await fetchDriveRangeBuffer(
            fileId,
            resourceKey,
            '',
            approxByte,
            windowEnd,
            ctrl.signal
          );
          if (!slice || slice.buffer.byteLength < 188) {
            return { ok: false, prebufferedBytes: 0, startByte: approxByte };
          }

          const found = findTsSeekPacket(slice.buffer, approxByte);
          const actualStartSec =
            found.ptsSec !== null && info.firstPtsSec !== undefined
              ? Math.max(0, Math.round((found.ptsSec - info.firstPtsSec) * 100) / 100)
              : startSec;
          const idrOffset = Math.max(0, found.startByte - approxByte);
          if (idrOffset >= slice.buffer.byteLength) {
            return { ok: false, prebufferedBytes: 0, startByte: approxByte };
          }

          const trimmedPayload = Buffer.from(slice.buffer.subarray(idrOffset));
          setTsResumePrebuffer(fileKey, {
            targetSec: startSec,
            startByte: found.startByte,
            actualStartSec,
            nextContinueByte: approxByte + slice.buffer.byteLength,
            totalSizeBytes: totalSize,
            durationSec: info.durationSec,
            payload: trimmedPayload
          });
          return {
            ok: true,
            prebufferedBytes: trimmedPayload.byteLength,
            startByte: found.startByte
          };
        }

        // Case C: Mid-video resume & rolling +60s prebuffer for MP4/WebM
        const ratio = Math.max(0, Math.min(0.98, startSec / info.durationSec));
        const approxStart = Math.floor((ratio * totalSize) / 4096) * 4096;
        const existingMid = findPrebufferSegmentCovering(fileKey, approxStart);
        const requiredCoverage = Math.min(targetBytes, Math.max(512 * 1024, totalSize - approxStart)) * 0.75;
        if (existingMid && existingMid.startByte + existingMid.buffer.byteLength - approxStart >= requiredCoverage) {
          return {
            ok: true,
            prebufferedBytes: existingMid.buffer.byteLength,
            startByte: existingMid.startByte
          };
        }

        const endByte = Math.min(totalSize - 1, approxStart + targetBytes - 1);
        const slice = await fetchDriveRangeBuffer(
          fileId,
          resourceKey,
          '',
          approxStart,
          endByte,
          ctrl.signal
        );
        if (!slice || slice.buffer.byteLength === 0) {
          return { ok: false, prebufferedBytes: 0, startByte: approxStart };
        }

        const cachedHead = getCachedDriveHead(fileKey);
        const ct =
          cachedHead?.contentType ||
          (slice.contentType && !slice.contentType.includes('octet-stream')
            ? slice.contentType
            : defaultCt);
        setPrebufferSegment(fileKey, approxStart, slice.buffer, totalSize, ct);
        return { ok: true, prebufferedBytes: slice.buffer.byteLength, startByte: approxStart };
      } finally {
        clearTimeout(timer);
        activePrebufferCount = Math.max(0, activePrebufferCount - 1);
        INFLIGHT_PREBUFFERS.delete(inflightKey);
      }
    })();

    INFLIGHT_PREBUFFERS.set(inflightKey, task);
    const result = await task;
    res.status(200).json(result);
  } catch {
    if (!res.headersSent) {
      res.status(200).json({ ok: false, skipped: 'error' });
    }
  }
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

    // 0ms hit if predictive preloader already pre-buffered this resume point's next 30 seconds
    if (!authToken) {
      const prebufferedTs = getMatchingTsResumePrebuffer(`${fileId}:${resourceKey || ''}`, targetSec);
      if (prebufferedTs) {
        setTsSeekPrefetch(`${fileId}:${resourceKey || ''}:${prebufferedTs.startByte}`, {
          startByte: prebufferedTs.startByte,
          nextContinueByte: prebufferedTs.nextContinueByte,
          totalSizeBytes: prebufferedTs.totalSizeBytes,
          actualStartSec: prebufferedTs.actualStartSec,
          durationSec: prebufferedTs.durationSec,
          payload: prebufferedTs.payload
        });
        res.status(200).json({
          ok: true,
          startByte: prebufferedTs.startByte,
          actualStartSec: prebufferedTs.actualStartSec,
          durationSec: prebufferedTs.durationSec
        });
        return;
      }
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

    const idrOffset = Math.max(0, found.startByte - approxByte);
    if (idrOffset < slice.buffer.length && info.sizeBytes) {
      setTsSeekPrefetch(`${fileId}:${resourceKey || ''}:${found.startByte}`, {
        startByte: found.startByte,
        nextContinueByte: approxByte + slice.buffer.length,
        totalSizeBytes: info.sizeBytes,
        actualStartSec,
        durationSec: info.durationSec,
        payload: Buffer.from(slice.buffer.subarray(idrOffset))
      });
    }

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

// Zero-latency local metadata read for exact GOP-aligned actualStartSec after single-hop TS targetSec seek
app.get('/api/drive/ts-seek-meta', (req, res) => {
  const seekId = String(req.query.seekId || '').trim();
  setStreamCorsHeaders(res, req, false);
  if (!seekId || seekId.length > 80) {
    res.status(400).json({ ok: false });
    return;
  }
  const meta = getTsSeekResultMeta(seekId);
  if (!meta) {
    res.status(404).json({ ok: false });
    return;
  }
  res.status(200).json({
    ok: true,
    startByte: meta.startByte,
    actualStartSec: meta.actualStartSec,
    durationSec: meta.durationSec
  });
});

// Step 3: Zero-RAM HTTP 206 Partial Content Byte-Range Video Streamer (Authenticated Drive API OR Public Drive)
app.options('/api/drive/stream', (req, res) => {
  const hasAuthParam = Boolean(String(req.query.ticket || '').trim() || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthParam);
  res.setHeader('Access-Control-Max-Age', '86400');
  res.status(204).end();
});

const handleDriveStreamRequest = async (req: express.Request, res: express.Response) => {
  const abortCtrl = new AbortController();
  req.socket?.setNoDelay?.(true);
  try {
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
  const isDownloadMode = String(req.query.download || '') === '1';
  const isLowNet = !isDownloadMode && String(req.query.lowNet || '') === '1';
  const requestedFilename = String(req.query.filename || '').trim();
  const isTsStream = !isDownloadMode && String(req.query.ts || '') === '1';
  const isRawStream = isDownloadMode || String(req.query.raw || '') === '1';
  const transmuxFormat = isDownloadMode ? '' : String(req.query.transmux || '').toLowerCase();
  const requestedQuality = isDownloadMode ? '' : String(req.query.quality || '').toLowerCase();
  const rawStartByte = Number(req.query.startByte || 0);
  const startByte =
    Number.isFinite(rawStartByte) && rawStartByte > 0
      ? Math.floor(rawStartByte / 188) * 188
      : 0;

  const requestedFormat = String(req.query.format || 'mp4').toLowerCase() === 'ts' ? 'ts' : 'mp4';

  const QUALITY_PRESETS: Record<
    string,
    { height: number; crf: string; maxrate: string; bufsize: string; audioBitrate: string }
  > = {
    '240p': { height: 240, crf: '31', maxrate: '260k', bufsize: '260k', audioBitrate: '48k' },
    '360p': {
      height: 360,
      crf: isLowNet ? '30' : '29',
      maxrate: isLowNet ? '420k' : '520k',
      bufsize: isLowNet ? '420k' : '520k',
      audioBitrate: '64k'
    },
    '480p': {
      height: 480,
      crf: isLowNet ? '28' : '27',
      maxrate: isLowNet ? '780k' : '950k',
      bufsize: isLowNet ? '780k' : '950k',
      audioBitrate: '96k'
    },
    '720p': { height: 720, crf: '26', maxrate: '1600k', bufsize: '1600k', audioBitrate: '96k' },
    '1080p': { height: 1080, crf: '25', maxrate: '2800k', bufsize: '2800k', audioBitrate: '128k' }
  };

  const qualityPreset = QUALITY_PRESETS[requestedQuality];
  if (qualityPreset) {
    if (method === 'HEAD') {
      res.setHeader('Content-Type', requestedFormat === 'ts' ? 'video/mp2t' : 'video/mp4');
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).end();
      return;
    }

    const rawSeekSec = Number(req.query.ss || req.query.targetSec || 0);
    const seekSec = Number.isFinite(rawSeekSec) && rawSeekSec > 0 ? Math.min(rawSeekSec, 86400) : 0;
    const rawSid = String(req.query.sid || '').trim();
    const safeSid = SAFE_SESSION_ID_REGEX.test(rawSid) ? rawSid : 'default';
    const rawQgen = Number(req.query.qgen || 0);
    const reqQgen = Number.isFinite(rawQgen) && rawQgen > 0 ? Math.floor(rawQgen) : 0;
    const transcodeSessionKey = `drive:${fileId}:${safeSid}`;

    // Wire client disconnect abort IMMEDIATELY before any async Drive probe/fetch!
    const abortOnEarlyClose = () => {
      if (!res.writableFinished) {
        abortCtrl.abort();
      }
    };
    res.on('close', abortOnEarlyClose);
    res.on('error', abortOnEarlyClose);

    // Reject stale requests from earlier switches & immediately preempt older FFmpegs BEFORE any await
    if (!beginQualityTranscodeGeneration(transcodeSessionKey, reqQgen)) {
      res.status(409).end();
      return;
    }

    const localParams = new URLSearchParams({ id: fileId });
    if (resourceKey) localParams.set('rk', resourceKey);
    if (ticket) localParams.set('ticket', ticket);

    const cacheKey = `${fileId}:${resourceKey || ''}`;
    const cachedInfo = getCachedDriveContainer(cacheKey);
    const isTsSource = cachedInfo?.containerFormat === 'mpegts' || String(req.query.srcFormat || '') === 'ts';

    // Single-hop IDR byte resolution for MPEG-TS quality seeks so FFmpeg gets PAT/PMT + IDR keyframe at 0ms
    let effectiveTsStartByte = startByte;
    let resolvedActualStartSec = seekSec;
    if (isTsSource && seekSec > 1.5 && effectiveTsStartByte === 0) {
      try {
        pruneExpiredDriveTickets();
        const ticketEntryForQ = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
        const authTokenForQ = ticketEntryForQ?.accessToken || getBearerTokenFromReq(req);
        const info =
          cachedInfo && cachedInfo.patPmtPrefix && cachedInfo.patPmtPrefix.length > 0
            ? cachedInfo
            : (await probeDriveContainerInfo(fileId, resourceKey, authTokenForQ, abortCtrl.signal)) ||
              cachedInfo;
        if (
          abortCtrl.signal.aborted ||
          res.destroyed ||
          res.writableEnded ||
          !isQualityTranscodeGenerationCurrent(transcodeSessionKey, reqQgen)
        ) {
          return;
        }
        // Only jump straight to mid-file startByte when we have a valid PAT/PMT prefix to prepend for FFmpeg!
        if (
          info &&
          info.sizeBytes &&
          info.durationSec &&
          info.durationSec > 0 &&
          info.patPmtPrefix &&
          info.patPmtPrefix.length > 0
        ) {
          const safeMaxByte = Math.max(0, Math.floor((info.sizeBytes - 524288) / 188) * 188);
          const ratio = Math.max(0, Math.min(0.992, seekSec / info.durationSec));
          const approxByte = Math.min(safeMaxByte, Math.floor((ratio * info.sizeBytes) / 188) * 188);
          const windowEnd = Math.min(info.sizeBytes - 1, approxByte + 262143);
          const slice = await fetchDriveRangeBuffer(
            fileId,
            resourceKey,
            authTokenForQ,
            approxByte,
            windowEnd,
            abortCtrl.signal
          );
          if (
            abortCtrl.signal.aborted ||
            res.destroyed ||
            res.writableEnded ||
            !isQualityTranscodeGenerationCurrent(transcodeSessionKey, reqQgen)
          ) {
            return;
          }
          if (slice && slice.buffer.length >= 188) {
            const found = findTsSeekPacket(slice.buffer, approxByte);
            effectiveTsStartByte = Math.min(
              safeMaxByte,
              Math.max(0, Math.floor(found.startByte / 188) * 188)
            );
            if (
              typeof found.ptsSec === 'number' &&
              typeof info.firstPtsSec === 'number' &&
              Number.isFinite(found.ptsSec - info.firstPtsSec)
            ) {
              resolvedActualStartSec = Math.max(0, Math.min(info.durationSec, found.ptsSec - info.firstPtsSec));
            }
            const idrOffset = Math.max(0, effectiveTsStartByte - approxByte);
            if (idrOffset < slice.buffer.length) {
              setTsSeekPrefetch(`${cacheKey}:${effectiveTsStartByte}`, {
                payload: slice.buffer.subarray(idrOffset),
                nextContinueByte: approxByte + slice.buffer.length,
                totalSizeBytes: info.sizeBytes,
                actualStartSec: resolvedActualStartSec,
                durationSec: info.durationSec
              });
            }
          } else {
            effectiveTsStartByte = approxByte;
          }
        }
      } catch {
        // Fall through cleanly if abort or probe fails
      }
      if (
        abortCtrl.signal.aborted ||
        res.destroyed ||
        res.writableEnded ||
        !isQualityTranscodeGenerationCurrent(transcodeSessionKey, reqQgen)
      ) {
        return;
      }
    }

    let ffInputArgs: string[] = [];
    if (isTsSource && effectiveTsStartByte > 0) {
      localParams.set('ts', '1');
      localParams.set('startByte', String(effectiveTsStartByte));
      ffInputArgs = [
        '-rw_timeout',
        '15000000',
        '-seekable',
        '0',
        '-reconnect',
        '1',
        '-reconnect_streamed',
        '1',
        '-reconnect_on_network_error',
        '1',
        '-reconnect_delay_max',
        '2',
        '-fflags',
        '+genpts+discardcorrupt',
        '-analyzeduration',
        '2000000',
        '-probesize',
        '2000000',
        '-i',
        `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`
      ];
    } else if (isTsSource) {
      localParams.set('ts', '1');
      if (seekSec > 1.5) {
        localParams.set('targetSec', seekSec.toFixed(2));
      }
      ffInputArgs = [
        '-rw_timeout',
        '15000000',
        '-seekable',
        '0',
        '-reconnect',
        '1',
        '-reconnect_streamed',
        '1',
        '-reconnect_on_network_error',
        '1',
        '-reconnect_delay_max',
        '2',
        '-fflags',
        '+genpts+discardcorrupt',
        '-analyzeduration',
        '2000000',
        '-probesize',
        '2000000',
        '-i',
        `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`
      ];
    } else {
      // Seekable HTTP Range MP4/WebM input: use -seekable 1 only when seeking so byte-0 playback streams in 1 hop
      localParams.set('raw', '1');
      ffInputArgs = [
        '-rw_timeout',
        '15000000',
        '-seekable',
        seekSec > 0 ? '1' : '0',
        '-reconnect',
        '1',
        '-reconnect_streamed',
        '1',
        '-reconnect_on_network_error',
        '1',
        '-reconnect_delay_max',
        '2',
        '-fflags',
        '+genpts+discardcorrupt',
        ...(seekSec > 0 ? ['-ss', seekSec.toFixed(3)] : []),
        '-i',
        `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`
      ];
    }

    const ffOutputArgs =
      requestedFormat === 'ts'
        ? [
            '-f',
            'mpegts',
            '-mpegts_flags',
            '+resend_headers+initial_discontinuity',
            '-flush_packets',
            '1',
            'pipe:1'
          ]
        : [
            '-f',
            'mp4',
            '-movflags',
            'frag_keyframe+empty_moov+default_base_moof+omit_tfhd_offset',
            '-flush_packets',
            '1',
            'pipe:1'
          ];

    const ffArgs = [
      '-hide_banner',
      '-loglevel',
      'error',
      ...ffInputArgs,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-vf',
      `scale=-2:'trunc(min(ih,${qualityPreset.height})/2)*2':flags=fast_bilinear`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-x264-params',
      'rc-lookahead=0:bframes=0:scenecut=0:aq-mode=0:me=dia:subme=0:trellis=0',
      '-threads',
      '0',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      qualityPreset.crf,
      '-maxrate',
      qualityPreset.maxrate,
      '-bufsize',
      qualityPreset.bufsize,
      '-g',
      '24',
      '-keyint_min',
      '24',
      '-c:a',
      'aac',
      '-ar',
      '44100',
      '-b:a',
      qualityPreset.audioBitrate,
      '-ac',
      '2',
      '-avoid_negative_ts',
      'make_zero',
      '-max_muxing_queue_size',
      '1024',
      ...ffOutputArgs
    ];

    const ff = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let headersCommitted = false;
    let isKilled = false;
    let stderrTail = '';
    const preCommitChunks: Buffer[] = [];
    let preCommitBytes = 0;
    const MOOF_MARKER = Buffer.from('moof');

    ff.stderr.on('data', (errChunk: Buffer) => {
      if (stderrTail.length < 1024) {
        stderrTail += errChunk.toString('utf8');
        if (stderrTail.length > 1024) stderrTail = stderrTail.slice(-1024);
      }
    });

    const killFfmpeg = () => {
      if (isKilled) return;
      isKilled = true;
      try {
        ff.kill('SIGKILL');
      } catch {}
    };
    const unregisterActive = registerActiveQualityTranscode(transcodeSessionKey, reqQgen, killFfmpeg);
    if (!unregisterActive) {
      if (!res.headersSent) res.status(409).end();
      return;
    }

    const startupTimer = setTimeout(() => {
      if (!headersCommitted) {
        killFfmpeg();
      }
    }, 24_000);
    const clearStartupTimer = () => clearTimeout(startupTimer);
    const commitHeaders = () => {
      if (headersCommitted || res.headersSent) return;
      headersCommitted = true;
      clearStartupTimer();
      res.setHeader('Content-Type', requestedFormat === 'ts' ? 'video/mp2t' : 'video/mp4');
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('X-Stream-Quality', requestedQuality);
      res.setHeader('X-Stream-Format', requestedFormat);
      res.setHeader('X-Actual-Start-Sec', resolvedActualStartSec.toFixed(3));
      res.status(200);
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }
    };
    const cleanupOnDisconnect = () => {
      clearStartupTimer();
      unregisterActive();
      if (!res.writableFinished) killFfmpeg();
    };
    res.off('close', abortOnEarlyClose);
    res.off('error', abortOnEarlyClose);
    res.on('close', cleanupOnDisconnect);
    res.on('error', () => {
      clearStartupTimer();
      unregisterActive();
      killFfmpeg();
    });
    ff.stdout.on('data', (chunk: Buffer) => {
      if (res.destroyed || res.writableEnded) return;
      if (!headersCommitted) {
        preCommitChunks.push(chunk);
        preCommitBytes += chunk.length;
        if (requestedFormat === 'ts') {
          // Commit immediately once valid MPEG-TS packets begin flowing (~170ms across all qualities)
          if (preCommitBytes < 188) {
            return;
          }
        } else {
          // For fMP4 fallback, check combined buffer so moof markers split across chunks are detected immediately
          const combinedCheck =
            preCommitChunks.length === 1 ? preCommitChunks[0] : Buffer.concat(preCommitChunks);
          if (!combinedCheck.includes(MOOF_MARKER) && preCommitBytes < 262_144) {
            return;
          }
        }
        commitHeaders();
        const initialBurst =
          preCommitChunks.length === 1 ? preCommitChunks[0] : Buffer.concat(preCommitChunks);
        preCommitChunks.length = 0;
        preCommitBytes = 0;
        if (!res.write(initialBurst)) {
          ff.stdout.pause();
          res.once('drain', () => {
            try {
              ff.stdout.resume();
            } catch {}
          });
        }
        return;
      }
      if (!res.write(chunk)) {
        ff.stdout.pause();
        res.once('drain', () => {
          try {
            ff.stdout.resume();
          } catch {}
        });
      }
    });
    ff.on('error', () => {
      clearStartupTimer();
      unregisterActive();
      if (!headersCommitted && !res.headersSent) {
        res.status(502).json({ ok: false, error: 'STREAM_TRANSCODE_FAILED' });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
    ff.on('close', (code) => {
      clearStartupTimer();
      unregisterActive();
      if (!headersCommitted && !res.headersSent) {
        if (stderrTail.trim()) {
          console.warn(`[quality-transcode] drive ${requestedQuality} (${requestedFormat}) failed (code=${code}): ${stderrTail.trim().slice(0, 300)}`);
        }
        res.status(502).json({ ok: false, error: 'STREAM_TRANSCODE_EMPTY' });
      } else if (!res.writableFinished && !res.writableEnded) {
        res.end();
      }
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
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '2',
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
    const ff = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
    let headersCommitted = false;
    const killFfmpeg = () => {
      try {
        ff.kill('SIGKILL');
      } catch {}
    };
    const startupTimer = setTimeout(() => {
      if (!headersCommitted) {
        killFfmpeg();
      }
    }, 15_000);
    const clearStartupTimer = () => clearTimeout(startupTimer);
    const commitHeaders = () => {
      if (headersCommitted || res.headersSent) return;
      headersCommitted = true;
      clearStartupTimer();
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200);
    };
    res.on('close', () => {
      clearStartupTimer();
      if (!res.writableFinished) killFfmpeg();
    });
    res.on('error', () => {
      clearStartupTimer();
      killFfmpeg();
    });
    ff.stdout.on('data', (chunk: Buffer) => {
      if (res.destroyed || res.writableEnded) return;
      commitHeaders();
      if (!res.write(chunk)) {
        ff.stdout.pause();
        res.once('drain', () => {
          try {
            ff.stdout.resume();
          } catch {}
        });
      }
    });
    ff.on('error', () => {
      clearStartupTimer();
      if (!headersCommitted && !res.headersSent) {
        res.status(502).json({ ok: false, error: 'STREAM_TRANSMUX_FAILED' });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
    ff.on('close', () => {
      clearStartupTimer();
      if (!headersCommitted && !res.headersSent) {
        res.status(502).json({ ok: false, error: 'STREAM_TRANSMUX_EMPTY' });
      } else if (!res.writableFinished && !res.writableEnded) {
        res.end();
      }
    });
    return;
  }

  const hasValidIncomingRange = Boolean(incomingRange && RANGE_HEADER_REGEX.test(incomingRange));
  let safeRange = hasValidIncomingRange
    ? clampDriveRangeHeader(incomingRange, method, isLowNet)
    : method === 'HEAD'
    ? 'bytes=0-0'
    : '';
  if (isRawStream) {
    safeRange = hasValidIncomingRange ? incomingRange : '';
  } else if (isTsStream) {
    if (method === 'HEAD') {
      safeRange = `bytes=${startByte}-${startByte}`;
    } else if (!hasValidIncomingRange) {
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

  let activeNodeStream: Readable | null = null;
  const cleanupStream = () => {
    abortCtrl.abort();
    if (activeNodeStream) {
      try {
        activeNodeStream.destroy();
      } catch {}
      activeNodeStream = null;
    }
  };
  res.on('close', () => {
    if (!res.writableFinished) {
      cleanupStream();
    }
  });
  res.on('error', cleanupStream);

    pruneExpiredDriveTickets();
    let upstream: Response | null = null;
    let authRequired = false;

    // Path A: Authenticated Google Drive API v3 alt=media streaming (supports private Drive videos + 206 Range!)
    const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
    const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);

    // Instant Single-Hop TS Target-Second / Prefetch-Cache Streamer:
    // Flushes the resolved IDR keyframe chunk in the very first packet so the video frame paints immediately,
    // then seamlessly pipes the contiguous continuation byte range without any duplicate Drive round-trip.
    const rawTargetSecParam = req.query.targetSec;
    const hasTargetSecParam =
      isTsStream &&
      method === 'GET' &&
      rawTargetSecParam !== undefined &&
      String(rawTargetSecParam).trim() !== '';
    const parsedTargetSec = hasTargetSecParam ? Math.max(0, Number(rawTargetSecParam)) : 0;
    const seekIdParam = String(req.query.seekId || '').trim();

    if (
      isTsStream &&
      method === 'GET' &&
      (!incomingRange || /^bytes=0-/i.test(incomingRange)) &&
      ((hasTargetSecParam && Number.isFinite(parsedTargetSec) && parsedTargetSec > 1.5) || startByte > 0)
    ) {
      let fastPayload: Buffer | null = null;
      let fastNextContinueByte = 0;
      let fastTotalSizeBytes = 0;
      let fastActualStartSec = parsedTargetSec;
      let fastDurationSec = 0;
      let fastPatPmtPrefix: Buffer | null = null;

      const cacheKey = `${fileId}:${resourceKey || ''}`;
      if (hasTargetSecParam && parsedTargetSec > 1.5) {
        // 0ms RAM hit when predictive preloader already pre-buffered this resume point's next 30 seconds!
        const prebufferedTs = !authToken
          ? getMatchingTsResumePrebuffer(cacheKey, parsedTargetSec)
          : null;
        if (prebufferedTs) {
          const cachedContainer = getCachedDriveContainer(cacheKey);
          fastPatPmtPrefix = cachedContainer?.patPmtPrefix || null;
          fastPayload = prebufferedTs.payload;
          fastNextContinueByte = prebufferedTs.nextContinueByte;
          fastTotalSizeBytes = prebufferedTs.totalSizeBytes;
          fastActualStartSec = prebufferedTs.actualStartSec;
          fastDurationSec = prebufferedTs.durationSec;
          if (seekIdParam) {
            setTsSeekResultMeta(seekIdParam, {
              startByte: prebufferedTs.startByte,
              actualStartSec: fastActualStartSec,
              durationSec: fastDurationSec
            });
          }
        } else {
          const info = await probeDriveContainerInfo(fileId, resourceKey, authToken, abortCtrl.signal);
          if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) return;
          const rawClientDur = Number(req.query.durSec || 0);
          const clientDurSec =
            Number.isFinite(rawClientDur) && rawClientDur > 1 ? Math.min(86400, rawClientDur) : 0;
          const effectiveTsDur =
            info?.durationSec && info.durationSec > 0 ? info.durationSec : clientDurSec;
          if (info && info.containerFormat === 'mpegts' && info.sizeBytes && effectiveTsDur > 0) {
            fastPatPmtPrefix = info.patPmtPrefix || null;
            fastTotalSizeBytes = info.sizeBytes;
            fastDurationSec = effectiveTsDur;
            const ratio = Math.max(0, Math.min(0.995, parsedTargetSec / effectiveTsDur));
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
            if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) return;
            if (slice && slice.buffer.length >= 188) {
              const found = findTsSeekPacket(slice.buffer, approxByte);
              fastActualStartSec =
                found.ptsSec !== null && info.firstPtsSec !== undefined
                  ? Math.max(0, Math.round((found.ptsSec - info.firstPtsSec) * 100) / 100)
                  : parsedTargetSec;
              const idrOffset = Math.max(0, found.startByte - approxByte);
              if (idrOffset < slice.buffer.length) {
                fastPayload = slice.buffer.subarray(idrOffset);
                fastNextContinueByte = approxByte + slice.buffer.length;
                if (seekIdParam) {
                  setTsSeekResultMeta(seekIdParam, {
                    startByte: found.startByte,
                    actualStartSec: fastActualStartSec,
                    durationSec: info.durationSec
                  });
                }
              }
            }
          }
        }
      } else if (startByte > 0) {
        const prefetched = getTsSeekPrefetch(`${cacheKey}:${startByte}`);
        if (prefetched) {
          const cachedContainer = getCachedDriveContainer(cacheKey);
          fastPatPmtPrefix = cachedContainer?.patPmtPrefix || null;
          fastPayload = prefetched.payload;
          fastNextContinueByte = prefetched.nextContinueByte;
          fastTotalSizeBytes = prefetched.totalSizeBytes;
          fastActualStartSec = prefetched.actualStartSec;
          fastDurationSec = prefetched.durationSec;
        }
      }

      if (fastPayload && fastPayload.length > 0) {
        if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) return;
        const isCompleteInFastPayload =
          fastTotalSizeBytes > 0 && fastNextContinueByte >= fastTotalSizeBytes;

        // Start continuation Drive range fetch immediately, AND flush the IDR fastPayload to the browser at 0ms
        // so the seeked frame decodes & renders instantly instead of waiting for a second Drive round-trip!
        const contUpstreamPromise: Promise<Response | null> = isCompleteInFastPayload
          ? Promise.resolve(null)
          : (async () => {
              const contRange = `bytes=${fastNextContinueByte}-`;
              if (authToken) {
                const authHeaders: Record<string, string> = {
                  Authorization: `Bearer ${authToken}`,
                  Range: contRange,
                  Accept: '*/*'
                };
                if (resourceKey) {
                  authHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
                }
                const r = await fetchWithUpstreamTimeout(
                  `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
                  { method: 'GET', headers: authHeaders },
                  abortCtrl.signal,
                  DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
                );
                if (r.status === 206 && isBinaryMediaUpstream(r)) {
                  return r;
                }
                try {
                  await r.body?.cancel();
                } catch {}
              }
              const serverKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
              if (serverKey) {
                const apiHeaders: Record<string, string> = { Range: contRange, Accept: '*/*' };
                if (resourceKey) {
                  apiHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
                }
                const r = await fetchWithUpstreamTimeout(
                  `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(serverKey)}`,
                  { method: 'GET', headers: apiHeaders },
                  abortCtrl.signal,
                  DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
                );
                if (r.status === 206 && isBinaryMediaUpstream(r)) {
                  return r;
                }
                try {
                  await r.body?.cancel();
                } catch {}
              }
              const pub = await fetchPublicDriveStream(
                fileId,
                resourceKey,
                contRange,
                'GET',
                abortCtrl.signal
              );
              if (pub.response.status === 206 && isBinaryMediaUpstream(pub.response)) {
                return pub.response;
              }
              try {
                await pub.response.body?.cancel();
              } catch {}
              return null;
            })().catch(() => null);

        res.setHeader('Content-Type', 'video/mp2t');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (Number.isFinite(fastActualStartSec)) {
          res.setHeader('X-TS-Start-Seconds', String(fastActualStartSec));
        }
        if (fastDurationSec > 0) {
          res.setHeader('X-TS-Duration-Seconds', String(fastDurationSec));
        }
        res.status(200);
        if (typeof res.flushHeaders === 'function') {
          res.flushHeaders();
        }
        if (fastPatPmtPrefix && fastPatPmtPrefix.length > 0 && !res.destroyed && !res.writableEnded) {
          res.write(fastPatPmtPrefix);
        }
        if (!res.destroyed && !res.writableEnded) {
          res.write(fastPayload);
        }

        const contUpstream = await contUpstreamPromise;
        if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) {
          try {
            await contUpstream?.body?.cancel();
          } catch {}
          return;
        }
        if (isCompleteInFastPayload || !contUpstream?.body) {
          if (!res.writableEnded) res.end();
          return;
        }
        const contNodeStream = Readable.fromWeb(
          contUpstream.body as unknown as import('node:stream/web').ReadableStream
        );
        activeNodeStream = contNodeStream;
        contNodeStream.on('error', () => {
          try {
            contNodeStream.unpipe(res);
          } catch {}
          if (!res.writableFinished && !res.writableEnded) {
            res.end();
          }
        });
        contNodeStream.pipe(res);
        return;
      }
    }

    // 0ms RAM Pre-Buffer & Head-Chunk Fast Path (serves predictive 30s RAM segments OR 128 KB head buffer at 0ms wait!)
    if (!isDownloadMode && !isRawStream && !authToken && startByte === 0 && !hasTargetSecParam) {
      const headCacheKey = `${fileId}:${resourceKey || ''}`;
      const prebufferedStart = getPrebufferSegmentAtStart(headCacheKey);
      const cachedHead = prebufferedStart
        ? {
            buffer: prebufferedStart.buffer,
            totalSizeBytes: prebufferedStart.totalSizeBytes,
            contentType: prebufferedStart.contentType
          }
        : getCachedDriveHead(headCacheKey);
      if (cachedHead && cachedHead.buffer.byteLength > 0) {
        const headBuf = cachedHead.buffer;
        const headLen = headBuf.byteLength;
        const totalSize = cachedHead.totalSizeBytes || 0;
        const headCt = isTsStream ? 'video/mp2t' : cachedHead.contentType || 'video/mp4';

        // Fast HEAD from RAM (0ms)
        if (method === 'HEAD' && totalSize > 0) {
          res.setHeader('Content-Type', headCt);
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Content-Length', String(totalSize));
          res.status(200).end();
          return;
        }

        // Fast MPEG-TS startup from byte 0: flush warm head bytes immediately while opening continuation upstream in parallel
        if (
          isTsStream &&
          method === 'GET' &&
          (!incomingRange || /^bytes=0-$/i.test(incomingRange))
        ) {
          const isCompleteInHead = totalSize > 0 && headLen >= totalSize;
          const contUpstreamPromise: Promise<Response | null> = isCompleteInHead
            ? Promise.resolve(null)
            : (async () => {
                const contRange = `bytes=${headLen}-`;
                const serverKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
                if (serverKey) {
                  const apiHeaders: Record<string, string> = { Range: contRange, Accept: '*/*' };
                  if (resourceKey) {
                    apiHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
                  }
                  const r = await fetchWithUpstreamTimeout(
                    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(serverKey)}`,
                    { method: 'GET', headers: apiHeaders },
                    abortCtrl.signal,
                    DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
                  );
                  if (r.status === 206 && isBinaryMediaUpstream(r)) {
                    return r;
                  }
                  try {
                    await r.body?.cancel();
                  } catch {}
                }
                const pub = await fetchPublicDriveStream(
                  fileId,
                  resourceKey,
                  contRange,
                  'GET',
                  abortCtrl.signal
                );
                if (pub.response.status === 206 && isBinaryMediaUpstream(pub.response)) {
                  return pub.response;
                }
                try {
                  await pub.response.body?.cancel();
                } catch {}
                return null;
              })().catch(() => null);

          const cachedContainer = getCachedDriveContainer(headCacheKey);
          res.setHeader('Content-Type', 'video/mp2t');
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          if (cachedContainer?.durationSec && cachedContainer.durationSec > 0) {
            res.setHeader('X-TS-Duration-Seconds', String(cachedContainer.durationSec));
          }
          res.status(200);
          if (typeof res.flushHeaders === 'function') {
            res.flushHeaders();
          }
          if (!res.destroyed && !res.writableEnded) {
            res.write(headBuf);
          }

          const contUpstream = await contUpstreamPromise;
          if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) {
            try {
              await contUpstream?.body?.cancel();
            } catch {}
            return;
          }
          if (isCompleteInHead || !contUpstream?.body) {
            if (!res.writableEnded) res.end();
            return;
          }
          const contNodeStream = Readable.fromWeb(
            contUpstream.body as unknown as import('node:stream/web').ReadableStream
          );
          activeNodeStream = contNodeStream;
          contNodeStream.on('error', () => {
            try {
              contNodeStream.unpipe(res);
            } catch {}
            if (!res.writableFinished && !res.writableEnded) {
              res.end();
            }
          });
          contNodeStream.pipe(res);
          return;
        }

        // Fast MP4/WebM Range from RAM (0ms instant 206 with exact Content-Length matching cached RAM bytes — zero ERR_CONTENT_LENGTH_MISMATCH!)
        // Checked even when cachedHead is absent/evicted so rolling mid-video 60s prebuffer segments still hit RAM at 0ms.
      }

      if (!isTsStream && method === 'GET' && hasValidIncomingRange) {
        const rangeMatch = incomingRange.match(/^bytes=(\d+)-(\d*)$/i);
        if (rangeMatch) {
          const reqStart = Number(rangeMatch[1]);
          const reqEndRaw = rangeMatch[2] ? Number(rangeMatch[2]) : null;
          const headBuf = cachedHead?.buffer || null;
          const headLen = headBuf ? headBuf.byteLength : 0;
          const headTotal = cachedHead?.totalSizeBytes || 0;
          const headCt = cachedHead?.contentType || 'video/mp4';

          const coveringSeg =
            Number.isFinite(reqStart) && reqStart >= 0
              ? findPrebufferSegmentCovering(headCacheKey, reqStart) ||
                (headBuf && headTotal > 0 && reqStart < headLen
                  ? {
                      fileKey: headCacheKey,
                      startByte: 0,
                      buffer: headBuf,
                      totalSizeBytes: headTotal,
                      contentType: headCt,
                      expiresAt: Date.now() + 60_000
                    }
                  : null)
              : null;

          if (coveringSeg && coveringSeg.totalSizeBytes > 0) {
            const segStart = coveringSeg.startByte;
            const segEndExclusive = segStart + coveringSeg.buffer.byteLength;
            const segOffset = reqStart - segStart;
            const segCt = coveringSeg.contentType || headCt;
            const segTotal = coveringSeg.totalSizeBytes;
            const effectiveSteadyCap = isLowNet
              ? LOW_NET_DRIVE_CHUNK_SIZE_BYTES
              : DRIVE_CHUNK_SIZE_BYTES;
            const requestedEnd =
              reqEndRaw !== null && Number.isFinite(reqEndRaw) && reqEndRaw >= reqStart
                ? Math.min(reqEndRaw, segTotal - 1, reqStart + effectiveSteadyCap - 1)
                : Math.min(segTotal - 1, segEndExclusive - 1);

            // Serve exact slice from RAM when the whole requested window fits OR >= 32 KB is already warm for an open-ended range
            const serveEnd = Math.min(requestedEnd, segEndExclusive - 1);
            const sliceLen = serveEnd - reqStart + 1;
            const canServeDirectlyFromRam =
              requestedEnd < segEndExclusive || (reqEndRaw === null && sliceLen >= 32768);

            if (canServeDirectlyFromRam && sliceLen > 0) {
              const slice = coveringSeg.buffer.subarray(segOffset, serveEnd - segStart + 1);
              res.setHeader('Content-Type', segCt);
              res.setHeader('Accept-Ranges', 'bytes');
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.setHeader('Content-Range', `bytes ${reqStart}-${serveEnd}/${segTotal}`);
              res.setHeader('Content-Length', String(slice.byteLength));
              res.status(206).end(slice);
              return;
            }
          }
        }
      }
    }

    let quotaExceeded = false;
    if (authToken) {
      const authHeaders: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
        Accept: '*/*'
      };
      const reqRange = method === 'HEAD' ? 'bytes=0-0' : safeRange;
      if (reqRange) {
        authHeaders.Range = reqRange;
      }
      if (resourceKey) {
        authHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }

      const driveApiResp = await fetchWithUpstreamTimeout(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?alt=media&supportsAllDrives=true`,
        {
          method: 'GET',
          headers: authHeaders
        },
        abortCtrl.signal,
        DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
      );

      if (driveApiResp.ok && (isDownloadMode ? isBinaryDownloadUpstream(driveApiResp) : isBinaryMediaUpstream(driveApiResp))) {
        upstream = driveApiResp;
      } else {
        if (driveApiResp.status === 401 || driveApiResp.status === 403) {
          authRequired = true;
        } else if (driveApiResp.status === 429) {
          quotaExceeded = true;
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
        Accept: '*/*'
      };
      const reqRange = method === 'HEAD' ? 'bytes=0-0' : safeRange;
      if (reqRange) {
        apiHeaders.Range = reqRange;
      }
      if (resourceKey) {
        apiHeaders['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      }

      const keyApiResp = await fetchWithUpstreamTimeout(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(serverDriveApiKey)}`,
        {
          method: 'GET',
          headers: apiHeaders
        },
        abortCtrl.signal,
        DRIVE_UPSTREAM_HEADER_TIMEOUT_MS
      );

      if (keyApiResp.ok && (isDownloadMode ? isBinaryDownloadUpstream(keyApiResp) : isBinaryMediaUpstream(keyApiResp))) {
        upstream = keyApiResp;
      } else {
        if (keyApiResp.status === 429) quotaExceeded = true;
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
        abortCtrl.signal,
        false,
        isDownloadMode
      );
      upstream = publicResult.response;
      if (publicResult.authRequired) {
        authRequired = true;
      }
      if (publicResult.quotaExceeded) {
        quotaExceeded = true;
      }
    }

    const isValidDriveResponse =
      Boolean(upstream) &&
      (isDownloadMode ? isBinaryDownloadUpstream(upstream!) : isBinaryMediaUpstream(upstream!));

    if (!upstream || !isValidDriveResponse) {
      const status = upstream?.status || 422;
      try {
        await upstream?.body?.cancel();
      } catch {}
      if (status === 404) {
        res.status(404).json({
          ok: false,
          error: 'NOT_FOUND',
          message: 'File not found on Google Drive.'
        });
        return;
      }
      if (quotaExceeded || status === 429) {
        res.status(429).json({
          ok: false,
          error: 'DRIVE_QUOTA_EXCEEDED',
          message: 'Google Drive direct download quota reached. Switching to Drive Player.'
        });
        return;
      }
      if (authRequired || status === 401 || status === 403) {
        res.status(403).json({
          ok: false,
          error: 'DRIVE_AUTH_REQUIRED',
          message: 'This Google Drive file is restricted. Connect your Google Drive account to access.'
        });
        return;
      }
      res.status(422).json({
        ok: false,
        error: 'DRIVE_STREAM_UNAVAILABLE',
        message:
          'Google Drive did not return a playable binary stream. Verify link sharing.'
      });
      return;
    }

    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
    const contentType = isDownloadMode
      ? upstreamCt || 'application/octet-stream'
      : isTsStream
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
    res.setHeader(
      'Cache-Control',
      isDownloadMode ? 'no-store' : ticketEntry ? 'private, max-age=300' : 'public, max-age=3600'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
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
      res.setHeader('Content-Disposition', buildSafeContentDisposition(requestedFilename, inferredExt));
    }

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

    const cachedContainer = isTsStream
      ? getCachedDriveContainer(`${fileId}:${resourceKey || ''}`)
      : null;
    if (cachedContainer?.durationSec && cachedContainer.durationSec > 0) {
      res.setHeader('X-TS-Duration-Seconds', String(cachedContainer.durationSec));
    }
    const patPmtPrefix =
      isTsStream && startByte > 0 && (!incomingRange || /^bytes=0-/i.test(incomingRange))
        ? cachedContainer?.patPmtPrefix || null
        : null;

    if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) {
      try {
        await upstream.body?.cancel();
      } catch {}
      return;
    }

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
    } else if (incomingRange && startByte > 0 && !patPmtPrefix && contentRange) {
      const crMatch = contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
      if (crMatch) {
        const absS = Number(crMatch[1]);
        const absE = Number(crMatch[2]);
        const absTot = crMatch[3] === '*' ? '*' : Math.max(0, Number(crMatch[3]) - startByte);
        const relS = Math.max(0, absS - startByte);
        const relE = Math.max(relS, absE - startByte);
        res.setHeader('Content-Range', `bytes ${relS}-${relE}/${absTot}`);
        if (contentLength) res.setHeader('Content-Length', contentLength);
        res.status(206);
      } else {
        res.status(200);
      }
    } else {
      // Continuous TS stream from startByte (with optional PAT/PMT prepend) -> chunked 200 OK
      res.status(200);
    }

    if (!upstream.body) {
      res.end();
      return;
    }

    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    if (patPmtPrefix && patPmtPrefix.length > 0 && !res.destroyed && !res.writableEnded) {
      res.write(patPmtPrefix);
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    activeNodeStream = nodeStream;
    nodeStream.on('error', () => {
      try {
        nodeStream.unpipe(res);
      } catch {}
      if (!res.headersSent) {
        res.status(502).end();
      } else if (!res.writableFinished && !res.writableEnded) {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch {
    if (abortCtrl.signal.aborted || res.destroyed || res.writableEnded) {
      return;
    }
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
// DIRECT EXTERNAL VIDEO QUALITY TRANSCODE STREAM (/api/video/stream)
// Enables real server-side FFmpeg resolution & bitrate switching for direct MP4/WebM/CDN links
// ============================================================================
const handleDirectVideoQualityStream = async (req: express.Request, res: express.Response) => {
  const rawUrl = String(req.query.url || '').trim();
  const requestedQuality = String(req.query.quality || '').toLowerCase();
  const requestedFormat = String(req.query.format || 'mp4').toLowerCase() === 'ts' ? 'ts' : 'mp4';
  const rawSeekSec = Number(req.query.ss || 0);
  const seekSec = Number.isFinite(rawSeekSec) && rawSeekSec > 0 ? Math.min(rawSeekSec, 86400) : 0;
  const isLowNet = String(req.query.lowNet || '') === '1';
  const rawSid = String(req.query.sid || '').trim();
  const safeSid = SAFE_SESSION_ID_REGEX.test(rawSid) ? rawSid : 'default';
  const rawQgen = Number(req.query.qgen || 0);
  const reqQgen = Number.isFinite(rawQgen) && rawQgen > 0 ? Math.floor(rawQgen) : 0;

  const EXTERNAL_QUALITY_PRESETS: Record<
    string,
    { height: number; crf: string; maxrate: string; bufsize: string; audioBitrate: string }
  > = {
    '240p': { height: 240, crf: '31', maxrate: '260k', bufsize: '260k', audioBitrate: '48k' },
    '360p': {
      height: 360,
      crf: isLowNet ? '30' : '29',
      maxrate: isLowNet ? '420k' : '520k',
      bufsize: isLowNet ? '420k' : '520k',
      audioBitrate: '64k'
    },
    '480p': {
      height: 480,
      crf: isLowNet ? '28' : '27',
      maxrate: isLowNet ? '780k' : '950k',
      bufsize: isLowNet ? '780k' : '950k',
      audioBitrate: '96k'
    },
    '720p': { height: 720, crf: '26', maxrate: '1600k', bufsize: '1600k', audioBitrate: '96k' },
    '1080p': { height: 1080, crf: '25', maxrate: '2800k', bufsize: '2800k', audioBitrate: '128k' }
  };

  let clientClosedEarly = false;
  const onEarlyClose = () => {
    if (!res.writableFinished) clientClosedEarly = true;
  };
  res.on('close', onEarlyClose);

  const preset = EXTERNAL_QUALITY_PRESETS[requestedQuality];
  const safeUrl = rawUrl ? await assertSafePublicHttpUrl(rawUrl) : null;
  if (clientClosedEarly || res.destroyed || res.writableEnded) {
    return;
  }
  if (!safeUrl || !preset) {
    res.status(400).json({ ok: false, error: 'INVALID_VIDEO_QUALITY_REQUEST' });
    return;
  }

  if (req.method === 'HEAD') {
    res.setHeader('Content-Type', requestedFormat === 'ts' ? 'video/mp2t' : 'video/mp4');
    res.setHeader('Accept-Ranges', 'none');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).end();
    return;
  }

  const normalizedUrl = safeUrl.toString();
  const transcodeSessionKey = `ext:${crypto
    .createHash('sha1')
    .update(normalizedUrl)
    .digest('hex')
    .slice(0, 12)}:${safeSid}`;

  if (!beginQualityTranscodeGeneration(transcodeSessionKey, reqQgen)) {
    res.status(409).end();
    return;
  }

  const extOutputArgs =
    requestedFormat === 'ts'
      ? [
          '-f',
          'mpegts',
          '-mpegts_flags',
          '+resend_headers+initial_discontinuity',
          '-flush_packets',
          '1',
          'pipe:1'
        ]
      : [
          '-f',
          'mp4',
          '-movflags',
          'frag_keyframe+empty_moov+default_base_moof+omit_tfhd_offset',
          '-flush_packets',
          '1',
          'pipe:1'
        ];

  const ffArgs = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-rw_timeout',
    '15000000',
    '-seekable',
    seekSec > 0 ? '1' : '0',
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_on_network_error',
    '1',
    '-reconnect_delay_max',
    '2',
    '-user_agent',
    DRIVE_USER_AGENT,
    '-fflags',
    '+genpts+discardcorrupt',
    ...(seekSec > 0 ? ['-ss', seekSec.toFixed(3)] : []),
    '-i',
    normalizedUrl,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    `scale=-2:'trunc(min(ih,${preset.height})/2)*2':flags=fast_bilinear`,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
    '-x264-params',
    'rc-lookahead=0:bframes=0:scenecut=0:aq-mode=0:me=dia:subme=0:trellis=0',
    '-threads',
    '0',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    preset.crf,
    '-maxrate',
    preset.maxrate,
    '-bufsize',
    preset.bufsize,
    '-g',
    '24',
    '-keyint_min',
    '24',
    '-c:a',
    'aac',
    '-ar',
    '44100',
    '-b:a',
    preset.audioBitrate,
    '-ac',
    '2',
    '-avoid_negative_ts',
    'make_zero',
    '-max_muxing_queue_size',
    '1024',
    ...extOutputArgs
  ];

  const ff = spawn('ffmpeg', ffArgs, { stdio: ['ignore', 'pipe', 'pipe'], shell: false });
  let headersCommitted = false;
  let isKilled = false;
  let stderrTail = '';
  const preCommitChunks: Buffer[] = [];
  let preCommitBytes = 0;
  const MOOF_MARKER = Buffer.from('moof');

  ff.stderr.on('data', (errChunk: Buffer) => {
    if (stderrTail.length < 1024) {
      stderrTail += errChunk.toString('utf8');
      if (stderrTail.length > 1024) stderrTail = stderrTail.slice(-1024);
    }
  });

  const killFfmpeg = () => {
    if (isKilled) return;
    isKilled = true;
    try {
      ff.kill('SIGKILL');
    } catch {}
  };
  const unregisterActive = registerActiveQualityTranscode(transcodeSessionKey, reqQgen, killFfmpeg);
  if (!unregisterActive) {
    if (!res.headersSent) res.status(409).end();
    return;
  }

  const startupTimer = setTimeout(() => {
    if (!headersCommitted) killFfmpeg();
  }, 24_000);
  const clearStartupTimer = () => clearTimeout(startupTimer);
  const commitHeaders = () => {
    if (headersCommitted || res.headersSent) return;
    headersCommitted = true;
    clearStartupTimer();
    res.setHeader('Content-Type', requestedFormat === 'ts' ? 'video/mp2t' : 'video/mp4');
    res.setHeader('Accept-Ranges', 'none');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Stream-Quality', requestedQuality);
    res.setHeader('X-Stream-Format', requestedFormat);
    res.setHeader('X-Actual-Start-Sec', seekSec.toFixed(3));
    res.status(200);
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
  };
  const cleanupOnDisconnect = () => {
    clearStartupTimer();
    unregisterActive();
    if (!res.writableFinished) killFfmpeg();
  };
  res.off('close', onEarlyClose);
  res.on('close', cleanupOnDisconnect);
  res.on('error', () => {
    clearStartupTimer();
    unregisterActive();
    killFfmpeg();
  });
  ff.stdout.on('data', (chunk: Buffer) => {
    if (res.destroyed || res.writableEnded) return;
    if (!headersCommitted) {
      preCommitChunks.push(chunk);
      preCommitBytes += chunk.length;
      if (requestedFormat === 'ts') {
        if (preCommitBytes < 188) {
          return;
        }
      } else {
        const combinedCheck =
          preCommitChunks.length === 1 ? preCommitChunks[0] : Buffer.concat(preCommitChunks);
        if (!combinedCheck.includes(MOOF_MARKER) && preCommitBytes < 262_144) {
          return;
        }
      }
      commitHeaders();
      const initialBurst =
        preCommitChunks.length === 1 ? preCommitChunks[0] : Buffer.concat(preCommitChunks);
      preCommitChunks.length = 0;
      preCommitBytes = 0;
      if (!res.write(initialBurst)) {
        ff.stdout.pause();
        res.once('drain', () => {
          try {
            ff.stdout.resume();
          } catch {}
        });
      }
      return;
    }
    if (!res.write(chunk)) {
      ff.stdout.pause();
      res.once('drain', () => {
        try {
          ff.stdout.resume();
        } catch {}
      });
    }
  });
  ff.on('error', () => {
    clearStartupTimer();
    unregisterActive();
    if (!headersCommitted && !res.headersSent) {
      res.status(502).json({ ok: false, error: 'VIDEO_TRANSCODE_FAILED' });
    } else if (!res.writableEnded) {
      res.end();
    }
  });
  ff.on('close', (code) => {
    clearStartupTimer();
    unregisterActive();
    if (!headersCommitted && !res.headersSent) {
      if (stderrTail.trim()) {
        console.warn(`[quality-transcode] ext ${requestedQuality} (${requestedFormat}) failed (code=${code}): ${stderrTail.trim().slice(0, 300)}`);
      }
      res.status(502).json({ ok: false, error: 'VIDEO_TRANSCODE_EMPTY' });
    } else if (!res.writableFinished && !res.writableEnded) {
      res.end();
    }
  });
};

app.get('/api/video/stream', handleDirectVideoQualityStream);
app.head('/api/video/stream', handleDirectVideoQualityStream);

// Exact 50% Middle-Frame JPEG extractor for Exclusive Content videos
// (handles MP4, MKV, HEVC/H.265, MPEG-TS, MOV, WebM, large files, and external CORS-blocked URLs)
const DRIVE_MIDFRAME_CACHE = new Map<string, { buf: Buffer; cachedAt: number }>();
const DRIVE_MIDFRAME_INFLIGHT = new Map<string, Promise<Buffer | null>>();
const DRIVE_MIDFRAME_MAX_ENTRIES = 240;
const DRIVE_MIDFRAME_DISK_DIR = path.join(os.tmpdir(), 'sapro-midframe-cache');
const DRIVE_MIDFRAME_DISK_MAX_FILES = 400;
const MAX_CONCURRENT_FFMPEG_MIDFRAMES = 6;
let activeFfmpegMidframes = 0;
const FFMPEG_MIDFRAME_QUEUE: Array<() => void> = [];

try {
  fs.mkdirSync(DRIVE_MIDFRAME_DISK_DIR, { recursive: true });
} catch {}

function getMidframeDiskPath(cacheKey: string): string {
  const hash = crypto.createHash('sha1').update(cacheKey).digest('hex');
  return path.join(DRIVE_MIDFRAME_DISK_DIR, `${hash}.jpg`);
}

function readMidframeFromDisk(cacheKey: string): Buffer | null {
  try {
    const filePath = getMidframeDiskPath(cacheKey);
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length > 400 && buf[0] === 0xff && buf[1] === 0xd8) {
      return buf;
    }
  } catch {}
  return null;
}

function writeMidframeToDiskAsync(cacheKey: string, jpg: Buffer): void {
  try {
    const filePath = getMidframeDiskPath(cacheKey);
    fs.promises
      .writeFile(filePath, jpg)
      .then(async () => {
        try {
          const files = await fs.promises.readdir(DRIVE_MIDFRAME_DISK_DIR);
          if (files.length > DRIVE_MIDFRAME_DISK_MAX_FILES) {
            const stats = await Promise.all(
              files.map(async (f) => {
                const p = path.join(DRIVE_MIDFRAME_DISK_DIR, f);
                const st = await fs.promises.stat(p).catch(() => null);
                return st ? { p, mtimeMs: st.mtimeMs } : null;
              })
            );
            const valid = stats
              .filter((x): x is { p: string; mtimeMs: number } => Boolean(x))
              .sort((a, b) => a.mtimeMs - b.mtimeMs);
            const excess = valid.slice(0, Math.max(1, valid.length - DRIVE_MIDFRAME_DISK_MAX_FILES));
            await Promise.all(excess.map((item) => fs.promises.unlink(item.p).catch(() => {})));
          }
        } catch {}
      })
      .catch(() => {});
  } catch {}
}

function runFfmpegMidframeLimited<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeFfmpegMidframes++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeFfmpegMidframes = Math.max(0, activeFfmpegMidframes - 1);
          const next = FFMPEG_MIDFRAME_QUEUE.shift();
          if (next) next();
        });
    };
    if (activeFfmpegMidframes < MAX_CONCURRENT_FFMPEG_MIDFRAMES) {
      start();
    } else {
      FFMPEG_MIDFRAME_QUEUE.push(start);
    }
  });
}

function storeMidframeCacheEntry(cacheKey: string, jpg: Buffer, persistDisk = true): void {
  DRIVE_MIDFRAME_CACHE.set(cacheKey, { buf: jpg, cachedAt: Date.now() });
  while (DRIVE_MIDFRAME_CACHE.size > DRIVE_MIDFRAME_MAX_ENTRIES) {
    const oldestKey = DRIVE_MIDFRAME_CACHE.keys().next().value;
    if (!oldestKey) break;
    DRIVE_MIDFRAME_CACHE.delete(oldestKey);
  }
  if (persistDisk) {
    writeMidframeToDiskAsync(cacheKey, jpg);
  }
}

function probeRemoteVideoDurationSec(streamUrl: string, timeoutMs = 8000): Promise<number> {
  return new Promise<number>((resolve) => {
    let settled = false;
    let out = '';
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-probesize',
      '1500000',
      '-analyzeduration',
      '1500000',
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '2',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      streamUrl
    ]);
    const finish = (val: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        proc.kill('SIGKILL');
      } catch {}
      resolve(val);
    };
    const timer = setTimeout(() => finish(0), timeoutMs);
    proc.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
    });
    proc.on('error', () => finish(0));
    proc.on('close', () => {
      const parsed = Number.parseFloat(out.trim());
      finish(Number.isFinite(parsed) && parsed > 0.15 ? parsed : 0);
    });
  });
}

function captureStreamFrameJpeg(
  streamUrl: string,
  seekSec: number,
  options?: { timeoutMs?: number; noAccurateSeek?: boolean }
): Promise<Buffer | null> {
  const timeoutMs = options?.timeoutMs ?? 15000;
  return new Promise<Buffer | null>((resolve) => {
    let settled = false;
    const chunks: Buffer[] = [];
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-threads',
      '2',
      '-probesize',
      '1500000',
      '-analyzeduration',
      '1500000',
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '2',
      ...(options?.noAccurateSeek ? ['-noaccurate_seek'] : []),
      ...(seekSec > 0.05 ? ['-ss', seekSec.toFixed(3)] : []),
      '-i',
      streamUrl,
      '-frames:v',
      '1',
      '-vf',
      "scale='min(420,iw)':-2",
      '-q:v',
      '5',
      '-f',
      'image2pipe',
      '-vcodec',
      'mjpeg',
      'pipe:1'
    ];
    const proc = spawn('ffmpeg', args);
    const finish = (buf: Buffer | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        proc.kill('SIGKILL');
      } catch {}
      resolve(buf);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    proc.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    proc.on('error', () => finish(null));
    proc.on('close', (code) => {
      const combined = Buffer.concat(chunks);
      // Verify JPEG SOI marker (0xFF 0xD8)
      if (code === 0 && combined.length > 400 && combined[0] === 0xff && combined[1] === 0xd8) {
        finish(combined);
      } else {
        finish(null);
      }
    });
  });
}

async function extractExactMidframeFromSeekableUrl(
  streamUrl: string,
  knownDurationSec = 0
): Promise<Buffer | null> {
  let durationSec = knownDurationSec > 0.15 ? knownDurationSec : 0;
  if (!durationSec) {
    durationSec = await probeRemoteVideoDurationSec(streamUrl, 8000);
  }

  if (durationSec > 0.15) {
    const exactMidSec = Math.max(0.05, Math.min(durationSec - 0.05, durationSec * 0.5));
    // Attempt 1: Fast keyframe-snapped exact 50% middle frame
    const primary = await captureStreamFrameJpeg(streamUrl, exactMidSec, {
      timeoutMs: 22000,
      noAccurateSeek: true
    });
    if (primary) return primary;

    // Attempt 2: Slightly earlier offset in case midpoint landed past last keyframe
    const earlierSec = Math.max(0.05, exactMidSec - Math.min(3, durationSec * 0.05));
    const secondary = await captureStreamFrameJpeg(streamUrl, earlierSec, {
      timeoutMs: 18000,
      noAccurateSeek: true
    });
    if (secondary) return secondary;
  }

  // Last-resort fallback: grab early keyframe (2s or 0s) if container lacks seek index
  const early = await captureStreamFrameJpeg(streamUrl, 2, {
    timeoutMs: 15000,
    noAccurateSeek: true
  });
  if (early) return early;

  return captureStreamFrameJpeg(streamUrl, 0, { timeoutMs: 15000 });
}

app.get('/api/drive/midframe', async (req, res) => {
  try {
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

    const cacheKey = `drive:${fileId}:${resourceKey}`;
    const cached = DRIVE_MIDFRAME_CACHE.get(cacheKey);
    if (cached && cached.buf.length > 400) {
      DRIVE_MIDFRAME_CACHE.delete(cacheKey);
      DRIVE_MIDFRAME_CACHE.set(cacheKey, cached);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', hasAuthAttempt ? 'private, max-age=3600' : 'public, max-age=604800, immutable');
      res.status(200).send(cached.buf);
      return;
    }
    if (!hasAuthAttempt) {
      const diskHit = readMidframeFromDisk(cacheKey);
      if (diskHit) {
        storeMidframeCacheEntry(cacheKey, diskHit, false);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        res.status(200).send(diskHit);
        return;
      }
    }

    let task = DRIVE_MIDFRAME_INFLIGHT.get(cacheKey);
    if (!task) {
      pruneExpiredDriveTickets();
      const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
      const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);

      task = runFfmpegMidframeLimited(async (): Promise<Buffer | null> => {
        const probeCtrl = new AbortController();
        const probeTimer = setTimeout(() => probeCtrl.abort(), 9000);
        const containerInfo = await probeDriveContainerInfo(
          fileId,
          resourceKey,
          authToken,
          probeCtrl.signal
        )
          .catch(() => null)
          .finally(() => clearTimeout(probeTimer));

        const localParams = new URLSearchParams({ id: fileId });
        if (resourceKey) localParams.set('rk', resourceKey);
        if (ticket) localParams.set('ticket', ticket);

        let jpg: Buffer | null = null;

        // Fast O(1) 50% byte-offset extraction for MPEG-TS streams (avoids downloading half the file!)
        if (
          containerInfo?.containerFormat === 'mpegts' &&
          containerInfo.sizeBytes &&
          containerInfo.sizeBytes > 37600
        ) {
          const approxMidByte = Math.floor((containerInfo.sizeBytes * 0.5) / 188) * 188;
          let tsStartByte = approxMidByte;
          const tsProbeCtrl = new AbortController();
          const tsProbeTimer = setTimeout(() => tsProbeCtrl.abort(), 6000);
          try {
            const slice = await fetchDriveRangeBuffer(
              fileId,
              resourceKey,
              authToken,
              approxMidByte,
              Math.min(containerInfo.sizeBytes - 1, approxMidByte + 524287),
              tsProbeCtrl.signal
            );
            if (slice?.buffer && slice.buffer.length >= 188) {
              const found = findTsSeekPacket(slice.buffer, approxMidByte);
              tsStartByte = found.startByte;
            }
          } catch {} finally {
            clearTimeout(tsProbeTimer);
          }

          const tsParams = new URLSearchParams(localParams);
          tsParams.set('ts', '1');
          tsParams.set('startByte', String(tsStartByte));
          const tsLocalUrl = `http://127.0.0.1:${PORT}/api/drive/stream?${tsParams.toString()}`;
          jpg = await captureStreamFrameJpeg(tsLocalUrl, 0, { timeoutMs: 18000 });
        }

        // Standard MP4 / MKV / WebM / MOV / HEVC / AVI exact 50% extraction
        if (!jpg) {
          const rawParams = new URLSearchParams(localParams);
          rawParams.set('raw', '1');
          const rawLocalUrl = `http://127.0.0.1:${PORT}/api/drive/stream?${rawParams.toString()}`;
          jpg = await extractExactMidframeFromSeekableUrl(
            rawLocalUrl,
            containerInfo?.durationSec || 0
          );
        }

        if (jpg) {
          storeMidframeCacheEntry(cacheKey, jpg, !hasAuthAttempt);
        }
        return jpg;
      }).finally(() => {
        DRIVE_MIDFRAME_INFLIGHT.delete(cacheKey);
      });
      DRIVE_MIDFRAME_INFLIGHT.set(cacheKey, task);
    }

    const jpegBuf = await task;
    if (!jpegBuf) {
      res.status(422).json({ ok: false, error: 'MIDFRAME_EXTRACTION_FAILED' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', hasAuthAttempt ? 'private, max-age=3600' : 'public, max-age=604800, immutable');
    res.status(200).send(jpegBuf);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ ok: false, error: 'MIDFRAME_EXTRACTION_ERROR' });
    }
  }
});

// Exact 50% Middle-Frame JPEG extractor for external non-Drive video URLs (SSRF-validated, zero CORS issues)
app.get('/api/video/midframe', async (req, res) => {
  try {
    setStreamCorsHeaders(res, req, false);
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ ok: false, error: 'INVALID_VIDEO_URL' });
      return;
    }

    const safeUrl = await assertSafePublicHttpUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ ok: false, error: 'UNSAFE_VIDEO_URL' });
      return;
    }

    const normalizedUrl = safeUrl.toString();
    const cacheKey = `ext:${crypto.createHash('sha1').update(normalizedUrl).digest('hex')}`;
    const cached = DRIVE_MIDFRAME_CACHE.get(cacheKey);
    if (cached && cached.buf.length > 400) {
      DRIVE_MIDFRAME_CACHE.delete(cacheKey);
      DRIVE_MIDFRAME_CACHE.set(cacheKey, cached);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.status(200).send(cached.buf);
      return;
    }
    const diskHit = readMidframeFromDisk(cacheKey);
    if (diskHit) {
      storeMidframeCacheEntry(cacheKey, diskHit, false);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.status(200).send(diskHit);
      return;
    }

    let task = DRIVE_MIDFRAME_INFLIGHT.get(cacheKey);
    if (!task) {
      task = runFfmpegMidframeLimited(async (): Promise<Buffer | null> => {
        const jpg = await extractExactMidframeFromSeekableUrl(normalizedUrl, 0);
        if (jpg) {
          storeMidframeCacheEntry(cacheKey, jpg, true);
        }
        return jpg;
      }).finally(() => {
        DRIVE_MIDFRAME_INFLIGHT.delete(cacheKey);
      });
      DRIVE_MIDFRAME_INFLIGHT.set(cacheKey, task);
    }

    const jpegBuf = await task;
    if (!jpegBuf) {
      res.status(422).json({ ok: false, error: 'MIDFRAME_EXTRACTION_FAILED' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.status(200).send(jpegBuf);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ ok: false, error: 'MIDFRAME_EXTRACTION_ERROR' });
    }
  }
});

// ============================================================================
// AUTOMATIC VIDEO DURATION DETECTION ENDPOINT (/api/video/duration)
// Probes real video duration for Google Drive, YouTube, and SSRF-validated
// external video URLs with bounded RAM + disk caching and concurrency control.
// ============================================================================

const YT_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const VIDEO_DURATION_CACHE = new Map<string, { durationSec: number; cachedAt: number }>();
const VIDEO_DURATION_INFLIGHT = new Map<string, Promise<number>>();
const VIDEO_DURATION_MAX_ENTRIES = 1000;
const VIDEO_DURATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const VIDEO_DURATION_DISK_FILE = path.join(os.tmpdir(), 'sapro-video-durations.json');
const MAX_CONCURRENT_DURATION_PROBES = 6;
let activeDurationProbes = 0;
const DURATION_PROBE_QUEUE: Array<() => void> = [];
let durationDiskFlushTimer: ReturnType<typeof setTimeout> | null = null;

// Hydrate previously probed public video durations from tmp disk cache on boot
try {
  if (fs.existsSync(VIDEO_DURATION_DISK_FILE)) {
    const raw = fs.readFileSync(VIDEO_DURATION_DISK_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, { durationSec: number; cachedAt: number }>;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed || {})) {
      if (
        v &&
        Number.isFinite(v.durationSec) &&
        v.durationSec > 0.5 &&
        now - (v.cachedAt || 0) < VIDEO_DURATION_TTL_MS
      ) {
        VIDEO_DURATION_CACHE.set(k, { durationSec: v.durationSec, cachedAt: v.cachedAt });
        if (VIDEO_DURATION_CACHE.size >= VIDEO_DURATION_MAX_ENTRIES) break;
      }
    }
  }
} catch {}

function scheduleDurationDiskFlush(): void {
  if (durationDiskFlushTimer) return;
  durationDiskFlushTimer = setTimeout(() => {
    durationDiskFlushTimer = null;
    try {
      const snapshot: Record<string, { durationSec: number; cachedAt: number }> = {};
      for (const [k, v] of VIDEO_DURATION_CACHE.entries()) {
        if (!k.startsWith('priv:')) {
          snapshot[k] = v;
        }
      }
      void fs.promises.writeFile(VIDEO_DURATION_DISK_FILE, JSON.stringify(snapshot), 'utf8').catch(() => {});
    } catch {}
  }, 1500);
}

function storeVideoDurationCacheEntry(cacheKey: string, durationSec: number, persistDisk: boolean): void {
  if (!Number.isFinite(durationSec) || durationSec <= 0.5) return;
  VIDEO_DURATION_CACHE.set(cacheKey, { durationSec, cachedAt: Date.now() });
  while (VIDEO_DURATION_CACHE.size > VIDEO_DURATION_MAX_ENTRIES) {
    const oldestKey = VIDEO_DURATION_CACHE.keys().next().value;
    if (!oldestKey) break;
    VIDEO_DURATION_CACHE.delete(oldestKey);
  }
  if (persistDisk) {
    scheduleDurationDiskFlush();
  }
}

function runDurationProbeLimited<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeDurationProbes++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeDurationProbes = Math.max(0, activeDurationProbes - 1);
          const next = DURATION_PROBE_QUEUE.shift();
          if (next) next();
        });
    };
    if (activeDurationProbes < MAX_CONCURRENT_DURATION_PROBES) {
      start();
    } else {
      DURATION_PROBE_QUEUE.push(start);
    }
  });
}

function formatServerVideoDuration(seconds: number): string {
  const safe = Math.max(1, Math.round(seconds));
  if (safe < 60) {
    return `${safe} sec`;
  }
  const totalMins = Math.round(safe / 60);
  if (totalMins < 60) {
    return `${totalMins} min`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins} min`;
}

function parseIso8601DurationSec(iso: string): number {
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const h = parseInt(match[1] || '0', 10);
  const m = parseInt(match[2] || '0', 10);
  const s = parseInt(match[3] || '0', 10);
  return h * 3600 + m * 60 + s;
}

async function probeYouTubeDurationSec(videoId: string): Promise<number> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6500);
  try {
    const resp = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: ctrl.signal
    });
    if (!resp.ok) return 0;
    const html = await resp.text();
    const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
    if (lenMatch) {
      const sec = parseInt(lenMatch[1], 10);
      if (Number.isFinite(sec) && sec > 0) return sec;
    }
    const isoMatch = html.match(/itemprop="duration"\s+content="(PT[^"]+)"/i);
    if (isoMatch) {
      const sec = parseIso8601DurationSec(isoMatch[1]);
      if (sec > 0) return sec;
    }
    return 0;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

app.get('/api/video/duration', async (req, res) => {
  try {
    const ytId = String(req.query.yt || '').trim();
    const fileId = String(req.query.id || '').trim();
    const resourceKey = String(req.query.rk || '').trim();
    const ticket = String(req.query.ticket || '').trim();
    const rawUrl = String(req.query.url || '').trim();
    const hasAuthAttempt = Boolean(ticket || getBearerTokenFromReq(req));
    setStreamCorsHeaders(res, req, hasAuthAttempt);

    // 1. YouTube video duration probe
    if (ytId) {
      if (!YT_VIDEO_ID_REGEX.test(ytId)) {
        res.status(400).json({ ok: false, error: 'INVALID_YOUTUBE_ID' });
        return;
      }
      const cacheKey = `yt:${ytId}`;
      const cached = VIDEO_DURATION_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < VIDEO_DURATION_TTL_MS) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.status(200).json({
          ok: true,
          durationSec: cached.durationSec,
          formatted: formatServerVideoDuration(cached.durationSec)
        });
        return;
      }

      let task = VIDEO_DURATION_INFLIGHT.get(cacheKey);
      if (!task) {
        task = runDurationProbeLimited(() => probeYouTubeDurationSec(ytId)).finally(() => {
          VIDEO_DURATION_INFLIGHT.delete(cacheKey);
        });
        VIDEO_DURATION_INFLIGHT.set(cacheKey, task);
      }

      const durationSec = await task;
      if (durationSec <= 0.5) {
        res.status(404).json({ ok: false, error: 'DURATION_NOT_FOUND' });
        return;
      }
      storeVideoDurationCacheEntry(cacheKey, durationSec, true);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.status(200).json({
        ok: true,
        durationSec,
        formatted: formatServerVideoDuration(durationSec)
      });
      return;
    }

    // 2. Google Drive video duration probe (container header probe first, ffprobe fallback)
    if (fileId) {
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

      const publicCacheKey = `drive:${fileId}:${resourceKey}`;
      const tokenScope = authToken
        ? crypto.createHash('sha256').update(authToken).digest('hex').slice(0, 16)
        : '';
      const cacheKey = tokenScope ? `priv:${tokenScope}:${publicCacheKey}` : publicCacheKey;
      const cached = VIDEO_DURATION_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < VIDEO_DURATION_TTL_MS) {
        res.setHeader('Cache-Control', tokenScope ? 'private, max-age=3600' : 'public, max-age=604800');
        res.status(200).json({
          ok: true,
          durationSec: cached.durationSec,
          formatted: formatServerVideoDuration(cached.durationSec)
        });
        return;
      }

      let task = VIDEO_DURATION_INFLIGHT.get(cacheKey);
      if (!task) {
        task = runDurationProbeLimited(async (): Promise<number> => {
          // Step A: Fast byte-range container metadata probe (~200-400ms, no FFmpeg needed)
          const probeCtrl = new AbortController();
          const probeTimer = setTimeout(() => probeCtrl.abort(), 7500);
          const containerInfo = await probeDriveContainerInfo(
            fileId,
            resourceKey,
            authToken,
            probeCtrl.signal
          )
            .catch(() => null)
            .finally(() => clearTimeout(probeTimer));

          if (containerInfo?.durationSec && containerInfo.durationSec > 0.5) {
            return containerInfo.durationSec;
          }

          // Step B: Fallback to ffprobe via local Drive stream proxy
          const localParams = new URLSearchParams({ id: fileId, raw: '1' });
          if (resourceKey) localParams.set('rk', resourceKey);
          if (ticket) localParams.set('ticket', ticket);
          const localUrl = `http://127.0.0.1:${PORT}/api/drive/stream?${localParams.toString()}`;
          return probeRemoteVideoDurationSec(localUrl, 8500);
        }).finally(() => {
          VIDEO_DURATION_INFLIGHT.delete(cacheKey);
        });
        VIDEO_DURATION_INFLIGHT.set(cacheKey, task);
      }

      const durationSec = await task;
      if (durationSec <= 0.5) {
        res.status(404).json({ ok: false, error: 'DURATION_NOT_FOUND' });
        return;
      }
      storeVideoDurationCacheEntry(cacheKey, durationSec, !tokenScope);
      res.setHeader('Cache-Control', tokenScope ? 'private, max-age=3600' : 'public, max-age=604800');
      res.status(200).json({
        ok: true,
        durationSec,
        formatted: formatServerVideoDuration(durationSec)
      });
      return;
    }

    // 3. Direct external HTTP(S) video URL duration probe (SSRF-validated)
    if (rawUrl) {
      if (rawUrl.length > 2048) {
        res.status(400).json({ ok: false, error: 'INVALID_VIDEO_URL' });
        return;
      }
      const safeUrl = await assertSafePublicHttpUrl(rawUrl);
      if (!safeUrl) {
        res.status(400).json({ ok: false, error: 'UNSAFE_VIDEO_URL' });
        return;
      }

      const normalizedUrl = safeUrl.toString();
      const cacheKey = `ext:${crypto.createHash('sha1').update(normalizedUrl).digest('hex')}`;
      const cached = VIDEO_DURATION_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < VIDEO_DURATION_TTL_MS) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.status(200).json({
          ok: true,
          durationSec: cached.durationSec,
          formatted: formatServerVideoDuration(cached.durationSec)
        });
        return;
      }

      let task = VIDEO_DURATION_INFLIGHT.get(cacheKey);
      if (!task) {
        task = runDurationProbeLimited(() =>
          probeRemoteVideoDurationSec(normalizedUrl, 8500)
        ).finally(() => {
          VIDEO_DURATION_INFLIGHT.delete(cacheKey);
        });
        VIDEO_DURATION_INFLIGHT.set(cacheKey, task);
      }

      const durationSec = await task;
      if (durationSec <= 0.5) {
        res.status(404).json({ ok: false, error: 'DURATION_NOT_FOUND' });
        return;
      }
      storeVideoDurationCacheEntry(cacheKey, durationSec, true);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.status(200).json({
        ok: true,
        durationSec,
        formatted: formatServerVideoDuration(durationSec)
      });
      return;
    }

    res.status(400).json({ ok: false, error: 'MISSING_VIDEO_IDENTIFIER' });
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ ok: false, error: 'DURATION_PROBE_ERROR' });
    }
  }
});

// ============================================================================
// REAL-TIME NEXT TOPPERS LECTURE DP & METADATA SYNC API
// Matches lectures by batch/subject/title against live Next Toppers catalog
// (when configured/reachable) + verified Abhay/Aarambh batch subject DPs.
// ============================================================================
interface NextToppersCatalogEntry {
  title: string;
  normalizedTitle: string;
  tokens: string[];
  subjectKey: string;
  batchKey: string;
  thumbnailUrl: string;
  teacher?: string;
  duration?: string;
}

interface NextToppersCatalogCache {
  fetchedAt: number;
  entries: NextToppersCatalogEntry[];
  liveConnected: boolean;
}

const NT_CATALOG_TTL_MS = 5 * 60 * 1000;
const NT_DP_RESPONSE_CACHE = new Map<string, { cachedAt: number; payload: Record<string, unknown> }>();
let ntCatalogCache: NextToppersCatalogCache = {
  fetchedAt: 0,
  entries: [],
  liveConnected: false
};
let ntCatalogInflight: Promise<NextToppersCatalogCache> | null = null;

const NT_ABHAY_2027_COURSE_BANNER =
  'https://dylnd2lqy6eys.cloudfront.net/1770981347/admin_v2/uploads/courses/thumbnail/2653919_125_abhay%2010th%20banner%20app%20without%20brahmastra.png';

const NT_ALLOWED_THUMB_HOST_SUFFIXES = [
  'cloudfront.net',
  'nexttoppers.com',
  'img.youtube.com',
  'i.ytimg.com',
  'lh3.googleusercontent.com',
  'drive.google.com'
];

const NT_SUBJECT_DP_PROFILES: Record<
  string,
  { dpUrl: string; teacher: string; subjectLabel: string; accent: string }
> = {
  abhay_math: {
    dpUrl: '/covers/nt/abhay_math.jpg',
    teacher: 'Shobhit Nirwan',
    subjectLabel: 'Maths',
    accent: '#3b82f6'
  },
  abhay_science: {
    dpUrl: '/covers/nt/abhay_science.jpg',
    teacher: 'Prashant Kirad',
    subjectLabel: 'Science',
    accent: '#10b981'
  },
  abhay_sst: {
    dpUrl: '/covers/nt/abhay_sst.jpg',
    teacher: 'Digraj Singh Rajput',
    subjectLabel: 'Social Science',
    accent: '#f59e0b'
  },
  abhay_english: {
    dpUrl: '/covers/nt/abhay_english.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'English',
    accent: '#a855f7'
  },
  abhay_hindi: {
    dpUrl: '/covers/nt/abhay_hindi.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Hindi',
    accent: '#f43f5e'
  },
  abhay_it: {
    dpUrl: '/covers/nt/abhay_it.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Information Technology',
    accent: '#06b6d4'
  },
  abhay_ai: {
    dpUrl: '/covers/nt/abhay_ai.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Artificial Intelligence',
    accent: '#6366f1'
  },
  abhay_sanskrit: {
    dpUrl: '/covers/nt/aarambh_sanskrit.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Sanskrit',
    accent: '#eab308'
  },
  math: {
    dpUrl: '/covers/nt/aarambh_math.jpg',
    teacher: 'Shobhit Nirwan',
    subjectLabel: 'Maths',
    accent: '#3b82f6'
  },
  science: {
    dpUrl: '/covers/nt/aarambh_science.jpg',
    teacher: 'Prashant Kirad',
    subjectLabel: 'Science',
    accent: '#10b981'
  },
  sst: {
    dpUrl: '/covers/nt/aarambh_sst.jpg',
    teacher: 'Digraj Singh Rajput',
    subjectLabel: 'Social Science',
    accent: '#f59e0b'
  },
  english: {
    dpUrl: '/covers/nt/aarambh_english.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'English',
    accent: '#a855f7'
  },
  hindi: {
    dpUrl: '/covers/nt/aarambh_hindi.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Hindi',
    accent: '#f43f5e'
  },
  sanskrit: {
    dpUrl: '/covers/nt/aarambh_sanskrit.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Sanskrit',
    accent: '#eab308'
  },
  it: {
    dpUrl: '/covers/nt/aarambh_it.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'IT',
    accent: '#06b6d4'
  },
  ai: {
    dpUrl: '/covers/nt/aarambh_ai.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'AI',
    accent: '#6366f1'
  },
  marathon: {
    dpUrl: '/covers/nt/aarambh_marathon.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Marathon',
    accent: '#f59e0b'
  },
  next_chapter_talks: {
    dpUrl: '/covers/nt/aarambh_next_chapter_talks.png',
    teacher: 'Next Toppers Mentors',
    subjectLabel: 'Next Chapter Talks',
    accent: '#8b5cf6'
  },
  it_ai_doubt_test: {
    dpUrl: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'IT & AI',
    accent: '#f97316'
  }
};

function sanitizeNtQueryField(value: unknown, maxLen: number = 220): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function tokenizeLectureTitle(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['the', 'and', 'for', 'with', 'class', '10th', '10'].includes(w));
}

function isAllowedNtThumbnailUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim();
  if (!clean) return false;
  if (clean.startsWith('/covers/') || clean.startsWith('/abhay-') || clean.startsWith('/aarambh-')) {
    return !clean.includes('..');
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return NT_ALLOWED_THUMB_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

function extractLectureIndexBadge(title: string): string | null {
  const clean = title.trim();
  if (!clean) return null;
  const lecMatch = clean.match(/\b(?:lec(?:ture)?|l)\s*[-#:.]?\s*0*(\d{1,3})\b/i);
  if (lecMatch?.[1]) {
    return `L-${lecMatch[1].padStart(2, '0')}`;
  }
  const partMatch = clean.match(/\b(?:part|ep|episode|class)\s*[-#:.]?\s*0*(\d{1,3})\b/i);
  if (partMatch?.[1]) {
    return `P-${partMatch[1].padStart(2, '0')}`;
  }
  if (/\bone\s*shot\b/i.test(clean)) return 'ONE SHOT';
  if (/\bmarathon\b/i.test(clean)) return 'MARATHON';
  if (/\bdoubt\b/i.test(clean)) return 'DOUBT';
  if (/\bstrategy|orientation\b/i.test(clean)) return 'SESSION';
  return null;
}

function extractNtYouTubeId(rawUrl: string): string | null {
  if (!rawUrl) return null;
  const match = rawUrl.match(
    /(?:youtube\.com\/(?:watch\?.*v=|embed\/|live\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  return match?.[1] || null;
}

function collectNtCatalogEntriesFromPayload(
  node: unknown,
  out: NextToppersCatalogEntry[],
  inheritedSubject: string = '',
  inheritedBatch: string = 'abhay_26',
  depth: number = 0
): void {
  if (!node || depth > 7 || out.length >= 400) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectNtCatalogEntriesFromPayload(item, out, inheritedSubject, inheritedBatch, depth + 1);
    }
    return;
  }
  if (typeof node !== 'object') return;
  const rec = node as Record<string, unknown>;

  const rawTitle =
    typeof rec.title === 'string'
      ? rec.title
      : typeof rec.name === 'string'
      ? rec.name
      : typeof rec.lecture_name === 'string'
      ? rec.lecture_name
      : '';
  const rawThumb =
    typeof rec.thumbnail === 'string'
      ? rec.thumbnail
      : typeof rec.thumbnail_url === 'string'
      ? rec.thumbnail_url
      : typeof rec.thumbnailUrl === 'string'
      ? rec.thumbnailUrl
      : typeof rec.image === 'string'
      ? rec.image
      : typeof rec.dp === 'string'
      ? rec.dp
      : '';

  const nextSubject =
    typeof rec.subject === 'string'
      ? rec.subject.toLowerCase()
      : typeof rec.subject_name === 'string'
      ? rec.subject_name.toLowerCase()
      : inheritedSubject;

  if (rawTitle && rawThumb && isAllowedNtThumbnailUrl(rawThumb)) {
    const cleanTitle = sanitizeNtQueryField(rawTitle, 200);
    const tokens = tokenizeLectureTitle(cleanTitle);
    if (tokens.length > 0) {
      out.push({
        title: cleanTitle,
        normalizedTitle: cleanTitle.toLowerCase(),
        tokens,
        subjectKey: nextSubject,
        batchKey: inheritedBatch,
        thumbnailUrl: rawThumb.trim(),
        teacher: typeof rec.teacher === 'string' ? sanitizeNtQueryField(rec.teacher, 80) : undefined,
        duration: typeof rec.duration === 'string' ? sanitizeNtQueryField(rec.duration, 24) : undefined
      });
    }
  }

  for (const key of ['data', 'list', 'items', 'contents', 'lectures', 'videos', 'folders', 'children', 'courses']) {
    if (rec[key]) {
      collectNtCatalogEntriesFromPayload(rec[key], out, nextSubject, inheritedBatch, depth + 1);
    }
  }
}

async function refreshNextToppersCatalog(): Promise<NextToppersCatalogCache> {
  if (Date.now() - ntCatalogCache.fetchedAt < NT_CATALOG_TTL_MS) {
    return ntCatalogCache;
  }
  if (ntCatalogInflight) return ntCatalogInflight;

  ntCatalogInflight = (async (): Promise<NextToppersCatalogCache> => {
    const entries: NextToppersCatalogEntry[] = [];
    let liveConnected = false;

    const configuredFeedUrl = (process.env.NEXTTOPPERS_API_URL || '').trim();
    const configuredToken = (process.env.NEXTTOPPERS_API_TOKEN || '').trim();
    const configuredAppVersion = (process.env.NEXTTOPPERS_APP_VERSION || '2.0.6').trim();

    const candidateEndpoints: string[] = [];
    if (configuredFeedUrl) {
      const safeCustom = await assertSafePublicHttpUrl(configuredFeedUrl).catch(() => null);
      if (safeCustom) {
        candidateEndpoints.push(safeCustom.toString());
      }
    }
    // Public Next Toppers Abhay Batch 2027 course endpoint probe (safe hardcoded origin)
    candidateEndpoints.push('https://course.nexttoppers.com/api/v1/course/course-details?course_id=264');

    for (const endpoint of candidateEndpoints) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'User-Agent': 'StudyAlphaPro/2.0',
          'app-version': configuredAppVersion
        };
        if (configuredToken) {
          headers.Authorization = configuredToken.startsWith('Bearer ')
            ? configuredToken
            : `Bearer ${configuredToken}`;
        }
        const resp = await fetch(endpoint, { headers, signal: ctrl.signal });
        if (resp.ok) {
          const contentType = resp.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const json = await resp.json().catch(() => null);
            if (json) {
              collectNtCatalogEntriesFromPayload(json, entries);
              if (entries.length > 0) {
                liveConnected = true;
                break;
              }
            }
          }
        }
      } catch {
        // Non-blocking fallback when upstream requires auth headers or times out
      } finally {
        clearTimeout(timer);
      }
    }

    ntCatalogCache = {
      fetchedAt: Date.now(),
      entries,
      liveConnected
    };
    return ntCatalogCache;
  })().finally(() => {
    ntCatalogInflight = null;
  });

  return ntCatalogInflight;
}

function resolveBestNtSubjectProfile(subjectId: string, subjectTitle: string, batchId: string) {
  const idLower = subjectId.toLowerCase().trim();
  if (NT_SUBJECT_DP_PROFILES[idLower]) {
    return NT_SUBJECT_DP_PROFILES[idLower];
  }

  const combined = `${idLower} ${subjectTitle.toLowerCase()}`;
  const isAbhay =
    batchId.toLowerCase().includes('abhay') || idLower.startsWith('abhay_') || combined.includes('abhay');
  const prefix = isAbhay ? 'abhay_' : '';

  if (/\bmath|maths|mathematics\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}math`] || NT_SUBJECT_DP_PROFILES.abhay_math;
  }
  if (/\bscience|physics|chemistry|biology|sci\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}science`] || NT_SUBJECT_DP_PROFILES.abhay_science;
  }
  if (/\bsst|social\s*science|history|geography|civics|economics\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}sst`] || NT_SUBJECT_DP_PROFILES.abhay_sst;
  }
  if (/\benglish|eng\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}english`] || NT_SUBJECT_DP_PROFILES.abhay_english;
  }
  if (/\bhindi|hin\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}hindi`] || NT_SUBJECT_DP_PROFILES.abhay_hindi;
  }
  if (/\bsanskrit\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES.abhay_sanskrit;
  }
  if (/\b(artificial\s*intelligence|ai)\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}ai`] || NT_SUBJECT_DP_PROFILES.abhay_ai;
  }
  if (/\b(information\s*technology|it)\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES[`${prefix}it`] || NT_SUBJECT_DP_PROFILES.abhay_it;
  }
  if (/\bmarathon\b/.test(combined)) {
    return NT_SUBJECT_DP_PROFILES.marathon;
  }

  return {
    dpUrl: isAbhay ? '/abhay-26-batch.png' : '/aarambh-2-batch-hd.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: subjectTitle || 'Lecture',
    accent: '#38bdf8'
  };
}

app.get('/api/nexttoppers/catalog', async (req, res) => {
  try {
    setStreamCorsHeaders(res, req, false);
    const catalog = await refreshNextToppersCatalog();
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json({
      ok: true,
      batchName: '10th Abhay Batch 2027 (Without Brahmastra)',
      courseBannerUrl: NT_ABHAY_2027_COURSE_BANNER,
      liveConnected: catalog.liveConnected,
      syncedCount: catalog.entries.length,
      syncedAt: catalog.fetchedAt
    });
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ ok: false, error: 'CATALOG_SYNC_ERROR' });
    }
  }
});

app.get('/api/nexttoppers/lecture-dp', async (req, res) => {
  try {
    setStreamCorsHeaders(res, req, false);
    const title = sanitizeNtQueryField(req.query.title, 220);
    const subjectId = sanitizeNtQueryField(req.query.subjectId, 80);
    const subjectTitle = sanitizeNtQueryField(req.query.subjectTitle, 100);
    const batchId = sanitizeNtQueryField(req.query.batchId, 60);
    const chapter = sanitizeNtQueryField(req.query.chapter, 120);
    const videoUrl = sanitizeNtQueryField(req.query.videoUrl, 600);

    const cacheKey = `${batchId}|${subjectId}|${title.toLowerCase()}|${videoUrl.slice(0, 120)}`;
    const cached = NT_DP_RESPONSE_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < NT_CATALOG_TTL_MS) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.status(200).json(cached.payload);
      return;
    }

    const catalog = await refreshNextToppersCatalog();
    const profile = resolveBestNtSubjectProfile(subjectId, subjectTitle, batchId);
    const isAbhay =
      batchId.toLowerCase().includes('abhay') ||
      subjectId.toLowerCase().startsWith('abhay_') ||
      title.toLowerCase().includes('abhay');

    const batchLabel = isAbhay
      ? 'Abhay Batch 2027'
      : batchId.toLowerCase().includes('udaan')
      ? 'Udaan Class 10'
      : batchId.toLowerCase().includes('project_45')
      ? 'Project 45'
      : 'Next Toppers';

    const lectureBadge = extractLectureIndexBadge(title);

    // 1. Try real-time fuzzy match against synced Next Toppers catalog entries
    let matchedEntry: NextToppersCatalogEntry | null = null;
    if (catalog.entries.length > 0 && title) {
      const queryTokens = new Set(tokenizeLectureTitle(`${title} ${chapter}`));
      let bestScore = 0;
      for (const entry of catalog.entries) {
        if (entry.normalizedTitle === title.toLowerCase()) {
          matchedEntry = entry;
          bestScore = 1;
          break;
        }
        let overlap = 0;
        for (const tok of entry.tokens) {
          if (queryTokens.has(tok)) overlap++;
        }
        const unionSize = new Set([...queryTokens, ...entry.tokens]).size;
        const score = unionSize > 0 ? overlap / unionSize : 0;
        if (score > bestScore && score >= 0.45) {
          bestScore = score;
          matchedEntry = entry;
        }
      }
    }

    // 2. Check YouTube instant HD thumbnail if lecture points to YouTube
    const ytId = extractNtYouTubeId(videoUrl);
    const ytThumb = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;

    const thumbnailUrl =
      matchedEntry?.thumbnailUrl ||
      ytThumb ||
      profile.dpUrl;

    const payload = {
      ok: true,
      thumbnailUrl,
      fallbackDpUrl: profile.dpUrl,
      courseBannerUrl: isAbhay ? NT_ABHAY_2027_COURSE_BANNER : '/aarambh-2-batch-hd.jpg',
      teacher: matchedEntry?.teacher || profile.teacher,
      subjectLabel: profile.subjectLabel,
      batchLabel,
      lectureBadge,
      accent: profile.accent,
      source: matchedEntry ? 'live_catalog' : ytThumb ? 'youtube' : 'batch_dp',
      syncedAt: Date.now()
    };

    if (NT_DP_RESPONSE_CACHE.size > 600) {
      NT_DP_RESPONSE_CACHE.clear();
    }
    NT_DP_RESPONSE_CACHE.set(cacheKey, { cachedAt: Date.now(), payload });

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json(payload);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ ok: false, error: 'LECTURE_DP_RESOLVE_ERROR' });
    }
  }
});

// ============================================================================
// ULTRA-FAST PDF STREAMING & BOUNDED LRU RAM CACHE (/api/pdf/stream)
// + Static PDF.js v6 WASM / CMap / Standard Fonts / ICC Assets (/pdfjs/*)
// ============================================================================

const PDFJS_DIST_ROOT = path.resolve(PROJECT_ROOT, 'node_modules', 'pdfjs-dist');
for (const assetSubdir of ['cmaps', 'standard_fonts', 'wasm', 'iccs'] as const) {
  const targetDir = path.resolve(PDFJS_DIST_ROOT, assetSubdir);
  if (targetDir.startsWith(PDFJS_DIST_ROOT + path.sep) && fs.existsSync(targetDir)) {
    app.use(
      `/pdfjs/${assetSubdir}`,
      express.static(targetDir, {
        dotfiles: 'deny',
        maxAge: '7d',
        immutable: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
          res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        }
      })
    );
  }
}

const MAX_PDF_CACHE_ITEM_BYTES = 20 * 1024 * 1024; // Cache PDFs <= 20 MB in RAM for sub-ms page rendering
const MAX_PDF_CACHE_TOTAL_BYTES = 96 * 1024 * 1024; // 96 MB global RAM cap
const PDF_CACHE_TTL_MS = 25 * 60 * 1000;
const PDF_CACHE = new Map<string, { buffer: Buffer; expiresAt: number }>();
const PDF_WARMING_INFLIGHT = new Set<string>();
let pdfCacheTotalBytes = 0;

// Fast direct-URL + byte-range slice caches so 150MB+ / 300+ page PDFs never re-run multi-hop Drive HTML confirm on every PDF.js chunk
const PDF_RESOLVED_UPSTREAM_TTL_MS = 15 * 60 * 1000;
const PDF_RESOLVED_UPSTREAM_CACHE = new Map<
  string,
  {
    directUrl: string;
    cookieHeader: string;
    totalBytes: number;
    supportsRanges: boolean;
    expiresAt: number;
  }
>();
const INFLIGHT_PDF_RESOLVE = new Map<
  string,
  Promise<{
    directUrl: string;
    cookieHeader: string;
    totalBytes: number;
    supportsRanges: boolean;
    authRequired?: boolean;
    quotaExceeded?: boolean;
    notFound?: boolean;
  } | null>
>();

const MAX_PDF_RANGE_CHUNK_BYTES = 2.5 * 1024 * 1024; // Cache range slices up to 2.5 MB for 100MB-500MB heavy PDFs
const MAX_PDF_RANGE_TOTAL_BYTES = 96 * 1024 * 1024; // 96 MB RAM cap for large-PDF range slices
const PDF_RANGE_CHUNK_CACHE = new Map<
  string,
  {
    buffer: Buffer;
    contentRange: string | null;
    totalBytes: number;
    status: number;
    expiresAt: number;
  }
>();
let pdfRangeCacheTotalBytes = 0;

function getPdfRangeFromCache(key: string) {
  const entry = PDF_RANGE_CHUNK_CACHE.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pdfRangeCacheTotalBytes -= entry.buffer.byteLength;
    PDF_RANGE_CHUNK_CACHE.delete(key);
    return null;
  }
  PDF_RANGE_CHUNK_CACHE.delete(key);
  PDF_RANGE_CHUNK_CACHE.set(key, entry);
  return entry;
}

function storePdfRangeInCache(
  key: string,
  buffer: Buffer,
  contentRange: string | null,
  totalBytes: number,
  status: number
) {
  if (!buffer.byteLength || buffer.byteLength > MAX_PDF_RANGE_CHUNK_BYTES) return;
  const existing = PDF_RANGE_CHUNK_CACHE.get(key);
  if (existing) {
    pdfRangeCacheTotalBytes -= existing.buffer.byteLength;
    PDF_RANGE_CHUNK_CACHE.delete(key);
  }
  while (
    pdfRangeCacheTotalBytes + buffer.byteLength > MAX_PDF_RANGE_TOTAL_BYTES &&
    PDF_RANGE_CHUNK_CACHE.size > 0
  ) {
    const oldestKey = PDF_RANGE_CHUNK_CACHE.keys().next().value;
    if (!oldestKey) break;
    const oldEntry = PDF_RANGE_CHUNK_CACHE.get(oldestKey);
    if (oldEntry) pdfRangeCacheTotalBytes -= oldEntry.buffer.byteLength;
    PDF_RANGE_CHUNK_CACHE.delete(oldestKey);
  }
  PDF_RANGE_CHUNK_CACHE.set(key, {
    buffer,
    contentRange,
    totalBytes,
    status,
    expiresAt: Date.now() + PDF_CACHE_TTL_MS
  });
  pdfRangeCacheTotalBytes += buffer.byteLength;
}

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
  isPrivate: boolean,
  downloadDisposition?: string
) {
  const total = buf.byteLength;
  const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const incomingRange = String(req.headers.range || '').trim();

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader(
    'Cache-Control',
    downloadDisposition
      ? 'no-store'
      : isPrivate
      ? 'private, max-age=300'
      : 'public, max-age=86400, stale-while-revalidate=604800'
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (downloadDisposition) {
    res.setHeader('Content-Disposition', downloadDisposition);
  }

  if (method === 'HEAD') {
    res.setHeader('Content-Length', String(total));
    res.status(200).end();
    return;
  }

  if (!downloadDisposition) {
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

async function fetchSafePublicUrlWithRedirects(
  initialUrl: URL,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<Response | null> {
  let currentUrl: URL = initialUrl;
  for (let hop = 0; hop < 6; hop++) {
    const resp = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers,
      signal
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      try {
        await resp.body?.cancel();
      } catch {}
      if (!location) return null;
      let nextResolved: string;
      try {
        nextResolved = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      const safeNext = await assertSafePublicHttpUrl(nextResolved);
      if (!safeNext) return null;
      currentUrl = safeNext;
      continue;
    }
    return resp;
  }
  return null;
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

function resolvePublicDrivePdfUpstream(
  upstreamKey: string,
  fileId: string,
  resourceKey: string
): Promise<{
  directUrl: string;
  cookieHeader: string;
  totalBytes: number;
  supportsRanges: boolean;
  authRequired?: boolean;
  quotaExceeded?: boolean;
  notFound?: boolean;
} | null> {
  const existing = PDF_RESOLVED_UPSTREAM_CACHE.get(upstreamKey);
  if (existing && existing.expiresAt > Date.now() && existing.directUrl) {
    return Promise.resolve({
      directUrl: existing.directUrl,
      cookieHeader: existing.cookieHeader,
      totalBytes: existing.totalBytes,
      supportsRanges: existing.supportsRanges
    });
  }

  const inflight = INFLIGHT_PDF_RESOLVE.get(upstreamKey);
  if (inflight) return inflight;

  const task = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 22000);
    try {
      const pubRes = await fetchPublicDriveStream(
        fileId,
        resourceKey,
        'bytes=0-1023',
        'HEAD',
        ctrl.signal,
        true
      );
      const upstream = pubRes.response;
      if (pubRes.quotaExceeded || upstream?.status === 429) {
        try { await upstream?.body?.cancel(); } catch {}
        return {
          directUrl: '',
          cookieHeader: '',
          totalBytes: 0,
          supportsRanges: false,
          quotaExceeded: true
        };
      }
      if (!upstream || !isBinaryPdfUpstream(upstream)) {
        const status = upstream?.status || 0;
        try { await upstream?.body?.cancel(); } catch {}
        return {
          directUrl: '',
          cookieHeader: '',
          totalBytes: 0,
          supportsRanges: false,
          authRequired: pubRes.authRequired || status === 401 || status === 403,
          notFound: status === 404
        };
      }

      const cr = upstream.headers.get('content-range');
      const cl = Number(upstream.headers.get('content-length') || 0);
      const tm = cr ? cr.match(/\/(\d+)$/) : null;
      const totalBytes = tm?.[1] ? Number(tm[1]) : cl;
      const supportsRanges =
        upstream.status === 206 ||
        Boolean(cr) ||
        (upstream.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
      try { await upstream.body?.cancel(); } catch {}

      const resolvedUrl = pubRes.resolvedUrl || '';
      if (resolvedUrl && isAllowedGoogleDriveUpstreamUrl(resolvedUrl)) {
        PDF_RESOLVED_UPSTREAM_CACHE.set(upstreamKey, {
          directUrl: resolvedUrl,
          cookieHeader: pubRes.cookieHeader || '',
          totalBytes: totalBytes > 0 ? totalBytes : 0,
          supportsRanges,
          expiresAt: Date.now() + PDF_RESOLVED_UPSTREAM_TTL_MS
        });
      }
      return {
        directUrl: resolvedUrl,
        cookieHeader: pubRes.cookieHeader || '',
        totalBytes: totalBytes > 0 ? totalBytes : 0,
        supportsRanges
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      INFLIGHT_PDF_RESOLVE.delete(upstreamKey);
    }
  })();

  INFLIGHT_PDF_RESOLVE.set(upstreamKey, task);
  return task;
}

const handlePdfStreamRequest = async (req: express.Request, res: express.Response) => {
  let fileId = String(req.query.id || '').trim();
  let externalRawUrl = String(req.query.url || '').trim();
  let resourceKey = String(req.query.rk || '').trim();
  let docType = String(req.query.docType || 'file').trim().toLowerCase();
  const ticket = String(req.query.ticket || '').trim();

  // Unwrap legacy Netlify proxy links so old saved DB entries stream natively from Wasmer
  if (externalRawUrl && /^https?:\/\//i.test(externalRawUrl)) {
    try {
      const parsedExt = new URL(externalRawUrl);
      const extHost = parsedExt.hostname.toLowerCase();
      const isLegacyProxy =
        (extHost.endsWith('.netlify.app') || extHost.endsWith('.netlify.com')) &&
        (parsedExt.pathname.endsWith('/api/pdf/stream') ||
          parsedExt.pathname.endsWith('/api/drive/stream'));
      if (isLegacyProxy) {
        const innerUrl = String(parsedExt.searchParams.get('url') || '').trim();
        const innerId = String(parsedExt.searchParams.get('id') || '').trim();
        if (innerUrl && /^https?:\/\//i.test(innerUrl)) {
          externalRawUrl = innerUrl;
        } else if (innerId) {
          fileId = innerId;
          if (!resourceKey) {
            resourceKey = String(parsedExt.searchParams.get('rk') || '').trim();
          }
          const innerDocType = String(parsedExt.searchParams.get('docType') || '').trim().toLowerCase();
          if (innerDocType) {
            docType = innerDocType;
          }
          externalRawUrl = '';
        }
      }
    } catch {
      // Fall through to normal validation
    }
  }

  const hasAuthAttempt = Boolean(ticket || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthAttempt);

  const method: 'GET' | 'HEAD' = req.method === 'HEAD' ? 'HEAD' : 'GET';
  const isDownloadMode = String(req.query.download || '') === '1';
  const requestedFilename = String(req.query.filename || '').trim();
  const downloadDisposition = isDownloadMode
    ? buildSafeContentDisposition(requestedFilename, '.pdf')
    : undefined;
  const incomingRange = String(req.headers.range || '').trim();
  const hasClientRange = Boolean(
    !isDownloadMode && method === 'GET' && incomingRange && RANGE_HEADER_REGEX.test(incomingRange)
  );
  const pdfRange =
    method === 'HEAD'
      ? 'bytes=0-1023'
      : isDownloadMode
      ? 'bytes=0-'
      : hasClientRange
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
      res.setHeader('X-PDF-Total-Bytes', String(cachedUrlBuf.byteLength));
      res.setHeader('X-PDF-Supports-Ranges', '1');
      serveBufferWithRange(req, res, cachedUrlBuf, false, downloadDisposition);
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
      const extHeaders: Record<string, string> = {
        'User-Agent': DRIVE_USER_AGENT,
        Accept: isDownloadMode ? '*/*' : 'application/pdf,*/*'
      };
      if (hasClientRange || method === 'HEAD') {
        extHeaders.Range = pdfRange;
      }
      const isValidExtResp = (resp: Response | null): resp is Response =>
        Boolean(
          resp &&
            (isDownloadMode ? isBinaryDownloadUpstream(resp) : isBinaryPdfUpstream(resp))
        );
      let extResp = await fetchSafePublicUrlWithRedirects(
        safeUrl,
        extHeaders,
        abortCtrl.signal
      );

      // Some PDF hosts reject spoofed browser User-Agents with 401/403/406 (bot filters).
      // Retry once with a neutral reader User-Agent matching /api/pdf/meta.
      if (
        !isValidExtResp(extResp) &&
        (!extResp || extResp.status === 401 || extResp.status === 403 || extResp.status === 406)
      ) {
        try { await extResp?.body?.cancel(); } catch {}
        extResp = await fetchSafePublicUrlWithRedirects(
          safeUrl,
          {
            ...extHeaders,
            'User-Agent': 'StudyAlphaPRO-PDFReader/1.0'
          },
          abortCtrl.signal
        );
      }

      if (!isValidExtResp(extResp)) {
        const failStatus = extResp?.status || 422;
        try { await extResp?.body?.cancel(); } catch {}
        if (isDownloadMode && method === 'GET' && failStatus !== 404) {
          res.redirect(302, safeUrl.toString());
          return;
        }
        res.status(failStatus === 404 ? 404 : 422).json({
          ok: false,
          error: 'PDF_STREAM_UNAVAILABLE'
        });
        return;
      }

      const contentRange = extResp.headers.get('content-range');
      const contentLength = extResp.headers.get('content-length');
      const totalMatch = contentRange ? contentRange.match(/\/(\d+)$/) : null;
      const totalBytes = totalMatch?.[1] ? Number(totalMatch[1]) : Number(contentLength || 0);
      const upstreamSupportsRanges =
        extResp.status === 206 ||
        Boolean(contentRange) ||
        (extResp.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
      const upstreamCt = (extResp.headers.get('content-type') || '').toLowerCase();
      res.setHeader(
        'Content-Type',
        isDownloadMode && upstreamCt ? upstreamCt : 'application/pdf'
      );
      res.setHeader('Accept-Ranges', upstreamSupportsRanges ? 'bytes' : 'none');
      res.setHeader('X-PDF-Supports-Ranges', upstreamSupportsRanges ? '1' : '0');
      if (totalBytes > 0) {
        res.setHeader('X-PDF-Total-Bytes', String(totalBytes));
      }
      res.setHeader(
        'Cache-Control',
        downloadDisposition
          ? 'no-store'
          : 'public, max-age=86400, stale-while-revalidate=604800'
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Accel-Buffering', 'no');
      if (downloadDisposition) {
        res.setHeader('Content-Disposition', downloadDisposition);
      }

      if (method === 'HEAD') {
        try { await extResp.body?.cancel(); } catch {}
        if (totalBytes > 0) res.setHeader('Content-Length', String(totalBytes));
        else if (contentLength) res.setHeader('Content-Length', contentLength);
        res.status(200).end();
        return;
      }

      // RFC 9110 / PDF.js protocol compliance: NEVER return 206 to a non-Range GET request
      const returnPartial =
        hasClientRange && (extResp.status === 206 || Boolean(contentRange));
      if (returnPartial && contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      if (returnPartial && contentLength) {
        res.setHeader('Content-Length', contentLength);
      } else if (!returnPartial && totalBytes > 0) {
        res.setHeader('Content-Length', String(totalBytes));
      } else if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const status = returnPartial ? 206 : 200;
      res.status(status);
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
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
      if (!res.headersSent) {
        if (isDownloadMode && method === 'GET') {
          res.redirect(302, safeUrl.toString());
        } else {
          res.status(502).json({ ok: false, error: 'PDF_UPSTREAM_FAILED' });
        }
      } else {
        res.end();
      }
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
  const upstreamKey = `${fileId}:${resourceKey}`;
  const rangeCacheKey =
    hasClientRange ? `${publicCacheKey}:${resourceKey}:${incomingRange}` : '';

  const isGoogleWorkspaceDoc =
    docType === 'document' || docType === 'spreadsheets' || docType === 'presentation';

  if (!authToken) {
    const cachedBuf = getPdfFromCache(publicCacheKey);
    if (cachedBuf) {
      res.setHeader('X-PDF-Total-Bytes', String(cachedBuf.byteLength));
      res.setHeader('X-PDF-Supports-Ranges', '1');
      serveBufferWithRange(req, res, cachedBuf, false, downloadDisposition);
      return;
    }
    if (!isDownloadMode && rangeCacheKey) {
      const cachedRange = getPdfRangeFromCache(rangeCacheKey);
      if (cachedRange) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('X-PDF-Supports-Ranges', '1');
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (cachedRange.totalBytes > 0) {
          res.setHeader('X-PDF-Total-Bytes', String(cachedRange.totalBytes));
        }
        if (cachedRange.contentRange) {
          res.setHeader('Content-Range', cachedRange.contentRange);
        }
        res.setHeader('Content-Length', String(cachedRange.buffer.byteLength));
        res.status(cachedRange.status).end(cachedRange.buffer);
        return;
      }
    }
    // 0ms cached HEAD probe for heavy PDFs whose direct Google CDN URL & byte size are already resolved
    if (method === 'HEAD' && !isGoogleWorkspaceDoc) {
      const cachedMeta = PDF_RESOLVED_UPSTREAM_CACHE.get(upstreamKey);
      if (cachedMeta && cachedMeta.expiresAt > Date.now() && cachedMeta.totalBytes > 0) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Accept-Ranges', cachedMeta.supportsRanges ? 'bytes' : 'none');
        res.setHeader('X-PDF-Supports-Ranges', cachedMeta.supportsRanges ? '1' : '0');
        res.setHeader('X-PDF-Total-Bytes', String(cachedMeta.totalBytes));
        res.setHeader('Content-Length', String(cachedMeta.totalBytes));
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.status(200).end();
        return;
      }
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
    let quotaExceeded = false;

    const isValidDriveUpstream = (resp: Response | null): resp is Response =>
      Boolean(resp && (isDownloadMode ? isBinaryDownloadUpstream(resp) : isBinaryPdfUpstream(resp)));

    const directDriveFallbackUrl = isGoogleWorkspaceDoc
      ? `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf${
          resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : ''
        }`
      : buildPublicDriveDownloadUrl('usercontent', {
          id: fileId,
          export: 'download',
          confirm: 't',
          resourcekey: resourceKey
        });

    if (authToken) {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
        Accept: isDownloadMode ? '*/*' : 'application/pdf,*/*'
      };
      if (!isGoogleWorkspaceDoc) {
        headers.Range = method === 'HEAD' ? 'bytes=0-1023' : pdfRange;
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
      if (apiResp.ok && isValidDriveUpstream(apiResp)) {
        upstream = apiResp;
      } else {
        if (apiResp.status === 401 || apiResp.status === 403) authRequired = true;
        if (apiResp.status === 429) quotaExceeded = true;
        try { await apiResp.body?.cancel(); } catch {}
      }
    }

    const serverDriveApiKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();
    if (!upstream && serverDriveApiKey && !isGoogleWorkspaceDoc) {
      const apiHeaders: Record<string, string> = {
        Range: method === 'HEAD' ? 'bytes=0-1023' : pdfRange,
        Accept: isDownloadMode ? '*/*' : 'application/pdf,*/*'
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
      if (keyResp.ok && isValidDriveUpstream(keyResp)) {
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
        if (expResp.status === 429) quotaExceeded = true;
        try { await expResp.body?.cancel(); } catch {}
      }
    }

    // Deduplicated public heavy-PDF resolution (runs virus-scan HTML confirm ONCE across concurrent PDF.js chunks)
    if (!upstream && !isGoogleWorkspaceDoc && !authToken) {
      let cachedUpstream = PDF_RESOLVED_UPSTREAM_CACHE.get(upstreamKey);
      if (!cachedUpstream || cachedUpstream.expiresAt <= Date.now()) {
        const resolvedMeta = await resolvePublicDrivePdfUpstream(upstreamKey, fileId, resourceKey);
        if (resolvedMeta?.quotaExceeded) {
          if (isDownloadMode && method === 'GET') {
            res.redirect(302, directDriveFallbackUrl);
            return;
          }
          res.status(429).json({ ok: false, error: 'DRIVE_QUOTA_EXCEEDED' });
          return;
        }
        if (resolvedMeta?.notFound) {
          res.status(404).json({ ok: false, error: 'NOT_FOUND' });
          return;
        }
        if (resolvedMeta?.authRequired) {
          if (isDownloadMode && method === 'GET') {
            res.redirect(302, directDriveFallbackUrl);
            return;
          }
          res.status(403).json({ ok: false, error: 'DRIVE_AUTH_REQUIRED' });
          return;
        }
        if (method === 'HEAD' && resolvedMeta && resolvedMeta.totalBytes > 0) {
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Accept-Ranges', resolvedMeta.supportsRanges ? 'bytes' : 'none');
          res.setHeader('X-PDF-Supports-Ranges', resolvedMeta.supportsRanges ? '1' : '0');
          res.setHeader('X-PDF-Total-Bytes', String(resolvedMeta.totalBytes));
          res.setHeader('Content-Length', String(resolvedMeta.totalBytes));
          res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.status(200).end();
          return;
        }
        cachedUpstream = PDF_RESOLVED_UPSTREAM_CACHE.get(upstreamKey);
      }

      if (cachedUpstream && cachedUpstream.expiresAt > Date.now()) {
        try {
          const directHeaders: Record<string, string> = {
            'User-Agent': DRIVE_USER_AGENT,
            Accept: isDownloadMode ? '*/*' : 'application/pdf,*/*',
            Range: method === 'HEAD' ? 'bytes=0-1023' : pdfRange
          };
          if (cachedUpstream.cookieHeader) {
            directHeaders.Cookie = cachedUpstream.cookieHeader;
          }
          const fastResp = await fetch(cachedUpstream.directUrl, {
            method: 'GET',
            redirect: 'follow',
            headers: directHeaders,
            signal: abortCtrl.signal
          });
          if (isValidDriveUpstream(fastResp)) {
            upstream = fastResp;
          } else {
            PDF_RESOLVED_UPSTREAM_CACHE.delete(upstreamKey);
            try { await fastResp.body?.cancel(); } catch {}
          }
        } catch {
          PDF_RESOLVED_UPSTREAM_CACHE.delete(upstreamKey);
        }
      }
    }

    if (!upstream && !isGoogleWorkspaceDoc) {
      const pubRes = await fetchPublicDriveStream(
        fileId,
        resourceKey,
        pdfRange,
        method,
        abortCtrl.signal,
        true,
        isDownloadMode
      );
      upstream = pubRes.response;
      if (pubRes.authRequired) authRequired = true;
      if (pubRes.quotaExceeded) quotaExceeded = true;
      if (!authToken && isValidDriveUpstream(upstream) && pubRes.resolvedUrl) {
        const cr = upstream.headers.get('content-range');
        const cl = Number(upstream.headers.get('content-length') || 0);
        const tm = cr ? cr.match(/\/(\d+)$/) : null;
        const tb = tm?.[1] ? Number(tm[1]) : cl;
        const sr =
          upstream.status === 206 ||
          Boolean(cr) ||
          (upstream.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
        if (isAllowedGoogleDriveUpstreamUrl(pubRes.resolvedUrl)) {
          PDF_RESOLVED_UPSTREAM_CACHE.set(upstreamKey, {
            directUrl: pubRes.resolvedUrl,
            cookieHeader: pubRes.cookieHeader || '',
            totalBytes: tb > 0 ? tb : 0,
            supportsRanges: sr,
            expiresAt: Date.now() + PDF_RESOLVED_UPSTREAM_TTL_MS
          });
        }
      }
    }

    if (!isValidDriveUpstream(upstream)) {
      const status = upstream?.status || 422;
      try { await upstream?.body?.cancel(); } catch {}
      if (isDownloadMode && method === 'GET' && status !== 404) {
        res.redirect(302, directDriveFallbackUrl);
        return;
      }
      if (quotaExceeded || status === 429) {
        res.status(429).json({ ok: false, error: 'DRIVE_QUOTA_EXCEEDED' });
        return;
      }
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
    const upstreamSupportsRanges =
      upstream.status === 206 ||
      Boolean(contentRange) ||
      (upstream.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');

    // If public PDF <= 20 MB (and not a direct download stream), asynchronously warm the full file into server RAM cache
    if (!authToken && !isDownloadMode && totalBytes > 0 && totalBytes <= MAX_PDF_CACHE_ITEM_BYTES && contentRange) {
      warmFullDrivePdfInBackground(publicCacheKey, fileId, resourceKey, docType);
    }

    const upstreamDriveCt = (upstream.headers.get('content-type') || '').toLowerCase();
    res.setHeader(
      'Content-Type',
      isDownloadMode && upstreamDriveCt && !upstreamDriveCt.includes('octet-stream')
        ? upstreamDriveCt
        : 'application/pdf'
    );
    res.setHeader('Accept-Ranges', upstreamSupportsRanges ? 'bytes' : 'none');
    res.setHeader('X-PDF-Supports-Ranges', upstreamSupportsRanges ? '1' : '0');
    res.setHeader(
      'Cache-Control',
      downloadDisposition
        ? 'no-store'
        : ticketEntry
        ? 'private, max-age=300'
        : 'public, max-age=86400, stale-while-revalidate=604800'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Accel-Buffering', 'no');
    if (downloadDisposition) {
      res.setHeader('Content-Disposition', downloadDisposition);
    }
    if (totalBytes > 0) {
      res.setHeader('X-PDF-Total-Bytes', String(totalBytes));
    }

    if (method === 'HEAD') {
      try { await upstream.body?.cancel(); } catch {}
      if (totalBytes > 0) res.setHeader('Content-Length', String(totalBytes));
      else if (contentLength) res.setHeader('Content-Length', contentLength);
      res.status(200).end();
      return;
    }

    // RFC 9110 / PDF.js protocol compliance: NEVER return 206 to a non-Range GET request
    const returnPartial =
      hasClientRange && (upstream.status === 206 || Boolean(contentRange));
    if (returnPartial && contentRange) {
      res.setHeader('Content-Range', contentRange);
    }
    if (returnPartial && contentLength) {
      res.setHeader('Content-Length', contentLength);
    } else if (!returnPartial && totalBytes > 0) {
      res.setHeader('Content-Length', String(totalBytes));
    } else if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const status = returnPartial ? 206 : 200;
    res.status(status);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    activeStream = nodeStream;

    const clBytes = Number(contentLength || 0);
    // If upstream ignored Range and sent full 200 OK <= 10 MB, tee into full-PDF RAM cache cleanly;
    // If upstream returned a byte-range slice <= 1 MB (150MB+ PDF pagination), tee into range-slice cache cleanly.
    const shouldCacheFull =
      !authToken && status === 200 && totalBytes > 0 && totalBytes <= MAX_PDF_CACHE_ITEM_BYTES;
    const shouldCacheRangeSlice =
      !authToken &&
      !shouldCacheFull &&
      Boolean(rangeCacheKey) &&
      status === 206 &&
      clBytes > 0 &&
      clBytes <= MAX_PDF_RANGE_CHUNK_BYTES;

    const teeBuffers: Buffer[] | null = shouldCacheFull || shouldCacheRangeSlice ? [] : null;
    const teeMaxBytes = shouldCacheFull ? MAX_PDF_CACHE_ITEM_BYTES : MAX_PDF_RANGE_CHUNK_BYTES;
    let teeSize = 0;

    if (teeBuffers) {
      nodeStream.on('data', (chunk: Buffer) => {
        if (teeSize + chunk.byteLength <= teeMaxBytes) {
          teeBuffers.push(Buffer.from(chunk));
          teeSize += chunk.byteLength;
        } else {
          teeSize = teeMaxBytes + 1;
        }
      });
      nodeStream.on('end', () => {
        if (teeSize > 0 && teeSize <= teeMaxBytes) {
          const combined = Buffer.concat(teeBuffers, teeSize);
          if (shouldCacheFull) {
            storePdfInCache(publicCacheKey, combined);
          } else if (shouldCacheRangeSlice && rangeCacheKey) {
            storePdfRangeInCache(rangeCacheKey, combined, contentRange, totalBytes, status);
          }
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
      if (isDownloadMode && method === 'GET') {
        const fallbackUrl = isGoogleWorkspaceDoc
          ? `https://docs.google.com/${docType}/d/${encodeURIComponent(fileId)}/export?format=pdf${
              resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : ''
            }`
          : buildPublicDriveDownloadUrl('usercontent', {
              id: fileId,
              export: 'download',
              confirm: 't',
              resourcekey: resourceKey
            });
        res.redirect(302, fallbackUrl);
      } else {
        res.status(502).json({ ok: false, error: 'PDF_UPSTREAM_FAILED' });
      }
    } else {
      res.end();
    }
  }
};

app.get('/api/pdf/stream', handlePdfStreamRequest);
app.head('/api/pdf/stream', handlePdfStreamRequest);
registerProtonDriveRoutes(app);

// Ultra-fast PDF metadata probe for instant preview-size gating & zero-delay real-time auto-download
const PDF_PREVIEW_MAX_BYTES = 24 * 1024 * 1024; // 24 MB (Google Drive native iframe preview fails above ~25 MB)
const PDF_EXTERNAL_META_CACHE = new Map<
  string,
  { totalBytes: number; supportsRanges: boolean; expiresAt: number }
>();
const INFLIGHT_EXTERNAL_PDF_META = new Map<
  string,
  Promise<{ totalBytes: number; supportsRanges: boolean } | null>
>();

app.get('/api/pdf/meta', async (req, res) => {
  const fileId = String(req.query.id || '').trim();
  const externalRawUrl = String(req.query.url || '').trim();
  const resourceKey = String(req.query.rk || '').trim();
  const docType = String(req.query.docType || 'file').trim().toLowerCase();
  const ticket = String(req.query.ticket || '').trim();
  const hasAuthAttempt = Boolean(ticket || getBearerTokenFromReq(req));
  setStreamCorsHeaders(res, req, hasAuthAttempt);

  const sendMeta = (totalBytes: number, supportsRanges: boolean, cached: boolean) => {
    const safeBytes = Number.isFinite(totalBytes) && totalBytes > 0 ? Math.floor(totalBytes) : 0;
    const tooLargeForPreview = safeBytes > PDF_PREVIEW_MAX_BYTES;
    res.setHeader(
      'Cache-Control',
      hasAuthAttempt ? 'private, max-age=120' : 'public, max-age=300, stale-while-revalidate=900'
    );
    res.status(200).json({
      ok: true,
      totalBytes: safeBytes,
      supportsRanges,
      tooLargeForPreview,
      previewLimitBytes: PDF_PREVIEW_MAX_BYTES,
      cached
    });
  };

  if (externalRawUrl) {
    const safeUrl = await assertSafePublicHttpUrl(externalRawUrl);
    if (!safeUrl) {
      res.status(400).json({ ok: false, error: 'INVALID_PDF_URL' });
      return;
    }
    const normalized = safeUrl.toString();
    const cachedBuf = getPdfFromCache(`url:${normalized}`);
    if (cachedBuf) {
      sendMeta(cachedBuf.byteLength, true, true);
      return;
    }
    const cachedExt = PDF_EXTERNAL_META_CACHE.get(normalized);
    if (cachedExt && cachedExt.expiresAt > Date.now()) {
      sendMeta(cachedExt.totalBytes, cachedExt.supportsRanges, true);
      return;
    }

    let task = INFLIGHT_EXTERNAL_PDF_META.get(normalized);
    if (!task) {
      task = (async () => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10_000);
        try {
          const resp = await fetchSafePublicUrlWithRedirects(
            safeUrl,
            {
              'User-Agent': 'StudyAlphaPRO-PDFMeta/1.0',
              Accept: 'application/pdf,*/*',
              Range: 'bytes=0-1023'
            },
            ctrl.signal
          );
          if (!resp || !isBinaryDownloadUpstream(resp)) {
            try { await resp?.body?.cancel(); } catch {}
            return null;
          }
          const cr = resp.headers.get('content-range');
          const cl = Number(resp.headers.get('content-length') || 0);
          const tm = cr ? cr.match(/\/(\d+)$/) : null;
          const totalBytes = tm?.[1] ? Number(tm[1]) : cl;
          const supportsRanges =
            resp.status === 206 ||
            Boolean(cr) ||
            (resp.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
          try { await resp.body?.cancel(); } catch {}
          if (totalBytes > 0) {
            if (PDF_EXTERNAL_META_CACHE.size >= 200) {
              const oldest = PDF_EXTERNAL_META_CACHE.keys().next().value;
              if (oldest) PDF_EXTERNAL_META_CACHE.delete(oldest);
            }
            PDF_EXTERNAL_META_CACHE.set(normalized, {
              totalBytes,
              supportsRanges,
              expiresAt: Date.now() + 15 * 60 * 1000
            });
          }
          return { totalBytes, supportsRanges };
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
          INFLIGHT_EXTERNAL_PDF_META.delete(normalized);
        }
      })();
      INFLIGHT_EXTERNAL_PDF_META.set(normalized, task);
    }

    const probed = await task;
    sendMeta(probed?.totalBytes || 0, Boolean(probed?.supportsRanges), false);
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

  const isGoogleWorkspaceDoc =
    docType === 'document' || docType === 'spreadsheets' || docType === 'presentation';
  if (isGoogleWorkspaceDoc) {
    sendMeta(0, false, true);
    return;
  }

  const publicCacheKey = `drive:${fileId}:${docType}`;
  const upstreamKey = `${fileId}:${resourceKey}`;
  const cachedBuf = getPdfFromCache(publicCacheKey);
  if (cachedBuf) {
    sendMeta(cachedBuf.byteLength, true, true);
    return;
  }
  const cachedMeta = PDF_RESOLVED_UPSTREAM_CACHE.get(upstreamKey);
  if (cachedMeta && cachedMeta.expiresAt > Date.now() && cachedMeta.totalBytes > 0) {
    sendMeta(cachedMeta.totalBytes, cachedMeta.supportsRanges, true);
    return;
  }

  pruneExpiredDriveTickets();
  const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
  const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);
  const serverDriveApiKey = String(process.env.GOOGLE_DRIVE_API_KEY || '').trim();

  // Ultra-fast single JSON Drive v3 metadata lookup when auth token or server API key is available (~60ms)
  if (authToken || serverDriveApiKey) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8_000);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (resourceKey) headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
      const apiUrl = authToken
        ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}?fields=size&supportsAllDrives=true`
        : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            fileId
          )}?fields=size&supportsAllDrives=true&key=${encodeURIComponent(serverDriveApiKey)}`;
      const metaResp = await fetch(apiUrl, { method: 'GET', headers, signal: ctrl.signal });
      if (metaResp.ok) {
        const json = (await metaResp.json()) as { size?: string | number };
        const parsedSize = Number(json?.size || 0);
        if (Number.isFinite(parsedSize) && parsedSize > 0) {
          sendMeta(parsedSize, true, false);
          return;
        }
      }
    } catch {
      // Fall through to deduplicated public resolver
    } finally {
      clearTimeout(timer);
    }
  }

  const resolved = await resolvePublicDrivePdfUpstream(upstreamKey, fileId, resourceKey);
  sendMeta(resolved?.totalBytes || 0, Boolean(resolved?.supportsRanges), false);
});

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

// Admin Portal AI Voice & Smart Quick-Select endpoint (gemini-3.5-transcribe + gemini-4-hydrogen)
app.post('/api/ai/admin-voice-select', express.json({ limit: '8mb' }), async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await resolveAdminVoiceSelection({
      audioBase64: typeof body.audioBase64 === 'string' ? body.audioBase64 : undefined,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
      textCommand: typeof body.textCommand === 'string' ? body.textCommand : undefined,
      targets: Array.isArray(body.targets) ? body.targets : [],
      subFolders: Array.isArray(body.subFolders) ? body.subFolders : []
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
      error: 'GEMINI_VOICE_SELECT_FAILED',
      message: (err as Error)?.message || 'AI voice selection failed. Please try again.',
      configured: isGeminiConfigured()
    });
  }
});

// Smart AI Notepad (.txt) Auto-Uploader Parser (gemini-4-hydrogen structured JSON extraction)
app.post('/api/ai/parse-notepad', express.json({ limit: '2mb' }), async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await parseNotepadWithGemini({
      text: typeof body.text === 'string' ? body.text : '',
      targets: Array.isArray(body.targets) ? body.targets : [],
      subFolders: Array.isArray(body.subFolders) ? body.subFolders : [],
      defaultSubjectId:
        typeof body.defaultSubjectId === 'string' ? body.defaultSubjectId : undefined,
      defaultSubFolderId:
        typeof body.defaultSubFolderId === 'string' ? body.defaultSubFolderId : undefined
    });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof NotepadAiError) {
      res.status(err.statusCode).json({
        ok: false,
        error: err.code,
        message: err.message,
        model: err.model
      });
      return;
    }
    res.status(502).json({
      ok: false,
      error: 'NOTEPAD_PARSE_FAILED',
      message: (err as Error)?.message || 'AI notepad parsing failed. Please try again.'
    });
  }
});

// Real-Time AI Student Study Buddy Chat (SSE token streaming + multimodal image/PDF/video solving + live app catalog awareness)
app.post('/api/ai/student-chat', express.json({ limit: '30mb' }), async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const message = typeof body.message === 'string' ? body.message : '';
  const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : undefined;
  const rawAtt =
    body.attachment && typeof body.attachment === 'object'
      ? (body.attachment as Record<string, unknown>)
      : null;
  const attachment =
    rawAtt && typeof rawAtt.dataUrl === 'string'
      ? {
          dataUrl: rawAtt.dataUrl,
          mimeType: typeof rawAtt.mimeType === 'string' ? rawAtt.mimeType : undefined,
          name: typeof rawAtt.name === 'string' ? rawAtt.name : undefined,
          kind:
            rawAtt.kind === 'image' || rawAtt.kind === 'pdf' || rawAtt.kind === 'video'
              ? rawAtt.kind
              : undefined
        }
      : undefined;

  if (!message.trim() && !imageDataUrl && !attachment) {
    res.status(400).json({
      ok: false,
      error: 'EMPTY_MESSAGE',
      message: 'Type a question or attach an image, PDF, or video to start chatting.'
    });
    return;
  }

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendSse = (payload: Record<string, unknown>) => {
    if (res.writableEnded || res.destroyed) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    await streamStudentBuddyChat(
      {
        message,
        history: Array.isArray(body.history) ? (body.history as StudentChatHistoryTurn[]) : [],
        subject: typeof body.subject === 'string' ? body.subject : 'All Subjects',
        mode: (typeof body.mode === 'string' ? body.mode : 'solve') as StudentStudyMode,
        depth: (typeof body.depth === 'string' ? body.depth : 'fast') as StudentReasoningDepth,
        language: (typeof body.language === 'string' ? body.language : 'auto') as StudentLanguagePref,
        imageDataUrl,
        attachment,
        appCatalog: typeof body.appCatalog === 'string' ? body.appCatalog : undefined,
        voiceConversation: Boolean(body.voiceConversation),
        userName: typeof body.userName === 'string' ? body.userName : undefined
      },
      {
        onDelta: (delta) => sendSse({ delta }),
        onDone: () => sendSse({ done: true, model: 'yuki-alpha' })
      },
      abortController.signal
    );
  } catch (err) {
    if (err instanceof StudentChatAiError) {
      sendSse({ error: err.message, code: err.code, status: err.statusCode });
    } else {
      sendSse({
        error: (err as Error)?.message || 'Yuki could not respond right now.',
        code: 'STUDENT_CHAT_FAILED',
        status: 502
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Yuki Reliable Voice Transcription (MediaRecorder + Gemini 3.5 Transcribe — works reliably in mobile & iframe)
app.post('/api/ai/yuki-transcribe', express.json({ limit: '12mb' }), async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  try {
    const result = await transcribeYukiVoiceAudio({
      audioBase64: typeof body.audioBase64 === 'string' ? body.audioBase64 : '',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
      language: (typeof body.language === 'string' ? body.language : 'auto') as StudentLanguagePref
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof StudentChatAiError) {
      res.status(err.statusCode).json({ ok: false, error: err.code, message: err.message });
      return;
    }
    res.status(502).json({
      ok: false,
      error: 'TRANSCRIBE_FAILED',
      message: (err as Error)?.message || 'Could not transcribe voice audio.'
    });
  }
});

// Yuki Sweet Human-Like Anime High School Voice Synthesis (Gemini 3.8 Flash TTS)
app.post('/api/ai/yuki-tts', express.json({ limit: '256kb' }), async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  try {
    const allowedMoods = new Set(['warm', 'cheerful', 'gentle', 'romantic', 'happy', 'sad', 'angry', 'calm']);
    const mood =
      typeof body.mood === 'string' && allowedMoods.has(body.mood)
        ? (body.mood as 'warm' | 'cheerful' | 'gentle' | 'romantic' | 'happy' | 'sad' | 'angry' | 'calm')
        : 'warm';
    const result = await synthesizeYukiSpeech({
      text: typeof body.text === 'string' ? body.text : '',
      mood
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof StudentChatAiError) {
      res.status(err.statusCode).json({ ok: false, error: err.code, message: err.message });
      return;
    }
    res.status(502).json({
      ok: false,
      error: 'TTS_FAILED',
      message: (err as Error)?.message || 'Could not synthesize Yuki voice right now.'
    });
  }
});

// Yuki AI Image / Visual Artwork Generation (Gated strictly by signed-in userId only)
app.post('/api/ai/yuki-generate-image', express.json({ limit: '256kb' }), async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  try {
    const ratio =
      body.aspectRatio === '16:9' || body.aspectRatio === '3:4' ? body.aspectRatio : '1:1';
    const result = await generateYukiArtwork({
      prompt: typeof body.prompt === 'string' ? body.prompt : '',
      userId: typeof body.userId === 'string' ? body.userId : '',
      aspectRatio: ratio
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof StudentChatAiError) {
      res.status(err.statusCode).json({ ok: false, error: err.code, message: err.message });
      return;
    }
    res.status(502).json({
      ok: false,
      error: 'IMAGE_GEN_FAILED',
      message: (err as Error)?.message || 'Yuki could not generate that image right now.'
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

registerLiveVoiceRoutes(app);
registerUniversalUrlRoutes(app, assertSafePublicHttpUrl);
registerInstagramLiveRoutes(app);
registerTelegramLiveRoutes(app);
registerMaterialValidationRoutes(app, PROJECT_ROOT);
registerSiteStateRoutes(app, PROJECT_ROOT);

async function startServer() {
  const isProd =
    process.env.NODE_ENV === 'production' ||
    IS_COMPILED_DIST_SERVER ||
    Boolean(process.env.WASMER_EDGE) ||
    process.env.WASMER === '1';

  // Serve static folder DP images & looping MP4/WebM media directly with immutable caching
  // before Vite middleware so dev/preview never forces slow Cache-Control: no-cache revalidations.
  const publicRootDir = path.resolve(PROJECT_ROOT, 'public');
  if (fs.existsSync(publicRootDir)) {
    const fastPublicMediaStatic = express.static(publicRootDir, {
      acceptRanges: true,
      etag: true,
      lastModified: true,
      maxAge: '365d',
      immutable: true,
      index: false,
      setHeaders(res, filePath) {
        if (/\.(avif|webp|png|jpe?g|svg|mp4|webm|mp3|ico)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    });
    app.use((req, res, next) => {
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        /\.(avif|webp|png|jpe?g|svg|mp4|webm|mp3|ico)$/i.test(req.path) &&
        !req.path.startsWith('/api/') &&
        !req.path.startsWith('/src/') &&
        !req.path.startsWith('/node_modules/')
      ) {
        fastPublicMediaStatic(req, res, next);
        return;
      }
      next();
    });
  }

  // Always serve /audio and /memes with full HTTP 206 Range support (required by Safari/iOS <audio>)
  const publicAudioDir = path.resolve(PROJECT_ROOT, 'public/audio');
  if (fs.existsSync(publicAudioDir)) {
    app.use('/audio', express.static(publicAudioDir, { acceptRanges: true, maxAge: '7d' }));
  }
  const publicMemesDir = path.resolve(PROJECT_ROOT, 'public/memes');
  if (fs.existsSync(publicMemesDir)) {
    app.use('/memes', express.static(publicMemesDir, { maxAge: '7d' }));
  }

  // Proxy Firebase Auth & Hosting helpers in BOTH dev & production so Google sign-in works everywhere
  app.use(['/__/auth', '/__/firebase'], async (req, res) => {
    try {
      const targetUrl = `${FIREBASE_AUTH_TARGET}${req.originalUrl}`;
      const headers: Record<string, string> = {};
      if (req.headers['content-type']) headers['content-type'] = String(req.headers['content-type']);
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      let requestBody: string | undefined;
      if (hasBody && req.body !== undefined && req.body !== null) {
        if (typeof req.body === 'string') {
          requestBody = req.body;
        } else if (Buffer.isBuffer(req.body)) {
          requestBody = req.body.toString('utf8');
        } else if (Object.keys(req.body).length > 0) {
          requestBody = JSON.stringify(req.body);
        }
      }
      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers,
        body: requestBody
      });
      res.status(upstream.status);
      upstream.headers.forEach((value, key) => {
        const low = key.toLowerCase();
        if (low !== 'content-encoding' && low !== 'transfer-encoding' && low !== 'content-length') {
          res.setHeader(key, value);
        }
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch {
      res.status(502).send('Bad Gateway');
    }
  });

  let serveBuiltDist = isProd;
  if (!serveBuiltDist) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa'
      });
      app.use(vite.middlewares);
    } catch {
      serveBuiltDist = true;
    }
  }

  if (serveBuiltDist) {

    // Never expose the compiled server bundle via static file serving
    app.use((req, res, next) => {
      if (/^\/server\.m?js(?:\.map)?$/i.test(req.path)) {
        res.status(404).end();
        return;
      }
      next();
    });

    const distPath = path.resolve(PROJECT_ROOT, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '30d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.mjs')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
          } else if (/\.(avif|webp|png|jpe?g|svg|woff2|js|css)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );

    app.all('/api/{*splat}', (req, res) => {
      res.status(404).json({
        ok: false,
        error: 'API_ROUTE_NOT_FOUND',
        message: `API endpoint ${req.method} ${req.path} was not found.`
      });
    });

    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.use('/api', (err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413)) {
      res.status(413).json({
        ok: false,
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeded the allowed size limit.'
      });
      return;
    }
    next(err);
  });

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Alpha pro server listening on http://0.0.0.0:${PORT}`);
  });
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 0;
  attachLiveVoiceWebSocketServer(httpServer);
}

startServer().catch((err) => {
  console.error('Server startup failure:', err);
  process.exit(1);
});
