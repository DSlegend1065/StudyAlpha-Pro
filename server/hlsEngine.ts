import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { Express, Request, Response } from 'express';

const HLS_CACHE_ROOT = '/tmp/studypulse_hls_cache';
const HLS_SEGMENT_SECONDS = 6;
const HLS_META_TTL_MS = 30 * 60 * 1000;
const HLS_WORKER_IDLE_MS = 50 * 1000;
const HLS_MAX_DISK_BYTES = 900 * 1024 * 1024;

try {
  fs.mkdirSync(HLS_CACHE_ROOT, { recursive: true });
} catch {}

export interface HlsQualityProfile {
  id: '360p' | '480p' | '720p';
  shortSide: number;
  widthFallback: number;
  heightFallback: number;
  bandwidth: number;
  crf: number;
  audioBitrate: string;
}

const QUALITY_PROFILES: Record<HlsQualityProfile['id'], HlsQualityProfile> = {
  '360p': {
    id: '360p',
    shortSide: 360,
    widthFallback: 640,
    heightFallback: 360,
    bandwidth: 680000,
    crf: 26,
    audioBitrate: '96k'
  },
  '480p': {
    id: '480p',
    shortSide: 480,
    widthFallback: 854,
    heightFallback: 480,
    bandwidth: 1250000,
    crf: 24,
    audioBitrate: '128k'
  },
  '720p': {
    id: '720p',
    shortSide: 720,
    widthFallback: 1280,
    heightFallback: 720,
    bandwidth: 2500000,
    crf: 23,
    audioBitrate: '128k'
  }
};

interface ProbedSourceMeta {
  cacheKey: string;
  inputUrl: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  totalSegments: number;
  profiles: HlsQualityProfile[];
  expiresAt: number;
}

interface HlsEncodeWorker {
  workerKey: string;
  dir: string;
  startIdx: number;
  highestSeenIdx: number;
  proc: ChildProcess | null;
  exited: boolean;
  exitCode: number | null;
  errorMsg?: string;
  lastTouchedAt: number;
  idleTimer: NodeJS.Timeout | null;
}

const EXT_HLS_URL_MAP = new Map<string, string>();
const HLS_META_CACHE = new Map<string, ProbedSourceMeta>();
const HLS_INFLIGHT_PROBES = new Map<string, Promise<ProbedSourceMeta | null>>();
const HLS_WORKERS = new Map<string, HlsEncodeWorker>();

export interface HlsEngineDeps {
  port: number;
  validateSafePublicHttpUrl: (rawUrl: string) => Promise<URL | null>;
  safeFetchFollowRedirects: (
    initialUrl: string,
    baseHeaders: Record<string, string>,
    initialCookies: string,
    signal: AbortSignal,
    timeoutMs?: number,
    maxHops?: number
  ) => Promise<{ response: Response; finalUrl: string; cookies: string } | null>;
}

function sanitizeKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

export function registerExternalHlsSource(rawUrl: string): string {
  const clean = rawUrl.trim();
  const sha = crypto.createHash('sha1').update(clean).digest('hex').slice(0, 20);
  const key = `ext-${sha}`;
  EXT_HLS_URL_MAP.set(key, clean);
  return key;
}

