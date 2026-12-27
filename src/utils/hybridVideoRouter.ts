import {
  buildWorkerStreamUrl,
  buildYouTubeEmbedUrl,
  extractDriveFileId,
  extractYouTubeId,
  extractYouTubeStartSeconds,
  isDirectVideoFileUrl,
  isHlsStreamUrl,
  isSafeHttpUrl
} from './driveUtils';

/**
 * ============================================================================
 * StudyAlpha Pro — Universal Hybrid Video Player Configuration
 * ============================================================================
 * Plug in your Cloudflare Worker CORS proxy URL below (without trailing slash)
 * to enable zero-limit CORS proxying for direct videos, HLS, DASH, and cloud
 * links across all devices. Example:
 *   export const PROXY_BASE_URL = 'https://studypulse-proxy.yourname.workers.dev';
 *
 * When left empty, the player automatically uses the Worker URL configured in
 * the Admin Portal (Streaming Settings), and falls back to the same-origin
 * backend proxy (/api/media/proxy & /api/hls/proxy) when available.
 */
export const PROXY_BASE_URL = '';

export const DASH_JS_CDN_URL =
  'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js';

export type HybridEngineMode = 'auto' | 'native' | 'proxy' | 'iframe';

export type HybridDetectedEngine =
  | 'hls'
  | 'dash'
  | 'direct'
  | 'youtube'
  | 'vimeo'
  | 'dailymotion'
  | 'gdrive'
  | 'cloudfile'
  | 'iframe';

export interface HybridQualityOption {
  id: number; // -1 = Auto
  label: string;
  height?: number;
  bitrate?: number;
}

export interface HybridAudioTrackOption {
  id: number;
  label: string;
  lang?: string;
}

export interface HybridVideoRoute {
  engine: HybridDetectedEngine;
  providerLabel: string;
  embedUrl?: string;
  fileId?: string;
  isDash: boolean;
  isHls: boolean;
  isDirectVideo: boolean;
  isCloudDrive: boolean;
  isPlatformVideo: boolean;
  isExternalWeb: boolean;
  openUrl: string;
}

export interface DashJsMediaPlayer {
  initialize: (view: HTMLVideoElement, source: string, autoPlay?: boolean) => void;
  updateSettings: (settings: Record<string, unknown>) => void;
  getBitrateInfoListFor: (type: 'video' | 'audio') => Array<{
    qualityIndex: number;
    height?: number;
    width?: number;
    bitrate?: number;
  }>;
  setQualityFor: (type: 'video' | 'audio', value: number, forceReplace?: boolean) => void;
  getTracksFor: (type: 'audio' | 'text') => Array<{
    index?: number;
    lang?: string;
    labels?: Array<{ text?: string }>;
  }>;
  setCurrentTrack: (track: unknown) => void;
  on: (event: string, listener: (e?: unknown) => void) => void;
  off: (event: string, listener: (e?: unknown) => void) => void;
  reset: () => void;
  destroy?: () => void;
}

interface DashJsGlobal {
  MediaPlayer: () => {
    create: () => DashJsMediaPlayer;
  };
  MediaPlayerEvents?: {
    STREAM_INITIALIZED?: string;
    ERROR?: string;
    QUALITY_CHANGE_RENDERED?: string;
  };
}

let dashJsLoadPromise: Promise<DashJsGlobal | null> | null = null;

/**
 * Checks whether a URL points to an MPEG-DASH (.mpd) adaptive stream.
 */
export function isDashStreamUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/\.mpd(?:$|[?#&%])/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    const fmt = (
      parsed.searchParams.get('format') ||
      parsed.searchParams.get('type') ||
      parsed.searchParams.get('mime') ||
      ''
    ).toLowerCase();
    return fmt === 'mpd' || fmt === 'dash' || fmt.includes('dash+xml');
  } catch {
    return false;
  }
}

/**
 * Extracts a clean distraction-free Vimeo embed URL if the input is a Vimeo video link.
 */
export function extractVimeoEmbedInfo(
  rawUrl: string
): { id: string; embedUrl: string; watchUrl: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
    const m = parsed.pathname.match(
      /^\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|album\/\d+\/video\/|ondemand\/[^/]+\/)?(\d{6,14})(?:\/([a-zA-Z0-9]{6,20}))?/i
    );
    if (!m?.[1]) return null;
    const id = m[1];
    const hash = m[2] || parsed.searchParams.get('h') || '';
    const params = new URLSearchParams({
      autoplay: '1',
      title: '0',
      byline: '0',
      portrait: '0',
      dnt: '1',
      playsinline: '1'
    });
    if (hash) params.set('h', hash);
    return {
      id,
      embedUrl: `https://player.vimeo.com/video/${id}?${params.toString()}`,
      watchUrl: `https://vimeo.com/${id}${hash ? `/${hash}` : ''}`
    };
  } catch {
    return null;
  }
}

