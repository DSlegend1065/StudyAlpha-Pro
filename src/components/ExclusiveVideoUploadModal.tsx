import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  UploadCloud,
  FileText,
  Sparkles,
  X,
  CheckCircle2,
  Link2,
  FileCheck
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  getGoogleDriveThumbnail,
  extractGoogleDriveId
} from '../utils/driveUtils';
import {
  uploadFileToCloudFirestore,
  compressImageFileToDataUrl,
  formatFileBytes
} from '../utils/cloudFileStorage';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  analyzeLinkAgainstMaterials,
  findDuplicateByFileMetadata
} from '../utils/linkIntelligence';
import { DuplicateLinkAlertBanner } from './DuplicateLinkAlertBanner';
import { extractMidframeFromFile } from '../utils/videoMidframeExtractor';

interface ExclusiveVideoUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSubFolderId?: string | null;
  categoryFolderId?: 'corn' | 'leaks' | null;
  targetSubjectId?: string;
  targetSubjectTitle?: string;
  availableSubFolders?: Array<{ id: string; title: string }>;
}

export const ExclusiveVideoUploadModal: React.FC<ExclusiveVideoUploadModalProps> = ({
  isOpen,
  onClose,
  currentSubFolderId,
  categoryFolderId: initialCategoryFolderId,
  targetSubjectId,
  targetSubjectTitle,
  availableSubFolders
}) => {
  const {
    studyMaterials,
    subjects,
    subFolders,
    createStudyMaterial,
    showToast,
    soundEnabled,
    hapticsEnabled
  } = useStudy();
  const effectiveSubjectId = targetSubjectId || 'exclusive_content';
  const isExclusive = effectiveSubjectId.startsWith('exclusive_');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resourceUrlInput, setResourceUrlInput] = useState<string>('');
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('link');
  const [allowDuplicateUpload, setAllowDuplicateUpload] = useState<boolean>(false);

  const [title, setTitle] = useState<string>('');
  const [chapter, setChapter] = useState<string>(isExclusive ? 'Exclusive Pack' : 'Study Notes');
  const [targetCategoryFolderId, setTargetCategoryFolderId] = useState<'corn' | 'leaks'>(
    initialCategoryFolderId || 'corn'
  );
  const [subFolderId, setSubFolderId] = useState<string>(
    currentSubFolderId || 'notes'
  );
  const [customSize, setCustomSize] = useState<string>('');

  const [recognizedThumbnail, setRecognizedThumbnail] = useState<string>('');
  const [isRecognizing, setIsRecognizing] = useState<boolean>(false);
  const [recognitionStatus, setRecognitionStatus] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [uploadProgressPct, setUploadProgressPct] = useState<number>(0);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef<boolean>(false);
  const lastAlertedDupKeyRef = useRef<string>('');

  const linkAnalysis = useMemo(
    () =>
      analyzeLinkAgainstMaterials(resourceUrlInput, studyMaterials, subjects, subFolders, {
        targetSubjectId: effectiveSubjectId,
        targetSubFolderId: subFolderId,
        includeExclusive: true
      }),
    [resourceUrlInput, studyMaterials, subjects, subFolders, effectiveSubjectId, subFolderId]
  );

  const fileDuplicateAnalysis = useMemo(() => {
    if (!selectedFile) return null;
    const matches = findDuplicateByFileMetadata(
      selectedFile.name,
      formatFileBytes(selectedFile.size),
      studyMaterials,
      subjects,
      subFolders
    );
    if (matches.length === 0) return null;
    return {
      fingerprint: {
        rawUrl: selectedFile.name,
        cleanedUrl: selectedFile.name,
        isLikelyLink: true,
        providerLabel: 'Device File',
        mediaKind: 'link' as const,
        canonicalKey: `file:${selectedFile.name}:${selectedFile.size}`,
        extractedId: null,
        normalizedUrl: selectedFile.name,
        fileSlug: selectedFile.name.toLowerCase(),
        suggestedTitle: null
      },
      isDuplicate: true,
      hasExactDuplicate: matches.some((m) => m.confidence === 'exact'),
      matches
    };
  }, [selectedFile, studyMaterials, subjects, subFolders]);

  // Reset form fields ONLY when the modal transitions from closed -> open (never mid-submit)
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setSelectedFile(null);
      setResourceUrlInput('');
      setTitle('');
      setCustomSize('');
      setRecognizedThumbnail('');
      setRecognitionStatus('');
      setIsRecognizing(false);
      setUploadProgressPct(0);
      setUploadStatusText('');
      setAllowDuplicateUpload(false);
      lastAlertedDupKeyRef.current = '';
      setSubFolderId(
        isExclusive
          ? currentSubFolderId === 'photos'
            ? 'photos'
            : 'lecture'
          : currentSubFolderId || 'notes'
      );
      setChapter(isExclusive ? 'Exclusive Pack' : 'Study Notes');
      if (initialCategoryFolderId) {
        setTargetCategoryFolderId(initialCategoryFolderId);
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, currentSubFolderId, initialCategoryFolderId, isExclusive]);

  useEffect(() => {
    setAllowDuplicateUpload(false);
    const activeDup = uploadMode === 'link' ? linkAnalysis : fileDuplicateAnalysis;
    const key = activeDup?.isDuplicate ? activeDup.fingerprint.canonicalKey : '';
    if (key && lastAlertedDupKeyRef.current !== key) {
      lastAlertedDupKeyRef.current = key;
      playSound('pop', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    } else if (!key) {
      lastAlertedDupKeyRef.current = '';
    }
  }, [
    uploadMode,
    resourceUrlInput,
    selectedFile,
    linkAnalysis,
    fileDuplicateAnalysis,
    soundEnabled,
    hapticsEnabled
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v)$/i.test(file.name);
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

    if (!isPdf && !isImage && !isVideo) {
      showToast('Please select a valid Video (.mp4, .webm), PDF (.pdf), or Photo (.jpg, .png) file', 'error');
      return;
    }

    setSelectedFile(file);
    setCustomSize(formatFileBytes(file.size));

    if (!title.trim()) {
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setTitle(cleanName);
    }

    if (isImage) {
      setSubFolderId('photos');
      setIsRecognizing(true);
      setRecognitionStatus('Optimizing photo preview...');
      try {
        const thumbDataUrl = await compressImageFileToDataUrl(file, 480, 0.75);
        setRecognizedThumbnail(thumbDataUrl);
        setRecognitionStatus('Photo ready for live cloud sync.');
      } catch {
        setRecognitionStatus('Photo selected.');
      } finally {
        setIsRecognizing(false);
      }
      return;
    }

    if (isVideo) {
      setSubFolderId('lecture');
      if (isExclusive) {
        setIsRecognizing(true);
        setRecognitionStatus('Capturing exact 50% middle frame DP...');
        try {
          const midFrame = await extractMidframeFromFile(file);
          if (midFrame) {
            setRecognizedThumbnail(midFrame);
            setRecognitionStatus('Exact 50% middle frame DP ready.');
          } else {
            setRecognitionStatus('Video ready for direct HTML5 playback & live cloud sync.');
          }
        } catch {
          setRecognitionStatus('Video ready for direct HTML5 playback & live cloud sync.');
        } finally {
          setIsRecognizing(false);
        }
      } else {
        setRecognitionStatus('Video ready for direct HTML5 playback & live cloud sync.');
      }
      return;
    }

    setRecognitionStatus('PDF document ready for live cloud sync.');
  };

  const handleUrlInputChange = (url: string) => {
    setResourceUrlInput(url);
    const trimmed = url.trim();
    const driveId = extractGoogleDriveId(trimmed);
    const driveThumb = getGoogleDriveThumbnail(trimmed, 'w800');
    if (driveId && driveThumb) {
      setRecognizedThumbnail(driveThumb);
      setRecognitionStatus('Preview thumbnail ready.');
      playSound('pop', soundEnabled);
    } else {
      setRecognitionStatus('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter a title', 'error');
      return;
    }

    if (uploadMode === 'file' && !selectedFile) {
      showToast('Please select a video, PDF, or photo file from your device', 'error');
      return;
    }

    if (uploadMode === 'link' && !resourceUrlInput.trim()) {
      showToast('Please enter a valid video, document, or photo URL', 'error');
      return;
    }

    const activeDuplicate =
      uploadMode === 'link'
        ? linkAnalysis.isDuplicate
          ? linkAnalysis.matches[0]
          : null
        : fileDuplicateAnalysis?.isDuplicate
        ? fileDuplicateAnalysis.matches[0]
        : null;

    if (activeDuplicate && !allowDuplicateUpload) {
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      showToast(
        `This content is already added as "${activeDuplicate.material.title}" in ${activeDuplicate.locationLabel}.`,
        'error'
      );
      return;
    }

    setIsSubmitting(true);
    setUploadProgressPct(5);
    setUploadStatusText('Preparing live cloud sync...');
    playSound('click', soundEnabled);

    try {
      let finalDriveUrl = resourceUrlInput.trim();
      let finalSubFolder = subFolderId;
      let finalSize = customSize.trim();
      let detectedType: 'video' | 'photo' | 'pdf' =
        finalSubFolder === 'photos'
          ? 'photo'
          : finalSubFolder === 'lecture'
          ? 'video'
          : 'pdf';

      if (uploadMode === 'file' && selectedFile) {
        const uploaded = await uploadFileToCloudFirestore(selectedFile, (pct, msg) => {
          setUploadProgressPct(pct);
          setUploadStatusText(msg);
        });
        finalDriveUrl = uploaded.cloudUrl;
        if (!finalSize) finalSize = uploaded.sizeFormatted;
        detectedType = uploaded.fileType;
        if (uploaded.fileType === 'photo') {
          finalSubFolder = 'photos';
        } else if (uploaded.fileType === 'video') {
          finalSubFolder = 'lecture';
        }
      }

      const sizeString =
        finalSize ||
        (detectedType === 'photo' ? 'Photo' : detectedType === 'video' ? 'HD Video' : 'PDF');

      setUploadStatusText('Syncing live to all devices...');
      await createStudyMaterial({
        title: title.trim(),
        subjectId: effectiveSubjectId,
        subFolderId: finalSubFolder,
        categoryFolderId: isExclusive ? targetCategoryFolderId : undefined,
        driveUrl: finalDriveUrl,
        thumbnailUrl: recognizedThumbnail || undefined,
        type: detectedType,
        chapter: chapter.trim() || (isExclusive ? 'Exclusive Pack' : 'Study Notes'),
        size: sizeString,
        description: isExclusive
          ? `Exclusive resource in ${targetCategoryFolderId === 'leaks' ? 'Leaks' : 'Vault'}.`
          : `${targetSubjectTitle || effectiveSubjectId} study resource.`
      });

      showToast(`Uploaded "${title}" live to all devices!`, 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      onClose();
    } catch (err: any) {
      console.error('Error saving upload:', err);
      showToast(err?.message || 'Failed to upload. Please retry.', 'error');
    } finally {
      setIsSubmitting(false);
      setUploadProgressPct(0);
      setUploadStatusText('');
    }
  };

  const modalContent = (
    <div
      data-modal="true"
      data-glass-dialog="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center p-3 sm:p-5 select-none overflow-y-auto"
    >
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none animate-backdropFade"
        style={{
          backgroundColor: isExclusive ? 'rgba(13, 6, 24, 0.76)' : 'rgba(6, 13, 28, 0.72)',
          backdropFilter: 'blur(10px) saturate(135%)',
          WebkitBackdropFilter: 'blur(10px) saturate(135%)'
        }}
      />
      <div
        className={`relative z-10 w-full max-w-2xl rounded-3xl text-slate-100 overflow-hidden flex flex-col my-auto max-h-[92vh] border ${
          isExclusive
            ? 'border-purple-400/45 bg-[#120820] shadow-[0_25px_70px_rgba(0,0,0,0.85),0_0_32px_rgba(168,85,247,0.22)]'
            : 'border-sky-400/45 bg-[#081226] shadow-[0_25px_70px_rgba(0,0,0,0.85),0_0_32px_rgba(14,165,233,0.22)]'
        }`}
      >
        <div
          className={`relative z-10 px-6 py-5 border-b flex items-center justify-between ${
            isExclusive
              ? 'border-purple-500/30 bg-[#190b2c]'
              : 'border-sky-500/30 bg-[#0c1a36]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${
                isExclusive
                  ? 'bg-purple-500/20 border-purple-400/40 text-purple-300'
                  : 'bg-sky-500/20 border-sky-400/40 text-sky-400'
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                  isExclusive
                    ? 'bg-purple-950/75 border-purple-500/40 text-purple-300'
                    : 'bg-sky-950/70 border-sky-500/40 text-sky-300'
                }`}
              >
                <span>
                  {isExclusive
                    ? 'Live Cloud Sync • All Devices'
                    : `${targetSubjectTitle || 'Aarambh Batch'} • Cloud Library`}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight mt-0.5">
                Add Study Material (PDF / Photo / Link)
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 overflow-y-auto relative z-10">
          <div
            className={`flex rounded-xl bg-slate-950/70 p-1 border ${
              isExclusive ? 'border-purple-500/30' : 'border-sky-500/30'
            }`}
          >
            <button
              type="button"
              onClick={() => setUploadMode('file')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                uploadMode === 'file'
                  ? isExclusive
                    ? 'bg-gradient-to-r from-purple-600 to-violet-600 text-white shadow-md'
                    : 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Upload PDF / Photo from Device</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('link')}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                uploadMode === 'link'
                  ? isExclusive
                    ? 'bg-gradient-to-r from-purple-600 to-violet-600 text-white shadow-md'
                    : 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Link2 className="w-4 h-4" />
              <span>Resource Link</span>
            </button>
          </div>

          {uploadMode === 'file' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,application/pdf,image/*,.mp4,.webm,.mov,.pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
              />
              <div
                onClick={() => !isSubmitting && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-5 sm:p-6 text-center cursor-pointer bg-slate-950/50 transition group ${
                  isExclusive
                    ? 'border-purple-500/40 hover:border-purple-400 hover:bg-purple-950/20'
                    : 'border-sky-500/40 hover:border-sky-400 hover:bg-sky-950/20'
                }`}
              >
                <div
                  className={`mx-auto w-12 h-12 rounded-2xl border flex items-center justify-center group-hover:scale-105 transition-transform mb-3 ${
                    isExclusive
                      ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                      : 'bg-sky-500/15 border-sky-500/30 text-sky-400'
                  }`}
                >
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="text-sm font-bold text-white">
                  {selectedFile ? selectedFile.name : 'Click to select Video, PDF, or Photo from Device'}
                </div>
                <p className={`text-xs mt-1 ${isExclusive ? 'text-purple-200/65' : 'text-sky-200/65'}`}>
                  MP4, WebM, PDF, JPG, PNG • Uploads to App Cloud &amp; syncs live across devices
                </p>
                {selectedFile && (
                  <div className="mt-2 inline-flex items-center gap-2 text-xs font-mono text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-3 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Ready: {formatFileBytes(selectedFile.size)}</span>
                  </div>
                )}
              </div>

              {fileDuplicateAnalysis && (
                <DuplicateLinkAlertBanner
                  analysis={fileDuplicateAnalysis}
                  variant="dark"
                  compact
                  allowDuplicateOverride={allowDuplicateUpload}
                  onToggleAllowDuplicate={setAllowDuplicateUpload}
                  onClearLink={() => {
                    setSelectedFile(null);
                    setAllowDuplicateUpload(false);
                  }}
                />
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-300 uppercase tracking-wider">
                  Resource URL (Video, PDF, or Image Link)
                </label>
                <input
                  type="url"
                  required
                  value={resourceUrlInput}
                  onChange={(e) => handleUrlInputChange(e.target.value)}
                  placeholder="Paste video, PDF, or image URL"
                  className={`w-full rounded-xl border bg-slate-950/80 px-4 py-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none font-mono ${
                    linkAnalysis.isDuplicate
                      ? 'border-amber-400/70 focus:border-amber-400'
                      : isExclusive
                      ? 'border-purple-500/35 focus:border-purple-400'
                      : 'border-sky-500/35 focus:border-sky-400'
                  }`}
                />
              </div>

              <DuplicateLinkAlertBanner
                analysis={linkAnalysis}
                variant="dark"
                compact
                allowDuplicateOverride={allowDuplicateUpload}
                onToggleAllowDuplicate={setAllowDuplicateUpload}
                onClearLink={() => {
                  setResourceUrlInput('');
                  setRecognizedThumbnail('');
                  setRecognitionStatus('');
                  setAllowDuplicateUpload(false);
                }}
              />
            </div>
          )}

          {(recognizedThumbnail || isRecognizing) && (
            <div
              className={`rounded-2xl border p-4 space-y-3 ${
                isExclusive
                  ? 'border-purple-500/40 bg-gradient-to-br from-[#1b0c2e] to-[#11061f]'
                  : 'border-sky-500/40 bg-gradient-to-br from-[#0b1b36] to-[#061124]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-black uppercase tracking-wider ${
                    isExclusive ? 'text-purple-300' : 'text-sky-300'
                  }`}
                >
                  Cover Preview
                </span>
                {recognitionStatus && (
                  <span className="text-[11px] font-mono text-slate-300">{recognitionStatus}</span>
                )}
              </div>
              {recognizedThumbnail && (
                <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-white/10">
                  <img
                    src={recognizedThumbnail}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                Resource Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Chapter 1 Notes"
                className={`w-full rounded-xl border bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none ${
                  isExclusive
                    ? 'border-purple-500/35 focus:border-purple-400'
                    : 'border-sky-500/35 focus:border-sky-400'
                }`}
              />
            </div>

            {isExclusive && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                  Main Category Folder
                </label>
                <select
                  value={targetCategoryFolderId}
                  onChange={(e) => setTargetCategoryFolderId(e.target.value as 'corn' | 'leaks')}
                  className="w-full rounded-xl border border-purple-500/35 bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white focus:border-purple-400 focus:outline-none"
                >
                  <option value="corn">Vault</option>
                  <option value="leaks">Leaks</option>
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                Target Subfolder
              </label>
              <select
                value={subFolderId}
                onChange={(e) => setSubFolderId(e.target.value)}
                className={`w-full rounded-xl border bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white focus:outline-none ${
                  isExclusive
                    ? 'border-purple-500/35 focus:border-purple-400'
                    : 'border-sky-500/35 focus:border-sky-400'
                }`}
              >
                {isExclusive ? (
                  <>
                    <option value="lecture">Documents</option>
                    <option value="photos">Photos</option>
                  </>
                ) : availableSubFolders && availableSubFolders.length > 0 ? (
                  availableSubFolders.map((sf) => (
                    <option key={sf.id} value={sf.id}>
                      {sf.title}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="notes">Notes</option>
                    <option value="dpp">DPP</option>
                    <option value="test">Test</option>
                    <option value="lecture">Resources</option>
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                Chapter / Topic
              </label>
              <input
                type="text"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="e.g. Chapter 1"
                className={`w-full rounded-xl border bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none ${
                  isExclusive
                    ? 'border-purple-500/35 focus:border-purple-400'
                    : 'border-sky-500/35 focus:border-sky-400'
                }`}
              />
            </div>
          </div>

          {isSubmitting && uploadStatusText && (
            <div
              className={`rounded-xl border p-3 space-y-2 ${
                isExclusive
                  ? 'bg-purple-950/70 border-purple-500/40'
                  : 'bg-sky-950/70 border-sky-500/40'
              }`}
            >
              <div
                className={`flex items-center justify-between text-xs font-mono ${
                  isExclusive ? 'text-purple-200' : 'text-sky-200'
                }`}
              >
                <span>{uploadStatusText}</span>
                <span>{uploadProgressPct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    isExclusive
                      ? 'bg-gradient-to-r from-purple-500 to-fuchsia-400'
                      : 'bg-gradient-to-r from-sky-500 to-cyan-400'
                  }`}
                  style={{ width: `${Math.max(5, uploadProgressPct)}%` }}
                />
              </div>
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || (uploadMode === 'file' ? !selectedFile : !resourceUrlInput)}
              className={`w-full py-3.5 rounded-xl text-white font-black text-sm uppercase tracking-wider shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 ${
                isExclusive
                  ? 'bg-gradient-to-r from-purple-600 via-violet-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 shadow-purple-600/30'
                  : 'bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500 hover:from-sky-400 hover:to-emerald-400 shadow-sky-600/30'
              }`}
            >
              <span>
                {isSubmitting
                  ? uploadStatusText || 'Syncing Live to All Devices...'
                  : 'Upload & Sync Live to All Devices'}
              </span>
              <FileCheck className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
