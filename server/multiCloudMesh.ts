import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import {
  GeminiManagerError,
  isGeminiConfigured,
  planMultiCloudMeshDualGemini,
  type MultiCloudMeshPlanResult
} from './dualGeminiManager';

export const MESH_PIECE_BYTES = 337500; // Exact byte count (<450k base64 chars -> fits Firestore Spark 1MB cap + S3/R2/Supabase/Edge)
const FIRESTORE_MAX_INLINE_MESH_BYTES = 24 * 1024 * 1024; // Replicate full video to Firestore up to 24MB; larger videos replicate header/seek pieces + Object clouds
const MESH_TMP_DIR = '/tmp/studypulse_mesh_pieces';
const MESH_RAM_MAX_BYTES = 64 * 1024 * 1024; // 64MB RAM cap
const MESH_INITIAL_RANGE_BYTES = 2 * MESH_PIECE_BYTES; // ~675 KB ultra-fast startup
const MESH_MAX_RANGE_BYTES = 6 * MESH_PIECE_BYTES; // ~2.0 MB steady-state chunk

export type CloudPlatformId =
  | 'edge_piece_ring'
  | 'firestore_chunks'
  | 'cloudflare_r2'
  | 'backblaze_b2'
  | 'supabase_storage'
  | 'cloudinary'
  | 'internet_archive';

export interface CloudPlatformDescriptor {
  id: CloudPlatformId;
  name: string;
  freeTierSpec: string;
  configured: boolean;
  alwaysOn: boolean;
  role: string;
  requiredEnvVars: string[];
}

export interface MeshManifest {
  meshId: string;
  sourceFileId: string;
  sourceUrl?: string;
  title: string;
  mimeType: string;
  totalBytes: number;
  pieceSize: number;
  totalPieces: number;
  status: 'sharding' | 'ready' | 'partial' | 'error';
  platformsUsed: CloudPlatformId[];
  // Map of piece index -> list of platform IDs & optional direct CDN URLs where this piece lives
  pieceLocations: Record<string, Array<{ platform: CloudPlatformId; url?: string }>>;
  aiPlan?: MultiCloudMeshPlanResult | null;
  aiNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeshShardJobProgress {
  meshId: string;
  sourceFileId: string;
  status: 'running' | 'ready' | 'error';
  percent: number;
  piecesStored: number;
  totalPiecesEstimate: number;
  bytesProcessed: number;
  totalBytes: number;
  platformsActive: CloudPlatformId[];
  message: string;
  errorCode?: string;
  aiPlan?: MultiCloudMeshPlanResult | null;
}

interface RamPieceEntry {
  data: Buffer;
  lastAccessedAt: number;
}

const RAM_PIECE_CACHE = new Map<string, RamPieceEntry>();
let ramPieceTotalBytes = 0;

const MESH_MANIFEST_CACHE = new Map<string, MeshManifest>();
const FILE_ID_TO_MESH_ID = new Map<string, string>();
const ACTIVE_SHARD_JOBS = new Map<string, MeshShardJobProgress>();
const INFLIGHT_SHARD_TASKS = new Map<string, Promise<MeshManifest>>();
const INFLIGHT_PIECE_READS = new Map<string, Promise<Buffer | null>>();

try {
  fs.mkdirSync(MESH_TMP_DIR, { recursive: true });
} catch {}

function evictRamPiecesIfNeeded(incoming = 0): void {
  while (ramPieceTotalBytes + incoming > MESH_RAM_MAX_BYTES && RAM_PIECE_CACHE.size > 0) {
    let oldestKey: string | null = null;
    let oldestTs = Infinity;
    for (const [k, v] of RAM_PIECE_CACHE.entries()) {
      if (v.lastAccessedAt < oldestTs) {
        oldestTs = v.lastAccessedAt;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    const item = RAM_PIECE_CACHE.get(oldestKey);
    if (item) {
      ramPieceTotalBytes -= item.data.length;
      RAM_PIECE_CACHE.delete(oldestKey);
    }
  }
  if (ramPieceTotalBytes < 0) ramPieceTotalBytes = 0;
}

function cachePieceInRam(meshId: string, idx: number, buf: Buffer): void {
  const key = `${meshId}:${idx}`;
  const existing = RAM_PIECE_CACHE.get(key);
  if (existing) {
    ramPieceTotalBytes -= existing.data.length;
  }
  evictRamPiecesIfNeeded(buf.length);
  RAM_PIECE_CACHE.set(key, { data: buf, lastAccessedAt: Date.now() });
  ramPieceTotalBytes += buf.length;
}

function getPieceFromRam(meshId: string, idx: number): Buffer | null {
  const entry = RAM_PIECE_CACHE.get(`${meshId}:${idx}`);
  if (!entry) return null;
  entry.lastAccessedAt = Date.now();
  return entry.data;
}

export function sanitizeMeshId(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 88);
}

export function makeMeshIdForFileId(fileId: string): string {
  const clean = sanitizeMeshId(fileId);
  return sanitizeMeshId(`mesh_${clean}`);
}

export function getMultiCloudPlatformsStatus(): CloudPlatformDescriptor[] {
  const hasR2 = Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET
  );
  const hasB2 = Boolean(
    process.env.B2_ENDPOINT &&
      process.env.B2_KEY_ID &&
      process.env.B2_APP_KEY &&
      process.env.B2_BUCKET
  );
  const hasSupabase = Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.SUPABASE_BUCKET
  );
  const hasCloudinary = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
  const hasArchive = Boolean(
    process.env.ARCHIVE_IA_ACCESS_KEY && process.env.ARCHIVE_IA_SECRET_KEY
  );

