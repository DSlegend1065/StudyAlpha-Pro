import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { StudyMaterial } from '../types';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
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
  isSafeHttpUrl,
  normalizeCloudStorageDirectUrl,
  sanitizeInputUrl
} from '../utils/driveUtils';

interface StudyPhotoPreviewModalProps {
  material: StudyMaterial;
  onClose: () => void;
}

export const StudyPhotoPreviewModal: React.FC<StudyPhotoPreviewModalProps> = ({
  material,
  onClose
}) => {
  const { soundEnabled, hapticsEnabled, uiMode } = useStudy();
  const isOldUi = uiMode === 'old';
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

  useModalScrollLock(true);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleClose = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('micro');
    onClose();
  };

  const resolveDrivePreviewUrl = (url: string): string => {
    if (!url.includes('drive.google.com')) return url;
    const idMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idMatch?.[1]) {
      return `https://drive.google.com/file/d/${idMatch[1]}/preview`;
    }
    return url.replace(/\/view.*$/, '/preview').replace(/\/preview.*$/, '/preview');
  };

  const basePhotoUrl = isCloudPhoto ? resolvedCloudUrl : resolveDrivePreviewUrl(rawUrl);
  const isDriveEmbed = !isCloudPhoto && basePhotoUrl.includes('drive.google.com');
  const resolvedPhotoUrl =
    !isCloudPhoto && !isDriveEmbed && useProxyFallback && isSafeHttpUrl(basePhotoUrl)
      ? `/api/media/proxy?url=${encodeURIComponent(basePhotoUrl)}`
      : basePhotoUrl;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isOldUi) handleClose();
      }}
      data-modal="true"
      data-modal-root="true"
      className={`study-modal-overlay modal-backdrop animate-backdropFade fixed inset-0 z-[2147483647] flex items-center justify-center select-none overflow-hidden overscroll-none ${
        isOldUi ? 'p-0 bg-[#090d16]' : 'p-3 sm:p-4'
      }`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14, filter: 'blur(16px)' }}
        animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        data-modal-card="true"
        className={`relative w-full overflow-hidden flex flex-col ${
          isOldUi
            ? 'h-[100dvh] bg-[#090d16] text-white'
            : 'max-w-4xl h-[86dvh] rounded-[24px] bg-white/90 dark:bg-[#0B0F19]/90 backdrop-blur-2xl border border-white/80 dark:border-white/15 shadow-2xl text-[#14171F] dark:text-white'
        }`}
      >
        {/* Header: Title + Download + Close */}
        <div
          className={`h-13 px-4 sm:px-5 flex items-center justify-between gap-3 shrink-0 ${
            isOldUi
              ? 'bg-[#090d16]/90 backdrop-blur-xl border-b border-emerald-500/15'
              : 'bg-white/78 dark:bg-[#0F1523]/85 backdrop-blur-xl border-b border-black/[0.08] dark:border-white/10'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ImageIcon
              className={`w-4 h-4 shrink-0 ${
                isOldUi ? 'text-emerald-400' : 'text-sky-600 dark:text-sky-400'
              }`}
            />
            <h2
              className={`text-xs sm:text-sm font-bold truncate ${
                isOldUi ? 'text-white' : 'text-[#14171F] dark:text-white'
              }`}
            >
              {material.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {resolvedPhotoUrl && !isDriveEmbed && (
              <button
                type="button"
                onClick={() => triggerDirectMaterialDownload(material)}
                aria-label="Download image"
                title="Download image"
                className={
                  isOldUi
                    ? 'no-liquid h-8 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 border border-emerald-500/35 text-emerald-300 hover:text-black inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors'
                    : 'no-liquid w-8 h-8 rounded-full bg-emerald-500/15 hover:bg-emerald-500 text-emerald-700 dark:text-emerald-300 hover:text-white flex items-center justify-center cursor-pointer transition'
                }
              >
                <Download className="w-4 h-4" />
                {isOldUi && <span className="hidden sm:inline text-[11px]">Download</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className={
                isOldUi
                  ? 'no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-rose-600 border border-zinc-700/80 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0'
                  : 'no-liquid w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition shrink-0'
              }
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Photo Canvas */}
        <div
          className={`relative flex-1 w-full overflow-auto flex items-center justify-center p-3 sm:p-5 ${
            isOldUi ? 'bg-[#06090e]' : 'bg-[#F4F7FC] dark:bg-[#070A12]'
          }`}
        >
          {isDriveEmbed ? (
            <iframe
              src={resolvedPhotoUrl}
              title={material.title}
              className="w-full h-full border-none rounded-lg"
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          ) : resolvedPhotoUrl ? (
            <img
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
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
              <div
                className={`w-8 h-8 border-2 ${
                  isOldUi ? 'border-emerald-400' : 'border-sky-400'
                } border-t-transparent rounded-full animate-spin`}
              />
            </div>
          )}

          {hasError && (
            <div className="text-center space-y-2 p-6">
              <ImageIcon
                className={`w-8 h-8 mx-auto ${isOldUi ? 'text-emerald-400' : 'text-sky-400'}`}
              />
              <p className="text-xs text-slate-300">Unable to load photo preview.</p>
            </div>
          )}
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

