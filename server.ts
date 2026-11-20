import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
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
// ZERO-COST HTTP RANGE (bytes=0-) CHUNKED GOOGLE DRIVE VIDEO STREAMER
// Streams large 900MB-1GB public Drive MP4/WebM files in instant byte chunks
// without buffering in RAM. Supports ?probe=1 returning HTTP 200 JSON so the
// client checks streamability with ZERO red 4xx/5xx browser console errors.
// ============================================================================
app.get('/api/stream/drive/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  const resourceKey = typeof req.query.rk === 'string' ? req.query.rk.trim() : '';
  const isProbe = req.query.probe === '1' || req.query.probe === 'true';

  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    if (isProbe) {
      res.status(200).json({ streamable: false, fallback: 'embed', reason: 'INVALID_FILE_ID' });
    } else {
      res.status(400).json({ error: 'INVALID_FILE_ID', fallback: 'embed' });
    }
    return;
  }

  const ctrl = new AbortController();
  req.on('close', () => ctrl.abort());

  const rkQuery = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const targetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
    fileId
  )}&export=download&confirm=t${rkQuery}`;

  const rangeHeader = isProbe
    ? 'bytes=0-1'
    : typeof req.headers.range === 'string'
    ? req.headers.range
    : 'bytes=0-';

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        Range: rangeHeader,
        'User-Agent': 'Mozilla/5.0 (compatible; StudyAlphaPro-Stream/2.0)'
      }
    });

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const isBinaryMedia =
      upstream.ok &&
      (contentType.startsWith('video/') ||
        contentType.includes('octet-stream') ||
        contentType.startsWith('audio/'));

    if (isProbe) {
      try {
        await upstream.body?.cancel();
      } catch {}
      res.status(200).setHeader('Cache-Control', 'public, max-age=300').json({
        streamable: Boolean(isBinaryMedia),
        contentType: isBinaryMedia
          ? contentType.includes('octet-stream')
            ? 'video/mp4'
            : contentType
          : undefined,
        fallback: isBinaryMedia ? undefined : 'embed'
      });
      return;
    }

    if (!isBinaryMedia || !upstream.body) {
      try {
        await upstream.body?.cancel();
      } catch {}
      res.status(422).json({
        error: 'DRIVE_NON_MEDIA_RESPONSE',
        fallback: 'embed',
        upstreamStatus: upstream.status,
        contentType
      });
      return;
    }

    const status = upstream.status === 206 ? 206 : 200;
    res.status(status);
    res.setHeader('Content-Type', contentType.includes('octet-stream') ? 'video/mp4' : contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      if (isProbe) {
        res.status(200).json({ streamable: false, fallback: 'embed' });
      } else {
        res.status(422).json({ error: 'STREAM_UNAVAILABLE', fallback: 'embed' });
      }
    }
  }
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
