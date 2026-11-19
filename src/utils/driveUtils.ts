export interface ResolvedUrlInfo {
  type: 'youtube' | 'gdrive' | 'direct_video' | 'iframe' | 'document';
  streamUrl: string;
  viewerUrl?: string;
  directStreamUrl?: string;
  openInNativeUrl: string;
  originalUrl: string;
  isDirectVideo: boolean;
  canEmbed: boolean;
  fileId?: string;
  resourceKey?: string;
  isFolder?: boolean;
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
    return {
      type: 'gdrive',
      fileId: raw,
      streamUrl: `/api/media/gdrive-stream/${raw}?kind=video`,
      viewerUrl: `https://drive.google.com/file/d/${raw}/preview`,
      directStreamUrl: `/api/media/gdrive-stream/${raw}?kind=video`,
      openInNativeUrl: `https://drive.google.com/file/d/${raw}/view`,
      originalUrl: raw,
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // YouTube matcher
  const ytMatch = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i);
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1];
    return {
      type: 'youtube',
      fileId: videoId,
      streamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1`,
      directStreamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1&enablejsapi=1`,
      openInNativeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      originalUrl: raw,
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
    const proxyStreamUrl = `/api/media/gdrive-stream/${driveId}?kind=video${rkQuery}`;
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

  // Cloud Firestore Chunked File (cloudfile://...)
  if (raw.startsWith('cloudfile://')) {
    const isCloudPhoto =
      /[?&]type=photo/i.test(raw) || /[?&]mime=image/i.test(decodeURIComponent(raw));
    const isCloudPdf =
      /[?&]type=pdf/i.test(raw) || /[?&]mime=application\/pdf/i.test(decodeURIComponent(raw));
    const isCloudVideo = !isCloudPhoto && !isCloudPdf;
    return {
      type: isCloudVideo ? 'direct_video' : 'document',
      streamUrl: raw,
      viewerUrl: raw,
      directStreamUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
      isDirectVideo: isCloudVideo,
      canEmbed: true
    };
  }

  // Direct Video (including data:video/* or blob: or .mp4/.webm/.mov/.mkv)
  if (
    /\.(mp4|webm|ogg|m4v|mov|mkv|m3u8)(\?.*)?$/i.test(raw) ||
    raw.startsWith('/videos/') ||
    raw.startsWith('./videos/') ||
    raw.startsWith('data:video/') ||
    raw.startsWith('blob:')
  ) {
    return {
      type: 'direct_video',
      streamUrl: raw,
      directStreamUrl: raw,
      openInNativeUrl: raw,
      originalUrl: raw,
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

export function getYouTubeThumbnail(url: string | undefined | null, quality: 'maxres' | 'mq' | 'hq' = 'maxres'): string | null {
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
export function getGoogleDriveThumbnail(url: string | undefined | null, size: string = 'w800'): string | null {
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
 * Unified automatic lecture preview thumbnail resolver for both YouTube and Google Drive videos.
 */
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
