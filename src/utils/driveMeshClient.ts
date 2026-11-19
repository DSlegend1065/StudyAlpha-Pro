import { getAccessToken, unlockDriveAccessWithGoogle } from '../services/googleWorkspaceService';
import { extractGoogleDriveId, withStreamProxyBase } from './driveUtils';

export interface ShardMeshResult {
  ok: boolean;
  meshId: string;
  streamUrl: string;
  platformsUsed: string[];
  totalPieces: number;
  totalBytes: number;
  alreadySharded?: boolean;
  aiWarning?: string;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

/**
 * Slices a Google Drive or external MP4 video into multi-cloud pieces.
 * 1. Tries server-side streaming pull + Dual-Gemini multi-cloud replication.
 * 2. If Google Drive blocks the datacenter IP, automatically switches to Browser Residential IP
 *    OAuth range reading and uploads each piece cleanly to `/api/mesh/ingest-piece`.
 */
export async function shardVideoToMultiCloudMesh(opts: {
  url: string;
  fileId?: string;
  title?: string;
  allowInteractiveAuth?: boolean;
  onProgress?: (pct: number, message: string) => void;
}): Promise<ShardMeshResult> {
  const rawUrl = (opts.url || '').trim();
  const driveId = opts.fileId || extractGoogleDriveId(rawUrl) || undefined;

  opts.onProgress?.(5, 'Checking multi-cloud piece status...');

  if (driveId) {
    const statusResp = await fetch(
      withStreamProxyBase(`/api/media/mesh-status/${encodeURIComponent(driveId)}`)
    ).catch(() => null);
    if (statusResp?.ok) {
      const st = (await statusResp.json().catch(() => null)) as {
        exists?: boolean;
        status?: string;
        meshId?: string;
        streamUrl?: string;
        platformsUsed?: string[];
        totalPieces?: number;
        totalBytes?: number;
      } | null;
      if (st?.exists && st.status === 'ready' && st.streamUrl && st.meshId) {
        opts.onProgress?.(100, 'Already sliced and synced across Multi-Cloud Mesh!');
        return {
          ok: true,
          meshId: st.meshId,
          streamUrl: st.streamUrl,
          platformsUsed: st.platformsUsed || [],
          totalPieces: st.totalPieces || 0,
          totalBytes: st.totalBytes || 0,
          alreadySharded: true
        };
      }
    }
  }

  // Register ephemeral Drive OAuth session if signed in silently
  let token = await getAccessToken().catch(() => null);
  let sid: string | undefined;
  if (token) {
    const sessResp = await fetch(withStreamProxyBase('/api/media/gdrive-auth-session'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => null);
    if (sessResp?.ok) {
      const d = (await sessResp.json().catch(() => null)) as { sid?: string } | null;
      sid = d?.sid;
    }
  }

  opts.onProgress?.(14, 'Contacting Dual-Gemini Multi-Cloud Orchestrator...');

  const shardResp = await fetch(withStreamProxyBase('/api/mesh/shard-drive'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: rawUrl,
      fileId: driveId,
      title: opts.title,
      sid
    })
  });

  const shardJson = (await shardResp.json().catch(() => null)) as {
    ok?: boolean;
    needsBrowserPush?: boolean;
    fileId?: string;
    meshId?: string;
    streamUrl?: string;
    aiWarning?: string;
    message?: string;
    manifest?: {
      meshId: string;
      totalBytes: number;
      totalPieces: number;
      platformsUsed: string[];
    };
  } | null;

  if (shardResp.ok && shardJson?.ok && shardJson.streamUrl && shardJson.meshId) {
    opts.onProgress?.(
      100,
      `Sliced into ${shardJson.manifest?.totalPieces || 1} pieces across ${(shardJson.manifest?.platformsUsed || []).length} cloud hosts!`
    );
    return {
      ok: true,
      meshId: shardJson.meshId,
      streamUrl: shardJson.streamUrl,
      platformsUsed: shardJson.manifest?.platformsUsed || [],
      totalPieces: shardJson.manifest?.totalPieces || 0,
      totalBytes: shardJson.manifest?.totalBytes || 0,
      aiWarning: shardJson.aiWarning
    };
  }

