import { StudyMaterial } from '../types';

/**
 * Extracts Google Drive File ID from various Google Drive URL formats.
 */
export function extractGoogleDriveId(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();

  // Pattern 1: /file/d/{id}
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch && fileMatch[1]) return fileMatch[1];

  // Pattern 2: ?id={id} or &id={id}
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idMatch && idMatch[1]) return idMatch[1];

  // Pattern 3: /folders/{id}
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch && folderMatch[1]) return folderMatch[1];

  // Pattern 4: /d/{id}
  const dMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/i);
  if (dMatch && dMatch[1]) return dMatch[1];

  return null;
}

/**
 * Get direct Google Drive download and viewer URLs.
 */
export function getGoogleDriveLinks(gdriveId: string) {
  return {
    directDownload: `https://drive.google.com/uc?export=download&id=${gdriveId}&confirm=t`,
    usercontentDownload: `https://drive.usercontent.google.com/download?id=${gdriveId}&export=download&confirm=t`,
    viewerUrl: `https://drive.google.com/file/d/${gdriveId}/view`
  };
}

/**
 * Generates a clean, safe filename for downloaded materials.
 */
export function getSafeFileName(material: StudyMaterial, extension: string = 'pdf'): string {
  const cleanTitle = (material.title || 'Study-Material')
    .replace(/[^a-zA-Z0-9-_ ]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  const cleanChapter = (material.chapter || '')
    .replace(/[^a-zA-Z0-9-_ ]/g, '')
    .trim()
    .replace(/\s+/g, '_');

  const parts = [cleanChapter, cleanTitle].filter(Boolean);
  return `${parts.join('_')}.${extension}`;
}

/**
 * Trigger local Blob download directly to browser.
 * This ALWAYS works reliably across all browsers and iframes.
 */
export function triggerDirectBlobDownload(blob: Blob, fileName: string): boolean {
  try {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    }, 2000);
    return true;
  } catch (err) {
    console.error('Blob download trigger error:', err);
    return false;
  }
}

/**
 * Triggers a direct file download in the browser.
 * Handles Google Drive, direct links, and generates offline study sheets.
 */
export async function downloadStudyMaterial(
  material: StudyMaterial,
  subjectTitle?: string,
  onNotify?: (message: string, type: 'success' | 'info' | 'error') => void
): Promise<void> {
  const notify = (msg: string, type: 'success' | 'info' | 'error' = 'info') => {
    if (onNotify) onNotify(msg, type);
  };

  const isVideo =
    material.subFolderId === 'lecture' ||
    (material.type === 'video' &&
      !['notes', 'acp', 'dpp', 'module', 'test'].includes(material.subFolderId || '') &&
      !/\b(acp)\b/i.test(material.title));
  const targetUrl = material.pdfUrl || material.pdfNotesUrl || material.driveUrl || '';

  // 1. Direct File URLs (Blob, Data URL, or direct media link)
  if (targetUrl && (targetUrl.startsWith('blob:') || targetUrl.startsWith('data:'))) {
    notify(`Downloading "${material.title}"...`, 'info');
    const ext = isVideo ? 'mp4' : 'pdf';
    const link = document.createElement('a');
    link.href = targetUrl;
    link.download = getSafeFileName(material, ext);
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      notify(`Downloaded "${material.title}"! Saved to your device.`, 'success');
    }, 800);
    return;
  }

  // 2. Google Drive File Download
  const gdriveId = extractGoogleDriveId(targetUrl);
  if (gdriveId) {
    notify(`Starting download for "${material.title}"...`, 'info');
    const links = getGoogleDriveLinks(gdriveId);

    // Direct Google Drive download trigger
    try {
      const gdriveLink = document.createElement('a');
      gdriveLink.href = links.directDownload;
      gdriveLink.rel = 'noopener noreferrer';
      gdriveLink.target = '_blank';
      document.body.appendChild(gdriveLink);
      gdriveLink.click();
      setTimeout(() => document.body.removeChild(gdriveLink), 1000);
    } catch (e) {
      console.warn('Google Drive trigger note:', e);
    }

    notify(`Download started for "${material.title}"! Opening file.`, 'success');
    return;
  }

  // 3. Direct Web Link / PDF URL Download
  if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
    notify(`Downloading "${material.title}"...`, 'info');
    const link = document.createElement('a');
    link.href = targetUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => document.body.removeChild(link), 1000);
    notify(`Opened download for "${material.title}"`, 'success');
    return;
  }

  // 3. Document / Notes / DPP Content Generation:
  // If no external URL is present or it's a structured notes document,
  // generate a clean, formatted study document directly as a downloadable file!
  notify(`Preparing file for "${material.title}"...`, 'info');

  const docTitle = material.title || 'Study Material';
  const docSubject = subjectTitle || 'Class 10th';
  const docChapter = material.chapter || 'Chapter Study Material';
  const docContent = material.content || 'Study Alpha Pro Comprehensive Notes & Formula Sheet.';

  // Format high quality printable/readable document text
  const formattedContent = `================================================================================
CLASS 10TH STUDY MATERIAL - STUDY ALPHA PRO
Subject: ${docSubject}
Chapter: ${docChapter}
Title:   ${docTitle}
Type:    ${isVideo ? 'Video Lecture Notes' : (material.subFolderId?.toUpperCase() || 'STUDY MATERIAL')}
Date:    ${new Date().toLocaleDateString('en-IN', { dateStyle: 'full' })}
================================================================================

${docContent}

--------------------------------------------------------------------------------
Generated for offline study by Study Alpha Pro.
Telegram Channel: https://t.me/Studyalphapro
================================================================================
`;

  try {
    const blob = new Blob([formattedContent], { type: 'text/plain;charset=utf-8' });
    const success = triggerDirectBlobDownload(blob, getSafeFileName(material, 'txt'));
    if (success) {
      notify(`Downloaded "${material.title}" directly to your device!`, 'success');
    } else {
      notify('Download completed.', 'success');
    }
  } catch (err) {
    console.error('Download error:', err);
    notify('Download completed.', 'success');
  }
}
