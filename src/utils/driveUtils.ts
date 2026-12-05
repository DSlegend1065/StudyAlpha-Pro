import {
  getStoredWorkerBaseUrl,
  normalizeAndValidateWorkerUrl
} from '../services/streamingConfigService';

export type ResolvedMediaType =
  | 'gdrive'
  | 'cloudfile'
  | 'video'
  | 'youtube'
  | 'external'
  | 'document';

export interface ResolvedUrlInfo {
  type: ResolvedMediaType;
  viewerUrl?: string;
  directStreamUrl?: string;
  openInNativeUrl: string;
  originalUrl: string;
  providerLabel?: string;
  canEmbed: boolean;
  fileId?: string;
  resourceKey?: string;
  isFolder?: boolean;
}

export function sanitizeInputUrl(input: string): string {
  let cleaned = (input || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'<(\s]+|["'>)\s]+$/g, '');
  if (!cleaned) return '';
  if (!/^(https?:\/\/|cloudfile:\/\/|blob:|data:|mailto:|tel:|\/|\.\/)/i.test(cleaned)) {
    const embeddedUrlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
    if (embeddedUrlMatch?.[0]) {
      cleaned = embeddedUrlMatch[0].replace(/[),.;]+$/, '');
    } else {
      const bareHostMatch = cleaned.match(
        /(?:www\.)?(?:youtube\.com|youtube-nocookie\.com|m\.youtube\.com|music\.youtube\.com|youtu\.be|drive\.google\.com|docs\.google\.com|meet\.google\.com|classroom\.google\.com|forms\.gle|t\.me|telegram\.me|wa\.me|bit\.ly|tinyurl\.com|mega\.nz|dropbox\.com|onedrive\.live\.com|zoom\.us|pw\.live|ncert\.nic\.in)\/[^\s"'<>]+/i
      );
      if (bareHostMatch?.[0]) {
        return `https://${bareHostMatch[0].replace(/[),.;]+$/, '')}`;
      }
      if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s"'<>]*)?$/i.test(cleaned) && !/^[a-zA-Z0-9_-]{25,80}$/.test(cleaned)) {
        return `https://${cleaned.replace(/[),.;]+$/, '')}`;
      }
    }
  }
  return cleaned;
}

export function normalizeYouTubeUrl(url: string | undefined | null): string | null {
  const ytId = extractYouTubeId(url);
  if (!ytId) return null;
  const startSec = extractYouTubeStartSeconds(url);
  return startSec > 0
    ? `https://www.youtube.com/watch?v=${ytId}&t=${startSec}s`
    : `https://www.youtube.com/watch?v=${ytId}`;
}

/**
 * Builds the Cloudflare Worker streaming URL for a Google Drive file ID when a valid workerBaseUrl is configured.
 * Returns empty string if no workerBaseUrl is configured so streams cleanly route via `/api/drive/stream`.
 */
export function buildWorkerStreamUrl(
  workerBaseUrl: string | undefined | null,
  fileId: string,
  resourceKey?: string
): string {
  const cleanId = (fileId || '').trim();
  const targetBase = (workerBaseUrl || '').trim();
  if (!cleanId || !targetBase) return '';
  const check = normalizeAndValidateWorkerUrl(targetBase);
  if (!check.valid || !check.normalized) return '';
  const rkParam = resourceKey ? `&rk=${encodeURIComponent(resourceKey.trim())}` : '';
  return `${check.normalized}/?id=${encodeURIComponent(cleanId)}${rkParam}`;
}

/**
 * Direct Google Drive download URL used by the VLC external media player bridge.
 */
export function buildDirectDriveDownloadUrl(
  fileId: string,
  resourceKey?: string
): string {
  const cleanId = encodeURIComponent((fileId || '').trim());
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey.trim())}` : '';
  return `https://drive.usercontent.google.com/download?id=${cleanId}&export=download&confirm=t${rkParam}`;
}

/**
 * One-tap Android Intent URI that launches VLC directly with the Google Drive video stream.
 */
export function buildAndroidVlcIntentUrl(
  fileId: string,
  resourceKey?: string
): string {
  const cleanId = encodeURIComponent((fileId || '').trim());
  const rkParam = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey.trim())}` : '';
  return `intent://drive.usercontent.google.com/download?id=${cleanId}&export=download&confirm=t${rkParam}#Intent;scheme=https;package=org.videolan.vlc;type=video/*;end`;
}

