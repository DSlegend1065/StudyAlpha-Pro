import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { StudyMaterial } from '../types';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition, useMotionBlur } from '../context/MotionBlurContext';
import { X, Image as ImageIcon, Download } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getCloudFileObjectUrlSync,
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from '../utils/cloudFileStorage';
import { triggerDirectMaterialDownload } from '../utils/directDownloadService';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import {
  isProtonDriveUrl,
  isSafeHttpUrl,
  normalizeCloudStorageDirectUrl,
  sanitizeInputUrl
} from '../utils/driveUtils';
import { ProtonDriveDirectPanel } from './ProtonDriveDirectPanel';

interface StudyPhotoPreviewModalProps {
  material: StudyMaterial;
  onClose: () => void;
}

export const StudyPhotoPreviewModal: React.FC<StudyPhotoPreviewModalProps> = ({
  material,
  onClose
}) => {
  const { soundEnabled, hapticsEnabled } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const prefersReducedMotion = useReducedMotion();
  const skipBlurMotion = Boolean(isLowEndDevice || prefersReducedMotion);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [useProxyFallback, setUseProxyFallback] = useState(false);

  const rawUrl = normalizeCloudStorageDirectUrl(
    sanitizeInputUrl(material.driveUrl || material.pdfUrl || material.thumbnailUrl || '')
  );
  const isCloudPhoto = isCloudFileUrl(rawUrl);
  const [resolvedCloudUrl, setResolvedCloudUrl] = useState<string>(() =>
    isCloudPhoto ? getCloudFileObjectUrlSync(rawUrl)?.objectUrl || '' : ''
  );
  const [isResolvingCloud, setIsResolvingCloud] = useState<boolean>(
    () => isCloudPhoto && !getCloudFileObjectUrlSync(rawUrl)?.objectUrl
  );

  useEffect(() => {
    setIsLoaded(false);
    setHasError(false);
    setUseProxyFallback(false);
    if (!isCloudPhoto) {
      setResolvedCloudUrl('');
      setIsResolvingCloud(false);
      if (!rawUrl.trim()) {
        setHasError(true);
      }
      return;
    }
    const cached = getCloudFileObjectUrlSync(rawUrl);
    if (cached?.objectUrl) {
      setResolvedCloudUrl(cached.objectUrl);
      setIsResolvingCloud(false);
      return;
    }
    let cancelled = false;
    setIsResolvingCloud(true);
    resolveCloudFileToObjectUrl(rawUrl)
      .then((res) => {
        if (cancelled) return;
        const url = res?.objectUrl || '';
        setResolvedCloudUrl(url);
        setIsResolvingCloud(false);
        if (!url) setHasError(true);
      })
      .catch(() => {
        if (!cancelled) {
          setIsResolvingCloud(false);
          setHasError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isCloudPhoto, rawUrl]);

  const [retrySeed, setRetrySeed] = useState(0);
  const { showToast } = useStudy();
  useModalScrollLock(true);

  const handleClose = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('micro');
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playSound('pop', soundEnabled);
        triggerHaptic('light', hapticsEnabled);
        emitCrispBlurTransition('micro');
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [hapticsEnabled, onClose, soundEnabled]);

  const resolveDrivePreviewUrl = (url: string): string => {
    if (!url.includes('drive.google.com')) return url;
    const idMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idMatch?.[1]) {
      return `https://drive.google.com/file/d/${idMatch[1]}/preview`;
    }
    return url.replace(/\/view.*$/, '/preview').replace(/\/preview.*$/, '/preview');
  };

  const isProtonPhoto = !isCloudPhoto && isProtonDriveUrl(rawUrl);
  const basePhotoUrl = isCloudPhoto ? resolvedCloudUrl : resolveDrivePreviewUrl(rawUrl);
  const isDriveEmbed = !isCloudPhoto && !isProtonPhoto && basePhotoUrl.includes('drive.google.com');
  const resolvedPhotoUrl =
    !isCloudPhoto && !isDriveEmbed && !isProtonPhoto && useProxyFallback && isSafeHttpUrl(basePhotoUrl)
      ? `/api/media/proxy?url=${encodeURIComponent(basePhotoUrl)}`
      : basePhotoUrl;

  if (isProtonPhoto) {
    return createPortal(
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
        data-modal="true"
        data-modal-root="true"
        className="study-modal-overlay modal-backdrop fixed inset-0 z-[2147483647] flex items-center justify-center select-none overflow-hidden overscroll-none p-3 sm:p-4"
      >
        <div
          data-modal-card="true"
          className="relative w-full overflow-hidden flex flex-col max-w-2xl h-[70dvh] rounded-[24px] bg-white dark:bg-[#0D111B] border border-black/[0.08] dark:border-white/15 shadow-2xl"
        >
          <ProtonDriveDirectPanel
            material={material}
            protonUrl={rawUrl}
            onClose={handleClose}
            onShowToast={showToast}
          />
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      data-modal="true"
      data-modal-root="true"
      className="study-modal-overlay modal-backdrop animate-backdropFade fixed inset-0 z-[2147483647] flex items-center justify-center select-none overflow-hidden overscroll-none p-3 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: skipBlurMotion ? 0.14 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        data-modal-card="true"
        className="relative w-full overflow-hidden flex flex-col max-w-4xl h-[86dvh] rounded-[24px] bg-white dark:bg-[#0B0F17] border border-black/[0.08] dark:border-white/15 shadow-2xl text-[#14171F] dark:text-white"
      >
        {/* Header: Title + Download + Close */}
        <div className="h-13 px-4 sm:px-5 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#111827] border-b border-black/[0.08] dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImageIcon className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <h2 className="text-xs sm:text-sm font-bold truncate text-[#14171F] dark:text-white">
              {material.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {resolvedPhotoUrl && (
              <button
                type="button"
                onClick={() => void triggerDirectMaterialDownload(material)}
                aria-label="Download image"
                title="Download image"
                className="no-liquid w-8 h-8 rounded-full bg-sky-500/15 hover:bg-sky-500 text-sky-700 dark:text-sky-300 hover:text-white flex items-center justify-center cursor-pointer transition"
              >
                <Download className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="no-liquid w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Photo Canvas */}
        <div
          data-photo-viewer="true"
          className="relative flex-1 w-full overflow-auto flex items-center justify-center p-3 sm:p-5 bg-[#F4F7FC] dark:bg-[#070A12]"
        >
          {isDriveEmbed ? (
            <iframe
              key={`${resolvedPhotoUrl}-${retrySeed}`}
              src={resolvedPhotoUrl}
              title={material.title}
              className="w-full h-full border-none rounded-lg"
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          ) : resolvedPhotoUrl ? (
            <img
              key={`${resolvedPhotoUrl}-${retrySeed}`}
              src={resolvedPhotoUrl}
              alt={material.title}
              referrerPolicy="no-referrer"
              onLoad={() => setIsLoaded(true)}
              onError={() => {
                if (!isCloudPhoto && !useProxyFallback && isSafeHttpUrl(basePhotoUrl)) {
                  setUseProxyFallback(true);
                  return;
                }
                setHasError(true);
              }}
              className={`max-w-full max-h-full object-contain rounded-xl transition-opacity duration-200 ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ) : null}

          {(!isLoaded || isResolvingCloud) && !hasError && !isDriveEmbed && (resolvedPhotoUrl || isResolvingCloud) && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#070A12]/70 pointer-events-none">
              <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {hasError && (
            <div className="text-center space-y-3 p-6">
              <ImageIcon className="w-8 h-8 mx-auto text-sky-400" />
              <p className="text-xs text-slate-500 dark:text-slate-300">Unable to load photo preview.</p>
              <button
                type="button"
                onClick={() => {
                  setHasError(false);
                  setIsLoaded(false);
                  setUseProxyFallback(false);
                  setRetrySeed((s) => s + 1);
                }}
                className="no-liquid px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold cursor-pointer transition"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

