import crypto from 'node:crypto';
import type express from 'express';
import {
  CryptoApi,
  CryptoProxy,
  MemoryCache,
  NodeType,
  OpenPGPCryptoWithCryptoProxy,
  ProtonDriveClient,
  ProtonDriveError,
  ValidationError,
  computeKeyPassword,
  generateKeySalt,
  getSrp,
  type CachedCryptoMaterial,
  type ProtonDriveAccount,
  type ProtonDriveHTTPClient,
  type ProtonDriveTelemetry
} from './protonSdk.bundle.mjs';

const PROTON_APP_VERSION = 'external-drive-studypulse@1.0.0-stable';
const TICKET_TTL_MS = 10 * 60 * 1000;
const MAX_TICKETS = 250;
const MAX_CONCURRENT_STREAMS = 16;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const PROTON_API_CODE_NOT_FOUND = 2501;

const ALLOWED_PROTON_OUTBOUND_SUFFIXES = [
  'proton.me',
  'protonusercontent.com',
  'protonstorage.com',
  'proton.ch'
];

interface ProtonTicketEntry {
  url: string;
  password?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  isPdf: boolean;
  targetNodeUid?: string;
  createdAt: number;
  expiresAt: number;
}

const ticketStore = new Map<string, ProtonTicketEntry>();
const sessionRateMap = new Map<string, { count: number; resetAt: number }>();
let activeStreamCount = 0;

let cryptoModuleSingleton: any = null;
function getCryptoModule() {
  if (!cryptoModuleSingleton) {
    CryptoApi.init({});
    CryptoProxy.setEndpoint(new CryptoApi(), (endpoint: any) => endpoint.clearKeyStore());
    cryptoModuleSingleton = new OpenPGPCryptoWithCryptoProxy(CryptoProxy);
  }
  return cryptoModuleSingleton;
}

function isAllowedProtonOutboundUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || /^[0-9.]+$/.test(host) || host.includes(':')) {
      return false;
    }
    return ALLOWED_PROTON_OUTBOUND_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