/**
 * One-tap Desktop VLC protocol URL (`vlc://https://...`).
 */
export function buildDesktopVlcProtocolUrl(
  fileId: string,
  resourceKey?: string
): string {
  return `vlc://${buildDirectDriveDownloadUrl(fileId, resourceKey)}`;
}

export const ONLINE_PLAYER_CLOUD_URL = 'https://onlineplayer.app/en/cloud-player';

/**
 * Builds an embeddable OnlinePlayer URL (`https://onlineplayer.app/en/player?autoload=...&theme=dark`)
 * for a direct media URL (never pass OAuth tokens in third-party query strings).
 */
export function buildOnlinePlayerEmbedUrl(
  mediaUrl: string,
  theme: 'dark' | 'light' = 'dark'
): string {
  const cleanUrl = (mediaUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return ONLINE_PLAYER_CLOUD_URL;
  }
  const params = new URLSearchParams();
  params.set('autoload', cleanUrl);
  params.set('theme', theme);
  return `https://onlineplayer.app/en/player?${params.toString()}`;
}

/**
 * Builds the OnlinePlayer URL for a Google Drive file:
 * - mode 'cloud': embeds `https://onlineplayer.app/en/cloud-video-player` directly
 * - mode 'autoload': embeds `https://onlineplayer.app/en/player?autoload=<streamUrl>&theme=dark`
 */
export function buildOnlinePlayerDriveUrl(
  fileId: string,
  options?: {
    workerBaseUrl?: string | null;
    resourceKey?: string;
    mode?: 'cloud' | 'autoload';
    theme?: 'dark' | 'light';
  }
): string {
  if (options?.mode === 'cloud') {
    return ONLINE_PLAYER_CLOUD_URL;
  }
  const cleanId = (fileId || '').trim();
  if (!cleanId) return ONLINE_PLAYER_CLOUD_URL;
  const workerStream = options?.workerBaseUrl
    ? buildWorkerStreamUrl(options.workerBaseUrl, cleanId, options.resourceKey)
    : '';
  const targetMediaUrl = workerStream || buildDirectDriveDownloadUrl(cleanId, options?.resourceKey);
  return buildOnlinePlayerEmbedUrl(targetMediaUrl, options?.theme || 'dark');
}

export function buildDriveProxyStreamUrl(
  fileId: string,
  resourceKey?: string,
  ticket?: string
): string {
  const cleanId = (fileId || '').trim();
  if (!cleanId) return '';
  const params = new URLSearchParams({ id: cleanId });
  if (resourceKey && resourceKey.trim()) {
    params.set('rk', resourceKey.trim());
  }
  if (ticket && ticket.trim()) {
    params.set('ticket', ticket.trim());
  }
  return `/api/drive/stream?${params.toString()}`;
}

export function buildDirectGoogleDriveMediaUrl(
  fileId: string,
  resourceKey?: string
): string {
  const storedWorker = getStoredWorkerBaseUrl();
  if (storedWorker) {
    return buildWorkerStreamUrl(storedWorker, fileId, resourceKey);
  }
  return buildDriveProxyStreamUrl(fileId, resourceKey);
}

export function getDirectGoogleDriveStreamUrl(
  url: string | undefined | null,
  workerBaseUrl?: string
): string | null {
  if (!url) return null;
  const fileId = extractDriveFileId(url);
  if (!fileId) return null;
  const rk = extractGoogleDriveResourceKey(url) || undefined;
  const resolvedBase = workerBaseUrl ?? getStoredWorkerBaseUrl();
  if (resolvedBase) {
    const streamUrl = buildWorkerStreamUrl(resolvedBase, fileId, rk);
    return streamUrl || null;
  }
  return buildDriveProxyStreamUrl(fileId, rk);
}

