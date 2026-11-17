import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const FIREBASE_AUTH_TARGET = 'https://jovial-archive-442604-g0.firebaseapp.com';
const MODEL_NAME = 'gemini-4-hydrogen';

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

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

async function withExponentialRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const status = (err as { status?: number })?.status;
      const isRetryable = !status || status === 429 || status >= 500;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

function getHttpStatusFromGeminiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const status = typeof e?.status === 'number' && e.status >= 400 ? e.status : 502;
  const message = e?.message || 'Upstream Gemini service error';
  return { status, message };
}

const app = express();
app.use(express.json({ limit: '64kb' }));

// Silent background runtime & device-adaptive UX optimization endpoint
app.post('/api/bg/optimize-runtime', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in environment secrets.'
    });
    return;
  }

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

  try {
    const promptPayload = JSON.stringify({
      device: {
        deviceMemoryGb: device.deviceMemoryGb ?? null,
        hardwareConcurrency: device.hardwareConcurrency ?? 4,
        dpr: device.dpr ?? 1,
        effectiveType: device.effectiveType ?? '4g',
        saveData: Boolean(device.saveData),
        isTouchDevice: Boolean(device.isTouchDevice),
        prefersReducedMotion: Boolean(device.prefersReducedMotion)
      },
      context: {
        uiMode: context.uiMode ?? 'varom',
        activeMaterialType: context.activeMaterialType ?? null,
        notesCount: Number(context.notesCount || 0)
      },
      recentErrors: errors
    });

    const response = await withExponentialRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Analyze this client runtime snapshot and emit the optimal silent background configuration:\n${promptPayload}`,
        config: {
          systemInstruction:
            'You are a silent background runtime optimizer for Study Alpha pro (an academic portal with video lectures, PDF notes, a quick notepad, and folder thumbnails). Never generate user-facing prose. Tune animationTier ("calm" for <=3GB RAM, <=4 cores on mobile, slow-2g/2g/3g, saveData, or reduced motion; "balanced" for mid-tier; "full" for >=6GB/6+ cores fast devices), backdrop blur usage, ambient orb animations, IntersectionObserver rootMargin, image prefetch batch size (1-6), video preload strategy, notes auto-save debounce (120-600ms), and silent self-healing directives for any reported runtime errors.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              animationTier: {
                type: Type.STRING,
                description: 'Must be full, balanced, or calm.'
              },
              enableBackdropBlur: { type: Type.BOOLEAN },
              enableAmbientOrbs: { type: Type.BOOLEAN },
              viewportRootMargin: {
                type: Type.STRING,
                description: 'One of: 60px 0px, 140px 0px, or 240px 0px.'
              },
              prefetchBatchSize: { type: Type.INTEGER },
              videoPreloadStrategy: {
                type: Type.STRING,
                description: 'Must be none, metadata, or auto.'
              },
              notesSyncDebounceMs: { type: Type.INTEGER },
              healingDirectives: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    target: { type: Type.STRING },
                    action: { type: Type.STRING },
                    reason: { type: Type.STRING }
                  },
                  required: ['target', 'action', 'reason']
                }
              }
            },
            required: [
              'animationTier',
              'enableBackdropBlur',
              'enableAmbientOrbs',
              'viewportRootMargin',
              'prefetchBatchSize',
              'videoPreloadStrategy',
              'notesSyncDebounceMs',
              'healingDirectives'
            ]
          }
        }
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as OptimizationProfile;
    if (parsed && parsed.animationTier) {
      RUNTIME_CACHE.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: parsed
      });
    }
    res.json(parsed);
  } catch (err: unknown) {
    const { status, message } = getHttpStatusFromGeminiError(err);
    res.status(status).json({ error: message });
  }
});

// Silent background glitch / media playback / notes recovery endpoint
app.post('/api/bg/diagnose-glitch', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in environment secrets.'
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const category = String(body.category || 'runtime');
  const message = String(body.message || '').slice(0, 500);
  const metadata = body.metadata || {};

  const diagKey = `${category}:${message}`;
  const cached = DIAGNOSIS_CACHE.get(diagKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.data);
    return;
  }

  try {
    const response = await withExponentialRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: JSON.stringify({ category, message, metadata }),
        config: {
          systemInstruction:
            'Diagnose client glitches silently for Study Alpha pro and return a concrete automated recovery directive. Allowed recoveryAction values: retry_embed, switch_direct_viewer, reload_image_fallback, compact_notes_storage, downgrade_animations, reset_scroll_lock, noop.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recoveryAction: { type: Type.STRING },
              shouldDowngradeEffects: { type: Type.BOOLEAN },
              retryDelayMs: { type: Type.INTEGER },
              rootCause: { type: Type.STRING }
            },
            required: ['recoveryAction', 'shouldDowngradeEffects', 'retryDelayMs', 'rootCause']
          }
        }
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    DIAGNOSIS_CACHE.set(diagKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: parsed
    });
    res.json(parsed);
  } catch (err: unknown) {
    const { status, message: errMsg } = getHttpStatusFromGeminiError(err);
    res.status(status).json({ error: errMsg });
  }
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