  return [
    {
      id: 'edge_piece_ring',
      name: 'Edge Piece-Ring Engine',
      freeTierSpec: 'Unlimited HTTP 206 + RAM LRU',
      configured: true,
      alwaysOn: true,
      role: 'Zero-latency primary piece assembly & byte-range streaming',
      requiredEnvVars: []
    },
    {
      id: 'firestore_chunks',
      name: 'Firebase Cloud Vault (Spark Free Tier)',
      freeTierSpec: '1 GB Stored · 50k reads/day Free',
      configured: true,
      alwaysOn: true,
      role: 'Persistent cross-restart piece & manifest replication',
      requiredEnvVars: []
    },
    {
      id: 'cloudflare_r2',
      name: 'Cloudflare R2 Free Tier',
      freeTierSpec: '10 GB Storage · 0 Egress Fees',
      configured: hasR2,
      alwaysOn: false,
      role: 'Global S3-compatible CDN piece storage',
      requiredEnvVars: ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']
    },
    {
      id: 'backblaze_b2',
      name: 'Backblaze B2 Free Tier',
      freeTierSpec: '10 GB Storage · Free 3x Egress',
      configured: hasB2,
      alwaysOn: false,
      role: 'Redundant S3-compatible piece mirror',
      requiredEnvVars: ['B2_ENDPOINT', 'B2_KEY_ID', 'B2_APP_KEY', 'B2_BUCKET']
    },
    {
      id: 'supabase_storage',
      name: 'Supabase Storage Free Tier',
      freeTierSpec: '1 GB Storage · Global CDN',
      configured: hasSupabase,
      alwaysOn: false,
      role: 'Fast edge REST piece bucket',
      requiredEnvVars: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_BUCKET']
    },
    {
      id: 'cloudinary',
      name: 'Cloudinary Free Tier',
      freeTierSpec: '25 GB Bandwidth / month',
      configured: hasCloudinary,
      alwaysOn: false,
      role: 'CDN-accelerated raw piece delivery',
      requiredEnvVars: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
    },
    {
      id: 'internet_archive',
      name: 'Internet Archive (IA S3)',
      freeTierSpec: 'Unlimited Public Educational Storage',
      configured: hasArchive,
      alwaysOn: false,
      role: 'Permanent archival MP4 mirror backup',
      requiredEnvVars: ['ARCHIVE_IA_ACCESS_KEY', 'ARCHIVE_IA_SECRET_KEY']
    }
  ];
}

// ============================================================================
// AWS SIGNATURE V4 HELPER (Zero extra dependency — pure Node crypto)
// Works cleanly with Cloudflare R2 and Backblaze B2 S3-compatible APIs
// ============================================================================
function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function signAwsV4Request(opts: {
  method: 'PUT' | 'GET';
  endpointUrl: string;
  objectKey: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  payload: Buffer;
  contentType?: string;
}): { url: string; headers: Record<string, string> } {
  const base = opts.endpointUrl.replace(/\/+$/, '');
  const cleanKey = opts.objectKey.replace(/^\/+/, '');
  const fullUrl = new URL(`${base}/${cleanKey}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(opts.payload);

  const canonicalHeadersMap: Record<string, string> = {
    host: fullUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  if (opts.contentType && opts.method === 'PUT') {
    canonicalHeadersMap['content-type'] = opts.contentType;
  }

  const sortedHeaderKeys = Object.keys(canonicalHeadersMap).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${canonicalHeadersMap[k].trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    opts.method,
    fullUrl.pathname,
    fullUrl.searchParams.toString(),
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const credentialScope = `${dateStamp}/${opts.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmacSha256(`AWS4${opts.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, opts.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${opts.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: fullUrl.toString(),
    headers: {
      ...canonicalHeadersMap,
      Authorization: authorization
    }
  };
}

// ============================================================================
// FIRESTORE REST HELPERS (Shares existing `cloudFiles` collection safely)
// ============================================================================
export interface FirestoreEnvConfig {
  projectId: string;
  databaseId: string;
}

async function fetchFirestoreCloudFileDoc(
  cfg: FirestoreEnvConfig,
  docId: string,
  signal?: AbortSignal
): Promise<Record<string, any> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.databaseId)}/documents/cloudFiles/${encodeURIComponent(docId)}`;
  try {
    const resp = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: signal || AbortSignal.timeout(10000)
    });
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    const json = (await resp.json().catch(() => null)) as {
      fields?: Record<string, any>;
    } | null;
    return json?.fields || null;
  } catch {
    return null;
  }
}

async function writeFirestoreCloudFileDoc(
  cfg: FirestoreEnvConfig,
  docId: string,
  fileId: string,
  dataStr: string,
  extraFields?: Record<string, any>
): Promise<boolean> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.databaseId)}/documents/cloudFiles/${encodeURIComponent(docId)}`;
  const fields: Record<string, any> = {
    fileId: { stringValue: fileId.slice(0, 128) },
    data: { stringValue: dataStr },
    ...(extraFields || {})
  };
  try {
    const resp = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(12000)
    });
    const ok = resp.ok;
    await resp.body?.cancel().catch(() => {});
    return ok;
  } catch {
    return false;
  }
}

// ============================================================================
// MULTI-CLOUD PIECE WRITE & READ ADAPTERS
// ============================================================================
function getDiskPiecePath(meshId: string, idx: number): string {
  const dir = path.join(MESH_TMP_DIR, sanitizeMeshId(meshId));
  return path.join(dir, `piece_${idx}.bin`);
}

function getDiskManifestPath(meshId: string): string {
  return path.join(MESH_TMP_DIR, `${sanitizeMeshId(meshId)}_manifest.json`);
}

async function uploadPieceToCloudflareR2(
  meshId: string,
  idx: number,
  buf: Buffer
): Promise<{ platform: CloudPlatformId; url?: string } | null> {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;

  const objectKey = `${bucket}/studypulse-mesh/${meshId}/piece_${idx}.bin`;
  const signed = signAwsV4Request({
    method: 'PUT',
    endpointUrl: `https://${accountId}.r2.cloudflarestorage.com`,
    objectKey,
    region: 'auto',
    accessKeyId,
    secretAccessKey,
    payload: buf,
    contentType: 'application/octet-stream'
  });

  const resp = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(15000)
  });
  await resp.body?.cancel().catch(() => {});
  if (!resp.ok) return null;

  const pubBase = process.env.R2_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  return {
    platform: 'cloudflare_r2',
    url: pubBase ? `${pubBase}/studypulse-mesh/${meshId}/piece_${idx}.bin` : undefined
  };
}

