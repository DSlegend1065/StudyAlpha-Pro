export type ResolvedMediaType =
  | 'youtube'
  | 'vimeo'
  | 'dailymotion'
  | 'hls'
  | 'gdrive'
  | 'dropbox'
  | 'archive_org'
  | 'streamable'
  | 'onedrive'
  | 'cloudfile'
  | 'direct_video'
  | 'iframe'
  | 'document';

export interface ResolvedUrlInfo {
  type: ResolvedMediaType;
  streamUrl: string;
  viewerUrl?: string;
  directStreamUrl?: string;
  alternateEmbedUrl?: string;
  openInNativeUrl: string;
  originalUrl: string;
  providerLabel?: string;
  isDirectVideo: boolean;
  canEmbed: boolean;
  fileId?: string;
  resourceKey?: string;
  isFolder?: boolean;
}

export function withStreamProxyBase(apiPath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_STREAM_PROXY_BASE
      ? String(
          (import.meta as unknown as { env?: Record<string, string | undefined> }).env!
            .VITE_STREAM_PROXY_BASE
        ).replace(/\/+$/, '')
      : '';
  return base ? `${base}${apiPath}` : apiPath;
}

export function normalizeMeshOrProxyUrl(url: string | undefined | null): string {
  const raw = (url || '').trim();
  if (!raw) return '';
  if (/^mesh:\/\//i.test(raw)) {
    const cleanId = raw
      .replace(/^mesh:\/\//i, '')
      .split(/[?#]/)[0]
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    return withStreamProxyBase(`/api/media/mesh-stream/${encodeURIComponent(cleanId)}`);
  }
  if (raw.startsWith('/api/media/')) {
    return withStreamProxyBase(raw);
  }
  return raw;
}

function sanitizeInputUrl(input: string): string {
  const cleaned = input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'<(\s]+|["'>)\s]+$/g, '');
  // If an Android/WhatsApp share sheet pasted descriptive text before an https:// link, extract the URL
  if (!/^(https?:\/\/|cloudfile:\/\/|blob:|data:|\/|\.\/)/i.test(cleaned)) {
    const embeddedUrlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
    if (embeddedUrlMatch?.[0]) {
      return embeddedUrlMatch[0].replace(/[),.;]+$/, '');
    }
  }
  return cleaned;
}

export function normalizeDropboxDirectUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.toLowerCase().includes('dropboxusercontent.com')) {
      return u.toString();
    }
    if (u.hostname.toLowerCase().includes('dropbox.com')) {
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return u.toString();
    }
  } catch {}
  return rawUrl;
}

