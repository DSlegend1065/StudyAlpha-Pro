import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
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
const STREAM_TICKET_TTL_MS = 30 * 60 * 1000;
const MAX_STREAM_TICKETS = 200;

interface DriveStreamTicketEntry {
  accessToken: string;
  email: string;
  expiresAt: number;
}

const DRIVE_STREAM_TICKETS = new Map<string, DriveStreamTicketEntry>();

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

  const rkMatch = cleaned.match(/[?&](?:resourcekey|rk)=([a-zA-Z0-9_-]{1,80})/i);
  const resourceKey = rkMatch?.[1] && DRIVE_RK_REGEX.test(rkMatch[1]) ? rkMatch[1] : '';

  const patterns = [
    /googleapis\.com\/drive\/v3\/files\/([a-zA-Z0-9_-]{10,80})/i,
    /\/(?:file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,80})/i,
    /\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]{10,80})/i,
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

function setStreamCorsHeaders(res: express.Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Length, Content-Range, Accept-Ranges, Content-Type'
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
  signal: AbortSignal
): Promise<Response> {
  const baseHeaders: Record<string, string> = {
    'User-Agent': DRIVE_USER_AGENT,
    Accept: '*/*',
    Range: rangeHeader
  };

  const firstResp = await fetch(
    buildPublicDriveDownloadUrl('usercontent', {
      id: fileId,
      export: 'download',
      confirm: 't',
      resourcekey: resourceKey
    }),
    { method, redirect: 'follow', headers: baseHeaders, signal }
  );

  if (isBinaryMediaUpstream(firstResp)) return firstResp;

  let confirm = 't';
  let uuid = '';
  let at = '';
  const cookies = extractSetCookieHeader(firstResp.headers);
  const ct = (firstResp.headers.get('content-type') || '').toLowerCase();

  if (ct.includes('text/html') && method === 'GET') {
    const html = await readBoundedConfirmHtml(firstResp, MAX_CONFIRM_HTML_BYTES);
    confirm = extractConfirmHtmlToken(html, 'confirm') || 't';
    uuid = extractConfirmHtmlToken(html, 'uuid');
    at = extractConfirmHtmlToken(html, 'at');
  } else {
    try {
      await firstResp.body?.cancel();
    } catch {}
  }

  if (uuid || at || cookies || confirm !== 't') {
    const retryHeaders = cookies ? { ...baseHeaders, Cookie: cookies } : baseHeaders;
    const confirmedResp = await fetch(
      buildPublicDriveDownloadUrl('usercontent', {
        id: fileId,
        export: 'download',
        confirm,
        uuid,
        at,
        resourcekey: resourceKey
      }),
      { method, redirect: 'follow', headers: retryHeaders, signal }
    );
    if (isBinaryMediaUpstream(confirmedResp)) return confirmedResp;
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
    { method, redirect: 'follow', headers: fbHeaders, signal }
  );
  if (isBinaryMediaUpstream(fbResp)) return fbResp;

  const fbCt = (fbResp.headers.get('content-type') || '').toLowerCase();
  const merged = [cookies, extractSetCookieHeader(fbResp.headers)].filter(Boolean).join('; ');
  if (fbCt.includes('text/html') && method === 'GET') {
    const html = await readBoundedConfirmHtml(fbResp, MAX_CONFIRM_HTML_BYTES);
    const nextConfirm = extractConfirmHtmlToken(html, 'confirm') || 't';
    const nextUuid = extractConfirmHtmlToken(html, 'uuid');
    const nextAt = extractConfirmHtmlToken(html, 'at');
    const finalHeaders = merged ? { ...baseHeaders, Cookie: merged } : baseHeaders;
    return fetch(
      buildPublicDriveDownloadUrl(nextUuid ? 'usercontent' : 'docs', {
        id: fileId,
        export: 'download',
        confirm: nextConfirm,
        uuid: nextUuid,
        at: nextAt,
        resourcekey: resourceKey
      }),
      { method, redirect: 'follow', headers: finalHeaders, signal }
    );
  }

  return fbResp;
}