async function fetchPieceFromCloudflareR2(
  meshId: string,
  idx: number,
  directUrl?: string,
  signal?: AbortSignal
): Promise<Buffer | null> {
  try {
    if (directUrl) {
      const pubResp = await fetch(directUrl, { signal: signal || AbortSignal.timeout(10000) });
      if (pubResp.ok) {
        return Buffer.from(await pubResp.arrayBuffer());
      }
    }
    const accountId = process.env.R2_ACCOUNT_ID?.trim();
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const bucket = process.env.R2_BUCKET?.trim();
    if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;

    const signed = signAwsV4Request({
      method: 'GET',
      endpointUrl: `https://${accountId}.r2.cloudflarestorage.com`,
      objectKey: `${bucket}/studypulse-mesh/${meshId}/piece_${idx}.bin`,
      region: 'auto',
      accessKeyId,
      secretAccessKey,
      payload: Buffer.alloc(0)
    });
    const resp = await fetch(signed.url, { headers: signed.headers, signal: signal || AbortSignal.timeout(12000) });
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    return Buffer.from(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

async function uploadPieceToBackblazeB2(
  meshId: string,
  idx: number,
  buf: Buffer
): Promise<{ platform: CloudPlatformId; url?: string } | null> {
  const endpoint = process.env.B2_ENDPOINT?.trim();
  const keyId = process.env.B2_KEY_ID?.trim();
  const appKey = process.env.B2_APP_KEY?.trim();
  const bucket = process.env.B2_BUCKET?.trim();
  if (!endpoint || !keyId || !appKey || !bucket) return null;

  const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  const region = process.env.B2_REGION?.trim() || regionMatch?.[1] || 'us-west-004';
  const signed = signAwsV4Request({
    method: 'PUT',
    endpointUrl: endpoint,
    objectKey: `${bucket}/studypulse-mesh/${meshId}/piece_${idx}.bin`,
    region,
    accessKeyId: keyId,
    secretAccessKey: appKey,
    payload: buf,
    contentType: 'application/octet-stream'
  });

  const resp = await fetch(signed.url, {
    method: 'PUT',
    headers: signed.headers,
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(15000)
  });
  await resp.body?.cancel().catch(() => {});
  if (!resp.ok) return null;

  const pubBase = process.env.B2_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  return {
    platform: 'backblaze_b2',
    url: pubBase ? `${pubBase}/studypulse-mesh/${meshId}/piece_${idx}.bin` : undefined
  };
}

async function fetchPieceFromBackblazeB2(
  meshId: string,
  idx: number,
  directUrl?: string,
  signal?: AbortSignal
): Promise<Buffer | null> {
  try {
    if (directUrl) {
      const pubResp = await fetch(directUrl, { signal: signal || AbortSignal.timeout(10000) });
      if (pubResp.ok) {
        return Buffer.from(await pubResp.arrayBuffer());
      }
    }
    const endpoint = process.env.B2_ENDPOINT?.trim();
    const keyId = process.env.B2_KEY_ID?.trim();
    const appKey = process.env.B2_APP_KEY?.trim();
    const bucket = process.env.B2_BUCKET?.trim();
    if (!endpoint || !keyId || !appKey || !bucket) return null;

    const regionMatch = endpoint.match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
    const region = process.env.B2_REGION?.trim() || regionMatch?.[1] || 'us-west-004';
    const signed = signAwsV4Request({
      method: 'GET',
      endpointUrl: endpoint,
      objectKey: `${bucket}/studypulse-mesh/${meshId}/piece_${idx}.bin`,
      region,
      accessKeyId: keyId,
      secretAccessKey: appKey,
      payload: Buffer.alloc(0)
    });
    const resp = await fetch(signed.url, { headers: signed.headers, signal: signal || AbortSignal.timeout(12000) });
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    return Buffer.from(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

async function uploadPieceToSupabase(
  meshId: string,
  idx: number,
  buf: Buffer
): Promise<{ platform: CloudPlatformId; url?: string } | null> {
  const supaUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_BUCKET?.trim();
  if (!supaUrl || !serviceKey || !bucket) return null;

  const objPath = `studypulse-mesh/${meshId}/piece_${idx}.bin`;
  const endpoint = `${supaUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objPath}`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/octet-stream',
      'x-upsert': 'true'
    },
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(15000)
  });
  await resp.body?.cancel().catch(() => {});
  if (!resp.ok) return null;

  return {
    platform: 'supabase_storage',
    url: `${supaUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objPath}`
  };
}

async function fetchPieceFromSupabase(
  meshId: string,
  idx: number,
  directUrl?: string,
  signal?: AbortSignal
): Promise<Buffer | null> {
  try {
    if (directUrl) {
      const pub = await fetch(directUrl, { signal: signal || AbortSignal.timeout(10000) });
      if (pub.ok) return Buffer.from(await pub.arrayBuffer());
    }
    const supaUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const bucket = process.env.SUPABASE_BUCKET?.trim();
    if (!supaUrl || !serviceKey || !bucket) return null;

    const objPath = `studypulse-mesh/${meshId}/piece_${idx}.bin`;
    const resp = await fetch(
      `${supaUrl}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${objPath}`,
      {
        headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
        signal: signal || AbortSignal.timeout(12000)
      }
    );
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      return null;
    }
    return Buffer.from(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

async function uploadPieceToCloudinary(
  meshId: string,
  idx: number,
  buf: Buffer
): Promise<{ platform: CloudPlatformId; url?: string } | null> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `studypulse_mesh/${meshId}/piece_${idx}`;
  const sigStr = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(sigStr).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buf)], { type: 'application/octet-stream' }), `piece_${idx}.bin`);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('public_id', publicId);
  form.append('signature', signature);

  const resp = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/upload`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20000)
  });
  if (!resp.ok) {
    await resp.body?.cancel().catch(() => {});
    return null;
  }
  const data = (await resp.json().catch(() => null)) as { secure_url?: string } | null;
  return {
    platform: 'cloudinary',
    url: data?.secure_url
  };
}

async function uploadPieceToInternetArchive(
  meshId: string,
  idx: number,
  buf: Buffer
): Promise<{ platform: CloudPlatformId; url?: string } | null> {
  const accessKey = process.env.ARCHIVE_IA_ACCESS_KEY?.trim();
  const secretKey = process.env.ARCHIVE_IA_SECRET_KEY?.trim();
  if (!accessKey || !secretKey) return null;

  const itemSlug = sanitizeMeshId(`studypulse-${meshId}`).toLowerCase();
  const targetUrl = `https://s3.us.archive.org/${itemSlug}/piece_${idx}.bin`;
  const resp = await fetch(targetUrl, {
    method: 'PUT',
    headers: {
      Authorization: `LOW ${accessKey}:${secretKey}`,
      'Content-Type': 'application/octet-stream',
      'x-archive-auto-make-bucket': '1',
      'x-amz-auto-make-bucket': '1'
    },
    body: new Uint8Array(buf),
    signal: AbortSignal.timeout(20000)
  });
  await resp.body?.cancel().catch(() => {});
  if (!resp.ok) return null;

  return {
    platform: 'internet_archive',
    url: `https://archive.org/download/${itemSlug}/piece_${idx}.bin`
  };
}