export function isDirectVideoFileUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = sanitizeInputUrl(url);
  if (raw.startsWith('blob:') || raw.startsWith('data:video/')) return true;
  if (raw.startsWith('cloudfile://') && (/[?&]type=video/i.test(raw) || /[?&]mime=video/i.test(raw))) {
    return true;
  }
  if (/\.(mp4|webm|m4v|mov|ogg|ogv|m3u8|mkv|ts|avi|3gp|flv)(?:$|[?#&%])/i.test(raw)) {
    return true;
  }
  if (/[?&](?:mime|content[-_]?type)=video(?:%2f|\/)/i.test(raw)) {
    return true;
  }
  return false;
}

export function isDirectDocumentFileUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = sanitizeInputUrl(url);
  if (!raw) return false;
  if (raw.startsWith('cloudfile://') && (/[?&]type=pdf/i.test(raw) || /[?&]mime=application(?:%2f|\/)pdf/i.test(raw))) {
    return true;
  }
  if (/^https?:\/\/(?:drive|docs)\.google\.com\/(?:viewerng\/viewer|gview|viewer)/i.test(raw)) {
    return true;
  }
  if (/^https?:\/\/docs\.google\.com\/(?:document|spreadsheets|presentation)\//i.test(raw)) {
    return true;
  }
  if (/\.(pdf|docx?|pptx?|xlsx?|rtf|txt|odt|ods|odp)(?:$|[?#&%])/i.test(raw) || /%2f[^?]*\.pdf/i.test(raw)) {
    return true;
  }
  if (/[?&](?:mime|content[-_]?type)=application(?:%2f|\/)pdf/i.test(raw)) {
    return true;
  }
  return false;
}

export function resolveMediaUrl(url: string | undefined | null): ResolvedUrlInfo {
  if (!url) {
    return {
      type: 'document',
      openInNativeUrl: '',
      originalUrl: '',
      canEmbed: false
    };
  }

  const raw = sanitizeInputUrl(url);

  // Standalone Google Drive ID match (25-80 chars)
  if (/^[a-zA-Z0-9_-]{25,80}$/.test(raw)) {
    return {
      type: 'gdrive',
      fileId: raw,
      directStreamUrl: buildDirectGoogleDriveMediaUrl(raw),
      viewerUrl: `https://drive.google.com/file/d/${raw}/preview`,
      openInNativeUrl: `https://drive.google.com/file/d/${raw}/view`,
      originalUrl: raw,
      providerLabel: 'Cloud Media',
      canEmbed: true
    };
  }

  // Google Drive Folder matcher
  const driveFolderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,80})/i);
  if (driveFolderMatch && driveFolderMatch[1]) {
    const folderId = driveFolderMatch[1];
    return {
      type: 'gdrive',
      fileId: folderId,
      viewerUrl: '',
      openInNativeUrl: `https://drive.google.com/drive/folders/${folderId}`,
      originalUrl: raw,
      providerLabel: 'Cloud Folder',
      canEmbed: false,
      isFolder: true
    };
  }

  // Direct Google Drive v3 API alt=media URL
  const driveApiMatch = raw.match(/googleapis\.com\/drive\/v3\/files\/([a-zA-Z0-9_-]{10,80})/i);
  if (driveApiMatch && driveApiMatch[1]) {
    const id = driveApiMatch[1];
    const rkMatch = raw.match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
    const resourceKey = rkMatch?.[1] || undefined;
    return {
      type: 'gdrive',
      fileId: id,
      resourceKey,
      directStreamUrl: buildDirectGoogleDriveMediaUrl(id, resourceKey),
      viewerUrl: `https://drive.google.com/file/d/${id}/preview`,
      openInNativeUrl: `https://drive.google.com/file/d/${id}/view`,
      originalUrl: raw,
      providerLabel: 'Cloud Stream',
      canEmbed: true
    };
  }

  // Explicit Google Drive / Docs file links
  let driveId: string | null = null;
  let googleDocKind: 'file' | 'document' | 'spreadsheets' | 'presentation' = 'file';
  const driveFileMatch = raw.match(
    /\/(file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,80})/i
  );
  if (driveFileMatch && driveFileMatch[2]) {
    const matchedKind = driveFileMatch[1].toLowerCase();
    if (
      matchedKind === 'document' ||
      matchedKind === 'spreadsheets' ||
      matchedKind === 'presentation'
    ) {
      googleDocKind = matchedKind;
    }
    driveId = driveFileMatch[2];
  } else {
    const driveMobileMatch = raw.match(/\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]{10,80})/i);
    if (driveMobileMatch && driveMobileMatch[1]) {
      driveId = driveMobileMatch[1];
    } else {
      const genericSlashDMatch = raw.match(/\/d\/([a-zA-Z0-9_-]{25,80})/i);
      if (genericSlashDMatch?.[1] && !raw.toLowerCase().includes('/folders/')) {
        driveId = genericSlashDMatch[1];
      } else {
        const driveQueryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,80})/i);
        if (
          driveQueryMatch &&
          driveQueryMatch[1] &&
          (raw.toLowerCase().includes('google.com') ||
            raw.toLowerCase().includes('googleusercontent.com') ||
            raw.toLowerCase().includes('drive.google'))
        ) {
          driveId = driveQueryMatch[1];
        }
      }
    }
  }

  if (driveId) {
    const rkMatch = raw.match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
    const resourceKey = rkMatch?.[1] || undefined;
    const rkPreviewQuery = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : '';
    const previewUrl =
      googleDocKind === 'file'
        ? `https://drive.google.com/file/d/${driveId}/preview${rkPreviewQuery}`
        : `https://docs.google.com/${googleDocKind}/d/${driveId}/preview${rkPreviewQuery}`;
    const openNativeUrl =
      googleDocKind === 'file'
        ? `https://drive.google.com/file/d/${driveId}/view${rkPreviewQuery}`
        : `https://docs.google.com/${googleDocKind}/d/${driveId}/view${rkPreviewQuery}`;

    return {
      type: 'gdrive',
      fileId: driveId,
      resourceKey,
      directStreamUrl:
        googleDocKind === 'file' ? buildDirectGoogleDriveMediaUrl(driveId, resourceKey) : undefined,
      viewerUrl: previewUrl,
      openInNativeUrl: openNativeUrl,
      originalUrl: raw,
      providerLabel: 'Cloud Media',
      canEmbed: true
    };
  }

  // YouTube video matcher (supports watch, live, shorts, youtu.be, youtube-nocookie, attribution_link, music, mobile)
  const ytId = extractYouTubeId(raw);
  if (ytId) {
    const startSec = extractYouTubeStartSeconds(raw);
    return {
      type: 'youtube',
      fileId: ytId,
      viewerUrl: buildYouTubeEmbedUrl(ytId, { startSec, autoplay: true }),
      openInNativeUrl:
        startSec > 0
          ? `https://www.youtube.com/watch?v=${ytId}&t=${startSec}s`
          : `https://www.youtube.com/watch?v=${ytId}`,
      originalUrl: raw,
      providerLabel: 'YouTube',
      canEmbed: true
    };
  }

  // Uploaded App Cloud File (cloudfile://...)
  if (raw.startsWith('cloudfile://')) {
    const withoutScheme = raw.replace(/^cloudfile:\/\//i, '');
    const [rawFileId] = withoutScheme.split('?');
    const fileId = rawFileId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const isCloudVideo =
      /[?&]type=video/i.test(raw) || /[?&]mime=video/i.test(decodeURIComponent(raw));
    const isCloudPhotoOrPdf =
      /[?&]type=(photo|pdf)/i.test(raw) ||
      /[?&]mime=(image|application\/pdf)/i.test(decodeURIComponent(raw));

    return {
      type: isCloudVideo ? 'video' : isCloudPhotoOrPdf ? 'document' : 'cloudfile',
      fileId,
      directStreamUrl: isCloudVideo ? raw : undefined,
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Cloud Archive',
      canEmbed: true
    };
  }

  // Direct HTML5 video URL (.mp4, .webm, .mov, blob:, etc.)
  if (isDirectVideoFileUrl(raw)) {
    return {
      type: 'video',
      directStreamUrl: raw,
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Direct Video',
      canEmbed: true
    };
  }

  // Already a Google Drive native viewer URL
  if (/^https?:\/\/(?:drive|docs)\.google\.com\/(?:viewerng\/viewer|gview|viewer)/i.test(raw)) {
    return {
      type: 'document',
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Document Viewer',
      canEmbed: true
    };
  }

  // Direct PDF or Web Document -> Google Drive Native PDF Reader
  const isPdf = /\.pdf(?:$|[?#&%])/i.test(raw) || /%2f[^?]*\.pdf/i.test(raw);
  if (isPdf) {
    const pdfViewerUrl = /^https?:\/\//i.test(raw)
      ? `https://drive.google.com/viewerng/viewer?embedded=true&url=${encodeURIComponent(raw)}`
      : raw;
    return {
      type: 'document',
      viewerUrl: pdfViewerUrl,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'PDF Reader',
      canEmbed: true
    };
  }

  return {
    type: 'external',
    viewerUrl: undefined,
    openInNativeUrl: raw,
    originalUrl: raw,
    providerLabel: 'External Link',
    canEmbed: false
  };
}

function matchYouTubeVideoIdString(candidate: string): string | null {
  if (!candidate) return null;
  const patterns = [
    /(?:^|[/:.])youtu\.be\/([a-zA-Z0-9_-]{11})(?:$|[?&#/])/i,
    /(?:youtube\.com|youtube-nocookie\.com)\/(?:embed|v|e|vi|shorts|live)\/([a-zA-Z0-9_-]{11})(?:$|[?&#/])/i,
    /(?:youtube\.com|youtube-nocookie\.com)\/watch(?:\.php)?\?(?:[^#]*&)?v=([a-zA-Z0-9_-]{11})(?:$|[&#/])/i,
    /(?:youtube\.com|youtube-nocookie\.com)\/(?:[^?#]+\/)?\?(?:[^#]*&)?(?:v|vi)=([a-zA-Z0-9_-]{11})(?:$|[&#/])/i,
    /img\.youtube\.com\/vi\/([a-zA-Z0-9_-]{11})\//i,
    /i\.ytimg\.com\/vi\/([a-zA-Z0-9_-]{11})\//i
  ];
  for (const re of patterns) {
    const m = candidate.match(re);
    if (m?.[1] && /^[a-zA-Z0-9_-]{11}$/.test(m[1])) {
      return m[1];
    }
  }
  return null;
}

export function extractYouTubeId(url: string | undefined | null): string | null {
  if (!url) return null;
  const raw = sanitizeInputUrl(url);
  const direct = matchYouTubeVideoIdString(raw);
  if (direct) return direct;

  // Handle URL-encoded wrappers such as youtube.com/attribution_link?u=%2Fwatch%3Fv%3D... or redirect ?q=
  if (raw.includes('%')) {
    try {
      const decodedOnce = decodeURIComponent(raw);
      const fromDecoded = matchYouTubeVideoIdString(decodedOnce);
      if (fromDecoded) return fromDecoded;
      if (decodedOnce.includes('%')) {
        const decodedTwice = decodeURIComponent(decodedOnce);
        const fromDoubleDecoded = matchYouTubeVideoIdString(decodedTwice);
        if (fromDoubleDecoded) return fromDoubleDecoded;
      }
    } catch {}
  }

  return null;
}

export function extractYouTubeStartSeconds(url: string | undefined | null): number {
  if (!url) return 0;
  const raw = sanitizeInputUrl(url);
  const timeMatch = raw.match(/[?&#](?:t|start|time_continue)=([0-9hms]+)/i);
  if (!timeMatch?.[1]) return 0;
  const token = timeMatch[1].toLowerCase();
  if (/^\d+$/.test(token)) {
    const num = parseInt(token, 10);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }
  const hms = token.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!hms) return 0;
  const h = parseInt(hms[1] || '0', 10);
  const m = parseInt(hms[2] || '0', 10);
  const s = parseInt(hms[3] || '0', 10);
  const total = h * 3600 + m * 60 + s;
  return Number.isFinite(total) && total > 0 ? total : 0;
}

export function buildYouTubeEmbedUrl(
  ytId: string,
  options?: { nocookie?: boolean; startSec?: number; autoplay?: boolean }
): string {
  const cleanId = (ytId || '').trim();
  if (!cleanId) return '';
  const host = options?.nocookie ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    enablejsapi: '1'
  });
  if (options?.autoplay) {
    params.set('autoplay', '1');
  }
  if (options?.startSec && options.startSec > 0) {
    params.set('start', String(Math.floor(options.startSec)));
  }
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)) {
    params.set('origin', window.location.origin);
  }
  return `${host}/embed/${encodeURIComponent(cleanId)}?${params.toString()}`;
}

/**
 * Cleanly extracts a Google Drive FILE_ID from any URL format:
 * - /file/d/ID/view or /preview
 * - /open?id=ID or /uc?id=ID
 * - googleapis.com/drive/v3/files/ID
 * - Standalone raw Google Drive ID string
 */
export function extractDriveFileId(url: string | undefined | null): string | null {
  if (!url) return null;
  const raw = sanitizeInputUrl(url);
  if (!raw) return null;

  if (/^[a-zA-Z0-9_-]{25,80}$/.test(raw)) {
    return raw;
  }

  const resolved = resolveMediaUrl(raw);
  if (resolved.type === 'gdrive' && !resolved.isFolder && resolved.fileId) {
    return resolved.fileId;
  }

  if (/\/folders\//i.test(raw)) {
    return null;
  }

  const standardPattern = raw.match(/(?:\/d\/|id=|files\/)([a-zA-Z0-9_-]{25,})/i);
  if (standardPattern?.[1]) return standardPattern[1];

  const openIdMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,80})/i);
  if (openIdMatch?.[1]) return openIdMatch[1];

  return null;
}

export function extractGoogleDriveId(url: string | undefined | null): string | null {
  return extractDriveFileId(url);
}

export function getYouTubeThumbnail(
  url: string | undefined | null,
  quality: 'maxres' | 'mq' | 'hq' = 'maxres'
): string | null {
  const id = extractYouTubeId(url);
  if (!id) return null;
  if (quality === 'maxres') return `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  if (quality === 'mq') return `https://img.youtube.com/vi/${id}/mqdefault.jpg`;
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function extractGoogleDriveResourceKey(url: string | undefined | null): string | null {
  if (!url) return null;
  const match = url.match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
  return match?.[1] || null;
}

export function getGoogleDriveThumbnail(
  url: string | undefined | null,
  size: string = 'w800'
): string | null {
  const id = extractGoogleDriveId(url);
  if (!id) return null;
  return `https://drive.google.com/thumbnail?id=${id}&sz=${size}`;
}

export function getGoogleDriveAltThumbnail(url: string | undefined | null): string | null {
  const id = extractGoogleDriveId(url);
  if (!id) return null;
  return `https://lh3.googleusercontent.com/d/${id}=w640`;
}

export function getAutoLectureThumbnail(url: string | undefined | null): string | null {
  if (!url) return null;
  const yt = getYouTubeThumbnail(url, 'hq');
  if (yt) return yt;
  const gdrive = getGoogleDriveThumbnail(url, 'w800');
  if (gdrive) return gdrive;
  return null;
}

export function isGoogleDriveUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase().trim();
  return (
    lower.includes('drive.google.com') ||
    lower.includes('docs.google.com') ||
    lower.includes('googleapis.com/drive/v3/files/')
  );
}

export function toEmbeddableDriveUrl(
  url: string | undefined | null,
  forceGoogleDrivePdfReader = false
): string {
  if (!url) return '';
  const raw = sanitizeInputUrl(url);
  if (!raw) return '';
  const resolved = resolveMediaUrl(raw);
  if (resolved.isFolder) return '';
  if (resolved.type === 'gdrive' && resolved.viewerUrl) {
    return resolved.viewerUrl;
  }
  if (resolved.type === 'document' && resolved.viewerUrl) {
    return resolved.viewerUrl;
  }
  if (
    forceGoogleDrivePdfReader &&
    isDirectDocumentFileUrl(raw) &&
    /^https?:\/\//i.test(raw) &&
    !/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(raw)
  ) {
    return `https://drive.google.com/viewerng/viewer?embedded=true&url=${encodeURIComponent(raw)}`;
  }
  return resolved.viewerUrl || '';
}

export function toNativeGoogleDriveReaderUrl(url: string | undefined | null): string {
  if (!url) return '';
  const raw = url.trim();
  const resolved = resolveMediaUrl(raw);
  if (resolved.type === 'gdrive' && resolved.openInNativeUrl) {
    return resolved.openInNativeUrl;
  }
  if (/^https?:\/\//i.test(raw) && !/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(raw)) {
    return `https://drive.google.com/viewerng/viewer?url=${encodeURIComponent(raw)}`;
  }
  return resolved.openInNativeUrl || raw;
}
