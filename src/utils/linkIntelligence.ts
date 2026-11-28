import { LiveClass, StudyMaterial, SubFolder, Subject } from '../types';
import {
  extractDriveFileId,
  extractYouTubeId,
  isDirectVideoFileUrl
} from './driveUtils';

export type RecognizedMediaKind =
  | 'video'
  | 'pdf'
  | 'photo'
  | 'folder'
  | 'classroom'
  | 'link';

export type DuplicateMatchConfidence = 'exact' | 'high';

export interface LinkFingerprint {
  rawUrl: string;
  cleanedUrl: string;
  isLikelyLink: boolean;
  providerLabel: string;
  mediaKind: RecognizedMediaKind;
  canonicalKey: string;
  extractedId: string | null;
  normalizedUrl: string;
  fileSlug: string | null;
  suggestedTitle: string | null;
}

export interface DuplicateMaterialMatch {
  material: StudyMaterial;
  confidence: DuplicateMatchConfidence;
  matchReason: string;
  locationLabel: string;
  isSameDestination: boolean;
}

export interface LinkAnalysisResult {
  fingerprint: LinkFingerprint;
  isDuplicate: boolean;
  hasExactDuplicate: boolean;
  matches: DuplicateMaterialMatch[];
}

export interface DuplicateLiveClassMatch {
  liveClass: LiveClass;
  confidence: DuplicateMatchConfidence;
  matchReason: string;
}

const NOISE_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'si',
  'usp',
  'sharing',
  'export',
  'confirm',
  'ref',
  'source',
  'feature',
  't',
  'time_continue',
  'authuser',
  'pli',
  'hl',
  'embedded',
  'dl',
  'raw',
  'rlkey',
  'st',
  'e',
  'ticket',
  'token',
  'cache',
  'cb',
  '_',
  'ts'
]);

const WRAPPER_URL_PARAMS = ['url', 'autoload', 'src', 'target', 'redirect', 'u'];

function sanitizeRawInput(input: string | undefined | null): string {
  if (!input) return '';
  const cleaned = input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'<(\s]+|["'>)\s]+$/g, '');

  if (!/^(https?:\/\/|cloudfile:\/\/|blob:|data:|\/|\.\/)/i.test(cleaned)) {
    const embedded = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
    if (embedded?.[0]) {
      return embedded[0].replace(/[),.;]+$/, '');
    }
  }
  return cleaned;
}

/**
 * Unwraps viewer/player wrapper URLs (Google viewerng, OnlinePlayer, proxy routes)
 * up to 2 levels deep so wrapped and unwrapped links match the exact same fingerprint.
 */
function unwrapNestedMediaUrl(raw: string, depth = 0): string {
  if (!raw || depth >= 2) return raw;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    const isKnownWrapper =
      ((host.includes('drive.google.com') || host.includes('docs.google.com')) &&
        (path.includes('viewerng') || path.includes('/gview') || path === '/viewer')) ||
      host.includes('onlineplayer.app') ||
      path.includes('/api/pdf/proxy') ||
      path.includes('/api/download');

    if (isKnownWrapper) {
      for (const key of WRAPPER_URL_PARAMS) {
        const inner = parsed.searchParams.get(key);
        if (inner && /^https?:\/\//i.test(inner.trim())) {
          return unwrapNestedMediaUrl(inner.trim(), depth + 1);
        }
      }
    }
  } catch {
    // Keep original if URL parsing fails
  }

  return trimmed;
}