async function distributePieceAcrossFreePlatforms(
  cfg: FirestoreEnvConfig,
  meshId: string,
  idx: number,
  buf: Buffer,
  replicateToFirestore: boolean,
  preferredOrder?: string[]
): Promise<Array<{ platform: CloudPlatformId; url?: string }>> {
  const locations: Array<{ platform: CloudPlatformId; url?: string }> = [];

  // 1. Always store in RAM + Local Edge Piece-Ring disk
  cachePieceInRam(meshId, idx, buf);
  try {
    const piecePath = getDiskPiecePath(meshId, idx);
    fs.mkdirSync(path.dirname(piecePath), { recursive: true });
    fs.writeFileSync(piecePath, buf);
    locations.push({ platform: 'edge_piece_ring' });
  } catch {}

  // 2. Replicate in parallel across active free-tier cloud platforms
  const tasks: Array<Promise<{ platform: CloudPlatformId; url?: string } | null>> = [];

  if (replicateToFirestore) {
    tasks.push(
      writeFirestoreCloudFileDoc(
        cfg,
        `${meshId}_meshchunk_${idx}`,
        meshId,
        buf.toString('base64'),
        { chunkIndex: { integerValue: String(idx) } }
      ).then((ok) => (ok ? { platform: 'firestore_chunks' } : null))
    );
  }

  tasks.push(uploadPieceToCloudflareR2(meshId, idx, buf).catch(() => null));
  tasks.push(uploadPieceToBackblazeB2(meshId, idx, buf).catch(() => null));
  tasks.push(uploadPieceToSupabase(meshId, idx, buf).catch(() => null));
  tasks.push(uploadPieceToCloudinary(meshId, idx, buf).catch(() => null));
  tasks.push(uploadPieceToInternetArchive(meshId, idx, buf).catch(() => null));

  const results = await Promise.all(tasks);
  for (const r of results) {
    if (r) locations.push(r);
  }

  if (preferredOrder && preferredOrder.length > 0) {
    locations.sort((a, b) => {
      const ia = preferredOrder.indexOf(a.platform);
      const ib = preferredOrder.indexOf(b.platform);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }

  return locations;
}

export async function saveMeshManifest(
  cfg: FirestoreEnvConfig,
  manifest: MeshManifest
): Promise<void> {
  MESH_MANIFEST_CACHE.set(manifest.meshId, manifest);
  if (manifest.sourceFileId) {
    FILE_ID_TO_MESH_ID.set(manifest.sourceFileId, manifest.meshId);
  }

  try {
    fs.mkdirSync(MESH_TMP_DIR, { recursive: true });
    fs.writeFileSync(getDiskManifestPath(manifest.meshId), JSON.stringify(manifest), 'utf8');
  } catch {}

  // Persist compact manifest in Firestore `cloudFiles/{meshId}_meshmeta` so it survives server restarts
  // Keep data <= 780k chars cleanly
  const compactManifest: MeshManifest = {
    ...manifest,
    pieceLocations: manifest.pieceLocations
  };
  let serialized = JSON.stringify(compactManifest);
  if (serialized.length > 760000) {
    // Trim per-piece verbose URLs for super large videos while retaining platform summary
    const slim: MeshManifest = { ...compactManifest, pieceLocations: {} };
    serialized = JSON.stringify(slim);
  }
  await writeFirestoreCloudFileDoc(cfg, `${manifest.meshId}_meshmeta`, manifest.meshId, serialized, {
    sourceFileId: { stringValue: manifest.sourceFileId.slice(0, 128) }
  });
}

export async function loadMeshManifest(
  cfg: FirestoreEnvConfig,
  meshIdOrFileId: string,
  signal?: AbortSignal
): Promise<MeshManifest | null> {
  const clean = sanitizeMeshId(meshIdOrFileId);
  const candidateMeshId = FILE_ID_TO_MESH_ID.get(clean) || (clean.startsWith('mesh_') ? clean : makeMeshIdForFileId(clean));

  const cached = MESH_MANIFEST_CACHE.get(clean) || MESH_MANIFEST_CACHE.get(candidateMeshId);
  if (cached) return cached;

  for (const idToCheck of new Set([clean, candidateMeshId])) {
    try {
      const diskPath = getDiskManifestPath(idToCheck);
      if (fs.existsSync(diskPath)) {
        const parsed = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as MeshManifest;
        MESH_MANIFEST_CACHE.set(parsed.meshId, parsed);
        if (parsed.sourceFileId) FILE_ID_TO_MESH_ID.set(parsed.sourceFileId, parsed.meshId);
        return parsed;
      }
    } catch {}
  }

  for (const idToCheck of new Set([clean, candidateMeshId])) {
    const fields = await fetchFirestoreCloudFileDoc(cfg, `${idToCheck}_meshmeta`, signal);
    const jsonStr = fields?.data?.stringValue;
    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr) as MeshManifest;
        MESH_MANIFEST_CACHE.set(parsed.meshId, parsed);
        if (parsed.sourceFileId) FILE_ID_TO_MESH_ID.set(parsed.sourceFileId, parsed.meshId);
        return parsed;
      } catch {}
    }
  }

  return null;
}