function getRequestPublicOrigin(req: express.Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]?.trim();
  return host ? `${proto}://${host}` : '';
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

  const streamParams = new URLSearchParams({ id: fileId });
  if (resourceKey) streamParams.set('rk', resourceKey);
  if (activeTicket && authenticated) streamParams.set('ticket', activeTicket);

  const relativeStreamUrl = `/api/drive/stream?${streamParams.toString()}`;
  const origin = getRequestPublicOrigin(req);
  const absoluteStreamUrl = origin ? `${origin}${relativeStreamUrl}` : relativeStreamUrl;

  res.status(200).json({
    ok: true,
    fileId,
    resourceKey: resourceKey || undefined,
    authenticated,
    accountEmail: accountEmail || undefined,
    ticket: authenticated ? activeTicket : undefined,
    file: fileMeta,
    warning: metaWarning || undefined,
    streamUrl: relativeStreamUrl,
    absoluteStreamUrl,
    onlinePlayerCloudUrl: 'https://onlineplayer.app/en/cloud-player',
    onlinePlayerAutoloadUrl: origin
      ? `https://onlineplayer.app/en/player?autoload=${encodeURIComponent(absoluteStreamUrl)}&theme=dark`
      : 'https://onlineplayer.app/en/cloud-player'
  });
});

// Step 3: Zero-RAM HTTP 206 Partial Content Byte-Range Video Streamer (Authenticated Drive API OR Public Drive)
app.options('/api/drive/stream', (_req, res) => {
  setStreamCorsHeaders(res);
  res.setHeader('Access-Control-Max-Age', '86400');
  res.status(204).end();
});

const handleDriveStreamRequest = async (req: express.Request, res: express.Response) => {
  setStreamCorsHeaders(res);
  const fileId = String(req.query.id || '').trim();
  const resourceKey = String(req.query.rk || '').trim();
  const ticket = String(req.query.ticket || '').trim();

  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    res.status(400).json({ ok: false, error: 'INVALID_FILE_ID' });
    return;
  }
  if (resourceKey && !DRIVE_RK_REGEX.test(resourceKey)) {
    res.status(400).json({ ok: false, error: 'INVALID_RESOURCE_KEY' });
    return;
  }

  const incomingRange = String(req.headers.range || '').trim();
  const safeRange =
    incomingRange && RANGE_HEADER_REGEX.test(incomingRange) ? incomingRange : 'bytes=0-';
  const method: 'GET' | 'HEAD' = req.method === 'HEAD' ? 'HEAD' : 'GET';

  const abortCtrl = new AbortController();
  req.on('close', () => {
    abortCtrl.abort();
  });

  try {
    pruneExpiredDriveTickets();
    let upstream: Response | null = null;

    // Path A: Authenticated Google Drive API v3 alt=media streaming (supports private Drive videos + 206 Range!)
    const ticketEntry = ticket ? DRIVE_STREAM_TICKETS.get(ticket) : undefined;
    const authToken = ticketEntry?.accessToken || getBearerTokenFromReq(req);

    if (authToken) {
      const authHeaders: Record<string, string> = {
        Authorization: `Bearer ${authToken}`,
        Range: safeRange,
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
          method,
          headers: authHeaders,
          signal: abortCtrl.signal
        }
      );

      if (driveApiResp.ok) {
        upstream = driveApiResp;
      } else {
        try {
          await driveApiResp.body?.cancel();
        } catch {}
      }
    }

    // Path B: Public / Shared Google Drive direct download with automatic large-file confirmation bypass
    if (!upstream) {
      upstream = await fetchPublicDriveStream(
        fileId,
        resourceKey,
        safeRange,
        method,
        abortCtrl.signal
      );
    }

    if (!upstream || !isBinaryMediaUpstream(upstream)) {
      const status = upstream?.status || 422;
      try {
        await upstream?.body?.cancel();
      } catch {}
      res.status(status === 404 ? 404 : 422).json({
        ok: false,
        error: 'DRIVE_STREAM_UNAVAILABLE',
        message:
          'Google Drive did not return a playable video stream. Sign in with your Google Drive account or verify link sharing.'
      });
      return;
    }

    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
    const contentType =
      !upstreamCt || upstreamCt.includes('octet-stream') ? 'video/mp4' : upstreamCt;
    const contentRange = upstream.headers.get('content-range');
    const contentLength = upstream.headers.get('content-length');
    const etag = upstream.headers.get('etag');
    const lastModified = upstream.headers.get('last-modified');

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', ticketEntry ? 'private, max-age=300' : 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (contentRange) res.setHeader('Content-Range', contentRange);
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (etag) res.setHeader('ETag', etag);
    if (lastModified) res.setHeader('Last-Modified', lastModified);

    const status = upstream.status === 206 || Boolean(contentRange) ? 206 : 200;
    res.status(status);

    if (method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    res.on('close', () => {
      nodeStream.destroy();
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
