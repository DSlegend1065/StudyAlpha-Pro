import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { useStudy } from '../context/StudyContext';
import { X, Image as ImageIcon, Download } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getCloudFileObjectUrlSync,
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from '../utils/cloudFileStorage';
import { triggerDirectMaterialDownload } from '../utils/directDownloadService';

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

  const rawUrl = material.driveUrl || material.pdfUrl || material.thumbnailUrl || '';
  const isCloudPhoto = isCloudFileUrl(rawUrl);
  const [resolvedCloudUrl, setResolvedCloudUrl] = useState<string>(() =>
    isCloudPhoto ? getCloudFileObjectUrlSync(rawUrl)?.objectUrl || '' : ''
  );

  useEffect(() => {
    setIsLoaded(false);
    setHasError(false);
    if (!isCloudPhoto) {
      setResolvedCloudUrl('');
      return;
    }
    const cached = getCloudFileObjectUrlSync(rawUrl);
    if (cached?.objectUrl) {
      setResolvedCloudUrl(cached.objectUrl);
      return;
    }
    let cancelled = false;
    resolveCloudFileToObjectUrl(rawUrl)
      .then((res) => {
        if (!cancelled) setResolvedCloudUrl(res?.objectUrl || '');
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isCloudPhoto, rawUrl]);

  useEffect(() => {
    const savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('modal-open');
      document.body.style.overflow = savedBodyOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleClose = () => {
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    onClose();
  };

  const resolvedPhotoUrl = isCloudPhoto
    ? resolvedCloudUrl
    : rawUrl.includes('drive.google.com')
    ? rawUrl.replace(/\/view.*$/, '/preview').replace(/\/preview.*$/, '/preview')
    : rawUrl;
  const isDriveEmbed = !isCloudPhoto && resolvedPhotoUrl.includes('drive.google.com');

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isOldUi) handleClose();
      }}
      data-modal="true"
      className={`study-modal-overlay modal-backdrop fixed inset-0 z-[2147483647] flex items-center justify-center select-none ${
        isOldUi ? 'p-0 bg-[#090d16]' : 'p-3 sm:p-4 bg-black/90'
      }`}
    >
      <div
        className={`relative w-full overflow-hidden flex flex-col ${
          isOldUi
            ? 'h-[100dvh] bg-[#090d16] text-white'
            : 'max-w-4xl h-[86dvh] rounded-[22px] bg-[#0B0F19] border border-white/15 shadow-2xl text-white'
        }`}
      >
        {/* Header: Title + Download + Close */}
        <div
          className={`h-13 px-4 sm:px-5 flex items-center justify-between gap-3 shrink-0 ${
            isOldUi
              ? 'bg-[#090d16] border-b border-zinc-800/90'
              : 'bg-[#0F1523] border-b border-white/10'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ImageIcon
              className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-emerald-400' : 'text-sky-400'}`}
            />
            <h2 className="text-xs sm:text-sm font-bold truncate text-white">{material.title}</h2>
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
                    : 'no-liquid w-8 h-8 rounded-full bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-white flex items-center justify-center cursor-pointer transition'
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
                  : 'no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer transition shrink-0'
              }
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Photo Canvas */}
        <div
          className={`relative flex-1 w-full overflow-auto flex items-center justify-center p-3 sm:p-5 ${
            isOldUi ? 'bg-[#06090e]' : 'bg-[#070A12]'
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
              onLoad={() => setIsLoaded(true)}
              onError={() => setHasError(true)}
              className={`max-w-full max-h-full object-contain rounded-xl transition-opacity duration-200 ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          ) : null}

          {!isLoaded && !hasError && !isDriveEmbed && (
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
      </div>
    </div>,
    document.body
  );
};