  // If Cloud Run IP was blocked by Google Drive, perform Browser Residential IP OAuth Range Slicing!
  const targetDriveId = shardJson?.fileId || driveId;
  if (!shardJson?.needsBrowserPush || !targetDriveId) {
    throw new Error(shardJson?.message || 'Could not slice video into multi-cloud pieces.');
  }

  if (!token && opts.allowInteractiveAuth) {
    opts.onProgress?.(20, 'Authorize Google Drive once so your browser IP can slice pieces...');
    token = await unlockDriveAccessWithGoogle();
  }

  if (!token) {
    throw new Error(
      'Google Drive blocked server fetch. Click "Unlock / Authorize Google" first so your browser IP can slice & push MP4 pieces to Multi-Cloud.'
    );
  }

  opts.onProgress?.(25, 'Reading Drive MP4 metadata from browser IP...');
  const metaResp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetDriveId)}?fields=size,mimeType,name&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!metaResp.ok) {
    throw new Error(`Google Drive API returned HTTP ${metaResp.status} for this file.`);
  }
  const meta = (await metaResp.json()) as { size?: string; mimeType?: string; name?: string };
  const totalBytes = Number(meta.size || 0);
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    throw new Error('Could not determine MP4 byte size from Google Drive.');
  }

  const PIECE_BYTES = 337500;
  const totalPieces = Math.ceil(totalBytes / PIECE_BYTES);

  const initResp = await fetch(withStreamProxyBase('/api/mesh/ingest-init'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceFileId: targetDriveId,
      sourceUrl: rawUrl,
      title: opts.title || meta.name || 'Drive Lecture',
      mimeType: meta.mimeType || 'video/mp4',
      totalBytes,
      totalPieces,
      pieceSize: PIECE_BYTES
    })
  });
  const initData = (await initResp.json().catch(() => null)) as {
    ok?: boolean;
    meshId?: string;
    streamUrl?: string;
    platformsUsed?: string[];
    error?: string;
  } | null;

  if (!initResp.ok || !initData?.ok || !initData.meshId || !initData.streamUrl) {
    throw new Error(initData?.error || 'Could not initialize multi-cloud piece ingestion.');
  }

  const meshId = initData.meshId;
  const platformSet = new Set<string>(initData.platformsUsed || []);

  for (let idx = 0; idx < totalPieces; idx++) {
    const start = idx * PIECE_BYTES;
    const end = Math.min(totalBytes - 1, start + PIECE_BYTES - 1);
    const pct = Math.min(97, 28 + Math.round(((idx + 1) / totalPieces) * 69));
    opts.onProgress?.(
      pct,
      `Slicing piece ${idx + 1}/${totalPieces} & pushing to free-tier clouds...`
    );

    const pieceResp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetDriveId)}?alt=media&supportsAllDrives=true`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Range: `bytes=${start}-${end}`
        }
      }
    );
    if (!pieceResp.ok && pieceResp.status !== 206) {
      throw new Error(`Drive range read failed at piece ${idx} (HTTP ${pieceResp.status}).`);
    }
    const buf = new Uint8Array(await pieceResp.arrayBuffer());
    const b64 = uint8ArrayToBase64(buf);

    const pushResp = await fetch(withStreamProxyBase('/api/mesh/ingest-piece'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        meshId,
        pieceIndex: idx,
        dataBase64: b64
      })
    });
    if (!pushResp.ok) {
      throw new Error(`Multi-cloud piece upload failed at piece ${idx}.`);
    }
    const pushData = (await pushResp.json().catch(() => null)) as { platforms?: string[] } | null;
    for (const p of pushData?.platforms || []) platformSet.add(p);
  }

  const completeResp = await fetch(withStreamProxyBase('/api/mesh/ingest-complete'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ meshId, totalBytes, totalPieces })
  });
  const completeData = (await completeResp.json().catch(() => null)) as {
    ok?: boolean;
    streamUrl?: string;
    platformsUsed?: string[];
  } | null;

  opts.onProgress?.(
    100,
    `Completed ${totalPieces} pieces across ${platformSet.size} free-tier cloud hosts!`
  );

  return {
    ok: true,
    meshId,
    streamUrl: completeData?.streamUrl || initData.streamUrl,
    platformsUsed: completeData?.platformsUsed || Array.from(platformSet),
    totalPieces,
    totalBytes
  };
}

/**
 * Slices ANY local video file from the user's device into 337.5 KB pieces and uploads
 * them across all connected Multi-Cloud Mesh platforms (/api/mesh/ingest-init -> ingest-piece -> ingest-complete).
 * Supports full-length MP4/WebM/MOV lectures well beyond Firestore's 25 MB single-file cap.
 */
export async function shardLocalFileToMultiCloudMesh(opts: {
  file: File;
  title?: string;
  onProgress?: (pct: number, message: string) => void;
}): Promise<ShardMeshResult> {
  const { file, title, onProgress } = opts;
  const totalBytes = file.size;
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    throw new Error('Selected file is empty or unreadable.');
  }

  const PIECE_BYTES = 337500;
  const totalPieces = Math.max(1, Math.ceil(totalBytes / PIECE_BYTES));
  const cleanFileId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const mimeType =
    file.type && file.type.startsWith('video/')
      ? file.type
      : /\.webm$/i.test(file.name)
      ? 'video/webm'
      : 'video/mp4';

  onProgress?.(4, 'Initializing Dual-Gemini Multi-Cloud Mesh upload...');

  const initResp = await fetch(withStreamProxyBase('/api/mesh/ingest-init'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceFileId: cleanFileId,
      title: (title || file.name || 'Lecture Video').slice(0, 200),
      mimeType,
      totalBytes,
      totalPieces,
      pieceSize: PIECE_BYTES
    })
  });

  const initData = (await initResp.json().catch(() => null)) as {
    ok?: boolean;
    meshId?: string;
    streamUrl?: string;
    platformsUsed?: string[];
    error?: string;
  } | null;

  if (!initResp.ok || !initData?.ok || !initData.meshId || !initData.streamUrl) {
    throw new Error(initData?.error || 'Could not initialize Multi-Cloud piece upload.');
  }

  const meshId = initData.meshId;
  const platformSet = new Set<string>(initData.platformsUsed || []);
  let uploadedCount = 0;

  const uploadSinglePiece = async (idx: number) => {
    const start = idx * PIECE_BYTES;
    const end = Math.min(totalBytes, start + PIECE_BYTES);
    const sliceBlob = file.slice(start, end);
    const buf = new Uint8Array(await sliceBlob.arrayBuffer());
    const b64 = uint8ArrayToBase64(buf);

    const pushResp = await fetch(withStreamProxyBase('/api/mesh/ingest-piece'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        meshId,
        pieceIndex: idx,
        dataBase64: b64
      })
    });
    if (!pushResp.ok) {
      throw new Error(`Multi-cloud piece upload failed at piece ${idx + 1}/${totalPieces}.`);
    }
    const pushData = (await pushResp.json().catch(() => null)) as { platforms?: string[] } | null;
    for (const p of pushData?.platforms || []) platformSet.add(p);

    uploadedCount += 1;
    const pct = Math.min(97, 8 + Math.round((uploadedCount / totalPieces) * 89));
    onProgress?.(
      pct,
      `Slicing piece ${uploadedCount}/${totalPieces} across ${Math.max(1, platformSet.size)} free-tier cloud hosts...`
    );
  };

  // Upload in batches of 3 pieces in parallel for rapid throughput without saturating mobile bandwidth
  const CONCURRENCY = 3;
  for (let i = 0; i < totalPieces; i += CONCURRENCY) {
    const batch: Promise<void>[] = [];
    for (let j = i; j < Math.min(totalPieces, i + CONCURRENCY); j++) {
      batch.push(uploadSinglePiece(j));
    }
    await Promise.all(batch);
  }

  onProgress?.(98, 'Finalizing Multi-Cloud Mesh manifest...');
  const completeResp = await fetch(withStreamProxyBase('/api/mesh/ingest-complete'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ meshId, totalBytes, totalPieces })
  });
  const completeData = (await completeResp.json().catch(() => null)) as {
    ok?: boolean;
    streamUrl?: string;
    platformsUsed?: string[];
  } | null;

  onProgress?.(
    100,
    `Uploaded ${totalPieces} pieces across ${platformSet.size} free-tier cloud hosts!`
  );

  return {
    ok: true,
    meshId,
    streamUrl: completeData?.streamUrl || initData.streamUrl,
    platformsUsed: completeData?.platformsUsed || Array.from(platformSet),
    totalPieces,
    totalBytes
  };
}