export function validateProtonShareUrl(raw: unknown): { ok: true; url: string; token: string } | { ok: false; error: string } {
  const input = typeof raw === 'string' ? raw.trim() : '';
  if (!input || input.length > 2048) {
    return { ok: false, error: 'Missing or invalid Proton Drive link.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, error: 'Malformed Proton Drive URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTPS Proton Drive links are supported.' };
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { ok: false, error: 'Invalid Proton Drive URL format.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isDriveHost = host === 'drive.proton.me';
  const isMainHost = host === 'proton.me' && parsed.pathname.startsWith('/drive/urls/');
  if (!isDriveHost && !isMainHost) {
    return { ok: false, error: 'Only official drive.proton.me share links are supported.' };
  }
  const match = parsed.pathname.match(/^\/(?:drive\/)?urls\/([A-Za-z0-9_-]{6,64})\/?$/);
  if (!match) {
    return { ok: false, error: 'Link must be a Proton Drive share URL (/urls/...).' };
  }
  const fragment = (parsed.hash || '').replace(/^#/, '').trim();
  if (!fragment || !/^[A-Za-z0-9_-]{4,128}$/.test(fragment)) {
    return {
      ok: false,
      error: 'This Proton Drive link is missing its decryption key fragment (#...).'
    };
  }
  return {
    ok: true,
    url: `https://drive.proton.me/urls/${match[1]}#${fragment}`,
    token: match[1]
  };
}

function sanitizeDownloadFilename(rawName: string | undefined | null, fallback = 'Study-Material', mimeType = ''): string {
  let clean = String(rawName || '')
    .replace(/[\r\n\x00-\x1F\x7F<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!clean) clean = fallback;

  const hasExt = /\.[A-Za-z0-9]{2,5}$/.test(clean);
  if (!hasExt) {
    const mt = (mimeType || '').toLowerCase();
    if (mt.includes('pdf')) clean = `${clean}.pdf`;
    else if (mt.startsWith('video/mp4')) clean = `${clean}.mp4`;
    else if (mt.startsWith('video/webm')) clean = `${clean}.webm`;
    else if (mt.startsWith('video/')) clean = `${clean}.mp4`;
    else if (mt.startsWith('image/png')) clean = `${clean}.png`;
    else if (mt.startsWith('image/webp')) clean = `${clean}.webp`;
    else if (mt.startsWith('image/')) clean = `${clean}.jpg`;
    else if (mt.includes('zip')) clean = `${clean}.zip`;
    else if (mt.includes('wordprocessingml')) clean = `${clean}.docx`;
    else if (mt.includes('presentationml')) clean = `${clean}.pptx`;
    else if (mt.includes('spreadsheetml')) clean = `${clean}.xlsx`;
  }
  return clean;
}

function buildContentDisposition(dispositionType: 'attachment' | 'inline', filename: string): string {
  const safeAscii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${dispositionType}; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

function extractNodeName(node: any): string {
  if (node?.name?.ok && typeof node.name.value === 'string' && node.name.value.trim()) {
    return node.name.value.trim();
  }
  if (node?.name?.error && typeof node.name.error.name === 'string' && node.name.error.name.trim()) {
    return node.name.error.name.trim();
  }
  return 'Study-Material';
}

function checkRateLimit(req: express.Request): boolean {
  const now = Date.now();
  if (sessionRateMap.size > 1000) {
    for (const [key, entry] of sessionRateMap) {
      if (entry.resetAt <= now) sessionRateMap.delete(key);
    }
  }
  const ip =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket.remoteAddress ||
    'unknown';
  const current = sessionRateMap.get(ip);
  if (!current || current.resetAt <= now) {
    sessionRateMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  current.count += 1;
  return true;
}

function pruneExpiredTickets(): void {
  const now = Date.now();
  for (const [key, entry] of ticketStore) {
    if (entry.expiresAt <= now) {
      ticketStore.delete(key);
    }
  }
  while (ticketStore.size >= MAX_TICKETS) {
    const oldestKey = ticketStore.keys().next().value;
    if (!oldestKey) break;
    ticketStore.delete(oldestKey);
  }
}

class ProtonHTTPClient implements ProtonDriveHTTPClient {
  async fetchJson(request: any): Promise<Response> {
    const headers = new Headers(request.headers || {});
    headers.set('x-pm-appversion', PROTON_APP_VERSION);
    let body = request.body;
    if (request.json !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(request.json);
    }
    return this.doFetch(request, headers, body);
  }

  async fetchBlob(request: any): Promise<Response> {
    const headers = new Headers(request.headers || {});
    headers.set('x-pm-appversion', PROTON_APP_VERSION);
    return this.doFetch(request, headers, request.body);
  }

  private async doFetch(request: any, headers: Headers, body?: any): Promise<Response> {
    const targetUrl = String(request.url || '');
    if (!isAllowedProtonOutboundUrl(targetUrl)) {
      throw new Error('Blocked disallowed outbound Proton request host.');
    }
    const timeoutMs = Math.min(Math.max(Number(request.timeoutMs) || 30_000, 5_000), 60_000);
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    return fetch(targetUrl, {
      method: request.method,
      headers,
      body: body as BodyInit | undefined,
      signal,
      redirect: 'error'
    });
  }
}

const noAccount = () => Promise.reject(new Error('Public links are accessed anonymously.'));
const anonymousAccount: ProtonDriveAccount = {
  getOwnPrimaryAddress: noAccount,
  getOwnAddresses: noAccount,
  getOwnAddress: noAccount,
  hasProtonAccount: async () => false,
  getPublicKeys: async () => []
};

const srpModule = {
  getSrp: (version: any, modulus: any, serverEphemeral: any, salt: any, password: any) =>
    getSrp(
      { Version: version, Modulus: modulus, ServerEphemeral: serverEphemeral, Salt: salt },
      { password }
    ),
  getSrpVerifier: () => Promise.reject(new Error('Not supported')),
  computeKeyPassword,
  generateKeySalt
};

const silentTelemetry: ProtonDriveTelemetry = {
  getLogger: () => ({
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  }),
  recordMetric: () => {}
};

function createAnonymousProtonClient() {
  return new ProtonDriveClient({
    httpClient: new ProtonHTTPClient(),
    entitiesCache: new MemoryCache<string>(),
    cryptoCache: new MemoryCache<CachedCryptoMaterial>(),
    account: anonymousAccount,
    openPGPCryptoModule: getCryptoModule(),
    srpModule,
    telemetry: silentTelemetry
  });
}

function getProtonApiCode(error: unknown): number | undefined {
  if (error instanceof ProtonDriveError && typeof (error as any).code === 'number') {
    return (error as any).code;
  }
  return undefined;
}

interface OpenedProtonShare {
  publicClient: any;
  targetNode: any;
  name: string;
  mimeType: string;
  sizeBytes: number;
  isPdf: boolean;
}

async function openProtonShareFile(
  shareUrl: string,
  options: { password?: string; preferredFilename?: string; targetNodeUid?: string } = {}
): Promise<OpenedProtonShare> {
  const drive = createAnonymousProtonClient();
  const info = await drive.experimental.getURLAccessInfo(shareUrl);

  if (info.isLegacy) {
    const err = new Error('Legacy Proton Drive share links are not supported.') as Error & {
      code?: string;
      status?: number;
    };
    err.code = 'LEGACY_LINK';
    err.status = 400;
    throw err;
  }

  if (info.isCustomPasswordProtected && !options.password) {
    const err = new Error('This Proton Drive file requires a password.') as Error & {
      code?: string;
      status?: number;
    };
    err.code = 'PASSWORD_REQUIRED';
    err.status = 401;
    throw err;
  }

  let publicClient: any;
  try {
    publicClient = await (drive.experimental as any).authURLAccess(
      shareUrl,
      info.isCustomPasswordProtected ? options.password : undefined,
      true
    );
  } catch (err: unknown) {
    if (err instanceof ValidationError) {
      const e = new Error(
        info.isCustomPasswordProtected
          ? 'Incorrect password for this Proton Drive link.'
          : 'Proton Drive link is invalid or its key fragment is incorrect.'
      ) as Error & { code?: string; status?: number };
      e.code = info.isCustomPasswordProtected ? 'INVALID_PASSWORD' : 'INVALID_KEY';
      e.status = info.isCustomPasswordProtected ? 401 : 404;
      throw e;
    }
    throw err;
  }

  const root = await publicClient.getRootNode();
  let targetNode = root;

  if (root.type === NodeType.Folder) {
    const files: any[] = [];
    const uids: string[] = [];
    for await (const childUid of publicClient.iterateFolderChildrenNodeUids(root)) {
      uids.push(childUid);
      if (uids.length >= 100) break;
    }
    for await (const node of publicClient.iterateNodes(uids)) {
      if (!node || 'missingUid' in node || node.trashTime) continue;
      if (node.type !== NodeType.Folder) {
        files.push(node);
      }
    }

    if (files.length === 0) {
      const e = new Error('This Proton Drive folder does not contain any downloadable files.') as Error & {
        code?: string;
        status?: number;
      };
      e.code = 'EMPTY_FOLDER';
      e.status = 404;
      throw e;
    }

    if (options.targetNodeUid) {
      targetNode = files.find((f) => f.uid === options.targetNodeUid) || null;
    }
    if (!targetNode || targetNode.type === NodeType.Folder) {
      const prefLower = String(options.preferredFilename || '').toLowerCase();
      targetNode =
        (prefLower &&
          files.find((f) => extractNodeName(f).toLowerCase().includes(prefLower))) ||
        files.find((f) => {
          const mt = String(f.mediaType || '').toLowerCase();
          return mt.includes('pdf') || extractNodeName(f).toLowerCase().endsWith('.pdf');
        }) ||
        files[0];
    }
  }

  const rawName = extractNodeName(targetNode);
  const rawMime = String(targetNode.mediaType || '').trim() || 'application/octet-stream';
  const sizeBytes = Number(targetNode.activeRevision?.claimedSize || 0);
  const isPdf =
    rawMime.toLowerCase().includes('pdf') ||
    rawName.toLowerCase().endsWith('.pdf') ||
    String(options.preferredFilename || '').toLowerCase().endsWith('.pdf');
  const finalMime = isPdf ? 'application/pdf' : rawMime;
  const finalName = sanitizeDownloadFilename(
    rawName !== 'Study-Material' ? rawName : options.preferredFilename,
    'Study-Material',
    finalMime
  );

  return {
    publicClient,
    targetNode,
    name: finalName,
    mimeType: finalMime,
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? Math.floor(sizeBytes) : 0,
    isPdf
  };
}

function mapProtonErrorResponse(err: unknown): { status: number; code: string; error: string } {
  const customCode = typeof (err as any)?.code === 'string' ? (err as any).code : '';
  const customStatus = typeof (err as any)?.status === 'number' ? (err as any).status : 0;
  if (customCode && customStatus) {
    return {
      status: customStatus,
      code: customCode,
      error: (err as Error).message || 'Could not access Proton Drive file.'
    };
  }
  const apiCode = getProtonApiCode(err);
  if (apiCode === PROTON_API_CODE_NOT_FOUND) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      error: 'Proton Drive file not found, expired, or link removed.'
    };
  }
  return {
    status: 502,
    code: 'PROTON_UPSTREAM_ERROR',
    error: 'Could not retrieve file from Proton Drive right now. Please try again.'
  };
}

export function registerProtonDriveRoutes(app: express.Express): void {
  // 1. Exchange Proton Drive share URL (in POST body so #decryptionKey never leaks in URLs/logs)
  //    for an opaque short-lived ticket and file metadata.
  app.post('/api/proton/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many download requests. Please wait a moment.'
      });
      return;
    }

    const validated = validateProtonShareUrl(req.body?.url);
    if (!validated.ok) {
      res.status(400).json({ ok: false, code: 'INVALID_URL', error: validated.error });
      return;
    }

    const password =
      typeof req.body?.password === 'string' && req.body.password.length > 0 && req.body.password.length <= 256
        ? req.body.password
        : undefined;
    const preferredFilename =
      typeof req.body?.filename === 'string' ? req.body.filename.slice(0, 140) : undefined;

    try {
      const opened = await openProtonShareFile(validated.url, {
        password,
        preferredFilename
      });

      pruneExpiredTickets();
      const ticket = crypto.randomBytes(24).toString('base64url');
      const now = Date.now();
      ticketStore.set(ticket, {
        url: validated.url,
        password,
        filename: opened.name,
        mimeType: opened.mimeType,
        sizeBytes: opened.sizeBytes,
        isPdf: opened.isPdf,
        targetNodeUid: opened.targetNode?.uid,
        createdAt: now,
        expiresAt: now + TICKET_TTL_MS
      });

      const encName = encodeURIComponent(opened.name);
      res.status(200).json({
        ok: true,
        ticket,
        filename: opened.name,
        mimeType: opened.mimeType,
        sizeBytes: opened.sizeBytes,
        isPdf: opened.isPdf,
        downloadUrl: `/api/proton/stream?ticket=${encodeURIComponent(ticket)}&download=1&filename=${encName}`,
        streamUrl: `/api/proton/stream?ticket=${encodeURIComponent(ticket)}&filename=${encName}`
      });
    } catch (err: unknown) {
      const mapped = mapProtonErrorResponse(err);
      res.status(mapped.status).json({
        ok: false,
        code: mapped.code,
        passwordRequired: mapped.code === 'PASSWORD_REQUIRED' || mapped.code === 'INVALID_PASSWORD',
        error: mapped.error
      });
    }
  });

  // 2. Stream decrypted bytes straight to user's device (zero disk writes, zero full-file buffering).
  const handleProtonStream = async (req: express.Request, res: express.Response) => {
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
    const isDownload = String(req.query.download || '') === '1';

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (!ticket || !/^[A-Za-z0-9_-]{16,80}$/.test(ticket)) {
      res.status(400).json({ ok: false, error: 'Missing or invalid download ticket.' });
      return;
    }

    const entry = ticketStore.get(ticket);
    if (!entry || entry.expiresAt <= Date.now()) {
      if (entry) ticketStore.delete(ticket);
      res.status(410).json({
        ok: false,
        code: 'TICKET_EXPIRED',
        error: 'Download session expired. Please tap Download again.'
      });
      return;
    }

    const requestedName =
      typeof req.query.filename === 'string' && req.query.filename.trim()
        ? sanitizeDownloadFilename(req.query.filename, entry.filename, entry.mimeType)
        : entry.filename;

    if (req.method === 'HEAD') {
      res.setHeader('Content-Type', entry.mimeType);
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition(isDownload ? 'attachment' : 'inline', requestedName)
      );
      if (entry.sizeBytes > 0) {
        res.setHeader('Content-Length', String(entry.sizeBytes));
        res.setHeader('X-PDF-Total-Bytes', String(entry.sizeBytes));
      }
      res.status(200).end();
      return;
    }

    if (activeStreamCount >= MAX_CONCURRENT_STREAMS) {
      res.status(503).json({
        ok: false,
        code: 'SERVER_BUSY',
        error: 'Server is streaming several files right now. Please retry in a few seconds.'
      });
      return;
    }

    activeStreamCount += 1;
    const abortCtrl = new AbortController();
    let downloadController: any = null;
    let streamClosed = false;

    const cleanup = () => {
      if (streamClosed) return;
      streamClosed = true;
      activeStreamCount = Math.max(0, activeStreamCount - 1);
      try {
        abortCtrl.abort();
      } catch {}
      try {
        downloadController?.abort?.();
      } catch {}
    };

    req.on('close', () => {
      if (!res.writableEnded) {
        cleanup();
      }
    });

    try {
      const opened = await openProtonShareFile(entry.url, {
        password: entry.password,
        preferredFilename: requestedName,
        targetNodeUid: entry.targetNodeUid
      });

      if (abortCtrl.signal.aborted || res.destroyed) {
        cleanup();
        return;
      }

      const finalMime = opened.mimeType || entry.mimeType || 'application/octet-stream';
      const finalName = requestedName || opened.name;
      const finalSize = opened.sizeBytes || entry.sizeBytes;

      res.setHeader('Content-Type', finalMime);
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition(isDownload ? 'attachment' : 'inline', finalName)
      );
      if (finalSize > 0) {
        res.setHeader('Content-Length', String(finalSize));
        res.setHeader('X-PDF-Total-Bytes', String(finalSize));
      }
      res.flushHeaders?.();

      const downloader = await opened.publicClient.getFileDownloader(
        opened.targetNode.uid,
        abortCtrl.signal
      );

      const expressWritable = new WritableStream<Uint8Array>({
        write(chunk) {
          return new Promise<void>((resolve, reject) => {
            if (abortCtrl.signal.aborted || res.destroyed) {
              reject(new Error('Client disconnected'));
              return;
            }
            const ok = res.write(Buffer.from(chunk));
            if (ok) {
              resolve();
            } else {
              res.once('drain', resolve);
              res.once('error', reject);
              res.once('close', () => reject(new Error('Stream closed')));
            }
          });
        },
        close() {
          if (!res.writableEnded && !res.destroyed) {
            res.end();
          }
        },
        abort() {
          if (!res.writableEnded && !res.destroyed) {
            res.destroy();
          }
        }
      });

      downloadController = downloader.downloadToStream(expressWritable);
      await downloadController.completion();

      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    } catch (err: unknown) {
      if (!res.headersSent) {
        const mapped = mapProtonErrorResponse(err);
        res.status(mapped.status).json({
          ok: false,
          code: mapped.code,
          error: mapped.error
        });
      } else if (!res.writableEnded && !res.destroyed) {
        res.destroy();
      }
    } finally {
      cleanup();
    }
  };

  app.get('/api/proton/stream', handleProtonStream);
  app.head('/api/proton/stream', handleProtonStream);
}
