import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { StudyMaterial } from '../types';
import { useStudy } from '../context/StudyContext';
import { X, Image as ImageIcon } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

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

  const rawUrl = material.driveUrl || material.pdfUrl || material.thumbnailUrl || '';
  const resolvedPhotoUrl = rawUrl.includes('drive.google.com')
    ? rawUrl.replace(/\/view.*$/, '/preview').replace(/\/preview.*$/, '/preview')
    : rawUrl;
  const isDriveEmbed = resolvedPhotoUrl.includes('drive.google.com');

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      data-modal="true"
      className={`study-modal-overlay modal-backdrop fixed inset-0 z-[2147483647] flex items-center justify-center p-3 sm:p-4 select-none ${
        isOldUi ? 'bg-black font-mono' : 'bg-black/90'
      }`}
    >
      <div
        className={`relative w-full max-w-4xl h-[86dvh] overflow-hidden flex flex-col ${
          isOldUi
            ? 'bg-black border-2 border-[#00FF00] text-[#00FF00]'
            : 'rounded-[22px] bg-[#0B0F19] border border-white/15 shadow-2xl text-white'
        }`}
      >
        {/* Clean Minimal Header: Title + Close */}
        <div
          className={`h-13 px-4 sm:px-5 flex items-center justify-between gap-3 shrink-0 ${
            isOldUi
              ? 'bg-black border-b-2 border-[#00FF00]'
              : 'bg-[#0F1523] border-b border-white/10'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ImageIcon className={`w-4 h-4 shrink-0 ${isOldUi ? 'text-[#00FF00]' : 'text-sky-400'}`} />
            <h2 className={`text-xs sm:text-sm font-bold truncate ${isOldUi ? 'text-[#00FF00] uppercase' : 'text-white'}`}>
              {material.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className={
              isOldUi
                ? 'bg-black border-2 border-[#00FF00] text-[#00FF00] px-2.5 py-1 text-xs font-bold uppercase cursor-pointer shrink-0'
                : 'no-liquid w-9 h-9 rounded-full bg-white/10 hover:bg-rose-500/85 text-white flex items-center justify-center cursor-pointer transition shrink-0'
            }
          >
            {isOldUi ? '[ X ]' : <X className="w-4 h-4" />}
          </button>
        </div>

        {/* Clean Photo Canvas */}
        <div className={`relative flex-1 w-full overflow-auto flex items-center justify-center p-3 ${isOldUi ? 'bg-black' : 'bg-[#070A12]'}`}>
          {isDriveEmbed ? (
            <iframe
              src={resolvedPhotoUrl}
              title={material.title}
              className="w-full h-full border-none"
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          ) : (
            <img
              src={resolvedPhotoUrl}
              alt={material.title}
              onLoad={() => setIsLoaded(true)}
              onError={() => setHasError(true)}
              className={`max-w-full max-h-full object-contain ${
                isOldUi ? '' : 'rounded-xl transition-opacity duration-200'
              } ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
            />
          )}

          {!isLoaded && !hasError && !isDriveEmbed && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
              {isOldUi ? (
                <span className="text-xs font-bold uppercase text-[#00FF00]">[ LOADING IMAGE... ]</span>
              ) : (
                <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
              )}
            </div>
          )}

          {hasError && (
            <div className="text-center space-y-2 p-6">
              <ImageIcon className={`w-8 h-8 mx-auto ${isOldUi ? 'text-[#00FF00]' : 'text-sky-400'}`} />
              <p className={`text-xs ${isOldUi ? 'text-[#00FF00] uppercase' : 'text-slate-300'}`}>
                Unable to load photo preview.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
