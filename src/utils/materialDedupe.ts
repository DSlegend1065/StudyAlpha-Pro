export interface DedupeCandidateLike {
  id?: string;
  title?: string;
  subjectId?: string;
  categoryFolderId?: string;
  subFolderId?: string;
  driveUrl?: string;
  pdfUrl?: string;
  thumbnailUrl?: string;
  type?: string;
  chapter?: string;
  description?: string;
  size?: string;
  orderIndex?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CanonicalMaterialKeys {
  subjectKey: string;
  trackKey: string;
  subFolderKey: string;
  bucketKey: string;
  mediaKey: string;
  normalizedTitle: string;
  bucketMediaKey: string;
  bucketTitleKey: string;
}

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'si',
  'feature',
  'pp',
  'usp',
  'confirm',
  'ticket',
  'resourcekey',
  'rk'
]);

const SCIENCE_SUBDISCIPLINES = new Set([
  'physics',
  'chemistry',
  'biology',
  'phy',
  'chem',
  'bio',
  'pcb'
]);

export function normalizeDedupeSubjectKey(rawSubjectId?: string | null): string {
  const clean = String(rawSubjectId || 'general')
    .trim()
    .toLowerCase()
    .replace(/^(aarambh|ar27|snf)[_-]/, '');
  if (!clean) return 'general';

  if (clean === 'maths' || clean === 'mathematics') return 'math';
  if (clean === 'social' || clean === 'social_science' || clean === 'social_studies') return 'sst';
  if (clean === 'mps') return 'mps_works';

  // Preserve batch prefix while collapsing standalone Physics/Chem/Bio into batch's Science subject
  let prefix = '';
  let rest = clean;
  if (clean.startsWith('abhay_')) {
    prefix = 'abhay_';
    rest = clean.slice(6);
  } else if (clean.startsWith('udaan_')) {
    prefix = 'udaan_';
    rest = clean.slice(6);
  } else if (clean.startsWith('p45_')) {
    prefix = 'p45_';
    rest = clean.slice(4);
  }

  if (rest === 'maths' || rest === 'mathematics') return `${prefix}math`;
  if (rest === 'social' || rest === 'social_science' || rest === 'social_studies') return `${prefix}sst`;
  if (SCIENCE_SUBDISCIPLINES.has(rest)) return `${prefix}science`;

  return `${prefix}${rest}`;
}

export function normalizeDedupeSubFolderKey(
  rawSubFolderId?: string | null,
  rawType?: string | null,
  primaryUrl?: string | null
): string {
  const sub = String(rawSubFolderId || '').trim().toLowerCase();
  const t = String(rawType || '').trim().toLowerCase();
  if (sub === 'corn' || sub === 'leaks') return 'lecture';
  if (sub === 'test') return 'qna';
  if (sub) return sub;

  if (t === 'photo') return 'photos';
  if (t === 'video') return 'lecture';
  if (t === 'link') return 'online_mcq';
  if (t === 'dpp' || t === 'acp' || t === 'module' || t === 'online_mcq') return t;
  if (t === 'questions') return 'dpp';

  const url = String(primaryUrl || '').trim();
  if (url && extractCanonicalYouTubeId(url)) return 'lecture';
  return 'notes';
}