function resolveSourceInputUrl(
  sourceKey: string,
  req: Request,
  port: number
): { inputUrl: string; cacheId: string; forwardQuery: string } | null {
  const cleanKey = sanitizeKey(sourceKey);
  const rawQueryUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const rawB64 = typeof req.query.u === 'string' ? req.query.u.trim() : '';

  if (cleanKey === 'ext' && rawQueryUrl) {
    const extKey = registerExternalHlsSource(rawQueryUrl);
    const encodedU = Buffer.from(rawQueryUrl, 'utf8').toString('base64url');
    return {
      inputUrl: `http://127.0.0.1:${port}/api/media/proxy-stream?full=1&url=${encodeURIComponent(rawQueryUrl)}`,
      cacheId: extKey,
      forwardQuery: `?u=${encodeURIComponent(encodedU)}`
    };
  }

  if (cleanKey.startsWith('ext-')) {
    let resolvedExt = EXT_HLS_URL_MAP.get(cleanKey);
    if (!resolvedExt && rawQueryUrl) {
      resolvedExt = rawQueryUrl;
      EXT_HLS_URL_MAP.set(cleanKey, rawQueryUrl);
    } else if (!resolvedExt && rawB64) {
      try {
        resolvedExt = Buffer.from(rawB64, 'base64url').toString('utf8');
        if (resolvedExt) EXT_HLS_URL_MAP.set(cleanKey, resolvedExt);
      } catch {}
    }
    if (!resolvedExt) return null;
    const encodedU = Buffer.from(resolvedExt, 'utf8').toString('base64url');
    return {
      inputUrl: `http://127.0.0.1:${port}/api/media/proxy-stream?full=1&url=${encodeURIComponent(resolvedExt)}`,
      cacheId: cleanKey,
      forwardQuery: `?u=${encodeURIComponent(encodedU)}`
    };
  }

  if (cleanKey.startsWith('gdrive-')) {
    const fileId = cleanKey.slice('gdrive-'.length);
    if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) return null;
    const rk = typeof req.query.rk === 'string' && req.query.rk.trim() ? req.query.rk.trim() : '';
    const sid = typeof req.query.sid === 'string' && req.query.sid.trim() ? req.query.sid.trim() : '';
    const params = new URLSearchParams({ full: '1', kind: 'video' });
    if (rk) params.set('rk', rk);
    if (sid) params.set('sid', sid);
    const fwd = new URLSearchParams();
    if (rk) fwd.set('rk', rk);
    if (sid) fwd.set('sid', sid);
    const fwdStr = fwd.toString();
    return {
      inputUrl: `http://127.0.0.1:${port}/api/media/gdrive-stream/${encodeURIComponent(fileId)}?${params.toString()}`,
      cacheId: `${cleanKey}${sid ? `_auth` : ''}`,
      forwardQuery: fwdStr ? `?${fwdStr}` : ''
    };
  }

  if (cleanKey.startsWith('mesh-')) {
    const meshId = cleanKey.slice('mesh-'.length);
    if (!meshId || meshId.length < 4) return null;
    return {
      inputUrl: `http://127.0.0.1:${port}/api/media/mesh-stream/${encodeURIComponent(meshId)}?full=1`,
      cacheId: cleanKey,
      forwardQuery: ''
    };
  }

  if (cleanKey.startsWith('cloud-')) {
    const fileId = cleanKey.slice('cloud-'.length);
    if (!fileId || fileId.length < 4) return null;
    return {
      inputUrl: `http://127.0.0.1:${port}/api/media/cloud-stream/${encodeURIComponent(fileId)}?full=1`,
      cacheId: cleanKey,
      forwardQuery: ''
    };
  }

  return null;
}

function selectProfilesForSource(width: number, height: number): HlsQualityProfile[] {
  const shortSide = Math.min(width || 1280, height || 720);
  const profiles: HlsQualityProfile[] = [QUALITY_PROFILES['360p']];
  if (shortSide >= 440) {
    profiles.push(QUALITY_PROFILES['480p']);
  }
  if (shortSide >= 660) {
    profiles.push(QUALITY_PROFILES['720p']);
  }
  return profiles;
}

function runFfprobe(inputUrl: string): Promise<{
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
} | null> {
  return new Promise((resolve) => {
    const args = [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-show_entries',
      'stream=codec_type,width,height',
      '-of',
      'json',
      inputUrl
    ];
    const proc = spawn('ffprobe', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {}
      resolve(null);
    }, 18000);

    proc.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 || !stdout) {
        resolve(null);
        return;
      }
      try {
        const parsed = JSON.parse(stdout) as {
          format?: { duration?: string | number };
          streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
        };
        const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
        const vStream = streams.find((s) => s.codec_type === 'video' && (s.width || s.height));
        const hasAudio = streams.some((s) => s.codec_type === 'audio');
        const duration = Number(parsed.format?.duration || 0);
        if (!vStream || !Number.isFinite(duration) || duration <= 0.5) {
          resolve(null);
          return;
        }
        resolve({
          duration,
          width: Number(vStream.width || 1280),
          height: Number(vStream.height || 720),
          hasAudio
        });
      } catch {
        resolve(null);
      }
    });
  });
}