/**
 * Extracts a clean distraction-free Dailymotion embed URL if the input is a Dailymotion link.
 */
export function extractDailymotionEmbedInfo(
  rawUrl: string
): { id: string; embedUrl: string; watchUrl: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (
      host !== 'dailymotion.com' &&
      host !== 'dai.ly' &&
      host !== 'geo.dailymotion.com'
    ) {
      return null;
    }
    const id =
      parsed.searchParams.get('video') ||
      (host === 'dai.ly' ? parsed.pathname.match(/^\/([a-zA-Z0-9]{4,16})/)?.[1] : null) ||
      parsed.pathname.match(/\/(?:video|embed\/video)\/([a-zA-Z0-9]{4,16})/i)?.[1];
    if (!id) return null;
    const params = new URLSearchParams({
      video: id,
      autoplay: '1',
      mute: '0'
    });
    return {
      id,
      embedUrl: `https://geo.dailymotion.com/player.html?${params.toString()}`,
      watchUrl: `https://www.dailymotion.com/video/${id}`
    };
  } catch {
    return null;
  }
}

/**
 * Returns the active Cloudflare Worker proxy base URL (code constant first, then Admin Portal config).
 */
export function resolveConfiguredProxyBaseUrl(adminWorkerBaseUrl?: string): string {
  const fromConstant = PROXY_BASE_URL.trim().replace(/\/+$/, '');
  if (fromConstant && /^https?:\/\//i.test(fromConstant)) return fromConstant;
  const fromAdmin = (adminWorkerBaseUrl || '').trim().replace(/\/+$/, '');
  if (fromAdmin && /^https?:\/\//i.test(fromAdmin)) return fromAdmin;
  return '';
}

/**
 * Builds a proxied stream URL using the configured Cloudflare Worker proxy URL (if set)
 * or falls back to the same-origin backend CORS proxy (/api/hls/proxy or /api/media/proxy).
 */
export function buildHybridProxyUrl(
  targetUrl: string,
  kind: 'hls' | 'dash' | 'video' | 'gdrive',
  options?: {
    adminWorkerBaseUrl?: string;
    driveFileId?: string;
    resourceKey?: string;
    preferBackendFallback?: boolean;
  }
): string {
  const workerBase = resolveConfiguredProxyBaseUrl(options?.adminWorkerBaseUrl);

  if (kind === 'gdrive' && options?.driveFileId) {
    if (workerBase) {
      return buildWorkerStreamUrl(workerBase, options.driveFileId, options.resourceKey);
    }
    return `/api/drive/stream?id=${encodeURIComponent(options.driveFileId)}${
      options.resourceKey ? `&rk=${encodeURIComponent(options.resourceKey)}` : ''
    }`;
  }

  if (options?.preferBackendFallback || !workerBase) {
    if (kind === 'hls') {
      return `/api/hls/proxy?url=${encodeURIComponent(targetUrl)}`;
    }
    return `/api/media/proxy?url=${encodeURIComponent(targetUrl)}&hint=video`;
  }

  // Generic Cloudflare Worker CORS proxy format: `${PROXY_BASE_URL}/?url=...`
  return `${workerBase}/?url=${encodeURIComponent(targetUrl)}`;
}

/**
 * Smart URL detector & multi-engine router for the Universal Hybrid Video Player.
 */
export function detectHybridVideoRoute(rawUrl: string): HybridVideoRoute {
  const clean = (rawUrl || '').trim();
  if (!clean) {
    return {
      engine: 'direct',
      providerLabel: 'Video',
      isDash: false,
      isHls: false,
      isDirectVideo: false,
      isCloudDrive: false,
      isPlatformVideo: false,
      isExternalWeb: false,
      openUrl: ''
    };
  }

  if (clean.startsWith('cloudfile://')) {
    return {
      engine: 'cloudfile',
      providerLabel: 'Cloud',
      isDash: false,
      isHls: false,
      isDirectVideo: true,
      isCloudDrive: false,
      isPlatformVideo: false,
      isExternalWeb: false,
      openUrl: clean
    };
  }

  const ytId = extractYouTubeId(clean);
  if (ytId) {
    const startSec = extractYouTubeStartSeconds(clean);
    return {
      engine: 'youtube',
      providerLabel: 'YouTube',
      fileId: ytId,
      embedUrl: buildYouTubeEmbedUrl(ytId, { startSec, autoplay: true }),
      isDash: false,
      isHls: false,
      isDirectVideo: false,
      isCloudDrive: false,
      isPlatformVideo: true,
      isExternalWeb: false,
      openUrl:
        startSec > 0
          ? `https://www.youtube.com/watch?v=${ytId}&t=${startSec}s`
          : `https://www.youtube.com/watch?v=${ytId}`
    };
  }

  const vimeo = extractVimeoEmbedInfo(clean);
  if (vimeo) {
    return {
      engine: 'vimeo',
      providerLabel: 'Vimeo',
      fileId: vimeo.id,
      embedUrl: vimeo.embedUrl,
      isDash: false,
      isHls: false,
      isDirectVideo: false,
      isCloudDrive: false,
      isPlatformVideo: true,
      isExternalWeb: false,
      openUrl: vimeo.watchUrl
    };
  }

  const dm = extractDailymotionEmbedInfo(clean);
  if (dm) {
    return {
      engine: 'dailymotion',
      providerLabel: 'Dailymotion',
      fileId: dm.id,
      embedUrl: dm.embedUrl,
      isDash: false,
      isHls: false,
      isDirectVideo: false,
      isCloudDrive: false,
      isPlatformVideo: true,
      isExternalWeb: false,
      openUrl: dm.watchUrl
    };
  }

  const driveId = extractDriveFileId(clean);
  if (driveId) {
    return {
      engine: 'gdrive',
      providerLabel: 'Drive',
      fileId: driveId,
      isDash: false,
      isHls: false,
      isDirectVideo: false,
      isCloudDrive: true,
      isPlatformVideo: false,
      isExternalWeb: false,
      openUrl: `https://drive.google.com/file/d/${driveId}/view`
    };
  }

  if (isHlsStreamUrl(clean)) {
    return {
      engine: 'hls',
      providerLabel: 'HLS',
      isDash: false,
      isHls: true,
      isDirectVideo: false,
      isCloudDrive: false,
      isPlatformVideo: false,
      isExternalWeb: false,
      openUrl: clean
    };
  }

  if (isDashStreamUrl(clean)) {
    return {
      engine: 'dash',
      providerLabel: 'DASH',
      isDash: true,
      isHls: false,
      isDirectVideo: false,
      isCloudDrive: false,
      isPlatformVideo: false,
      isExternalWeb: false,
      openUrl: clean
    };
  }

  if (isDirectVideoFileUrl(clean) || clean.startsWith('blob:')) {
    return {
      engine: 'direct',
      providerLabel: 'Direct',
      isDash: false,
      isHls: false,
      isDirectVideo: true,
      isCloudDrive: false,
      isPlatformVideo: false,
      isExternalWeb: false,
      openUrl: clean
    };
  }

  return {
    engine: 'iframe',
    providerLabel: 'Web Embed',
    embedUrl: isSafeHttpUrl(clean) ? clean : undefined,
    isDash: false,
    isHls: false,
    isDirectVideo: false,
    isCloudDrive: false,
    isPlatformVideo: false,
    isExternalWeb: true,
    openUrl: clean
  };
}

/**
 * Lazy-loads dash.js from jsDelivr CDN on first MPEG-DASH (.mpd) playback.
 */
export function loadDashJs(): Promise<DashJsGlobal | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  const win = window as unknown as { dashjs?: DashJsGlobal };
  if (win.dashjs?.MediaPlayer) {
    return Promise.resolve(win.dashjs);
  }
  if (dashJsLoadPromise) return dashJsLoadPromise;

  dashJsLoadPromise = new Promise<DashJsGlobal | null>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-sapro-dashjs="true"]`
    );
    if (existing) {
      const done = () => resolve(win.dashjs?.MediaPlayer ? win.dashjs : null);
      existing.addEventListener('load', done, { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
      window.setTimeout(done, 4500);
      return;
    }

    const script = document.createElement('script');
    script.src = DASH_JS_CDN_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.saproDashjs = 'true';

    const timer = window.setTimeout(() => {
      resolve(win.dashjs?.MediaPlayer ? win.dashjs : null);
    }, 10000);

    script.onload = () => {
      window.clearTimeout(timer);
      resolve(win.dashjs?.MediaPlayer ? win.dashjs : null);
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      dashJsLoadPromise = null;
      resolve(null);
    };

    document.head.appendChild(script);
  });

  return dashJsLoadPromise;
}

export function getEngineModeDisplayLabel(mode: HybridEngineMode): string {
  switch (mode) {
    case 'native':
      return 'Native';
    case 'proxy':
      return 'Proxy';
    case 'iframe':
      return 'Iframe';
    default:
      return 'Auto';
  }
}