export function normalizeDedupeTitle(rawTitle?: string | null): string {
  return String(rawTitle || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[-–—|:•·()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractCanonicalYouTubeId(rawUrl?: string | null): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = (parsed.pathname.split('/').filter(Boolean)[0] || '').trim();
      return /^[a-zA-Z0-9_-]{6,32}$/.test(id) ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = (parsed.searchParams.get('v') || '').trim();
      if (/^[a-zA-Z0-9_-]{6,32}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['embed', 'shorts', 'live', 'v'].includes(p));
      if (markerIdx !== -1 && parts[markerIdx + 1]) {
        const seg = parts[markerIdx + 1].trim();
        return /^[a-zA-Z0-9_-]{6,32}$/.test(seg) ? seg : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractCanonicalDriveFileId(rawUrl?: string | null): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;

  // Match /file/d/<ID> or /d/<ID>
  const pathMatch = raw.match(/\/(?:file\/d|d)\/([a-zA-Z0-9_-]{10,80})/);
  if (pathMatch?.[1]) return pathMatch[1];

  try {
    const parsed = new URL(raw, 'https://placeholder.local');
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    const idParam = (parsed.searchParams.get('id') || '').trim();
    const looksLikeDriveOrStream =
      host.includes('drive.google.com') ||
      host.includes('docs.google.com') ||
      host.includes('drive.usercontent.google.com') ||
      host.includes('workers.dev') ||
      path.includes('/api/drive/stream') ||
      path.includes('/api/pdf/stream') ||
      path === '/';
    if (looksLikeDriveOrStream && /^[a-zA-Z0-9_-]{10,80}$/.test(idParam)) {
      return idParam;
    }
  } catch {
    // Ignore parse failures
  }

  return null;
}

export function getCanonicalMediaKey(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('data:digest|')) {
    return trimmed;
  }

  if (trimmed.startsWith('data:')) {
    const prefix = trimmed.slice(0, 48).toLowerCase();
    const tail = trimmed.slice(-24);
    return `data:digest|${prefix}|${trimmed.length}|${tail}`;
  }

  const ytId = extractCanonicalYouTubeId(trimmed);
  if (ytId) {
    return `yt:${ytId}`;
  }

  const driveId = extractCanonicalDriveFileId(trimmed);
  if (driveId) {
    return `gdrive:${driveId}`;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    const keptParams: Array<[string, string]> = [];
    parsed.searchParams.forEach((value, key) => {
      const lowKey = key.toLowerCase();
      if (!TRACKING_QUERY_PARAMS.has(lowKey)) {
        keptParams.push([lowKey, value.trim()]);
      }
    });
    keptParams.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
    const qs = keptParams.map(([k, v]) => `${k}=${v}`).join('&');
    return `url:${host}${path}${qs ? `?${qs}` : ''}`;
  } catch {
    return `raw:${trimmed.toLowerCase()}`;
  }
}

export function getMaterialCanonicalKeys(mat: DedupeCandidateLike): CanonicalMaterialKeys {
  const primaryUrl = String(mat.driveUrl || mat.pdfUrl || '').trim();
  const subjectKey = normalizeDedupeSubjectKey(mat.subjectId);
  const trackKey = String(mat.categoryFolderId || '').trim().toLowerCase();
  const subFolderKey = normalizeDedupeSubFolderKey(mat.subFolderId, mat.type, primaryUrl);
  const bucketKey = `${subjectKey}|${trackKey}|${subFolderKey}`;
  const mediaKey = getCanonicalMediaKey(primaryUrl);
  const normalizedTitle = normalizeDedupeTitle(mat.title);

  return {
    subjectKey,
    trackKey,
    subFolderKey,
    bucketKey,
    mediaKey,
    normalizedTitle,
    bucketMediaKey: mediaKey ? `${bucketKey}|m:${mediaKey}` : '',
    bucketTitleKey: normalizedTitle ? `${bucketKey}|t:${normalizedTitle}` : ''
  };
}

export interface DuplicateCheckResult<T extends DedupeCandidateLike> {
  isDuplicate: boolean;
  matchType?: 'id' | 'media_url' | 'title';
  reason?: string;
  matchedItem?: T;
}

export function findDuplicateMatch<T extends DedupeCandidateLike>(
  candidate: DedupeCandidateLike,
  existingList: T[]
): DuplicateCheckResult<T> {
  const keys = getMaterialCanonicalKeys(candidate);
  const candidateId = String(candidate.id || '').trim();

  for (const item of existingList) {
    if (!item) continue;
    const itemId = String(item.id || '').trim();
    if (candidateId && itemId && candidateId === itemId) {
      return {
        isDuplicate: true,
        matchType: 'id',
        reason: `Material ID "${candidateId}" already exists.`,
        matchedItem: item
      };
    }

    const itemKeys = getMaterialCanonicalKeys(item);
    if (keys.bucketMediaKey && itemKeys.bucketMediaKey === keys.bucketMediaKey) {
      return {
        isDuplicate: true,
        matchType: 'media_url',
        reason: `Duplicate media link already exists as "${item.title || 'existing item'}" in this folder.`,
        matchedItem: item
      };
    }

    if (keys.bucketTitleKey && itemKeys.bucketTitleKey === keys.bucketTitleKey) {
      return {
        isDuplicate: true,
        matchType: 'title',
        reason: `A lecture/material titled "${item.title || candidate.title}" already exists in this folder.`,
        matchedItem: item
      };
    }
  }

  return { isDuplicate: false };
}

function scoreMaterialQuality(item: DedupeCandidateLike): number {
  let score = 0;
  if (item.thumbnailUrl && String(item.thumbnailUrl).trim()) score += 4;
  if (item.pdfUrl && item.driveUrl && item.pdfUrl !== item.driveUrl) score += 3;
  if (item.size && /^\d/.test(String(item.size).trim())) score += 2;
  if (item.chapter && String(item.chapter).trim() && !/general/i.test(String(item.chapter))) score += 1;
  if (typeof item.orderIndex === 'number') score += 1;
  return score;
}

function pickCanonicalWinner<T extends DedupeCandidateLike>(a: T, b: T): T {
  const scoreA = scoreMaterialQuality(a);
  const scoreB = scoreMaterialQuality(b);
  if (scoreA !== scoreB) return scoreA > scoreB ? a : b;

  const tsA = a.createdAt ? new Date(a.createdAt).getTime() : Number.MAX_SAFE_INTEGER;
  const tsB = b.createdAt ? new Date(b.createdAt).getTime() : Number.MAX_SAFE_INTEGER;
  const safeTsA = Number.isFinite(tsA) ? tsA : Number.MAX_SAFE_INTEGER;
  const safeTsB = Number.isFinite(tsB) ? tsB : Number.MAX_SAFE_INTEGER;
  if (safeTsA !== safeTsB) return safeTsA <= safeTsB ? a : b;

  return String(a.id || '').localeCompare(String(b.id || '')) <= 0 ? a : b;
}

/**
 * Collapses duplicate materials by canonical bucket+media URL and bucket+title.
 * Deterministically retains the richest/oldest record and preserves display order.
 */
export function deduplicateMaterialsList<T extends DedupeCandidateLike>(items: T[]): T[] {
  const { keep } = findDuplicateClusters(items);
  return keep;
}

/**
 * Groups duplicate entries and identifies which items to keep vs permanently delete.
 */
export function findDuplicateClusters<T extends DedupeCandidateLike>(items: T[]): {
  keep: T[];
  duplicatesToDelete: T[];
  clusterCount: number;
} {
  if (!Array.isArray(items) || items.length === 0) {
    return { keep: [], duplicatesToDelete: [], clusterCount: 0 };
  }

  const keepByPrimaryKey = new Map<string, number>();
  const mediaKeyToSlot = new Map<string, number>();
  const titleKeyToSlot = new Map<string, number>();
  const winners: T[] = [];
  const duplicatesToDelete: T[] = [];
  const duplicateSlots = new Set<number>();

  for (const item of items) {
    if (!item) continue;
    const itemId = String(item.id || '').trim();
    const keys = getMaterialCanonicalKeys(item);

    let existingSlot: number | undefined;
    if (itemId && keepByPrimaryKey.has(itemId)) {
      existingSlot = keepByPrimaryKey.get(itemId);
    }
    if (existingSlot === undefined && keys.bucketMediaKey && mediaKeyToSlot.has(keys.bucketMediaKey)) {
      existingSlot = mediaKeyToSlot.get(keys.bucketMediaKey);
    }
    if (existingSlot === undefined && keys.bucketTitleKey && titleKeyToSlot.has(keys.bucketTitleKey)) {
      existingSlot = titleKeyToSlot.get(keys.bucketTitleKey);
    }

    if (existingSlot !== undefined) {
      duplicateSlots.add(existingSlot);
      const currentWinner = winners[existingSlot];
      const nextWinner = pickCanonicalWinner(currentWinner, item);
      const loser = nextWinner === currentWinner ? item : currentWinner;
      if (loser && (!nextWinner.id || loser.id !== nextWinner.id)) {
        duplicatesToDelete.push(loser);
      }
      winners[existingSlot] = nextWinner;

      const winKeys = getMaterialCanonicalKeys(nextWinner);
      if (nextWinner.id) keepByPrimaryKey.set(String(nextWinner.id), existingSlot);
      if (winKeys.bucketMediaKey) mediaKeyToSlot.set(winKeys.bucketMediaKey, existingSlot);
      if (winKeys.bucketTitleKey) titleKeyToSlot.set(winKeys.bucketTitleKey, existingSlot);
    } else {
      const slot = winners.length;
      winners.push(item);
      if (itemId) keepByPrimaryKey.set(itemId, slot);
      if (keys.bucketMediaKey) mediaKeyToSlot.set(keys.bucketMediaKey, slot);
      if (keys.bucketTitleKey) titleKeyToSlot.set(keys.bucketTitleKey, slot);
    }
  }

  return {
    keep: winners,
    duplicatesToDelete,
    clusterCount: duplicateSlots.size
  };
}

export function compactDedupeUrl(rawUrl?: string | null): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.length > 2000) {
    return getCanonicalMediaKey(trimmed) || undefined;
  }
  return trimmed;
}

export function toCompactDedupeRecord(m: DedupeCandidateLike): DedupeCandidateLike {
  return {
    id: m.id,
    title: m.title,
    subjectId: m.subjectId,
    categoryFolderId: m.categoryFolderId,
    subFolderId: m.subFolderId,
    driveUrl: compactDedupeUrl(m.driveUrl),
    pdfUrl: compactDedupeUrl(m.pdfUrl),
    type: m.type,
    createdAt: m.createdAt
  };
}