function extractFileSlugAndTitle(urlStr: string): {
  fileSlug: string | null;
  suggestedTitle: string | null;
} {
  try {
    const parsed = new URL(urlStr.startsWith('http') ? urlStr : `https://local.invalid/${urlStr}`);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSeg = segments[segments.length - 1];
    if (!lastSeg) return { fileSlug: null, suggestedTitle: null };

    const decoded = decodeURIComponent(lastSeg).trim();
    if (!/\.[a-z0-9]{2,5}$/i.test(decoded)) {
      return { fileSlug: null, suggestedTitle: null };
    }

    const baseName = decoded.replace(/\.[^/.]+$/, '');
    // Ignore meaningless generic filenames
    if (/^(view|preview|download|file|index|watch|video|document|pdf|image|photo|media|stream)$/i.test(baseName)) {
      return { fileSlug: null, suggestedTitle: null };
    }

    const slug = decoded
      .toLowerCase()
      .replace(/[^a-z0-9.]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (slug.length < 6) {
      return { fileSlug: null, suggestedTitle: null };
    }

    const suggestedTitle = baseName
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());

    return {
      fileSlug: slug,
      suggestedTitle: suggestedTitle.length >= 3 ? suggestedTitle : null
    };
  } catch {
    return { fileSlug: null, suggestedTitle: null };
  }
}

