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
  if (!(/^https?:\/\//i.test(raw) || /^\/\w/i.test(raw))) {
    return {
      type: 'document',
      streamUrl: '',
      openInNativeUrl: '',
      originalUrl: raw,
      isDirectVideo: false,
      canEmbed: false
    };
  }

  // YouTube matcher
  const ytMatch = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i);
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1];
    return {
      type: 'youtube',
      fileId: videoId,
      streamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
      directStreamUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`,
      openInNativeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      originalUrl: raw,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Google Drive File
  let driveId: string | null = null;
  const driveFileMatch = raw.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch && driveFileMatch[1]) {
    driveId = driveFileMatch[1];
  } else {
    const driveQueryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
    if (driveQueryMatch && driveQueryMatch[1] && raw.toLowerCase().includes('drive.google.com')) {
      driveId = driveQueryMatch[1];
    }
  }

  if (driveId) {
    return {
      type: 'gdrive',
      fileId: driveId,
      streamUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      viewerUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      directStreamUrl: `https://drive.google.com/uc?export=download&id=${driveId}`,
      openInNativeUrl: `https://drive.google.com/file/d/${driveId}/view?usp=sharing`,
      originalUrl: raw,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Google Drive Folder
  const driveFolderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (driveFolderMatch && driveFolderMatch[1]) {
    const folderId = driveFolderMatch[1];
    return {
      type: 'gdrive',
      fileId: folderId,
      streamUrl: `https://drive.google.com/embeddedfolderview?id=${folderId}#grid`,
      openInNativeUrl: `https://drive.google.com/drive/folders/${folderId}`,
      originalUrl: raw,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Direct Video
  if (/\.(mp4|webm|ogg|m4v|m3u8)(\?.*)?$/i.test(raw) || raw.startsWith('/videos/') || raw.startsWith('./videos/')) {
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

  // Fallback iframe
  return {
    type: 'iframe',
    streamUrl: raw,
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

export function getYouTubeThumbnail(url: string | undefined | null, quality: 'maxres' | 'mq' | 'hq' = 'maxres'): string | null {
  const id = extractYouTubeId(url);
  if (!id) return null;
  if (quality === 'maxres') return `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  if (quality === 'mq') return `https://img.youtube.com/vi/${id}/mqdefault.jpg`;
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function isGoogleDriveUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase().trim();
  return lower.includes('drive.google.com') || lower.includes('docs.google.com');
}
