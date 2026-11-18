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
  isFolder?: boolean;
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

  const raw = url.trim();

  // Standalone Google Drive ID match (e.g. 1XlJ77JjON81nu5oXEjpoilqrI6WjQ1nr)
  if (/^[a-zA-Z0-9_-]{25,50}$/.test(raw)) {
    return {
      type: 'gdrive',
      fileId: raw,
      streamUrl: `https://drive.google.com/file/d/${raw}/preview`,
      viewerUrl: `https://drive.google.com/file/d/${raw}/preview`,
      directStreamUrl: `https://drive.google.com/uc?export=download&id=${raw}`,
      openInNativeUrl: `https://drive.google.com/file/d/${raw}/preview`,
      originalUrl: raw,
      isDirectVideo: false,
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

  // Google Drive & Docs File
  let driveId: string | null = null;
  const driveFileMatch = raw.match(/\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d)\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch && driveFileMatch[1]) {
    driveId = driveFileMatch[1];
  } else {
    const driveQueryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
    if (driveQueryMatch && driveQueryMatch[1] && (raw.toLowerCase().includes('google.com') || raw.toLowerCase().includes('drive'))) {
      driveId = driveQueryMatch[1];
    }
  }

  if (driveId) {
    const previewUrl = `https://drive.google.com/file/d/${driveId}/preview`;
    return {
      type: 'gdrive',
      fileId: driveId,
      streamUrl: previewUrl,
      viewerUrl: previewUrl,
      directStreamUrl: `https://drive.google.com/uc?export=download&id=${driveId}`,
      openInNativeUrl: previewUrl,
      originalUrl: raw,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Cloud Firestore Chunked File (cloudfile://...)
  if (raw.startsWith('cloudfile://')) {
    const isCloudVideo =
      /[?&]type=video/i.test(raw) || /[?&]mime=video/i.test(decodeURIComponent(raw));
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

  // Direct Video (including data:video/* or blob: or .mp4/.webm)
  if (
    /\.(mp4|webm|ogg|m4v|m3u8)(\?.*)?$/i.test(raw) ||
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

  // Direct PDF or Web Document Fallback
  const isPdf = /\.pdf(\?.*)?$/i.test(raw);
  const pdfViewerUrl = isPdf ? `https://docs.google.com/viewer?url=${encodeURIComponent(raw)}&embedded=true` : raw;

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

export function toEmbeddableDriveUrl(url: string | undefined | null): string {
  if (!url) return '';
  const resolved = resolveMediaUrl(url);
  if (resolved.isFolder) return '';
  return resolved.viewerUrl || resolved.streamUrl || url;
}