function detectDirectMediaKind(url: string): RecognizedMediaKind {
  if (isDirectVideoFileUrl(url)) return 'video';
  if (/\.pdf(?:$|[?#&%])/i.test(url) || /%2f[^?]*\.pdf/i.test(url)) return 'pdf';
  if (/\.(png|jpe?g|webp|gif|avif|bmp|svg)(?:$|[?#&%])/i.test(url) || url.startsWith('data:image/')) {
    return 'photo';
  }
  return 'link';
}

function normalizeGenericUrl(raw: string): string {
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
    let pathname = decodeURIComponent(parsed.pathname)
      .replace(/\/{2,}/g, '/')
      .replace(/\/+$/, '');
    if (!pathname) pathname = '/';

    // Sort and strip noise tracking query params
    const keptParams: Array<[string, string]> = [];
    parsed.searchParams.forEach((val, key) => {
      const k = key.toLowerCase();
      if (!NOISE_QUERY_PARAMS.has(k) && val.trim() !== '') {
        keptParams.push([k, val.trim()]);
      }
    });
    keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

    const queryStr =
      keptParams.length > 0
        ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
        : '';

    return `${host}${pathname.toLowerCase()}${queryStr}`;
  } catch {
    return raw.trim().toLowerCase().replace(/^https?:\/\/(www\.|m\.)?/, '').replace(/\/+$/, '');
  }
}

/**
 * Checks if a user-entered string looks like a link or standalone Drive file ID
 * (useful in search bars so normal text searches don't trigger link recognition).
 */
export function looksLikeResourceLink(input: string | undefined | null): boolean {
  const cleaned = sanitizeRawInput(input);
  if (!cleaned || cleaned.length < 8) return false;
  if (/^(https?:\/\/|cloudfile:\/\/|www\.)/i.test(cleaned)) return true;
  if (/^\/api\/drive\/(stream|download)/i.test(cleaned)) return true;
  if (/(drive\.google\.com|docs\.google\.com|youtu\.be|youtube\.com|vimeo\.com|classroom\.google\.com|meet\.google\.com|dropbox\.com|onedrive\.live\.com|1drv\.ms|t\.me\/|workers\.dev)/i.test(cleaned)) {
    return true;
  }
  // Standalone Google Drive ID (25-80 url-safe chars, must contain at least one digit + letter, no spaces)
  if (/^[a-zA-Z0-9_-]{25,80}$/.test(cleaned) && /[a-zA-Z]/.test(cleaned) && /\d/.test(cleaned)) {
    return true;
  }
  return false;
}

/**
 * Computes an intelligent canonical fingerprint for any resource link.
 * Links pointing to the same underlying Drive file, YouTube video, Vimeo clip,
 * CloudFile, Classroom course, Meet room, or normalized web asset produce the
 * exact same `canonicalKey`.
 */
export function computeLinkFingerprint(rawInput: string | undefined | null): LinkFingerprint {
  const rawUrl = (rawInput || '').trim();
  const sanitized = sanitizeRawInput(rawUrl);

  if (!sanitized) {
    return {
      rawUrl,
      cleanedUrl: '',
      isLikelyLink: false,
      providerLabel: '',
      mediaKind: 'link',
      canonicalKey: '',
      extractedId: null,
      normalizedUrl: '',
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // Handle data URLs safely without storing giant keys
  if (sanitized.startsWith('data:')) {
    const head = sanitized.slice(0, 64);
    const tail = sanitized.slice(-32);
    const sig = `data:${sanitized.length}:${head}:${tail}`;
    return {
      rawUrl,
      cleanedUrl: sanitized,
      isLikelyLink: true,
      providerLabel: 'Embedded Photo',
      mediaKind: sanitized.startsWith('data:image/') ? 'photo' : 'link',
      canonicalKey: sig,
      extractedId: null,
      normalizedUrl: sig,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  const isLikelyLink = looksLikeResourceLink(sanitized);
  const unwrapped = unwrapNestedMediaUrl(sanitized);

  // 1. Uploaded App CloudFile (cloudfile://...)
  if (/^cloudfile:\/\//i.test(unwrapped)) {
    const withoutScheme = unwrapped.replace(/^cloudfile:\/\//i, '');
    const [rawId, queryPart] = withoutScheme.split('?');
    const fileId = (rawId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const qLower = (queryPart || '').toLowerCase();
    const mediaKind: RecognizedMediaKind =
      qLower.includes('type=video') || qLower.includes('mime=video')
        ? 'video'
        : qLower.includes('type=photo') || qLower.includes('mime=image')
        ? 'photo'
        : 'pdf';
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'App Cloud File',
      mediaKind,
      canonicalKey: `cloudfile:${fileId}`,
      extractedId: fileId,
      normalizedUrl: `cloudfile://${fileId}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 2. Google Drive Folder
  const driveFolderMatch = unwrapped.match(/\/folders\/([a-zA-Z0-9_-]{10,80})/i);
  if (driveFolderMatch?.[1]) {
    const folderId = driveFolderMatch[1];
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'Google Drive Folder',
      mediaKind: 'folder',
      canonicalKey: `gdrive-folder:${folderId}`,
      extractedId: folderId,
      normalizedUrl: `drive.google.com/drive/folders/${folderId}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 3. Google Drive / Docs / Sheets / Slides / Worker Stream / Local Proxy File ID
  const driveId = extractDriveFileId(unwrapped);
  const looksLikeDriveOrWorker =
    Boolean(driveId) &&
    (unwrapped.toLowerCase().includes('google.com') ||
      unwrapped.toLowerCase().includes('googleusercontent.com') ||
      unwrapped.toLowerCase().includes('workers.dev') ||
      unwrapped.toLowerCase().includes('/api/drive/') ||
      /^[a-zA-Z0-9_-]{25,80}$/.test(unwrapped));

  if (driveId && looksLikeDriveOrWorker) {
    const lower = unwrapped.toLowerCase();
    const providerLabel = lower.includes('docs.google.com/presentation')
      ? 'Google Slides'
      : lower.includes('docs.google.com/spreadsheets')
      ? 'Google Sheets'
      : lower.includes('docs.google.com/document')
      ? 'Google Docs'
      : lower.includes('workers.dev')
      ? 'Cloudflare Stream (Drive)'
      : 'Google Drive';

    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel,
      mediaKind: lower.includes('docs.google.com') ? 'pdf' : 'link',
      canonicalKey: `gdrive:${driveId}`,
      extractedId: driveId,
      normalizedUrl: `drive.google.com/file/d/${driveId}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 4. YouTube (watch, youtu.be, shorts, live, embed, nocookie)
  const ytId = extractYouTubeId(unwrapped);
  if (ytId) {
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'YouTube',
      mediaKind: 'video',
      canonicalKey: `youtube:${ytId}`,
      extractedId: ytId,
      normalizedUrl: `youtube.com/watch?v=${ytId}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 5. Vimeo
  const vimeoMatch = unwrapped.match(/(?:vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?|player\.vimeo\.com\/video\/)(\d{6,14})/i);
  if (vimeoMatch?.[1]) {
    const vimeoId = vimeoMatch[1];
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'Vimeo',
      mediaKind: 'video',
      canonicalKey: `vimeo:${vimeoId}`,
      extractedId: vimeoId,
      normalizedUrl: `vimeo.com/${vimeoId}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 6. Google Classroom Course
  const classroomMatch = unwrapped.match(/classroom\.google\.com\/(?:u\/\d+\/)?c\/([a-zA-Z0-9_-]{6,40})/i);
  if (classroomMatch?.[1]) {
    const courseId = classroomMatch[1];
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'Google Classroom',
      mediaKind: 'classroom',
      canonicalKey: `gclassroom:${courseId}`,
      extractedId: courseId,
      normalizedUrl: `classroom.google.com/c/${courseId}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 7. Google Meet
  const meetMatch = unwrapped.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  if (meetMatch?.[1]) {
    const meetCode = meetMatch[1].toLowerCase();
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'Google Meet',
      mediaKind: 'classroom',
      canonicalKey: `gmeet:${meetCode}`,
      extractedId: meetCode,
      normalizedUrl: `meet.google.com/${meetCode}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 8. Telegram post/message links
  const tgMatch = unwrapped.match(/(?:t\.me|telegram\.me)\/([a-zA-Z0-9_]+\/\d+|c\/\d+\/\d+)/i);
  if (tgMatch?.[1]) {
    const tgPath = tgMatch[1].toLowerCase();
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'Telegram',
      mediaKind: 'link',
      canonicalKey: `telegram:${tgPath}`,
      extractedId: tgPath,
      normalizedUrl: `t.me/${tgPath}`,
      fileSlug: null,
      suggestedTitle: null
    };
  }

  // 9. Dropbox shared file
  const dropboxMatch = unwrapped.match(/dropbox\.com\/(s|scl\/fi)\/([a-zA-Z0-9_-]+)/i);
  if (dropboxMatch?.[2]) {
    const dbxId = dropboxMatch[2];
    const { fileSlug, suggestedTitle } = extractFileSlugAndTitle(unwrapped);
    return {
      rawUrl,
      cleanedUrl: unwrapped,
      isLikelyLink: true,
      providerLabel: 'Dropbox',
      mediaKind: detectDirectMediaKind(unwrapped),
      canonicalKey: `dropbox:${dbxId}`,
      extractedId: dbxId,
      normalizedUrl: normalizeGenericUrl(unwrapped),
      fileSlug,
      suggestedTitle
    };
  }

  // 10. Direct / Generic Web Link
  const normalizedUrl = normalizeGenericUrl(unwrapped);
  const mediaKind = detectDirectMediaKind(unwrapped);
  const { fileSlug, suggestedTitle } = extractFileSlugAndTitle(unwrapped);

  const providerLabel =
    mediaKind === 'pdf'
      ? 'Direct PDF Link'
      : mediaKind === 'video'
      ? 'Direct Video Link'
      : mediaKind === 'photo'
      ? 'Direct Image Link'
      : 'Web Link';

  return {
    rawUrl,
    cleanedUrl: unwrapped,
    isLikelyLink,
    providerLabel,
    mediaKind,
    canonicalKey: isLikelyLink ? `url:${normalizedUrl}` : '',
    extractedId: null,
    normalizedUrl,
    fileSlug,
    suggestedTitle
  };
}

export function formatMaterialLocation(
  material: StudyMaterial,
  subjects: Subject[],
  subFolders: SubFolder[]
): string {
  const subjectObj = subjects.find((s) => s.id === material.subjectId);
  const subjectTitle =
    subjectObj?.title ||
    (material.subjectId === 'exclusive_content'
      ? 'Exclusive Content'
      : material.subjectId);

  const subId = material.subFolderId || 'notes';
  const subObj = subFolders.find((sf) => sf.id === subId);
  const subTitle =
    material.subjectId === 'exclusive_content' && subId === 'lecture'
      ? 'Resources'
      : subObj?.title || subId;

  if (material.subjectId === 'exclusive_content' && material.categoryFolderId) {
    const catLabel = material.categoryFolderId === 'leaks' ? 'Leaks' : 'Vault';
    return `${subjectTitle} → ${catLabel} → ${subTitle}`;
  }

  return `${subjectTitle} → ${subTitle}`;
}

export interface LinkAnalysisOptions {
  excludeMaterialId?: string;
  targetSubjectId?: string;
  targetSubFolderId?: string;
  includeExclusive?: boolean;
}

/**
 * Intelligently scans the provided link against all saved study materials.
 * Detects duplicates across different URL variations of the same file/video
 * (e.g. Drive /view vs /preview vs /uc?export=download vs Worker stream URL,
 * YouTube watch vs youtu.be vs shorts vs embed, tracking params, etc.).
 */
export function analyzeLinkAgainstMaterials(
  inputUrl: string | undefined | null,
  materials: StudyMaterial[],
  subjects: Subject[],
  subFolders: SubFolder[],
  options: LinkAnalysisOptions = {}
): LinkAnalysisResult {
  const fingerprint = computeLinkFingerprint(inputUrl);

  if (!fingerprint.isLikelyLink || !fingerprint.canonicalKey) {
    return {
      fingerprint,
      isDuplicate: false,
      hasExactDuplicate: false,
      matches: []
    };
  }

  const {
    excludeMaterialId,
    targetSubjectId,
    targetSubFolderId,
    includeExclusive = true
  } = options;

  const matches: DuplicateMaterialMatch[] = [];
  const seenIds = new Set<string>();

  for (const mat of materials) {
    if (!mat || !mat.id) continue;
    if (excludeMaterialId && mat.id === excludeMaterialId) continue;
    if (!includeExclusive && mat.subjectId?.startsWith('exclusive_')) continue;

    // Collect all candidate URLs stored on this material
    const candidateUrls = [mat.driveUrl, mat.pdfUrl]
      .map((u) => (u || '').trim())
      .filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx);

    let matchedConfidence: DuplicateMatchConfidence | null = null;
    let matchReason = '';

    for (const storedUrl of candidateUrls) {
      const storedFp = computeLinkFingerprint(storedUrl);
      if (!storedFp.canonicalKey) continue;

      // Exact canonical identity match (same Drive File ID, YouTube Video ID, CloudFile ID, etc.)
      if (storedFp.canonicalKey === fingerprint.canonicalKey) {
        matchedConfidence = 'exact';
        if (fingerprint.canonicalKey.startsWith('gdrive:')) {
          matchReason = 'Same Google Drive File ID';
        } else if (fingerprint.canonicalKey.startsWith('gdrive-folder:')) {
          matchReason = 'Same Google Drive Folder';
        } else if (fingerprint.canonicalKey.startsWith('youtube:')) {
          matchReason = 'Same YouTube Video';
        } else if (fingerprint.canonicalKey.startsWith('vimeo:')) {
          matchReason = 'Same Vimeo Video';
        } else if (fingerprint.canonicalKey.startsWith('cloudfile:')) {
          matchReason = 'Same Uploaded Cloud File';
        } else if (fingerprint.canonicalKey.startsWith('dropbox:')) {
          matchReason = 'Same Dropbox File';
        } else if (fingerprint.canonicalKey.startsWith('telegram:')) {
          matchReason = 'Same Telegram Link';
        } else if (storedUrl.trim().toLowerCase() === fingerprint.rawUrl.toLowerCase()) {
          matchReason = 'Exact Same Link';
        } else {
          matchReason = 'Same Normalized Link';
        }
        break;
      }

      // Secondary high-confidence match: same direct filename slug (e.g. same PDF mirrored on another URL)
      if (
        fingerprint.fileSlug &&
        storedFp.fileSlug &&
        fingerprint.fileSlug === storedFp.fileSlug
      ) {
        matchedConfidence = 'high';
        matchReason = `Matching File Name (${fingerprint.fileSlug})`;
      }
    }

    if (matchedConfidence && !seenIds.has(mat.id)) {
      seenIds.add(mat.id);
      const isSameDestination = Boolean(
        targetSubjectId &&
          mat.subjectId === targetSubjectId &&
          (!targetSubFolderId || (mat.subFolderId || 'notes') === targetSubFolderId)
      );

      matches.push({
        material: mat,
        confidence: matchedConfidence,
        matchReason,
        locationLabel: formatMaterialLocation(mat, subjects, subFolders),
        isSameDestination
      });
    }
  }

  // Sort exact matches first, then same-destination matches first
  matches.sort((a, b) => {
    if (a.confidence !== b.confidence) {
      return a.confidence === 'exact' ? -1 : 1;
    }
    if (a.isSameDestination !== b.isSameDestination) {
      return a.isSameDestination ? -1 : 1;
    }
    return 0;
  });

  return {
    fingerprint,
    isDuplicate: matches.length > 0,
    hasExactDuplicate: matches.some((m) => m.confidence === 'exact'),
    matches
  };
}

/**
 * Checks whether a live class Classroom / Meet link is already scheduled/live.
 * Ignores the generic root placeholder `https://classroom.google.com`.
 */
export function findDuplicateLiveClasses(
  inputUrl: string | undefined | null,
  classes: LiveClass[]
): DuplicateLiveClassMatch[] {
  const fp = computeLinkFingerprint(inputUrl);
  if (!fp.isLikelyLink || !fp.canonicalKey) return [];

  // Skip generic default Classroom homepage URL
  if (
    fp.normalizedUrl === 'classroom.google.com/' ||
    fp.normalizedUrl === 'classroom.google.com' ||
    fp.normalizedUrl === 'meet.google.com/' ||
    fp.normalizedUrl === 'meet.google.com'
  ) {
    return [];
  }

  const matches: DuplicateLiveClassMatch[] = [];
  for (const cls of classes) {
    const urls = [cls.classroomUrl, cls.meetUrl].filter(Boolean) as string[];
    for (const u of urls) {
      const storedFp = computeLinkFingerprint(u);
      if (storedFp.canonicalKey && storedFp.canonicalKey === fp.canonicalKey) {
        matches.push({
          liveClass: cls,
          confidence: 'exact',
          matchReason: fp.canonicalKey.startsWith('gclassroom:')
            ? 'Same Google Classroom Course'
            : fp.canonicalKey.startsWith('gmeet:')
            ? 'Same Google Meet Link'
            : 'Same Class Link'
        });
        break;
      }
    }
  }
  return matches;
}

/**
 * Checks if a local file being uploaded from the user's device matches
 * an already-added material by normalized title & formatted file size.
 */
export function findDuplicateByFileMetadata(
  fileName: string,
  formattedSize: string,
  materials: StudyMaterial[],
  subjects: Subject[],
  subFolders: SubFolder[]
): DuplicateMaterialMatch[] {
  const cleanTitle = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (cleanTitle.length < 3) return [];

  const normSize = formattedSize.trim().toLowerCase();
  const matches: DuplicateMaterialMatch[] = [];

  for (const mat of materials) {
    const matTitle = (mat.title || '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const matSize = (mat.size || '').trim().toLowerCase();
    if (matTitle === cleanTitle && (!normSize || !matSize || matSize === normSize)) {
      matches.push({
        material: mat,
        confidence: matSize === normSize && normSize ? 'exact' : 'high',
        matchReason:
          matSize === normSize && normSize
            ? `Same File Name & Size (${formattedSize})`
            : 'Same File Title',
        locationLabel: formatMaterialLocation(mat, subjects, subFolders),
        isSameDestination: false
      });
    }
  }

  return matches;
}