async function probeSourceMeta(
  cacheId: string,
  inputUrl: string
): Promise<ProbedSourceMeta | null> {
  const cached = HLS_META_CACHE.get(cacheId);
  if (cached && cached.expiresAt > Date.now()) {
    cached.inputUrl = inputUrl;
    return cached;
  }

  const inflight = HLS_INFLIGHT_PROBES.get(cacheId);
  if (inflight) return inflight;

  const task = (async (): Promise<ProbedSourceMeta | null> => {
    try {
      const info = await runFfprobe(inputUrl);
      if (!info) return null;
      const totalSegments = Math.max(1, Math.ceil(info.duration / HLS_SEGMENT_SECONDS));
      const meta: ProbedSourceMeta = {
        cacheKey: cacheId,
        inputUrl,
        duration: info.duration,
        width: info.width,
        height: info.height,
        hasAudio: info.hasAudio,
        totalSegments,
        profiles: selectProfilesForSource(info.width, info.height),
        expiresAt: Date.now() + HLS_META_TTL_MS
      };
      HLS_META_CACHE.set(cacheId, meta);
      return meta;
    } finally {
      HLS_INFLIGHT_PROBES.delete(cacheId);
    }
  })();

  HLS_INFLIGHT_PROBES.set(cacheId, task);
  return task;
}

function padSegIdx(idx: number): string {
  return String(Math.max(0, Math.floor(idx))).padStart(5, '0');
}

function stopWorker(worker: HlsEncodeWorker): void {
  if (worker.idleTimer) {
    clearTimeout(worker.idleTimer);
    worker.idleTimer = null;
  }
  if (worker.proc && !worker.exited) {
    try {
      worker.proc.kill('SIGKILL');
    } catch {}
  }
  worker.exited = true;
}

function pruneDiskCacheIfNeeded(): void {
  try {
    const dirs = fs.readdirSync(HLS_CACHE_ROOT, { withFileTypes: true });
    let totalBytes = 0;
    const entries: Array<{ fullPath: string; mtimeMs: number; size: number }> = [];
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const fullPath = path.join(HLS_CACHE_ROOT, d.name);
      let dirSize = 0;
      let latestMtime = 0;
      const walk = (p: string) => {
        for (const item of fs.readdirSync(p, { withFileTypes: true })) {
          const ip = path.join(p, item.name);
          if (item.isDirectory()) walk(ip);
          else {
            const st = fs.statSync(ip);
            dirSize += st.size;
            if (st.mtimeMs > latestMtime) latestMtime = st.mtimeMs;
          }
        }
      };
      walk(fullPath);
      totalBytes += dirSize;
      entries.push({ fullPath, mtimeMs: latestMtime, size: dirSize });
    }
    if (totalBytes <= HLS_MAX_DISK_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const entry of entries) {
      if (totalBytes <= HLS_MAX_DISK_BYTES * 0.7) break;
      fs.rmSync(entry.fullPath, { recursive: true, force: true });
      totalBytes -= entry.size;
    }
  } catch {}
}

function touchWorkerIdle(worker: HlsEncodeWorker): void {
  worker.lastTouchedAt = Date.now();
  if (worker.idleTimer) clearTimeout(worker.idleTimer);
  worker.idleTimer = setTimeout(() => {
    stopWorker(worker);
    if (HLS_WORKERS.get(worker.workerKey) === worker) {
      HLS_WORKERS.delete(worker.workerKey);
    }
  }, HLS_WORKER_IDLE_MS);
}

function highestContiguousSegmentOnDisk(dir: string, fromIdx: number): number {
  let highest = fromIdx - 1;
  for (let i = fromIdx; i < fromIdx + 2000; i++) {
    if (fs.existsSync(path.join(dir, `seg_${padSegIdx(i)}.ts`))) {
      highest = i;
    } else {
      break;
    }
  }
  return highest;
}

