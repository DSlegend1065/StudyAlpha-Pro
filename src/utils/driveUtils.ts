/**
 * Unified Video & Document Stream Utilities - Study Alpha Pro
 * 
 * Supports Google Drive and YouTube links exclusively.
 */

export type VideoSourceType = 'youtube' | 'gdrive' | 'direct_video' | 'iframe' | 'document';

export interface ParsedVideoSource {
  type: VideoSourceType;
  streamUrl: string;
  directStreamUrl?: string;
  openInNativeUrl: string;
  originalUrl: string;
  fileId?: string;
  isDirectVideo: boolean;
  canEmbed: boolean;
}

export function parseVideoSource(url?: string): ParsedVideoSource {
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

  const trimmed = url.trim();

  // If input is not a URL (e.g. plain text note content), return document type with no streamUrl
  const isWebUrl = /^https?:\/\//i.test(trimmed) || /^\/\w/i.test(trimmed);
  if (!isWebUrl) {
    return {
      type: 'document',
      streamUrl: '',
      openInNativeUrl: '',
      originalUrl: trimmed,
      isDirectVideo: false,
      canEmbed: false
    };
  }

  // 1. YouTube Detection
  // Matches: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID, youtube.com/shorts/ID, youtube.com/live/ID
  const ytMatch = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/i);
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1];
    return {
      type: 'youtube',
      fileId: videoId,
      streamUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1`,
      directStreamUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1`,
      openInNativeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      originalUrl: trimmed,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // 2. Google Drive Detection
  // Extract ID from any Google Drive format
  let gdriveId: string | null = null;
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch && fileMatch[1]) {
    gdriveId = fileMatch[1];
  } else {
    const idParam = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
    if (idParam && idParam[1] && trimmed.toLowerCase().includes('drive.google.com')) {
      gdriveId = idParam[1];
    }
  }

  if (gdriveId) {
    return {
      type: 'gdrive',
      fileId: gdriveId,
      streamUrl: `https://drive.google.com/file/d/${gdriveId}/preview`,
      directStreamUrl: `https://drive.google.com/uc?export=download&id=${gdriveId}`,
      openInNativeUrl: `https://drive.google.com/file/d/${gdriveId}/view?usp=sharing`,
      originalUrl: trimmed,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // Google Drive Folders
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch && folderMatch[1]) {
    const folderId = folderMatch[1];
    return {
      type: 'gdrive',
      fileId: folderId,
      streamUrl: `https://drive.google.com/embeddedfolderview?id=${folderId}#grid`,
      openInNativeUrl: `https://drive.google.com/drive/folders/${folderId}`,
      originalUrl: trimmed,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // 3. Direct HTML5 Local Video Paths or direct MP4 files
  const isDirect = /\.(mp4|webm|ogg|m4v|m3u8)(\?.*)?$/i.test(trimmed) || trimmed.startsWith('/videos/') || trimmed.startsWith('./videos/');
  if (isDirect) {
    return {
      type: 'direct_video',
      streamUrl: trimmed,
      directStreamUrl: trimmed,
      openInNativeUrl: trimmed,
      originalUrl: trimmed,
      isDirectVideo: true,
      canEmbed: true
    };
  }

  // Generic Google Drive / Web iframe fallback
  return {
    type: 'iframe',
    streamUrl: trimmed,
    openInNativeUrl: trimmed,
    originalUrl: trimmed,
    isDirectVideo: false,
    canEmbed: true
  };
}

export function getGoogleDrivePreviewUrl(url?: string): string {
  return parseVideoSource(url).streamUrl;
}

export function getYouTubeVideoId(url?: string): string | null {
  if (!url) return null;
  const parsed = parseVideoSource(url);
  if (parsed.type === 'youtube' && parsed.fileId) {
    return parsed.fileId;
  }
  return null;
}

export function getYouTubeThumbnailUrl(url?: string, quality: 'maxres' | 'hq' | 'mq' = 'maxres'): string | null {
  const videoId = getYouTubeVideoId(url);
  if (!videoId) return null;
  if (quality === 'maxres') {
    return `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
  }
  if (quality === 'mq') {
    return `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
  }
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export function isValidGoogleDriveUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase().trim();
  return lower.includes('drive.google.com') || lower.includes('docs.google.com');
}