export async function readMeshPiece(
  cfg: FirestoreEnvConfig,
  manifest: MeshManifest,
  idx: number,
  _signal?: AbortSignal
): Promise<Buffer | null> {
  // 1. RAM Cache
  const ramHit = getPieceFromRam(manifest.meshId, idx);
  if (ramHit) return ramHit;

  const inflightKey = `${manifest.meshId}:${idx}`;
  const existing = INFLIGHT_PIECE_READS.get(inflightKey);
  if (existing) return existing;

  const task = (async (): Promise<Buffer | null> => {
    try {
      // 2. Local Edge Disk Piece-Ring
      try {
        const diskPath = getDiskPiecePath(manifest.meshId, idx);
        if (fs.existsSync(diskPath)) {
          const buf = fs.readFileSync(diskPath);
          cachePieceInRam(manifest.meshId, idx, buf);
          return buf;
        }
      } catch {}

      const readSignal = AbortSignal.timeout(12000);

      // 3. Remote Free-Tier Cloud Platforms (R2 / B2 / Supabase / Cloudinary / Archive.org)
      const locs = manifest.pieceLocations[String(idx)] || [];
      for (const loc of locs) {
        let fetched: Buffer | null = null;
        if (loc.platform === 'cloudflare_r2') {
          fetched = await fetchPieceFromCloudflareR2(manifest.meshId, idx, loc.url, readSignal);
        } else if (loc.platform === 'backblaze_b2') {
          fetched = await fetchPieceFromBackblazeB2(manifest.meshId, idx, loc.url, readSignal);
        } else if (loc.platform === 'supabase_storage') {
          fetched = await fetchPieceFromSupabase(manifest.meshId, idx, loc.url, readSignal);
        } else if ((loc.platform === 'cloudinary' || loc.platform === 'internet_archive') && loc.url) {
          try {
            const r = await fetch(loc.url, { signal: readSignal });
            if (r.ok) fetched = Buffer.from(await r.arrayBuffer());
          } catch {}
        }
        if (fetched) {
          cachePieceInRam(manifest.meshId, idx, fetched);
          try {
            const p = getDiskPiecePath(manifest.meshId, idx);
            fs.mkdirSync(path.dirname(p), { recursive: true });
            fs.writeFileSync(p, fetched);
          } catch {}
          return fetched;
        }
      }

      // 4. Firebase Cloud Firestore Vault (`cloudFiles/{meshId}_meshchunk_{idx}`)
      const fsFields = await fetchFirestoreCloudFileDoc(cfg, `${manifest.meshId}_meshchunk_${idx}`, readSignal);
      const b64 = fsFields?.data?.stringValue;
      if (b64) {
        const buf = Buffer.from(b64, 'base64');
        cachePieceInRam(manifest.meshId, idx, buf);
        try {
          const p = getDiskPiecePath(manifest.meshId, idx);
          fs.mkdirSync(path.dirname(p), { recursive: true });
          fs.writeFileSync(p, buf);
        } catch {}
        return buf;
      }

      return null;
    } finally {
      INFLIGHT_PIECE_READS.delete(inflightKey);
    }
  })();

  INFLIGHT_PIECE_READS.set(inflightKey, task);
  return task;
}