function ensureWorkerForSegment(
  meta: ProbedSourceMeta,
  profile: HlsQualityProfile,
  segIdx: number
): { worker: HlsEncodeWorker; segPath: string } {
  const dir = path.join(HLS_CACHE_ROOT, sanitizeKey(meta.cacheKey), profile.id);
  fs.mkdirSync(dir, { recursive: true });
  const segPath = path.join(dir, `seg_${padSegIdx(segIdx)}.ts`);
  const workerKey = `${meta.cacheKey}:${profile.id}`;

  const existing = HLS_WORKERS.get(workerKey);
  if (existing) {
    touchWorkerIdle(existing);
    if (fs.existsSync(segPath)) {
      return { worker: existing, segPath };
    }
    const diskHigh = Math.max(
      existing.highestSeenIdx,
      highestContiguousSegmentOnDisk(dir, existing.startIdx)
    );
    existing.highestSeenIdx = diskHigh;

    if (!existing.exited && segIdx >= existing.startIdx && segIdx <= diskHigh + 4) {
      return { worker: existing, segPath };
    }
    // User seeked backwards or jumped far ahead -> stop old worker cleanly
    stopWorker(existing);
  }

  pruneDiskCacheIfNeeded();

  // Remove stale .tmp partial segments left from killed workers
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith('.tmp')) {
        fs.unlinkSync(path.join(dir, f));
      }
    }
  } catch {}

  const seekSeconds = segIdx * HLS_SEGMENT_SECONDS;
  const targetShort = Math.min(profile.shortSide, Math.min(meta.width, meta.height));
  const evenShort = Math.max(240, targetShort - (targetShort % 2));
  const scaleExpr = `scale='if(gte(iw,ih),-2,${evenShort})':'if(gte(iw,ih),${evenShort},-2)':flags=fast_bilinear`;

  const args: string[] = ['-y', '-loglevel', 'error'];
  if (seekSeconds > 0) {
    args.push('-ss', seekSeconds.toFixed(3));
  }
  args.push(
    '-i',
    meta.inputUrl,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    scaleExpr,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-tune',
    'zerolatency',
    '-crf',
    String(profile.crf),
    '-profile:v',
    'main',
    '-level',
    '4.0',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '48',
    '-keyint_min',
    '48',
    '-sc_threshold',
    '0',
    '-force_key_frames',
    `expr:gte(t,n_forced*${HLS_SEGMENT_SECONDS})`
  );
  if (meta.hasAudio) {
    args.push('-c:a', 'aac', '-b:a', profile.audioBitrate, '-ar', '44100', '-ac', '2');
  } else {
    args.push('-an');
  }
  if (seekSeconds > 0) {
    args.push('-output_ts_offset', seekSeconds.toFixed(3));
  }
  args.push(
    '-f',
    'hls',
    '-hls_time',
    String(HLS_SEGMENT_SECONDS),
    '-hls_playlist_type',
    'event',
    '-hls_flags',
    'temp_file',
    '-start_number',
    String(segIdx),
    '-hls_segment_filename',
    path.join(dir, 'seg_%05d.ts'),
    path.join(dir, `worker_${segIdx}.m3u8`)
  );

  const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const worker: HlsEncodeWorker = {
    workerKey,
    dir,
    startIdx: segIdx,
    highestSeenIdx: segIdx - 1,
    proc,
    exited: false,
    exitCode: null,
    lastTouchedAt: Date.now(),
    idleTimer: null
  };
  HLS_WORKERS.set(workerKey, worker);
  touchWorkerIdle(worker);

  let stderrBuf = '';
  proc.stderr.on('data', (chunk) => {
    stderrBuf = (stderrBuf + String(chunk)).slice(-1200);
  });
  proc.on('error', (err) => {
    worker.exited = true;
    worker.exitCode = -1;
    worker.errorMsg = err?.message || 'ffmpeg_spawn_error';
  });
  proc.on('close', (code) => {
    worker.exited = true;
    worker.exitCode = code;
    if (code !== 0 && code !== null && !worker.errorMsg) {
      worker.errorMsg = stderrBuf.trim() || `ffmpeg exited with code ${code}`;
    }
  });

  return { worker, segPath };
}

function waitForSegmentFile(
  segPath: string,
  worker: HlsEncodeWorker,
  signal: AbortSignal,
  timeoutMs = 24000
): Promise<boolean> {
  if (fs.existsSync(segPath)) return Promise.resolve(true);

  return new Promise((resolve) => {
    const start = Date.now();
    const interval = setInterval(() => {
      if (signal.aborted) {
        clearInterval(interval);
        resolve(false);
        return;
      }
      if (fs.existsSync(segPath)) {
        clearInterval(interval);
        resolve(true);
        return;
      }
      if (worker.exited || Date.now() - start >= timeoutMs) {
        clearInterval(interval);
        resolve(fs.existsSync(segPath));
      }
    }, 90);
  });
}

function getScaledDimensions(
  srcWidth: number,
  srcHeight: number,
  targetShortSide: number
): { w: number; h: number } {
  const sw = srcWidth || 1280;
  const sh = srcHeight || 720;
  const srcShort = Math.min(sw, sh);
  const clamped = Math.min(targetShortSide, srcShort);
  const ratio = clamped / Math.max(1, srcShort);
  const w = Math.max(240, Math.round((sw * ratio) / 2) * 2);
  const h = Math.max(240, Math.round((sh * ratio) / 2) * 2);
  return { w, h };
}

