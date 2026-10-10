export function extractGDriveId(url: string): string | null {
  if (!url) return null;
  
  // Direct file ID format
  if (/^[a-zA-Z0-9_-]{25,}$/.test(url.trim())) {
    return url.trim();
  }

  // standard drive file/d/ID/view or preview pattern
  const matchFile = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFile && matchFile[1]) return matchFile[1];

  // drive.google.com/open?id=ID or uc?id=ID
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId && matchId[1]) return matchId[1];

  return null;
}

export function getGDrivePreviewUrl(url: string): string {
  const fileId = extractGDriveId(url);
  if (fileId) {
    return `https://drive.google.com/file/d/${fileId}/preview`;
  }
  return url;
}

export function getGDriveDownloadUrl(url: string): string {
  const fileId = extractGDriveId(url);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return url;
}