// ============================================================================
// SERVER-PULL SHARDER: Streams Drive / External MP4, plans with Dual-Gemini,
// slices into MESH_PIECE_BYTES chunks, replicates across free-tier platforms
// ============================================================================
export async function shardStreamToMultiCloudMesh(opts: {
  cfg: FirestoreEnvConfig;
  sourceFileId: string;
  sourceUrl: string;
  title?: string;
  resolvedFetchUrl: string;
  resolvedHeaders?: Record<string, string>;
  resolvedMimeType?: string;
  hasOAuth?: boolean;
  driveFailureReason?: string;
}): Promise<{ manifest: MeshManifest; aiPlan: MultiCloudMeshPlanResult | null; aiWarning?: string }> {
  const meshId = makeMeshIdForFileId(opts.sourceFileId);
  const existingInflight = INFLIGHT_SHARD_TASKS.get(meshId);
  if (existingInflight) {
    const manifest = await existingInflight;
    return { manifest, aiPlan: manifest.aiPlan || null };
  }

  const runTask = async (): Promise<{
    manifest: MeshManifest;
    aiPlan: MultiCloudMeshPlanResult | null;
    aiWarning?: string;
  }> => {
    const platforms = getMultiCloudPlatformsStatus();
    const activePlatforms = platforms
      .filter((p) => p.configured)
      .map((p) => ({ id: p.id, label: p.name, freeTierLimit: p.freeTierSpec }));

    ACTIVE_SHARD_JOBS.set(meshId, {
      meshId,
      sourceFileId: opts.sourceFileId,
      status: 'running',
      percent: 5,
      piecesStored: 0,
      totalPiecesEstimate: 0,
      bytesProcessed: 0,
      totalBytes: 0,
      platformsActive: activePlatforms.map((p) => p.id),
      message: 'Dual Gemini planning multi-cloud piece strategy...'
    });

    // Consult Dual Gemini API (Stage 1: gemini-3.1-flash-lite + Stage 2: gemini-4-hydrogen) with strict 1.8s budget
    let aiPlan: MultiCloudMeshPlanResult | null = null;
    let aiWarning: string | undefined;
    if (isGeminiConfigured()) {
      try {
        aiPlan = await Promise.race<MultiCloudMeshPlanResult | null>([
          planMultiCloudMeshDualGemini({
            fileId: opts.sourceFileId,
            sourceUrl: opts.sourceUrl,
            activePlatforms,
            driveFailureReason: opts.driveFailureReason,
            hasOAuth: opts.hasOAuth
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800))
        ]);
        if (!aiPlan) {
          aiWarning = 'Fast-path mesh routing active (Gemini planner deferred)';
        }
      } catch (err) {
        aiWarning =
          err instanceof GeminiManagerError
            ? `${err.code}: ${err.message}`
            : (err as Error)?.message || 'Gemini planning unavailable';
      }
    }

    const resp = await fetch(opts.resolvedFetchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        ...(opts.resolvedHeaders || {})
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(180000)
    });

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !resp.body || ct.includes('text/html')) {
      await resp.body?.cancel().catch(() => {});
      const errMsg = `Upstream returned HTTP ${resp.status} (${ct || 'unknown'})`;
      ACTIVE_SHARD_JOBS.set(meshId, {
        meshId,
        sourceFileId: opts.sourceFileId,
        status: 'error',
        percent: 0,
        piecesStored: 0,
        totalPiecesEstimate: 0,
        bytesProcessed: 0,
        totalBytes: 0,
        platformsActive: activePlatforms.map((p) => p.id),
        message: errMsg,
        errorCode: resp.status === 403 || resp.status === 429 ? 'DRIVE_BLOCKED_NEEDS_BROWSER_PUSH' : 'UPSTREAM_PULL_FAILED',
        aiPlan
      });
      throw new Error(errMsg);
    }

    const totalHeaderBytes = Number(resp.headers.get('content-length') || 0);
    const totalPiecesEst = totalHeaderBytes > 0 ? Math.ceil(totalHeaderBytes / MESH_PIECE_BYTES) : 0;
    const replicateAllToFirestore =
      totalHeaderBytes > 0 ? totalHeaderBytes <= FIRESTORE_MAX_INLINE_MESH_BYTES : false;
    const mimeType =
      opts.resolvedMimeType ||
      (ct && !ct.includes('octet-stream') ? ct : 'video/mp4');

    const manifest: MeshManifest = {
      meshId,
      sourceFileId: opts.sourceFileId,
      sourceUrl: opts.sourceUrl,
      title: opts.title || 'Sharded Lecture Stream',
      mimeType,
      totalBytes: totalHeaderBytes,
      pieceSize: MESH_PIECE_BYTES,
      totalPieces: 0,
      status: 'sharding',
      platformsUsed: [],
      pieceLocations: {},
      aiPlan,
      aiNote: aiWarning,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const platformSet = new Set<CloudPlatformId>();
    const reader = resp.body.getReader();
    let carry = Buffer.alloc(0);
    let pieceIdx = 0;
    let totalBytesWritten = 0;

    const writeDiskCheckpoint = () => {
      try {
        manifest.totalBytes = totalBytesWritten || totalHeaderBytes;
        manifest.totalPieces = pieceIdx;
        manifest.platformsUsed = Array.from(platformSet);
        manifest.updatedAt = new Date().toISOString();
        fs.mkdirSync(MESH_TMP_DIR, { recursive: true });
        fs.writeFileSync(getDiskManifestPath(meshId), JSON.stringify(manifest), 'utf8');
      } catch {}
    };
    writeDiskCheckpoint();

    const flushPiece = async (pieceBuf: Buffer, idx: number) => {
      const shouldStoreInFirestore =
        replicateAllToFirestore ||
        totalBytesWritten < FIRESTORE_MAX_INLINE_MESH_BYTES;
      const locs = await distributePieceAcrossFreePlatforms(
        opts.cfg,
        meshId,
        idx,
        pieceBuf,
        shouldStoreInFirestore,
        aiPlan?.orderedPlatformIds
      );
      manifest.pieceLocations[String(idx)] = locs;
      for (const l of locs) platformSet.add(l.platform);
      totalBytesWritten += pieceBuf.length;

      if ((idx + 1) % 10 === 0) {
        writeDiskCheckpoint();
      }

      const pct =
        totalHeaderBytes > 0
          ? Math.min(98, Math.round((totalBytesWritten / totalHeaderBytes) * 100))
          : Math.min(95, 10 + idx * 4);
      ACTIVE_SHARD_JOBS.set(meshId, {
        meshId,
        sourceFileId: opts.sourceFileId,
        status: 'running',
        percent: pct,
        piecesStored: idx + 1,
        totalPiecesEstimate: Math.max(totalPiecesEst, idx + 1),
        bytesProcessed: totalBytesWritten,
        totalBytes: totalHeaderBytes || totalBytesWritten,
        platformsActive: Array.from(platformSet),
        message: `Sliced & pushed piece #${idx + 1} across ${platformSet.size} free-tier cloud host(s)...`,
        aiPlan
      });
    };

    while (true) {
      const { value, done } = await reader.read();
      if (value && value.byteLength > 0) {
        carry = carry.length > 0 ? Buffer.concat([carry, Buffer.from(value)]) : Buffer.from(value);
        while (carry.length >= MESH_PIECE_BYTES) {
          const slice = carry.subarray(0, MESH_PIECE_BYTES);
          carry = carry.subarray(MESH_PIECE_BYTES);
          await flushPiece(slice, pieceIdx);
          pieceIdx += 1;
        }
      }
      if (done) break;
    }

    if (carry.length > 0) {
      await flushPiece(carry, pieceIdx);
      pieceIdx += 1;
    }

    manifest.totalBytes = totalBytesWritten;
    manifest.totalPieces = pieceIdx;
    manifest.status = pieceIdx > 0 ? 'ready' : 'error';
    manifest.platformsUsed = Array.from(platformSet);
    manifest.updatedAt = new Date().toISOString();

    await saveMeshManifest(opts.cfg, manifest);

    ACTIVE_SHARD_JOBS.set(meshId, {
      meshId,
      sourceFileId: opts.sourceFileId,
      status: 'ready',
      percent: 100,
      piecesStored: pieceIdx,
      totalPiecesEstimate: pieceIdx,
      bytesProcessed: totalBytesWritten,
      totalBytes: totalBytesWritten,
      platformsActive: manifest.platformsUsed,
      message: `Sharded ${pieceIdx} pieces across ${manifest.platformsUsed.length} cloud platforms!`,
      aiPlan
    });

    return { manifest, aiPlan, aiWarning };
  };

  let capturedMeta: { aiPlan: MultiCloudMeshPlanResult | null; aiWarning?: string } = {
    aiPlan: null
  };
  const trackedPromise = runTask().then((res) => {
    capturedMeta = { aiPlan: res.aiPlan, aiWarning: res.aiWarning };
    return res.manifest;
  });
  INFLIGHT_SHARD_TASKS.set(meshId, trackedPromise);

  try {
    const manifest = await trackedPromise;
    return { manifest, aiPlan: capturedMeta.aiPlan, aiWarning: capturedMeta.aiWarning };
  } finally {
    INFLIGHT_SHARD_TASKS.delete(meshId);
  }
}

