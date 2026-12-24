import {
  getStoredWorkerBaseUrl,
  normalizeAndValidateWorkerUrl
} from '../services/streamingConfigService';

export type ResolvedMediaType =
  | 'gdrive'
  | 'proton'
  | 'cloudfile'
  | 'video'
  | 'hls'
  | 'audio'
  | 'image'
  | 'youtube'
  | 'embed'
  | 'external'
  | 'document';

export const PROTON_DRIVE_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=me.proton.android.drive';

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

const DANGEROUS_SCHEME_REGEX = /^(?:javascript|vbscript|file|filesystem|about):/i;
const DANGEROUS_DATA_REGEX = /^data:(?!image\/(?:png|jpe?g|webp|gif|avif|bmp|ico);base64,|audio\/|video\/)/i;

/**
 * Checks whether a URL is a safe http/https URL (blocks javascript:, vbscript:, data:text/html, etc.).
 */
export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || DANGEROUS_SCHEME_REGEX.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeInputUrl(input: string): string {
  let cleaned = (input || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!cleaned) return '';

  // Support pasting raw HTML <iframe src="...">, <video src="...">, or <a href="..."> snippets
  const htmlUrlMatch =
    cleaned.match(/<(?:iframe|video|audio|source|embed)\b[^>]*\bsrc=["']([^"']+)["']/i) ||
    cleaned.match(/<a\b[^>]*\bhref=["']([^"']+)["']/i);
  if (htmlUrlMatch?.[1]) {
    cleaned = htmlUrlMatch[1].trim();
  }

  // Support pasting Markdown links [title](https://...) anywhere in the input
  const mdLinkMatch = cleaned.match(/\[[^\]]*\]\(([^)\s]+)\)/);
  if (mdLinkMatch?.[1]) {
    cleaned = mdLinkMatch[1].trim();
  }

  cleaned = cleaned.replace(/^["'<(\s]+|["'>)\s]+$/g, '');
  if (!cleaned) return '';

  // Explicitly block unsafe script/file/html-data schemes
  if (DANGEROUS_SCHEME_REGEX.test(cleaned) || DANGEROUS_DATA_REGEX.test(cleaned)) {
    return '';
  }

  // Upgrade protocol-relative URLs (//cdn.example.com/video.mp4)
  if (cleaned.startsWith('//') && cleaned.length > 4) {
    cleaned = `https:${cleaned}`;
  }

  if (!/^(https?:\/\/|cloudfile:\/\/|blob:|data:|mailto:|tel:|\/|\.\/)/i.test(cleaned)) {
    const embeddedUrlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
    if (embeddedUrlMatch?.[0]) {
      cleaned = embeddedUrlMatch[0].replace(/[),.;]+$/, '');
    } else {
      const bareHostMatch = cleaned.match(
        /(?:www\.)?(?:youtube\.com|youtube-nocookie\.com|m\.youtube\.com|music\.youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|dailymotion\.com|dai\.ly|loom\.com|streamable\.com|wistia\.com|twitch\.tv|clips\.twitch\.tv|rumble\.com|bilibili\.com|archive\.org|ok\.ru|vk\.com|drive\.google\.com|docs\.google\.com|drive\.proton\.me|proton\.me\/drive|meet\.google\.com|classroom\.google\.com|forms\.gle|forms\.office\.com|forms\.microsoft\.com|forms\.cloud\.microsoft|quizizz\.com|wayground\.com|kahoot\.it|play\.kahoot\.it|wordwall\.net|quizlet\.com|typeform\.com|jotform\.com|menti\.com|mentimeter\.com|blooket\.com|play\.blooket\.com|testbook\.com|toppr\.com|vedantu\.com|byjus\.com|padlet\.com|liveworksheets\.com|t\.me|telegram\.me|wa\.me|bit\.ly|tinyurl\.com|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|1drv\.ms|mega\.nz|dropbox\.com|dl\.dropboxusercontent\.com|onedrive\.live\.com|app\.box\.com|pixeldrain\.com|terabox\.com|1024terabox\.com|teraboxapp\.com|github\.com|raw\.githubusercontent\.com|gitlab\.com|canva\.com|figma\.com|desmos\.com|geogebra\.org|codepen\.io|scribd\.com|slideshare\.net|arxiv\.org|zoom\.us|pw\.live|nexttoppers\.com|ncert\.nic\.in|imgur\.com|i\.imgur\.com|open\.spotify\.com|soundcloud\.com)(?:\/[^\s"'<>]*|\?[^\s"'<>]*|#[^\s"'<>]*)/i
      );
      if (bareHostMatch?.[0]) {
        return `https://${bareHostMatch[0].replace(/[),.;]+$/, '')}`;
      }
      if (
        /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:]\d{2,5})?(?:[/?#][^\s"'<>]*)?$/i.test(cleaned) &&
        !/^[a-zA-Z0-9_-]{25,80}$/.test(cleaned)
      ) {
        return `https://${cleaned.replace(/[),.;]+$/, '')}`;
      }
    }
  }

  if (DANGEROUS_SCHEME_REGEX.test(cleaned) || DANGEROUS_DATA_REGEX.test(cleaned)) {
    return '';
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
 * Converts popular cloud/code share URLs (Dropbox, GitHub blob, GitLab blob, PixelDrain, arXiv)
 * into their direct binary/raw media URLs so native video, audio, image, and PDF readers work seamlessly.
 */
export function normalizeCloudStorageDirectUrl(raw: string): string {
  if (!raw || !/^https?:\/\//i.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();

    // Dropbox share links -> direct raw stream
    if (host === 'www.dropbox.com' || host === 'dropbox.com') {
      if (
        parsed.pathname.startsWith('/s/') ||
        parsed.pathname.startsWith('/scl/fi/') ||
        parsed.pathname.startsWith('/sh/')
      ) {
        parsed.searchParams.delete('dl');
        parsed.searchParams.set('raw', '1');
        return parsed.toString();
      }
    }

    // GitHub blob -> raw.githubusercontent.com
    if (host === 'github.com' || host === 'www.github.com') {
      const ghMatch = parsed.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
      if (ghMatch) {
        return `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3]}`;
      }
    }

    // GitLab blob -> raw
    if (host === 'gitlab.com' || host === 'www.gitlab.com') {
      if (parsed.pathname.includes('/-/blob/')) {
        parsed.pathname = parsed.pathname.replace('/-/blob/', '/-/raw/');
        return parsed.toString();
      }
    }

    // PixelDrain file page -> direct API file endpoint
    if (host === 'pixeldrain.com' || host === 'www.pixeldrain.com') {
      const pdMatch = parsed.pathname.match(/^\/u\/([a-zA-Z0-9_-]+)/);
      if (pdMatch?.[1]) {
        return `https://pixeldrain.com/api/file/${pdMatch[1]}`;
      }
    }

    // arXiv abstract -> direct PDF
    if (host === 'arxiv.org' || host === 'www.arxiv.org') {
      const arxivMatch = parsed.pathname.match(/^\/abs\/([a-zA-Z0-9._/-]+?)(?:\.pdf)?$/i);
      if (arxivMatch?.[1]) {
        return `https://arxiv.org/pdf/${arxivMatch[1]}.pdf`;
      }
    }
  } catch {
    // keep raw if URL parsing fails
  }
  return raw;
}

export function isProtonDriveUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = sanitizeInputUrl(url);
  if (!raw || !/^https?:\/\//i.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'drive.proton.me' || host.endsWith('.drive.proton.me')) {
      return true;
    }
    if (host === 'proton.me' && parsed.pathname.toLowerCase().startsWith('/drive')) {
      return true;
    }
    return false;
  } catch {
    return /^https?:\/\/drive\.proton\.me\//i.test(raw);
  }
}

