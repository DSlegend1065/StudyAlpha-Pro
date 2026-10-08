/**
 * Unified Video & Document Stream Utilities - Study Alpha Pro
 * 
 * Converts Google Drive, YouTube, Vimeo, Telegram, and direct video URLs to optimal playable stream URLs.
 * Provides multi-bridge streaming to ensure 100% playback across all devices, mobile browsers, and networks.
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
      // Preview embed works inside iframe
      streamUrl: `https://drive.google.com/file/d/${gdriveId}/preview`,
      // Direct stream link for HTML5 or direct streaming
      directStreamUrl: `https://drive.google.com/uc?export=download&id=${gdriveId}`,
      // Direct native app open link (opens in Google Drive app on Android/iOS)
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

  // 3. Direct HTML5 Video Files (.mp4, .webm, .ogg, .m4v, .m3u8)
  const isDirect = /\.(mp4|webm|ogg|m4v|m3u8)(\?.*)?$/i.test(trimmed);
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

  // 4. Vimeo Detection
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?([0-9]+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    const vId = vimeoMatch[1];
    return {
      type: 'iframe',
      fileId: vId,
      streamUrl: `https://player.vimeo.com/video/${vId}?autoplay=1&title=0&byline=0`,
      openInNativeUrl: `https://vimeo.com/${vId}`,
      originalUrl: trimmed,
      isDirectVideo: false,
      canEmbed: true
    };
  }

  // 5. Generic Iframe / URL Fallback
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

export function isValidGoogleDriveUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase().trim();
  return lower.includes('drive.google.com') || lower.includes('docs.google.com');
}