// ============================================================================
// BROWSER RESIDENTIAL IP PIECE PUSHER HANDLERS
// (Solves Cloud Run datacenter quota blocks: Browser fetches Drive bytes and pushes pieces)
// ============================================================================
export async function handleIngestInit(
  cfg: FirestoreEnvConfig,
  body: {
    sourceFileId: string;
    sourceUrl?: string;
    title?: string;
    mimeType?: string;
    totalBytes: number;
    totalPieces: number;
    pieceSize?: number;
  }
): Promise<{ manifest: MeshManifest; aiPlan: MultiCloudMeshPlanResult | null; aiWarning?: string }> {
  const meshId = makeMeshIdForFileId(body.sourceFileId);
  const platforms = getMultiCloudPlatformsStatus();
  const activePlatforms = platforms
    .filter((p) => p.configured)
    .map((p) => ({ id: p.id, label: p.name, freeTierLimit: p.freeTierSpec }));

  let aiPlan: MultiCloudMeshPlanResult | null = null;
  let aiWarning: string | undefined;
  if (isGeminiConfigured()) {
    try {
      aiPlan = await Promise.race<MultiCloudMeshPlanResult | null>([
        planMultiCloudMeshDualGemini({
          fileId: body.sourceFileId,
          sourceUrl: body.sourceUrl,
          estimatedBytes: body.totalBytes,
          activePlatforms,
          driveFailureReason: 'browser_residential_push',
          hasOAuth: true
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800))
      ]);
      if (!aiPlan) aiWarning = 'Fast-path ingest active';
    } catch (err) {
      aiWarning = err instanceof GeminiManagerError ? `${err.code}: ${err.message}` : (err as Error)?.message;
    }
  }

  const manifest: MeshManifest = {
    meshId,
    sourceFileId: body.sourceFileId,
    sourceUrl: body.sourceUrl,
    title: body.title || 'Multi-Cloud Sharded Lecture',
    mimeType: body.mimeType || 'video/mp4',
    totalBytes: Number(body.totalBytes) || 0,
    pieceSize: Number(body.pieceSize) || MESH_PIECE_BYTES,
    totalPieces: Number(body.totalPieces) || 0,
    status: 'sharding',
    platformsUsed: activePlatforms.map((p) => p.id),
    pieceLocations: {},
    aiPlan,
    aiNote: aiWarning,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  await saveMeshManifest(cfg, manifest);
  return { manifest, aiPlan, aiWarning };
}

export async function handleIngestPiece(
  cfg: FirestoreEnvConfig,
  body: {
    meshId: string;
    pieceIndex: number;
    dataBase64: string;
  }
): Promise<{ ok: boolean; platforms: CloudPlatformId[] }> {
  const manifest = await loadMeshManifest(cfg, body.meshId);
  if (!manifest) {
    throw new Error('Mesh session not initialized');
  }
  const buf = Buffer.from(body.dataBase64, 'base64');
  const idx = Math.max(0, Math.floor(body.pieceIndex));
  const shouldStoreInFirestore = idx * MESH_PIECE_BYTES < FIRESTORE_MAX_INLINE_MESH_BYTES;
  const locs = await distributePieceAcrossFreePlatforms(
    cfg,
    manifest.meshId,
    idx,
    buf,
    shouldStoreInFirestore,
    manifest.aiPlan?.orderedPlatformIds
  );
  manifest.pieceLocations[String(idx)] = locs;
  const pSet = new Set<CloudPlatformId>(manifest.platformsUsed);
  for (const l of locs) pSet.add(l.platform);
  manifest.platformsUsed = Array.from(pSet);
  manifest.updatedAt = new Date().toISOString();
  MESH_MANIFEST_CACHE.set(manifest.meshId, manifest);

  return { ok: true, platforms: locs.map((l) => l.platform) };
}

export async function handleIngestComplete(
  cfg: FirestoreEnvConfig,
  body: { meshId: string; totalBytes?: number; totalPieces?: number }
): Promise<MeshManifest> {
  const manifest = await loadMeshManifest(cfg, body.meshId);
  if (!manifest) {
    throw new Error('Mesh session not found');
  }
  if (body.totalBytes && body.totalBytes > 0) manifest.totalBytes = body.totalBytes;
  if (body.totalPieces && body.totalPieces > 0) manifest.totalPieces = body.totalPieces;
  manifest.status = 'ready';
  manifest.updatedAt = new Date().toISOString();
  await saveMeshManifest(cfg, manifest);
  return manifest;
}

export function getShardJobProgress(meshIdOrFileId: string): MeshShardJobProgress | null {
  const clean = sanitizeMeshId(meshIdOrFileId);
  return (
    ACTIVE_SHARD_JOBS.get(clean) ||
    ACTIVE_SHARD_JOBS.get(makeMeshIdForFileId(clean)) ||
    null
  );
}

// ============================================================================
// HTTP 206 BYTE-RANGE MULTI-CLOUD PIECE STREAMER (/api/media/mesh-stream/:meshId)
// ============================================================================
function parseSimpleByteRange(rangeHeader: string | undefined): { start: number; end: number | null } | null {
  if (!rangeHeader) return null;
  const match = rangeHeader.trim().match(/^bytes=(\d+)-(\d*)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : null;
  if (!Number.isFinite(start) || start < 0) return null;
  if (end !== null && (!Number.isFinite(end) || end < start)) return null;
  return { start, end };
}

export async function handleMeshStreamRequest(
  cfg: FirestoreEnvConfig,
  req: Request,
  res: Response
): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, X-Mesh-Platforms');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const meshId = sanitizeMeshId(String(req.params.meshId || ''));
  if (!meshId || meshId.length < 4) {
    res.status(400).json({ error: 'Invalid mesh ID' });
    return;
  }

  const ctrl = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) ctrl.abort();
  };
  res.on('close', onClose);

  try {
    const manifest = await loadMeshManifest(cfg, meshId, ctrl.signal);
    if (!manifest || manifest.totalBytes <= 0 || manifest.totalPieces <= 0) {
      res.status(404).json({ error: 'mesh_not_found' });
      return;
    }

    if (req.method === 'HEAD') {
      res.status(200);
      res.setHeader('Content-Type', manifest.mimeType || 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(manifest.totalBytes));
      res.setHeader('X-Mesh-Platforms', manifest.platformsUsed.join(','));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.end();
      return;
    }

    const totalSize = manifest.totalBytes;
    const pieceSize = manifest.pieceSize || MESH_PIECE_BYTES;
    const incomingRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const parsedRange = parseSimpleByteRange(incomingRange);

    const startByte = parsedRange ? parsedRange.start : 0;
    if (startByte >= totalSize) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }

    const isFullStream = req.query.full === '1';
    const isOpenStartup = startByte === 0 && (!parsedRange || parsedRange.end === null);
    const maxSlice = isOpenStartup ? 3 * pieceSize : 16 * pieceSize;
    const requestedEnd =
      isFullStream && (!parsedRange || parsedRange.end === null)
        ? totalSize - 1
        : parsedRange && parsedRange.end !== null
        ? Math.min(totalSize - 1, parsedRange.end, isFullStream ? totalSize - 1 : startByte + maxSlice - 1)
        : Math.min(totalSize - 1, startByte + maxSlice - 1);

    if (isFullStream) {
      const responseLen = requestedEnd - startByte + 1;
      res.status(parsedRange ? 206 : 200);
      res.setHeader('Content-Type', manifest.mimeType || 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      if (parsedRange) {
        res.setHeader('Content-Range', `bytes ${startByte}-${requestedEnd}/${totalSize}`);
      }
      res.setHeader('Content-Length', String(responseLen));
      res.setHeader('X-Mesh-Platforms', manifest.platformsUsed.join(','));
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const startPieceIdx = Math.floor(startByte / pieceSize);
      const endPieceIdx = Math.min(manifest.totalPieces - 1, Math.floor(requestedEnd / pieceSize));
      for (let idx = startPieceIdx; idx <= endPieceIdx; idx++) {
        if (ctrl.signal.aborted || res.writableEnded) break;
        const buf = await readMeshPiece(cfg, manifest, idx, ctrl.signal);
        if (!buf) break;
        const pGlobalStart = idx * pieceSize;
        const sStart = Math.max(0, startByte - pGlobalStart);
        const sEnd = Math.min(buf.length - 1, requestedEnd - pGlobalStart);
        if (sEnd >= sStart && sStart < buf.length) {
          const outChunk = buf.subarray(sStart, sEnd + 1);
          const ok = res.write(outChunk);
          if (!ok && !res.writableEnded && !ctrl.signal.aborted) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      }
      res.off('close', onClose);
      if (!res.writableEnded) res.end();
      return;
    }

    const startIdx = Math.floor(startByte / pieceSize);
    const endIdx = Math.min(manifest.totalPieces - 1, Math.floor(requestedEnd / pieceSize));

    const indices: number[] = [];
    for (let i = startIdx; i <= endIdx; i++) indices.push(i);

    const buffers = await Promise.all(indices.map((idx) => readMeshPiece(cfg, manifest, idx, ctrl.signal)));

    const slices: Buffer[] = [];
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      const buf = buffers[i];
      if (!buf) {
        res.status(422).json({ error: 'mesh_piece_missing', pieceIndex: idx });
        return;
      }
      const pGlobalStart = idx * pieceSize;
      const pGlobalEnd = pGlobalStart + buf.length - 1;
      const sStart = Math.max(0, startByte - pGlobalStart);
      const sEnd = Math.min(buf.length - 1, requestedEnd - pGlobalStart);
      if (sEnd >= sStart && sStart < buf.length && pGlobalEnd >= startByte) {
        slices.push(buf.subarray(sStart, sEnd + 1));
      }
    }

    // Background read-ahead warm of the next 8 pieces + EOF moov pieces (on startup) into RAM LRU
    for (let ahead = 1; ahead <= 8; ahead++) {
      const nextIdx = endIdx + ahead;
      if (nextIdx < manifest.totalPieces && !getPieceFromRam(manifest.meshId, nextIdx)) {
        void readMeshPiece(cfg, manifest, nextIdx);
      }
    }
    if (startIdx === 0 && manifest.totalPieces > 3) {
      for (const eofIdx of [manifest.totalPieces - 2, manifest.totalPieces - 1]) {
        if (eofIdx > endIdx && !getPieceFromRam(manifest.meshId, eofIdx)) {
          void readMeshPiece(cfg, manifest, eofIdx);
        }
      }
    }

    const combined = Buffer.concat(slices);
    res.status(parsedRange || requestedEnd < totalSize - 1 ? 206 : 200);
    res.setHeader('Content-Type', manifest.mimeType || 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Range', `bytes ${startByte}-${startByte + combined.length - 1}/${totalSize}`);
    res.setHeader('Content-Length', String(combined.length));
    res.setHeader('X-Mesh-Platforms', manifest.platformsUsed.join(','));
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.off('close', onClose);
    res.end(combined);
  } catch {
    res.off('close', onClose);
    if (!res.headersSent) res.status(502).json({ error: 'mesh_stream_error' });
    else if (!res.writableEnded) res.end();
  }
}