export function extractProtonDriveShareId(url: string | undefined | null): string | null {
  if (!isProtonDriveUrl(url)) return null;
  const raw = sanitizeInputUrl(url || '');
  const shareMatch = raw.match(/\/urls\/([a-zA-Z0-9_-]{4,64})/i);
  if (shareMatch?.[1]) return shareMatch[1];
  const nodeMatch = raw.match(/\/shares\/([a-zA-Z0-9_-]{4,64})/i);
  return nodeMatch?.[1] || null;
}

export function isShortenedUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const host = new URL(sanitizeInputUrl(url)).hostname.toLowerCase().replace(/^www\./, '');
    return [
      'bit.ly',
      'tinyurl.com',
      't.co',
      'goo.gl',
      'rb.gy',
      'is.gd',
      'cutt.ly',
      'ow.ly',
      'shorturl.at',
      'rebrand.ly',
      'tiny.cc',
      '1drv.ms',
      's.id',
      'v.gd',
      'buff.ly',
      'lnkd.in'
    ].includes(host);
  } catch {
    return false;
  }
}

export function isHlsStreamUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = sanitizeInputUrl(url);
  if (!raw) return false;
  return (
    /\.m3u8(?:$|[?#&%])/i.test(raw) ||
    /%2em3u8(?:$|[?#&%])/i.test(raw) ||
    /[?&](?:format|type|ext)=m3u8(?:$|&)/i.test(raw) ||
    /[?&]mime=application(?:%2f|\/)(?:vnd\.apple\.mpegurl|x-mpegurl)/i.test(raw)
  );
}

export function isDirectAudioFileUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = normalizeCloudStorageDirectUrl(sanitizeInputUrl(url));
  if (!raw) return false;
  if (raw.startsWith('data:audio/')) return true;
  if (/\.(mp3|wav|m4a|aac|flac|opus|weba|oga|wma)(?:$|[?#&%])/i.test(raw)) return true;
  if (/[?&](?:mime|content[-_]?type)=audio(?:%2f|\/)/i.test(raw)) return true;
  return false;
}

export function isDirectImageFileUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = normalizeCloudStorageDirectUrl(sanitizeInputUrl(url));
  if (!raw) return false;
  if (raw.startsWith('data:image/')) return true;
  if (
    raw.startsWith('cloudfile://') &&
    (/[?&]type=photo/i.test(raw) || /[?&]mime=image/i.test(raw))
  ) {
    return true;
  }
  if (/\.(jpe?g|png|webp|gif|avif|bmp|svg|ico)(?:$|[?#&%])/i.test(raw)) return true;
  if (/[?&](?:mime|content[-_]?type)=image(?:%2f|\/)/i.test(raw)) return true;
  if (/^https?:\/\/(?:i\.imgur\.com|i\.ibb\.co|i\.postimg\.cc)\//i.test(raw)) return true;
  return false;
}

export function isOfficeDocumentUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = normalizeCloudStorageDirectUrl(sanitizeInputUrl(url));
  if (!raw) return false;
  return /\.(docx?|pptx?|xlsx?|rtf|odt|ods|odp)(?:$|[?#&%])/i.test(raw);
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
  const raw = normalizeCloudStorageDirectUrl(sanitizeInputUrl(url));
  if (raw.startsWith('blob:') || raw.startsWith('data:video/')) return true;
  if (
    raw.startsWith('cloudfile://') &&
    (/[?&]type=video/i.test(raw) || /[?&]mime=video/i.test(raw))
  ) {
    return true;
  }
  if (/\.(mp4|webm|m4v|mov|ogg|ogv|m3u8|mkv|ts|avi|3gp|flv|mpeg|mpg)(?:$|[?#&%])/i.test(raw)) {
    return true;
  }
  if (/[?&](?:mime|content[-_]?type)=video(?:%2f|\/)/i.test(raw)) {
    return true;
  }
  return false;
}

export function isDirectDocumentFileUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = normalizeCloudStorageDirectUrl(sanitizeInputUrl(url));
  if (!raw) return false;
  if (
    raw.startsWith('cloudfile://') &&
    (/[?&]type=pdf/i.test(raw) || /[?&]mime=application(?:%2f|\/)pdf/i.test(raw))
  ) {
    return true;
  }
  if (/^https?:\/\/(?:drive|docs)\.google\.com\/(?:viewerng\/viewer|gview|viewer)/i.test(raw)) {
    return true;
  }
  if (/^https?:\/\/docs\.google\.com\/(?:document|spreadsheets|presentation)\//i.test(raw)) {
    return true;
  }
  if (
    /\.(pdf|docx?|pptx?|xlsx?|rtf|txt|odt|ods|odp)(?:$|[?#&%])/i.test(raw) ||
    /%2f[^?]*\.pdf/i.test(raw)
  ) {
    return true;
  }
  if (/[?&](?:mime|content[-_]?type)=application(?:%2f|\/)pdf/i.test(raw)) {
    return true;
  }
  return false;
}

function resolveKnownPlatformEmbed(raw: string): ResolvedUrlInfo | null {
  if (!/^https?:\/\//i.test(raw)) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;

  // YouTube Playlists (when no single video ID was matched)
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const listId = parsed.searchParams.get('list');
    if (listId && /^[a-zA-Z0-9_-]{8,80}$/.test(listId)) {
      return {
        type: 'embed',
        fileId: listId,
        viewerUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}&rel=0`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'YouTube Playlist',
        canEmbed: true
      };
    }
  }

  // Vimeo (vimeo.com/123456, vimeo.com/123456/hash, player.vimeo.com/video/123456)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeoMatch =
      path.match(/^\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|album\/\d+\/video\/|ondemand\/[^/]+\/)?(\d{6,14})(?:\/([a-zA-Z0-9]{6,20}))?/i);
    if (vimeoMatch?.[1]) {
      const id = vimeoMatch[1];
      const hash = vimeoMatch[2] || parsed.searchParams.get('h') || '';
      const hParam = hash ? `?h=${encodeURIComponent(hash)}&autoplay=1` : '?autoplay=1';
      return {
        type: 'embed',
        fileId: id,
        viewerUrl: `https://player.vimeo.com/video/${id}${hParam}`,
        openInNativeUrl: `https://vimeo.com/${id}${hash ? `/${hash}` : ''}`,
        originalUrl: raw,
        providerLabel: 'Vimeo',
        canEmbed: true
      };
    }
  }

  // Dailymotion (dailymotion.com/video/x..., dai.ly/x..., geo.dailymotion.com/player.html?video=x...)
  if (host === 'dailymotion.com' || host === 'dai.ly' || host === 'geo.dailymotion.com') {
    const dmId =
      parsed.searchParams.get('video') ||
      (host === 'dai.ly' ? path.match(/^\/([a-zA-Z0-9]{4,16})/)?.[1] : null) ||
      path.match(/\/(?:video|embed\/video)\/([a-zA-Z0-9]{4,16})/i)?.[1];
    if (dmId) {
      return {
        type: 'embed',
        fileId: dmId,
        viewerUrl: `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(dmId)}`,
        openInNativeUrl: `https://www.dailymotion.com/video/${dmId}`,
        originalUrl: raw,
        providerLabel: 'Dailymotion',
        canEmbed: true
      };
    }
  }

  // Loom (loom.com/share/{id}, loom.com/embed/{id})
  if (host === 'loom.com') {
    const loomMatch = path.match(/^\/(?:share|embed)\/([a-zA-Z0-9]{16,40})/i);
    if (loomMatch?.[1]) {
      const id = loomMatch[1];
      return {
        type: 'embed',
        fileId: id,
        viewerUrl: `https://www.loom.com/embed/${id}`,
        openInNativeUrl: `https://www.loom.com/share/${id}`,
        originalUrl: raw,
        providerLabel: 'Loom',
        canEmbed: true
      };
    }
  }

  // Streamable (streamable.com/{id}, streamable.com/e/{id})
  if (host === 'streamable.com') {
    const stMatch = path.match(/^\/(?:e\/|o\/)?([a-zA-Z0-9]{4,16})(?:\/|$)/i);
    if (stMatch?.[1]) {
      const id = stMatch[1];
      return {
        type: 'embed',
        fileId: id,
        viewerUrl: `https://streamable.com/e/${id}`,
        openInNativeUrl: `https://streamable.com/${id}`,
        originalUrl: raw,
        providerLabel: 'Streamable',
        canEmbed: true
      };
    }
  }

  // Wistia (*.wistia.com/medias/{id}, fast.wistia.net/embed/iframe/{id})
  if (host.endsWith('wistia.com') || host.endsWith('wistia.net')) {
    const wMatch = path.match(/\/(?:medias|embed\/iframe)\/([a-zA-Z0-9]{6,20})/i);
    if (wMatch?.[1]) {
      const id = wMatch[1];
      return {
        type: 'embed',
        fileId: id,
        viewerUrl: `https://fast.wistia.net/embed/iframe/${id}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Wistia',
        canEmbed: true
      };
    }
  }

  // Twitch (videos & clips)
  if (host === 'twitch.tv' || host === 'm.twitch.tv' || host === 'clips.twitch.tv') {
    const parentHost =
      typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : 'localhost';
    const videoMatch = path.match(/^\/videos\/(\d+)/i);
    if (videoMatch?.[1]) {
      return {
        type: 'embed',
        fileId: videoMatch[1],
        viewerUrl: `https://player.twitch.tv/?video=${encodeURIComponent(videoMatch[1])}&parent=${encodeURIComponent(parentHost)}&autoplay=false`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Twitch',
        canEmbed: true
      };
    }
    const clipMatch =
      host === 'clips.twitch.tv'
        ? path.match(/^\/([a-zA-Z0-9_-]{8,80})/)
        : path.match(/\/clip\/([a-zA-Z0-9_-]{8,80})/i);
    if (clipMatch?.[1]) {
      return {
        type: 'embed',
        fileId: clipMatch[1],
        viewerUrl: `https://clips.twitch.tv/embed?clip=${encodeURIComponent(clipMatch[1])}&parent=${encodeURIComponent(parentHost)}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Twitch Clip',
        canEmbed: true
      };
    }
  }

  // Bilibili (bilibili.com/video/BV...)
  if (host === 'bilibili.com' || host === 'm.bilibili.com') {
    const bvMatch = path.match(/\/video\/(BV[a-zA-Z0-9]+)/i);
    if (bvMatch?.[1]) {
      return {
        type: 'embed',
        fileId: bvMatch[1],
        viewerUrl: `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvMatch[1])}&high_quality=1&autoplay=0`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Bilibili',
        canEmbed: true
      };
    }
  }

  // Bunny Stream / Cloudflare Stream / Rumble embed / OK.ru / Archive.org
  if (host === 'iframe.mediadelivery.net' && path.startsWith('/embed/')) {
    return {
      type: 'embed',
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Bunny Stream',
      canEmbed: true
    };
  }
  if (host === 'watch.cloudflarestream.com' || host.endsWith('.cloudflarestream.com')) {
    const cfMatch = path.match(/^\/([a-f0-9]{32})/i);
    if (cfMatch?.[1]) {
      return {
        type: 'embed',
        fileId: cfMatch[1],
        viewerUrl: `https://iframe.videodelivery.net/${cfMatch[1]}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Cloudflare Stream',
        canEmbed: true
      };
    }
  }
  if (host === 'rumble.com' && path.startsWith('/embed/')) {
    return {
      type: 'embed',
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Rumble',
      canEmbed: true
    };
  }
  if (host === 'ok.ru') {
    const okMatch = path.match(/^\/(?:video|videoembed)\/(\d+)/i);
    if (okMatch?.[1]) {
      return {
        type: 'embed',
        fileId: okMatch[1],
        viewerUrl: `https://ok.ru/videoembed/${okMatch[1]}`,
        openInNativeUrl: `https://ok.ru/video/${okMatch[1]}`,
        originalUrl: raw,
        providerLabel: 'OK Video',
        canEmbed: true
      };
    }
  }
  if (host === 'archive.org') {
    const archMatch = path.match(/^\/(?:details|embed)\/([a-zA-Z0-9._-]+)/i);
    if (archMatch?.[1]) {
      return {
        type: 'embed',
        fileId: archMatch[1],
        viewerUrl: `https://archive.org/embed/${archMatch[1]}`,
        openInNativeUrl: `https://archive.org/details/${archMatch[1]}`,
        originalUrl: raw,
        providerLabel: 'Archive.org',
        canEmbed: true
      };
    }
  }

  // MEGA.nz file -> embed player
  if (host === 'mega.nz' || host === 'mega.co.nz') {
    const megaMatch = raw.match(/mega\.nz\/(?:file|embed)\/([a-zA-Z0-9_-]+(?:#[a-zA-Z0-9_-]+)?)/i);
    if (megaMatch?.[1]) {
      return {
        type: 'embed',
        fileId: megaMatch[1],
        viewerUrl: `https://mega.nz/embed/${megaMatch[1]}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'MEGA',
        canEmbed: true
      };
    }
  }

  // Box.com shared link -> embed
  if (host === 'app.box.com' || host.endsWith('.box.com')) {
    const boxMatch = path.match(/^\/(?:s|embed\/s)\/([a-zA-Z0-9]+)/i);
    if (boxMatch?.[1]) {
      return {
        type: 'embed',
        fileId: boxMatch[1],
        viewerUrl: `https://app.box.com/embed/s/${boxMatch[1]}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Box',
        canEmbed: true
      };
    }
  }

  // OneDrive embed links
  if (host === 'onedrive.live.com' && (path.startsWith('/embed') || parsed.searchParams.has('resid'))) {
    const embedUrl = path.startsWith('/embed')
      ? raw
      : raw.replace('onedrive.live.com/redir', 'onedrive.live.com/embed');
    return {
      type: 'embed',
      viewerUrl: embedUrl,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'OneDrive',
      canEmbed: true
    };
  }

  // Google Forms (full docs.google.com/forms/... URLs)
  if (host === 'docs.google.com' && path.startsWith('/forms/')) {
    const formUrl = raw.includes('embedded=true')
      ? raw
      : `${raw}${raw.includes('?') ? '&' : '?'}embedded=true`;
    return {
      type: 'embed',
      viewerUrl: formUrl,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Google Forms',
      canEmbed: true
    };
  }

  // Microsoft Forms (forms.office.com / forms.microsoft.com / forms.cloud.microsoft)
  if (
    host === 'forms.office.com' ||
    host === 'forms.microsoft.com' ||
    host === 'forms.cloud.microsoft'
  ) {
    const msEmbedUrl = raw.includes('embed=true')
      ? raw
      : `${raw}${raw.includes('?') ? '&' : '?'}embed=true`;
    return {
      type: 'embed',
      viewerUrl: msEmbedUrl,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Microsoft Forms',
      canEmbed: true
    };
  }

  // Typeform interactive quizzes & surveys
  if (host === 'typeform.com' || host.endsWith('.typeform.com')) {
    if (/^\/to\/[a-zA-Z0-9]+/i.test(path)) {
      return {
        type: 'embed',
        viewerUrl: raw,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Typeform Quiz',
        canEmbed: true
      };
    }
  }

  // Jotform quizzes & forms
  if (host === 'jotform.com' || host.endsWith('.jotform.com')) {
    if (/^\/(?:form\/)?\d{8,}/i.test(path) || /^\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+/.test(path)) {
      return {
        type: 'embed',
        viewerUrl: raw,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Jotform Quiz',
        canEmbed: true
      };
    }
  }

  // Wordwall interactive MCQ / quiz activities
  if (host === 'wordwall.net') {
    const wwMatch = path.match(/\/(?:resource|embed)\/(\d+)/i);
    if (wwMatch?.[1]) {
      return {
        type: 'embed',
        fileId: wwMatch[1],
        viewerUrl: `https://wordwall.net/embed/${wwMatch[1]}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Wordwall Quiz',
        canEmbed: true
      };
    }
  }

  // Canva designs
  if (host === 'canva.com' && /\/design\/[a-zA-Z0-9_-]+/i.test(path)) {
    const base = raw.split('?')[0].replace(/\/(edit|view)$/i, '/view');
    return {
      type: 'embed',
      viewerUrl: `${base}?embed`,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Canva',
      canEmbed: true
    };
  }

  // Figma
  if (host === 'figma.com' && /^\/(?:file|design|proto|board|slides)\//i.test(path)) {
    return {
      type: 'embed',
      viewerUrl: `https://www.figma.com/embed?embed_host=studyalpha&url=${encodeURIComponent(raw)}`,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Figma',
      canEmbed: true
    };
  }

  // Desmos / GeoGebra / PhET / CodePen / Scribd / Spotify / SoundCloud
  if (host === 'desmos.com' && path.startsWith('/calculator/')) {
    return {
      type: 'embed',
      viewerUrl: `${raw.split('?')[0]}?embed`,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Desmos',
      canEmbed: true
    };
  }
  if (host === 'geogebra.org' && /^\/(?:m|classic|graphing)\//i.test(path)) {
    return {
      type: 'embed',
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'GeoGebra',
      canEmbed: true
    };
  }
  if (host === 'phet.colorado.edu') {
    return {
      type: 'embed',
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'PhET Simulation',
      canEmbed: true
    };
  }
  if (host === 'codepen.io') {
    const cpMatch = path.match(/^\/([^/]+)\/(?:pen|embed|full)\/([a-zA-Z0-9]+)/i);
    if (cpMatch) {
      return {
        type: 'embed',
        viewerUrl: `https://codepen.io/${cpMatch[1]}/embed/${cpMatch[2]}?default-tab=result`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'CodePen',
        canEmbed: true
      };
    }
  }
  if (host === 'open.spotify.com') {
    const spMatch = path.match(/^\/(track|episode|playlist|album|show)\/([a-zA-Z0-9]+)/i);
    if (spMatch) {
      return {
        type: 'embed',
        viewerUrl: `https://open.spotify.com/embed/${spMatch[1]}/${spMatch[2]}`,
        openInNativeUrl: raw,
        originalUrl: raw,
        providerLabel: 'Spotify',
        canEmbed: true
      };
    }
  }
  if (host === 'soundcloud.com' && path.split('/').filter(Boolean).length >= 2) {
    return {
      type: 'embed',
      viewerUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(raw)}&auto_play=false&visual=true`,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'SoundCloud',
      canEmbed: true
    };
  }

  return null;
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
  if (!raw) {
    return {
      type: 'external',
      openInNativeUrl: '',
      originalUrl: '',
      providerLabel: 'Invalid URL',
      canEmbed: false
    };
  }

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
    const driveMobileMatch = raw.match(
      /\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]{10,80})/i
    );
    if (driveMobileMatch && driveMobileMatch[1]) {
      driveId = driveMobileMatch[1];
    } else {
      const genericSlashDMatch = raw.match(/\/d\/([a-zA-Z0-9_-]{25,80})/i);
      if (
        genericSlashDMatch?.[1] &&
        !raw.toLowerCase().includes('/folders/') &&
        !raw.toLowerCase().includes('/forms/') &&
        (raw.toLowerCase().includes('google.com') || raw.toLowerCase().includes('googleusercontent.com'))
      ) {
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
      providerLabel: googleDocKind === 'file' ? 'Cloud Media' : `Google ${googleDocKind[0].toUpperCase()}${googleDocKind.slice(1)}`,
      canEmbed: true
    };
  }

  // Proton Drive shared links (drive.proton.me/urls/{shareId}#{decryptionKey})
  // Note: preserves #fragment key intact because Proton uses client-side zero-knowledge decryption.
  if (isProtonDriveUrl(raw)) {
    const shareId = extractProtonDriveShareId(raw) || undefined;
    return {
      type: 'proton',
      fileId: shareId,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Proton Drive',
      canEmbed: false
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

  // Known embeddable platforms (Vimeo, Dailymotion, Loom, Streamable, Wistia, Twitch, Bilibili, Bunny, Cloudflare Stream, Mega, Box, Canva, Figma, Google Forms, Archive.org, etc.)
  const platformEmbed = resolveKnownPlatformEmbed(raw);
  if (platformEmbed) {
    return platformEmbed;
  }

  // Normalize Dropbox / GitHub / GitLab / PixelDrain / arXiv to direct file URLs
  const directCandidate = normalizeCloudStorageDirectUrl(raw);

  // HLS Adaptive Stream (.m3u8)
  if (isHlsStreamUrl(directCandidate)) {
    return {
      type: 'hls',
      directStreamUrl: directCandidate,
      viewerUrl: directCandidate,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'HLS Stream',
      canEmbed: true
    };
  }

  // Direct HTML5 Video (.mp4, .webm, .mov, .mkv, .ts, blob:, etc.)
  if (isDirectVideoFileUrl(directCandidate)) {
    return {
      type: 'video',
      directStreamUrl: directCandidate,
      viewerUrl: directCandidate,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: directCandidate !== raw ? 'Cloud Direct Video' : 'Direct Video',
      canEmbed: true
    };
  }

  // Direct Audio (.mp3, .wav, .m4a, .aac, .flac, .opus)
  if (isDirectAudioFileUrl(directCandidate)) {
    return {
      type: 'audio',
      directStreamUrl: directCandidate,
      viewerUrl: directCandidate,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Audio Lecture',
      canEmbed: true
    };
  }

  // Direct Image (.jpg, .png, .webp, .gif, .avif, Imgur, etc.)
  if (isDirectImageFileUrl(directCandidate)) {
    return {
      type: 'image',
      directStreamUrl: directCandidate,
      viewerUrl: directCandidate,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Image',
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

  // Direct PDF or arXiv PDF -> Canvas PDF Reader + Google Viewer fallback
  const isPdf = /\.pdf(?:$|[?#&%])/i.test(directCandidate) || /%2f[^?]*\.pdf/i.test(directCandidate);
  if (isPdf) {
    const pdfViewerUrl = /^https?:\/\//i.test(directCandidate)
      ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(directCandidate)}`
      : directCandidate;
    return {
      type: 'document',
      directStreamUrl: directCandidate,
      viewerUrl: pdfViewerUrl,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'PDF Reader',
      canEmbed: true
    };
  }

  // Office Documents (.docx, .pptx, .xlsx, .odt, .rtf) -> Microsoft Office Online / Google Viewer
  if (isOfficeDocumentUrl(directCandidate)) {
    const officeViewer = /^https?:\/\//i.test(directCandidate)
      ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(directCandidate)}`
      : directCandidate;
    return {
      type: 'document',
      directStreamUrl: directCandidate,
      viewerUrl: officeViewer,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Office Document',
      canEmbed: true
    };
  }

  // Any other valid HTTP/HTTPS URL (quiz portals, shortened URLs, extensionless CDN links, interactive web apps)
  let detectedWebLabel = isShortenedUrl(raw) ? 'Shortened Link' : 'Web Link';
  try {
    const extHost = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    if (extHost === 'forms.gle') detectedWebLabel = 'Google Forms';
    else if (extHost === 'quizizz.com' || extHost.endsWith('.quizizz.com')) detectedWebLabel = 'Quizizz';
    else if (extHost === 'wayground.com' || extHost.endsWith('.wayground.com')) detectedWebLabel = 'Wayground';
    else if (extHost === 'kahoot.it' || extHost.endsWith('.kahoot.it') || extHost === 'kahoot.com') detectedWebLabel = 'Kahoot';
    else if (extHost === 'quizlet.com' || extHost.endsWith('.quizlet.com')) detectedWebLabel = 'Quizlet';
    else if (extHost === 'wordwall.net' || extHost.endsWith('.wordwall.net')) detectedWebLabel = 'Wordwall';
    else if (extHost === 'menti.com' || extHost === 'mentimeter.com') detectedWebLabel = 'Mentimeter';
    else if (extHost === 'blooket.com' || extHost.endsWith('.blooket.com')) detectedWebLabel = 'Blooket';
    else if (extHost === 'proprofs.com' || extHost.endsWith('.proprofs.com')) detectedWebLabel = 'ProProfs Quiz';
    else if (extHost === 'testbook.com' || extHost.endsWith('.testbook.com')) detectedWebLabel = 'Testbook';
    else if (extHost === 'toppr.com' || extHost.endsWith('.toppr.com')) detectedWebLabel = 'Toppr';
    else if (extHost === 'liveworksheets.com' || extHost.endsWith('.liveworksheets.com')) detectedWebLabel = 'Liveworksheets';
    else if (extHost === 'padlet.com' || extHost.endsWith('.padlet.com')) detectedWebLabel = 'Padlet';
    else if (extHost === 'pw.live' || extHost.endsWith('.pw.live')) detectedWebLabel = 'PW Portal';
    else if (extHost === 'nexttoppers.com' || extHost.endsWith('.nexttoppers.com')) detectedWebLabel = 'Next Toppers';
    else if (extHost === 't.me' || extHost === 'telegram.me') detectedWebLabel = 'Telegram Link';
    else if (extHost === 'ncert.nic.in' || extHost.endsWith('.ncert.nic.in')) detectedWebLabel = 'NCERT Portal';
  } catch {
    // keep default label
  }

  return {
    type: 'external',
    directStreamUrl: directCandidate !== raw ? directCandidate : undefined,
    viewerUrl: isSafeHttpUrl(raw) ? raw : undefined,
    openInNativeUrl: raw,
    originalUrl: raw,
    providerLabel: detectedWebLabel,
    canEmbed: isSafeHttpUrl(raw)
  };
}

/**
 * Returns true when a URL resolves to an external webpage or interactive web embed
 * (e.g. Quizizz, Kahoot, Google Forms, Microsoft Forms, Wordwall, Test portals, shortened links)
 * rather than a binary PDF, Office doc, video stream, audio track, photo, or Google Drive file.
 */
export function isWebLinkResource(url: string | undefined | null): boolean {
  if (!url) return false;
  const resolved = resolveMediaUrl(url);
  if (resolved.type === 'proton') {
    return false;
  }
  if (resolved.type === 'external') {
    return (
      !isDirectVideoFileUrl(url) &&
      !isDirectDocumentFileUrl(url) &&
      !isDirectImageFileUrl(url) &&
      !isDirectAudioFileUrl(url) &&
      !isHlsStreamUrl(url)
    );
  }
  if (resolved.type === 'embed') {
    // Treat form/quiz/tool/simulation embeds as web links rather than downloadable PDFs
    return !isDirectVideoFileUrl(url) && !isDirectDocumentFileUrl(url);
  }
  return false;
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

  if (!raw.toLowerCase().includes('google.com') && !raw.toLowerCase().includes('googleusercontent.com')) {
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
  const normalized = normalizeCloudStorageDirectUrl(sanitizeInputUrl(url));
  if (isDirectImageFileUrl(normalized)) return normalized;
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
  let raw = sanitizeInputUrl(url);
  if (!raw) return '';

  // Unwrap same-origin or full proxy stream URLs (/api/drive/stream?id=... or /api/pdf/stream?id=... / ?url=...)
  if (raw.includes('/api/drive/stream') || raw.includes('/api/pdf/stream')) {
    try {
      const parsed = new URL(raw, 'https://localhost');
      const innerId = (parsed.searchParams.get('id') || '').trim();
      const innerUrl = (parsed.searchParams.get('url') || '').trim();
      const rk = (parsed.searchParams.get('rk') || '').trim();
      const docType = (parsed.searchParams.get('docType') || 'file').trim().toLowerCase();
      if (innerId) {
        const rkQuery = rk ? `?resourcekey=${encodeURIComponent(rk)}` : '';
        if (docType === 'document' || docType === 'spreadsheets' || docType === 'presentation') {
          return `https://docs.google.com/${docType}/d/${encodeURIComponent(innerId)}/preview${rkQuery}`;
        }
        return `https://drive.google.com/file/d/${encodeURIComponent(innerId)}/preview${rkQuery}`;
      }
      if (innerUrl) {
        raw = sanitizeInputUrl(innerUrl);
      }
    } catch {
      // Continue with normal resolution
    }
  }

  const resolved = resolveMediaUrl(raw);
  if (resolved.isFolder || resolved.type === 'proton') return '';
  if (resolved.type === 'gdrive' && resolved.viewerUrl) {
    return resolved.viewerUrl;
  }
  const fallbackDriveId = extractDriveFileId(raw);
  if (fallbackDriveId) {
    const rk = extractGoogleDriveResourceKey(raw);
    const rkQuery = rk ? `?resourcekey=${encodeURIComponent(rk)}` : '';
    const docMatch = raw.match(/docs\.google\.com\/(document|spreadsheets|presentation)\//i);
    if (docMatch?.[1]) {
      return `https://docs.google.com/${docMatch[1].toLowerCase()}/d/${encodeURIComponent(fallbackDriveId)}/preview${rkQuery}`;
    }
    return `https://drive.google.com/file/d/${encodeURIComponent(fallbackDriveId)}/preview${rkQuery}`;
  }
  if ((resolved.type === 'document' || resolved.type === 'embed') && resolved.viewerUrl) {
    return resolved.viewerUrl;
  }
  if (
    forceGoogleDrivePdfReader &&
    /^https?:\/\//i.test(raw) &&
    !/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(raw)
  ) {
    return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(raw)}`;
  }
  return resolved.viewerUrl || '';
}

export function toNativeGoogleDriveReaderUrl(url: string | undefined | null): string {
  if (!url) return '';
  const raw = sanitizeInputUrl(url);
  const resolved = resolveMediaUrl(raw);
  if (resolved.type === 'proton') {
    return resolved.openInNativeUrl || raw;
  }
  if (resolved.type === 'gdrive' && resolved.openInNativeUrl) {
    return resolved.openInNativeUrl;
  }
  if (/^https?:\/\//i.test(raw) && !/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(raw)) {
    return `https://docs.google.com/gview?url=${encodeURIComponent(raw)}`;
  }
  return resolved.openInNativeUrl || raw;
}
