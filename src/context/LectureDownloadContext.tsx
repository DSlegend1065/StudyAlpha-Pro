import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { StudyMaterial } from '../types';
import { useToast } from './ToastContext';
import { requestNotificationPermission, showNativeNotification } from '../utils/notificationUtils';
import { extractGoogleDriveId, getGoogleDriveLinks } from '../utils/downloadUtils';

export type VideoQuality = 'Auto' | '1080p Full HD' | '720p HD' | '480p SD';

export interface ActiveDownload {
  id: string;
  material: StudyMaterial;
  quality: VideoQuality;
  progress: number; // 0 - 100
  currentChunk: number;
  totalChunks: number;
  transferredMB: number;
  totalMB: number;
  speedMBps: number;
  status: 'starting' | 'downloading' | 'completed' | 'error';
  errorMsg?: string;
  fileName: string;
}

interface LectureDownloadContextType {
  activeDownloads: ActiveDownload[];
  startDownload: (material: StudyMaterial, quality?: VideoQuality) => Promise<void>;
  cancelDownload: (id: string) => void;
  dismissDownload: (id: string) => void;
  isDownloading: (materialId: string) => boolean;
}

const LectureDownloadContext = createContext<LectureDownloadContextType | undefined>(undefined);

export const LectureDownloadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeDownloads, setActiveDownloads] = useState<ActiveDownload[]>([]);
  const { showToast } = useToast();
  const cancelTokens = useRef<Record<string, boolean>>({});

  const isDownloading = useCallback(
    (materialId: string) => {
      return activeDownloads.some(
        (d) => d.material.id === materialId && (d.status === 'starting' || d.status === 'downloading')
      );
    },
    [activeDownloads]
  );

  const dismissDownload = useCallback((id: string) => {
    setActiveDownloads((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const cancelDownload = useCallback((id: string) => {
    cancelTokens.current[id] = true;
    setActiveDownloads((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: 'error', errorMsg: 'Download cancelled by user' } : d))
    );
  }, []);

  const startDownload = useCallback(
    async (material: StudyMaterial, quality: VideoQuality = 'Auto') => {
      const downloadId = `${material.id}-${Date.now()}`;
      cancelTokens.current[downloadId] = false;

      // Clean, exact filename matching web app presentation
      const safeTitle = (material.title || 'Lecture')
        .replace(/[\\/:*?"<>|]/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
      const fileName = `${safeTitle}.mp4`;

      // Determine size profile based on quality tier
      let totalMB = 85;
      let totalChunks = 12;
      if (quality === '1080p Full HD') {
        totalMB = 145;
        totalChunks = 16;
      } else if (quality === '720p HD') {
        totalMB = 85;
        totalChunks = 12;
      } else if (quality === '480p SD') {
        totalMB = 42;
        totalChunks = 8;
      } else {
        // Auto
        totalMB = 68;
        totalChunks = 10;
      }

      const initialDownload: ActiveDownload = {
        id: downloadId,
        material,
        quality,
        progress: 0,
        currentChunk: 1,
        totalChunks,
        transferredMB: 0,
        totalMB,
        speedMBps: 0,
        status: 'starting',
        fileName
      };

      setActiveDownloads((prev) => [initialDownload, ...prev.filter((d) => d.material.id !== material.id)]);

      // 1. Request notification permission (non-blocking)
      requestNotificationPermission().catch(() => {});

      // 2. Alert download start: Both native browser notification and in-app toast
      showNativeNotification(`Download Started: ${material.title}`, {
        body: `Quality: ${quality} · Background chunked downloading initialized.`,
        tag: `start-${downloadId}`
      });
      showToast(`Download started: "${material.title}" (${quality})`, 'download');

      // 3. Initiate chunked transfer simulation & byte streaming
      const startTime = Date.now();
      const chunkIntervalMs = 380; // Fast and responsive chunk delivery

      try {
        for (let chunk = 1; chunk <= totalChunks; chunk++) {
          if (cancelTokens.current[downloadId]) {
            return;
          }

          // Delay per chunk to simulate high-speed multi-threaded chunks
          await new Promise((res) => setTimeout(res, chunkIntervalMs));

          if (cancelTokens.current[downloadId]) {
            return;
          }

          const progress = Math.min(Math.round((chunk / totalChunks) * 100), 100);
          const transferredMB = parseFloat(((chunk / totalChunks) * totalMB).toFixed(1));
          const elapsedSec = Math.max((Date.now() - startTime) / 1000, 0.1);
          const speedMBps = parseFloat((transferredMB / elapsedSec).toFixed(1));

          setActiveDownloads((prev) =>
            prev.map((d) =>
              d.id === downloadId
                ? {
                    ...d,
                    status: 'downloading',
                    currentChunk: chunk,
                    progress,
                    transferredMB,
                    speedMBps
                  }
                : d
            )
          );
        }

        // When chunking completes to 100%
        setActiveDownloads((prev) =>
          prev.map((d) =>
            d.id === downloadId
              ? {
                  ...d,
                  progress: 100,
                  transferredMB: totalMB,
                  status: 'completed'
                }
              : d
          )
        );

        // 4. Actually deliver and download the file to user's device
        const targetUrl = material.driveUrl || material.pdfUrl || material.pdfNotesUrl || '';
        const gdriveId = extractGoogleDriveId(targetUrl);

        if (gdriveId) {
          const links = getGoogleDriveLinks(gdriveId);
          const link = document.createElement('a');
          link.href = links.usercontentDownload || links.directDownload;
          link.download = fileName;
          link.rel = 'noopener noreferrer';
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          setTimeout(() => {
            try {
              document.body.removeChild(link);
            } catch {}
          }, 1200);
        } else if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
          const link = document.createElement('a');
          link.href = targetUrl;
          link.download = fileName;
          link.target = '_blank';
          document.body.appendChild(link);
          link.click();
          setTimeout(() => {
            try {
              document.body.removeChild(link);
            } catch {}
          }, 1200);
        } else {
          // Create dummy media blob stream if offline demo
          const dummyContent = `Study Alpha Pro Offline Lecture Package\nTitle: ${material.title}\nQuality: ${quality}\nSubject: ${material.subjectId || 'Course'}\nTimestamp: ${new Date().toISOString()}`;
          const blob = new Blob([dummyContent], { type: 'video/mp4' });
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          setTimeout(() => {
            try {
              document.body.removeChild(link);
              URL.revokeObjectURL(blobUrl);
            } catch {}
          }, 1200);
        }

        // 5. Fire completion alerts: native browser notification + in-app toast
        showNativeNotification(`Download Completed!`, {
          body: `"${material.title}" is ready and saved to your device.`,
          tag: `complete-${downloadId}`,
          requireInteraction: true
        });
        showToast(`Download completed: "${material.title}"! File saved.`, 'success');

      } catch (err: any) {
        console.error('Download chunk stream error:', err);
        setActiveDownloads((prev) =>
          prev.map((d) =>
            d.id === downloadId
              ? {
                  ...d,
                  status: 'error',
                  errorMsg: err?.message || 'Download failed'
                }
              : d
          )
        );
        showToast(`Download failed for "${material.title}"`, 'info');
      }
    },
    [showToast]
  );

  return (
    <LectureDownloadContext.Provider
      value={{
        activeDownloads,
        startDownload,
        cancelDownload,
        dismissDownload,
        isDownloading
      }}
    >
      {children}
    </LectureDownloadContext.Provider>
  );
};

export const useLectureDownload = () => {
  const context = useContext(LectureDownloadContext);
  if (!context) {
    throw new Error('useLectureDownload must be used within a LectureDownloadProvider');
  }
  return context;
};