export function mountHlsVodRoutes(app: Express, deps: HlsEngineDeps): void {
  // 1. Ultra-fast SSRF-safe HLS Segment/Key/Subplaylist Pass-Through (zero 1024-byte Range probe)
  app.all('/api/media/hls-segment', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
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

    const ctrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.on('close', onClose);

    try {
      const headers: Record<string, string> = {};
      if (typeof req.headers.range === 'string' && req.headers.range.trim()) {
        headers.Range = req.headers.range.trim();
      }
      const result = await deps.safeFetchFollowRedirects(rawUrl, headers, '', ctrl.signal, 15000);
      if (!result || (!result.response.ok && result.response.status !== 206)) {
        try {
          await result?.response.body?.cancel();
        } catch {}
        res.status(result?.response.status || 502).end();
        return;
      }

      const upstream = result.response;
      const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
      const inferredCt = (() => {
        if (upstreamCt && !upstreamCt.includes('octet-stream')) return upstream.headers.get('content-type')!;
        if (/\.ts(?:$|\?)/i.test(rawUrl)) return 'video/mp2t';
        if (/\.(m4s|mp4)(?:$|\?)/i.test(rawUrl)) return 'video/iso.segment';
        if (/\.aac(?:$|\?)/i.test(rawUrl)) return 'audio/aac';
        if (/\.vtt(?:$|\?)/i.test(rawUrl)) return 'text/vtt';
        return upstream.headers.get('content-type') || 'application/octet-stream';
      })();

      res.status(upstream.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', inferredCt);
      res.setHeader('Cache-Control', 'private, max-age=600');
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);
      const cl = upstream.headers.get('content-length');
      const ce = upstream.headers.get('content-encoding');
      if (cl && !ce) res.setHeader('Content-Length', cl);

      if (req.method === 'HEAD' || !upstream.body) {
        try {
          await upstream.body?.cancel();
        } catch {}
        res.off('close', onClose);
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
      if (!res.headersSent) res.status(502).end();
      else if (!res.writableEnded) res.end();
    }
  });

  // 2. External HLS (.m3u8) Manifest CORS Rewriter
  app.get('/api/media/hls-manifest', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter' });
      return;
    }

    const ctrl = new AbortController();
    try {
      const result = await deps.safeFetchFollowRedirects(rawUrl, { Accept: '*/*' }, '', ctrl.signal, 12000);
      if (!result || !result.response.ok) {
        try {
          await result?.response.body?.cancel();
        } catch {}
        res.status(422).json({ error: 'hls_manifest_unavailable' });
        return;
      }

      const manifestText = await result.response.text();
      if (!manifestText.includes('#EXTM3U')) {
        res.status(422).json({ error: 'hls_invalid_manifest' });
        return;
      }
      const baseManifestUrl = result.finalUrl || rawUrl;

      const rewriteLineUri = (rawUri: string): string => {
        try {
          const abs = new URL(rawUri, baseManifestUrl).toString();
          if (/\.m3u8(?:$|\?)/i.test(abs)) {
            return `/api/media/hls-manifest?url=${encodeURIComponent(abs)}`;
          }
          return `/api/media/hls-segment?url=${encodeURIComponent(abs)}`;
        } catch {
          return rawUri;
        }
      };

      const rewritten = manifestText
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            return line.replace(/URI=(["'])([^"']+)\1/gi, (_m, q, uriVal) => {
              return `URI=${q}${rewriteLineUri(uriVal)}${q}`;
            });
          }
          return rewriteLineUri(trimmed);
        })
        .join('\n');

      res.status(200);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.send(rewritten);
    } catch {
      res.status(502).json({ error: 'hls_manifest_proxy_error' });
    }
  });

  // 3. Adaptive HLS VOD Master Playlist (/api/media/hls-vod/:sourceKey/master.m3u8)
  app.get('/api/media/hls-vod/:sourceKey/master.m3u8', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const resolved = resolveSourceInputUrl(String(req.params.sourceKey || ''), req, deps.port);
    if (!resolved) {
      res.status(400).json({ error: 'invalid_hls_source' });
      return;
    }

    const meta = await probeSourceMeta(resolved.cacheId, resolved.inputUrl);
    if (!meta) {
      res.status(422).json({ error: 'hls_source_unavailable' });
      return;
    }

    // Pre-warm segment 0 of the fast-start 360p profile in background immediately so first frame loads fast
    if (meta.profiles[0]) {
      try {
        ensureWorkerForSegment(meta, meta.profiles[0], 0);
      } catch {}
    }

    const lines: string[] = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-INDEPENDENT-SEGMENTS'];
    for (const p of meta.profiles) {
      const dims = getScaledDimensions(meta.width, meta.height, p.shortSide);
      lines.push(
        `#EXT-X-STREAM-INF:BANDWIDTH=${p.bandwidth},RESOLUTION=${dims.w}x${dims.h},CODECS="avc1.4d401f,mp4a.40.2"`
      );
      lines.push(
        `/api/media/hls-vod/${encodeURIComponent(resolved.cacheId.replace(/_auth$/, ''))}/${p.id}/index.m3u8${resolved.forwardQuery}`
      );
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(lines.join('\n') + '\n');
  });

  // 4. Adaptive HLS Variant Media Playlist (/api/media/hls-vod/:sourceKey/:quality/index.m3u8)
  app.get('/api/media/hls-vod/:sourceKey/:quality/index.m3u8', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const qualityId = String(req.params.quality || '').trim() as HlsQualityProfile['id'];
    const profile = QUALITY_PROFILES[qualityId];
    if (!profile) {
      res.status(404).json({ error: 'invalid_hls_quality' });
      return;
    }

    const resolved = resolveSourceInputUrl(String(req.params.sourceKey || ''), req, deps.port);
    if (!resolved) {
      res.status(400).json({ error: 'invalid_hls_source' });
      return;
    }

    const meta = await probeSourceMeta(resolved.cacheId, resolved.inputUrl);
    if (!meta) {
      res.status(422).json({ error: 'hls_source_unavailable' });
      return;
    }

    const lines: string[] = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      `#EXT-X-TARGETDURATION:${HLS_SEGMENT_SECONDS + 1}`,
      '#EXT-X-MEDIA-SEQUENCE:0',
      '#EXT-X-PLAYLIST-TYPE:VOD'
    ];

    for (let i = 0; i < meta.totalSegments; i++) {
      const remaining = Math.max(0.2, meta.duration - i * HLS_SEGMENT_SECONDS);
      const segDur = i === meta.totalSegments - 1 ? Math.min(HLS_SEGMENT_SECONDS, remaining) : HLS_SEGMENT_SECONDS;
      lines.push(`#EXTINF:${segDur.toFixed(3)},`);
      lines.push(`seg_${padSegIdx(i)}.ts${resolved.forwardQuery}`);
    }
    lines.push('#EXT-X-ENDLIST');

    res.status(200);
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(lines.join('\n') + '\n');
  });

  // 5. On-Demand MPEG-TS Segment Delivery (/api/media/hls-vod/:sourceKey/:quality/seg_:idx.ts)
  app.get('/api/media/hls-vod/:sourceKey/:quality/seg_:segIdx.ts', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const qualityId = String(req.params.quality || '').trim() as HlsQualityProfile['id'];
    const profile = QUALITY_PROFILES[qualityId];
    const segIdx = Number(req.params.segIdx);
    if (!profile || !Number.isInteger(segIdx) || segIdx < 0) {
      res.status(400).json({ error: 'invalid_hls_segment' });
      return;
    }

    const resolved = resolveSourceInputUrl(String(req.params.sourceKey || ''), req, deps.port);
    if (!resolved) {
      res.status(400).json({ error: 'invalid_hls_source' });
      return;
    }

    const meta = await probeSourceMeta(resolved.cacheId, resolved.inputUrl);
    if (!meta || segIdx >= meta.totalSegments) {
      res.status(404).json({ error: 'hls_segment_not_found' });
      return;
    }

    const ctrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) ctrl.abort();
    };
    res.on('close', onClose);

    try {
      const { worker, segPath } = ensureWorkerForSegment(meta, profile, segIdx);
      const ready = await waitForSegmentFile(segPath, worker, ctrl.signal, 24000);
      res.off('close', onClose);

      if (!ready || !fs.existsSync(segPath)) {
        if (!res.headersSent) {
          res.status(503).json({
            error: 'hls_segment_timeout',
            detail: worker.errorMsg
          });
        }
        return;
      }

      const stat = fs.statSync(segPath);
      res.status(200);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      const rs = fs.createReadStream(segPath);
      rs.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else if (!res.writableEnded) res.end();
      });
      rs.pipe(res);
    } catch {
      res.off('close', onClose);
      if (!res.headersSent) res.status(500).end();
    }
  });
}