export function buildVodHlsUrl(opts: {
  sourceType: 'gdrive' | 'mesh' | 'cloud' | 'external';
  idOrUrl: string;
  resourceKey?: string;
  sid?: string;
}): string {
  const clean = (opts.idOrUrl || '').trim();
  if (!clean) return '';
  if (opts.sourceType === 'gdrive') {
    const params = new URLSearchParams();
    if (opts.resourceKey) params.set('rk', opts.resourceKey);
    if (opts.sid) params.set('sid', opts.sid);
    const qs = params.toString();
    return withStreamProxyBase(
      `/api/media/hls-vod/gdrive-${encodeURIComponent(clean)}/master.m3u8${qs ? `?${qs}` : ''}`
    );
  }
  if (opts.sourceType === 'mesh') {
    const meshId = clean
      .replace(/^mesh:\/\//i, '')
      .replace(/^.*\/api\/media\/mesh-stream\//i, '')
      .split(/[?#]/)[0];
    return withStreamProxyBase(
      `/api/media/hls-vod/mesh-${encodeURIComponent(meshId)}/master.m3u8`
    );
  }
  if (opts.sourceType === 'cloud') {
    return withStreamProxyBase(
      `/api/media/hls-vod/cloud-${encodeURIComponent(clean)}/master.m3u8`
    );
  }
  if (/^https?:\/\//i.test(clean)) {
    return withStreamProxyBase(
      `/api/media/hls-vod/ext/master.m3u8?url=${encodeURIComponent(clean)}`
    );
  }
  return '';
}

export function isKnownVideoUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const raw = sanitizeInputUrl(url);
  const isCloudVideo =
    raw.startsWith('cloudfile://') &&
    !/[?&]type=(photo|pdf)/i.test(raw) &&
    !/[?&]mime=(image|application\/pdf)/i.test(decodeURIComponent(raw));
  return (
    isCloudVideo ||
    /\.(mp4|webm|m4v|mov|mkv|m3u8)(\?.*)?$/i.test(raw) ||
    /(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|dai\.ly|streamable\.com|archive\.org\/(details|download|embed)\/|dropbox\.com\/(s|scl)\/|dl\.dropboxusercontent\.com|1drv\.ms\/|onedrive\.live\.com)/i.test(
      raw
    ) ||
    /^mesh:\/\//i.test(raw) ||
    raw.includes('/api/media/mesh-stream/') ||
    raw.includes('/api/media/cloud-stream/') ||
    raw.includes('/api/media/hls-vod/') ||
    raw.includes('/api/media/hls-manifest') ||
    /[?&]type=video/i.test(raw)
  );
}

export function resolveMediaUrl(url: string | undefined | null): ResolvedUrlInfo {
  if (!url) {
    return {
      type: 'document',
      streamUrl: '',
      openInNativeUrl: '',
      originalUrl: '',
      isDirectVideo: false,
      canEmbed: false
    };
  }

  const raw = sanitizeInputUrl(url);

  // Standalone Google Drive ID match (e.g. 1XlJ77JjON81nu5oXEjpoilqrI6WjQ1nr)
  if (/^[a-zA-Z0-9_-]{25,50}$/.test(raw)) {
    const proxyUrl = withStreamProxyBase(`/api/media/gdrive-stream/${raw}?kind=video`);
    return {
      type: 'gdrive',
      fileId: raw,
      streamUrl: proxyUrl,
      viewerUrl: `https://drive.google.com/file/d/${raw}/preview`,
      directStreamUrl: proxyUrl,
      openInNativeUrl: `https://drive.google.com/file/d/${raw}/view`,
      originalUrl: raw,
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // YouTube matcher
  const ytMatch = raw.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1];
    return {
      type: 'youtube',
      fileId: videoId,
      streamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1`,
      alternateEmbedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1`,
      directStreamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&enablejsapi=1`,
      openInNativeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      originalUrl: raw,
      providerLabel: 'YouTube',
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Vimeo matcher
  const vimeoMatch = raw.match(/(?:player\.)?vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|)(\d{5,14})/i);
  if (vimeoMatch && vimeoMatch[1]) {
    const vimeoId = vimeoMatch[1];
    return {
      type: 'vimeo',
      fileId: vimeoId,
      streamUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1&dnt=1&title=0&byline=0&portrait=0`,
      alternateEmbedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=0&dnt=1`,
      openInNativeUrl: `https://vimeo.com/${vimeoId}`,
      originalUrl: raw,
      providerLabel: 'Vimeo',
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Dailymotion matcher
  const dmMatch = raw.match(/(?:dailymotion\.com\/(?:video|embed\/video)\/|dai\.ly\/)([a-zA-Z0-9]+)/i);
  if (dmMatch && dmMatch[1]) {
    const dmId = dmMatch[1];
    return {
      type: 'dailymotion',
      fileId: dmId,
      streamUrl: `https://www.dailymotion.com/embed/video/${dmId}?autoplay=1`,
      openInNativeUrl: `https://www.dailymotion.com/video/${dmId}`,
      originalUrl: raw,
      providerLabel: 'Dailymotion',
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Google Drive Folder matcher - Note: Google forbids framing folders via X-Frame-Options
  const driveFolderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (driveFolderMatch && driveFolderMatch[1]) {
    const folderId = driveFolderMatch[1];
    return {
      type: 'gdrive',
      fileId: folderId,
      streamUrl: '',
      viewerUrl: '',
      openInNativeUrl: `https://drive.google.com/drive/folders/${folderId}`,
      originalUrl: raw,
      providerLabel: 'Google Drive Folder',
      isDirectVideo: false,
      canEmbed: false,
      isFolder: true
    };
  }

  // Google Drive & Docs File (supports /file/d/{id}, /file/u/0/d/{id}, /drive/mobile/files/{id}, /open?id={id}, /uc?id={id}, drive.usercontent.google.com)
  let driveId: string | null = null;
  let googleDocKind: 'file' | 'document' | 'spreadsheets' | 'presentation' = 'file';
  const driveFileMatch = raw.match(
    /\/(file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i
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
    const driveMobileMatch = raw.match(/\/drive\/(?:u\/\d+\/)?mobile\/files\/([a-zA-Z0-9_-]+)/i);
    if (driveMobileMatch && driveMobileMatch[1]) {
      driveId = driveMobileMatch[1];
    } else {
      const driveQueryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
      if (
        driveQueryMatch &&
        driveQueryMatch[1] &&
        (raw.toLowerCase().includes('google.com') ||
          raw.toLowerCase().includes('googleusercontent.com') ||
          raw.toLowerCase().includes('drive'))
      ) {
        driveId = driveQueryMatch[1];
      }
    }
  }

  if (driveId) {
    const rkMatch = raw.match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
    const resourceKey = rkMatch?.[1] || undefined;
    const rkQuery = resourceKey ? `&rk=${encodeURIComponent(resourceKey)}` : '';
    const rkPreviewQuery = resourceKey ? `?resourcekey=${encodeURIComponent(resourceKey)}` : '';
    const previewUrl =
      googleDocKind === 'file'
        ? `https://drive.google.com/file/d/${driveId}/preview${rkPreviewQuery}`
        : `https://docs.google.com/${googleDocKind}/d/${driveId}/preview${rkPreviewQuery}`;
    const openNativeUrl =
      googleDocKind === 'file'
        ? `https://drive.google.com/file/d/${driveId}/view${rkPreviewQuery}`
        : `https://docs.google.com/${googleDocKind}/d/${driveId}/view${rkPreviewQuery}`;
    const proxyStreamUrl = withStreamProxyBase(
      `/api/media/gdrive-stream/${driveId}?kind=video${rkQuery}`
    );
    return {
      type: 'gdrive',
      fileId: driveId,
      resourceKey,
      streamUrl: proxyStreamUrl,
      viewerUrl: previewUrl,
      directStreamUrl: proxyStreamUrl,
      openInNativeUrl: openNativeUrl,
      originalUrl: raw,
      isDirectVideo: googleDocKind === 'file',
      canEmbed: true
    };
  }

  // Multi-Cloud Sliced Piece Mesh (mesh://{meshId} or /api/media/mesh-stream/{meshId})
  if (/^mesh:\/\//i.test(raw) || raw.includes('/api/media/mesh-stream/')) {
    const cleanMeshId = raw
      .replace(/^mesh:\/\//i, '')
      .replace(/^.*\/api\/media\/mesh-stream\//i, '')
      .split(/[?#]/)[0]
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    const meshRangeUrl = withStreamProxyBase(`/api/media/mesh-stream/${encodeURIComponent(cleanMeshId)}`);
    return {
      type: 'cloudfile',
      fileId: cleanMeshId,
      streamUrl: meshRangeUrl,
      directStreamUrl: meshRangeUrl,
      openInNativeUrl: meshRangeUrl,
      originalUrl: raw,
      providerLabel: 'Multi-Cloud Mesh',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Cloud Firestore Chunked File (cloudfile://...)
  if (raw.startsWith('cloudfile://')) {
    const isCloudPhoto =
      /[?&]type=photo/i.test(raw) || /[?&]mime=image/i.test(decodeURIComponent(raw));
    const isCloudPdf =
      /[?&]type=pdf/i.test(raw) || /[?&]mime=application\/pdf/i.test(decodeURIComponent(raw));
    const isCloudVideo = !isCloudPhoto && !isCloudPdf;
    const withoutScheme = raw.replace(/^cloudfile:\/\//i, '');
    const [rawFileId, queryString = ''] = withoutScheme.split('?');
    const fileId = rawFileId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const qsParams = new URLSearchParams(queryString);
    const mimeParam = qsParams.get('mime') || 'video/mp4';
    const rangeProxyUrl = withStreamProxyBase(
      `/api/media/cloud-stream/${encodeURIComponent(fileId)}?mime=${encodeURIComponent(mimeParam)}`
    );
    return {
      type: isCloudVideo ? 'cloudfile' : 'document',
      fileId,
      streamUrl: isCloudVideo ? rangeProxyUrl : raw,
      viewerUrl: raw,
      directStreamUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: isCloudVideo ? 'Cloud Range Stream' : 'Cloud Document',
      isDirectVideo: isCloudVideo,
      canEmbed: true
    };
  }

  // Adaptive HLS Playlist (.m3u8) -> Played via hls.js in CustomVideoPlayer (with backend CORS manifest proxy fallback)
  if (/\.m3u8(?:$|[?#])/i.test(raw)) {
    return {
      type: 'hls',
      streamUrl: raw,
      directStreamUrl: withStreamProxyBase(`/api/media/hls-manifest?url=${encodeURIComponent(raw)}`),
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'HLS Adaptive Stream',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Dropbox video/media links -> normalized raw=1 through backend HTTP 206 Range + Stream-Ahead proxy
  if (/^https?:\/\/(?:www\.)?(?:dropbox\.com|dl\.dropboxusercontent\.com)\//i.test(raw)) {
    const directDropbox = normalizeDropboxDirectUrl(raw);
    const proxied = withStreamProxyBase(`/api/media/proxy-stream?url=${encodeURIComponent(directDropbox)}`);
    return {
      type: 'dropbox',
      streamUrl: proxied,
      directStreamUrl: directDropbox,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'Dropbox Cloud Stream',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Internet Archive (archive.org/details/{id}, archive.org/embed/{id}, archive.org/download/{id}/...)
  const archiveMatch = raw.match(/archive\.org\/(?:details|embed|download)\/([^/?#]+)/i);
  if (archiveMatch && archiveMatch[1]) {
    const archiveId = archiveMatch[1];
    const proxied = withStreamProxyBase(`/api/media/proxy-stream?url=${encodeURIComponent(raw)}`);
    return {
      type: 'archive_org',
      fileId: archiveId,
      streamUrl: proxied,
      directStreamUrl: raw.includes('/download/') ? raw : undefined,
      openInNativeUrl: `https://archive.org/details/${archiveId}`,
      originalUrl: raw,
      providerLabel: 'Internet Archive CDN',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Streamable (streamable.com/{shortcode})
  const streamableMatch = raw.match(/streamable\.com\/(?:e\/|o\/)?([a-zA-Z0-9]{4,16})/i);
  if (streamableMatch && streamableMatch[1]) {
    const code = streamableMatch[1];
    const proxied = withStreamProxyBase(`/api/media/proxy-stream?url=${encodeURIComponent(raw)}`);
    return {
      type: 'streamable',
      fileId: code,
      streamUrl: proxied,
      openInNativeUrl: `https://streamable.com/${code}`,
      originalUrl: raw,
      providerLabel: 'Streamable CDN',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // OneDrive / SharePoint short & direct links
  if (/^https?:\/\/(?:1drv\.ms|onedrive\.live\.com)\//i.test(raw)) {
    const proxied = withStreamProxyBase(`/api/media/proxy-stream?url=${encodeURIComponent(raw)}`);
    return {
      type: 'onedrive',
      streamUrl: proxied,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: 'OneDrive Cloud Stream',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Direct Video (local /videos/, blob:, data:video/*, or external MP4/WebM/MOV/MKV/R2/B2/CDN links)
  if (
    /\.(mp4|webm|ogg|m4v|mov|mkv)(\?.*)?$/i.test(raw) ||
    /[?&]type=video/i.test(raw) ||
    raw.startsWith('/videos/') ||
    raw.startsWith('./videos/') ||
    raw.startsWith('data:video/') ||
    raw.startsWith('blob:')
  ) {
    const isRemoteHttp = /^https?:\/\//i.test(raw);
    const proxied = isRemoteHttp
      ? withStreamProxyBase(`/api/media/proxy-stream?url=${encodeURIComponent(raw)}`)
      : raw;
    return {
      type: 'direct_video',
      streamUrl: proxied,
      directStreamUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      providerLabel: isRemoteHttp ? 'Cloud CDN Range Proxy' : 'Direct Video',
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Already a Google Drive native viewer URL
  if (
    /^https?:\/\/(?:drive|docs)\.google\.com\/(?:viewerng\/viewer|gview|viewer)/i.test(raw)
  ) {
    return {
      type: 'document',
      streamUrl: raw,
      viewerUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Direct PDF or Web Document -> Google Drive Native PDF Reader
  const isPdf = /\.pdf(?:$|[?#&%])/i.test(raw) || /%2f[^?]*\.pdf/i.test(raw);
  const pdfViewerUrl =
    isPdf && /^https?:\/\//i.test(raw)
      ? `https://drive.google.com/viewerng/viewer?embedded=true&url=${encodeURIComponent(raw)}`
      : raw;

  return {
    type: 'document',
    streamUrl: pdfViewerUrl,
    viewerUrl: pdfViewerUrl,
    openInNativeUrl: raw,
    originalUrl: raw,
    isDirectVideo: false,
    canEmbed: true
  };
}

export function extractYouTubeId(url: string | undefined | null): string | null {
  if (!url) return null;
  const resolved = resolveMediaUrl(url);
  return resolved.type === 'youtube' && resolved.fileId ? resolved.fileId : null;
}

export function extractGoogleDriveId(url: string | undefined | null): string | null {
  if (!url) return null;
  const resolved = resolveMediaUrl(url);
  if (resolved.type === 'gdrive' && !resolved.isFolder && resolved.fileId) {
    return resolved.fileId;
  }
  return null;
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
  const resolved = resolveMediaUrl(url);
  if (resolved.resourceKey) return resolved.resourceKey;
  const match = url.match(/[?&]resourcekey=([a-zA-Z0-9_-]+)/i);
  return match?.[1] || null;
}

/**
 * Automatically resolves the actual video/file frame thumbnail generated by Google Drive
 * from the developer's uploaded Google Drive video file.
 */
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

/**
 * Unified automatic lecture preview thumbnail resolver across YouTube, Google Drive, Vimeo, and Internet Archive.
 */
export function getAutoLectureThumbnail(url: string | undefined | null): string | null {
  if (!url) return null;
  const yt = getYouTubeThumbnail(url, 'hq');
  if (yt) return yt;
  const gdrive = getGoogleDriveThumbnail(url, 'w800');
  if (gdrive) return gdrive;
  const archiveMatch = url.match(/archive\.org\/(?:details|embed|download)\/([^/?#]+)/i);
  if (archiveMatch?.[1]) {
    return `https://archive.org/services/img/${archiveMatch[1]}`;
  }
  return null;
}

export function isGoogleDriveUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase().trim();
  return lower.includes('drive.google.com') || lower.includes('docs.google.com');
}

export function toEmbeddableDriveUrl(
  url: string | undefined | null,
  forceGoogleDrivePdfReader = false
): string {
  if (!url) return '';
  const raw = url.trim();
  const resolved = resolveMediaUrl(raw);
  if (resolved.isFolder) return '';
  // Google Drive files & Docs/Sheets/Slides ALWAYS use Google Drive's native /preview reader
  if (resolved.type === 'gdrive' && resolved.viewerUrl) {
    return resolved.viewerUrl;
  }
  // Any HTTP(S) PDF or document URL forced to Google Drive's native viewerng PDF reader
  if (
    forceGoogleDrivePdfReader &&
    /^https?:\/\//i.test(raw) &&
    !/^https?:\/\/(?:drive|docs)\.google\.com\//i.test(raw)
  ) {
    return `https://drive.google.com/viewerng/viewer?embedded=true&url=${encodeURIComponent(raw)}`;
  }
  return resolved.viewerUrl || resolved.streamUrl || raw;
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
