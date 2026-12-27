import React, { useState, useRef, useEffect } from 'react';
import { X, Upload, Link2, RotateCcw, Play, Clock, Check, AlertCircle } from 'lucide-react';
import { StudyMaterial } from '../types';
import { useVideoDuration } from '../utils/videoDurationService';

interface LectureThumbnailModalProps {
  material: StudyMaterial | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (id: string, thumbnailUrl: string) => Promise<{ ok: boolean; error?: string }>;
}

const MAX_DATA_URL_LENGTH = 260000;

/**
 * Compress any uploaded image file client-side to a crisp 16:9 JPEG data URL
 * so it stays well within Firestore document limits and loads rapidly.
 */
async function compressImageToThumbnail(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const targetW = 640;
        const targetH = 360;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable on this device.'));
          return;
        }

        // Cover-crop cleanly to 16:9 centered
        const srcRatio = img.width / Math.max(1, img.height);
        const dstRatio = targetW / targetH;
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (srcRatio > dstRatio) {
          sw = img.height * dstRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / dstRatio;
          sy = (img.height - sh) / 2;
        }

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

        // Try descending qualities until comfortably under limit
        for (const q of [0.82, 0.72, 0.62, 0.5]) {
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
            resolve(dataUrl);
            return;
          }
        }
        // Fallback smaller resolution
        const smallCanvas = document.createElement('canvas');
        smallCanvas.width = 480;
        smallCanvas.height = 270;
        const sctx = smallCanvas.getContext('2d');
        if (!sctx) {
          reject(new Error('Image is too large to save.'));
          return;
        }
        sctx.drawImage(canvas, 0, 0, 480, 270);
        const finalUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
        if (finalUrl.length <= MAX_DATA_URL_LENGTH) {
          resolve(finalUrl);
        } else {
          reject(new Error('Image is too large even after compression. Try a smaller image or URL.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const LectureThumbnailModal: React.FC<LectureThumbnailModalProps> = ({
  material,
  isOpen,
  onClose,
  onSave
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [previewSrc, setPreviewSrc] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rawVideoUrl = (material?.driveUrl || material?.pdfUrl || '').trim();
  const { formattedDuration } = useVideoDuration(rawVideoUrl, material?.size, {
    priority: true,
    enabled: Boolean(isOpen && rawVideoUrl)
  });

  useEffect(() => {
    if (isOpen && material) {
      const existing = (material.thumbnailUrl || '').trim();
      setPreviewSrc(existing);
      setUrlInput(existing.startsWith('http') ? existing : '');
      setPreviewFailed(false);
      setErrorMsg(null);
      setIsCompressing(false);
      setIsSaving(false);
    }
  }, [isOpen, material]);

  if (!isOpen || !material) return null;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPG, PNG, WebP).');
      return;
    }
    setErrorMsg(null);
    setIsCompressing(true);
    try {
      const compressed = await compressImageToThumbnail(file);
      setPreviewSrc(compressed);
      setUrlInput('');
      setPreviewFailed(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to process image.');
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = (raw: string) => {
    setUrlInput(raw);
    const trimmed = raw.trim();
    setErrorMsg(null);
    setPreviewFailed(false);
    if (!trimmed) {
      setPreviewSrc('');
      return;
    }
    if (/^https?:\/\/.+/i.test(trimmed) || /^data:image\//i.test(trimmed)) {
      setPreviewSrc(trimmed);
    }
  };

  const handleResetDefault = () => {
    setPreviewSrc('');
    setUrlInput('');
    setPreviewFailed(false);
    setErrorMsg(null);
  };

  const handleSave = async () => {
    const candidate = previewSrc.trim();
    if (
      candidate &&
      !/^https?:\/\/.+/i.test(candidate) &&
      !/^data:image\//i.test(candidate) &&
      !candidate.startsWith('/')
    ) {
      setErrorMsg('Enter a valid image URL starting with https:// or upload a file.');
      return;
    }
    if (candidate.length > 350000) {
      setErrorMsg('Image is too large. Please pick a smaller image or use a direct URL.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    const result = await onSave(material.id, candidate);
    setIsSaving(false);
    if (result.ok) {
      onClose();
    } else {
      setErrorMsg(result.error || 'Could not save lecture thumbnail.');
    }
  };

  const showImg = Boolean(previewSrc && !previewFailed);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Change Lecture Thumbnail"
      onClick={() => {
        if (!isSaving) onClose();
      }}
      className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F1623] border border-[#DCEEE4] dark:border-slate-700 shadow-2xl overflow-hidden text-[#0F172A] dark:text-white"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#EAF3EE] dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold truncate">Change Lecture DP</h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 truncate mt-0.5">
              {material.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close"
            className="no-liquid w-8 h-8 rounded-lg flex items-center justify-center border border-[#E2ECE6] dark:border-slate-700 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F3FAF6] dark:hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Live 16:9 Preview matching exact lecture card look */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              Live Card Preview
            </span>
            <div className="rounded-xl border border-[#EAF3EE] dark:border-slate-800 bg-[#F8FCFA] dark:bg-slate-900/60 p-3 flex items-center gap-3.5">
              <div className="relative w-[132px] aspect-[16/9] rounded-xl overflow-hidden shrink-0 border border-[#D4E9DC] dark:border-white/15 bg-gradient-to-br from-[#DEF3E7] to-[#C8E9D7] dark:from-[#0B221B] dark:to-[#133A2C] flex items-center justify-center">
                {showImg && (
                  <img
                    src={previewSrc}
                    alt="Thumbnail preview"
                    referrerPolicy="no-referrer"
                    onError={() => setPreviewFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                {showImg && <div className="absolute inset-0 bg-black/10" />}
                <span className="relative z-10 w-8 h-8 rounded-full bg-[#10B981] text-white flex items-center justify-center shadow-[0_3px_10px_rgba(5,150,105,0.45)]">
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
                {formattedDuration && (
                  <span className="absolute bottom-1 right-1 z-20 rounded-full bg-white text-[#059669] border border-[#BBF7D0] px-1.5 py-[1px] text-[9px] font-bold leading-tight shadow-[0_2px_6px_rgba(15,23,42,0.2)]">
                    {formattedDuration}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs font-bold line-clamp-2 text-[#111827] dark:text-white leading-snug">
                  {material.title}
                </p>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EDFBF3] border border-[#D1F5E0] text-[#059669] px-2 py-0.5 text-[10px] font-semibold">
                  <Clock className="w-2.5 h-2.5" />
                  <span>{formattedDuration || 'Video'}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Upload Button */}
          <div className="flex items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isCompressing || isSaving}
              className="no-liquid flex-1 inline-flex items-center justify-center gap-2 h-10 rounded-xl bg-[#EDFBF3] hover:bg-[#DDF7E8] dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-[#B7EBD0] dark:border-emerald-500/35 text-[#059669] dark:text-emerald-300 text-xs font-bold cursor-pointer transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>{isCompressing ? 'Compressing...' : 'Upload Photo'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetDefault}
              disabled={isSaving || (!previewSrc && !urlInput)}
              className="no-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#E2E8F0] dark:border-slate-700 text-[#475569] dark:text-slate-300 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Direct URL Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="lecture-thumb-url"
              className="text-xs font-semibold text-[#475569] dark:text-slate-300 flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Or paste image URL</span>
            </label>
            <input
              id="lecture-thumb-url"
              type="url"
              value={urlInput}
              onChange={(e) => handleApplyUrl(e.target.value)}
              placeholder="https://example.com/lecture-thumbnail.jpg"
              className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCEEE4] dark:border-slate-700 text-xs sm:text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20"
            />
          </div>

          {previewFailed && previewSrc && (
            <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Preview could not load this URL. Check the link or upload an image.</span>
            </p>
          )}

          {errorMsg && (
            <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-[#F8FCFA] dark:bg-slate-900/60 border-t border-[#EAF3EE] dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="no-liquid h-9 px-4 rounded-xl text-xs font-semibold text-[#475569] dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isCompressing}
            className="no-liquid inline-flex items-center gap-1.5 h-9 px-5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-bold shadow-[0_4px_12px_-3px_rgba(16,185,129,0.5)] cursor-pointer transition-colors disabled:opacity-60"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{isSaving ? 'Saving...' : 'Save DP'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
