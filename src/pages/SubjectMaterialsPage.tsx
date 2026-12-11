import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { NEXT_TOPPERS_SUBJECT_DPS } from '../data/initialData';
import {
  doesMaterialBelongToSubject,
  resolveConsolidatedScienceSubjectId,
  resolveMaterialPrimarySubFolderId
} from '../utils/scienceConsolidation';
import { StudyMaterial } from '../types';
import { SubfolderFormatDp } from '../components/FolderIcon';
import { CustomSubjectFolderEmoji, CustomGoogleEmoji } from '../components/CustomGoogleEmoji';
import { LecturePreviewRow } from '../components/LecturePreviewRow';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { isDirectVideoFileUrl, extractYouTubeId } from '../utils/driveUtils';
import { isCloudFileUrl, prefetchCloudFile } from '../utils/cloudFileStorage';
import {
  prefetchPdfStream,
  triggerDirectMaterialDownload
} from '../utils/directDownloadService';
import { prefetchDriveVideoResolve } from '../services/googleWorkspaceService';
import { schedulePredictiveVideoPreload } from '../services/predictiveVideoPreloader';
import { prewarmVideoDurations } from '../utils/videoDurationService';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Search,
  FileText,
  Play,
  Trash2,
  Layers,
  ChevronRight,
  Download,
  X,
  Image as ImageIcon,
  UploadCloud
} from 'lucide-react';
import { DeviceAccessKeyModal } from '../components/DeviceAccessKeyModal';
import { ExclusiveVideoUploadModal } from '../components/ExclusiveVideoUploadModal';
import { isDeviceVerified } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { MpsDpVideo } from '../components/MpsDpVideo';
import {
  MODERN_BATCH_SUBFOLDER_DPS,
  MPS_GLASS_SOURCES
} from '../assets/mpsGlassAssets';
import { useMotionBlur } from '../context/MotionBlurContext';

const AARAMBH_BATCH_SUBJECT_IDS = new Set([
  'next_chapter_talks',
  'marathon',
  'hindi',
  'english',
  'it_ai_doubt_test',
  'nt_test',
  'ai',
  'it',
  'science',
  'math',
  'sst',
  'sanskrit'
]);

const DEFAULT_SUBFOLDER_ASSET_URLS = new Set([
  '/lecture-dp.jpg',
  '/notes-dp.jpg',
  '/qna-dp.svg'
]);

const SUBFOLDER_DEFAULT_DPS: Record<string, string> = {
  lecture: '/lecture-dp.jpg',
  photos: '/liquid-glass-photos-dp.jpg',
  test: '/test-dp.jpg',
  module: '/module-dp.jpg',
  notes: '/notes-dp.jpg',
  qna: '/qna-dp.svg',
  acp: '/acp-dp.jpg',
  dpp: '/dpp-dp.jpg'
};

const MPS_GLASS_DPS: Record<string, string> = {
  notes: MPS_GLASS_SOURCES.notes.fallback,
  lecture: MPS_GLASS_SOURCES.lecture.fallback,
  photos: '/liquid-glass-photos-dp.jpg',
  qna: MPS_GLASS_SOURCES.qna.fallback,
  sample_papers: MPS_GLASS_SOURCES.sample_papers.fallback
};

const FAST_EASE = [0.16, 1, 0.3, 1] as const;

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onResetToBatches?: () => void;
  activeBatchId?: string | null;
  activeBatchTitle?: string | null;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  onBack,
  onResetToBatches,
  activeBatchId,
  activeBatchTitle
}) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    customFolders,
    selectedSubjectId,
    selectedSubFolderId,
    setSelectedSubFolderId,
    setActivePreviewMaterial,
    deleteStudyMaterial,
    isAdmin,
    saProKeyCodeRequired,
    soundEnabled,
    hapticsEnabled,
    showToast,
    openFolderWithLoading,
    isCatalogSyncing,
    uiMode
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = false;

  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [isDeviceKeyModalOpen, setIsDeviceKeyModalOpen] = useState<boolean>(false);
  const [pendingMaterial, setPendingMaterial] = useState<StudyMaterial | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedSubFolderId, selectedSubjectId, selectedChapter, localSearch]);

  // If an admin turns OFF the live SA-PRO keycode requirement while the SA-PRO prompt is open, unlock immediately
  useEffect(() => {
    if (!saProKeyCodeRequired && isDeviceKeyModalOpen) {
      setIsDeviceKeyModalOpen(false);
      if (pendingMaterial) {
        setActivePreviewMaterial(pendingMaterial);
        setPendingMaterial(null);
      }
    }
  }, [saProKeyCodeRequired, isDeviceKeyModalOpen, pendingMaterial, setActivePreviewMaterial]);

  const normalizeSubjectId = (rawId: string | undefined | null): string => {
    const clean = (rawId || '')
      .trim()
      .toLowerCase()
      .replace(/^(aarambh|ar27|snf)[_-]/, '');
    const consolidated = resolveConsolidatedScienceSubjectId(clean, customFolders).toLowerCase();
    if (consolidated === 'maths' || consolidated === 'mathematics') return 'math';
    if (consolidated === 'social' || consolidated === 'social_science' || consolidated === 'social_studies') return 'sst';
    if (consolidated === 'mps') return 'mps_works';
    return consolidated;
  };

  const subject = useMemo(() => {
    const exactMatch = subjects.find((s) => s.id === selectedSubjectId);
    if (exactMatch) return exactMatch;

    const targetNorm = normalizeSubjectId(selectedSubjectId);
    if (targetNorm === 'science') {
      return {
        id: 'science',
        title: 'Science',
        code: 'SCI-101',
        description: 'Physics, Chemistry & Biology Complete Lectures, Notes, DPPs & Tests.',
        gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
        accentHex: '#10b981',
        badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
        badgeText: 'text-emerald-400',
        iconName: 'Atom',
        dpGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
        symbol: 'SCI',
        avatarUrl: '/IMG_20261013_231032.jpg',
        allowedSubFolders: ['lecture', 'notes', 'dpp', 'test', 'acp']
      };
    }
    return (
      subjects.find((s) => normalizeSubjectId(s.id) === targetNorm) ||
      subjects[0]
    );
  }, [subjects, selectedSubjectId]);

  const safeSubjectId = subject?.id || '';
  const isMpsSubject = safeSubjectId === 'mps_works' || safeSubjectId === 'mps';
  const isAarambhBatchSubject =
    activeBatchId === 'aarambh' ||
    (!activeBatchId && AARAMBH_BATCH_SUBJECT_IDS.has(safeSubjectId.toLowerCase()));

  const resolveSubFolderDpImage = (sf: { id: string; avatarUrl?: string }) => {
    if (isMpsSubject) {
      return MPS_GLASS_DPS[sf.id];
    }
    // Use redesigned studio DPs for Lecture, Notes, and Q&A on every batch EXCEPT Aarambh batch
    if (!isAarambhBatchSubject && MODERN_BATCH_SUBFOLDER_DPS[sf.id]) {
      const hasCustomOverride =
        Boolean(sf.avatarUrl) && !DEFAULT_SUBFOLDER_ASSET_URLS.has(sf.avatarUrl!);
      return hasCustomOverride ? sf.avatarUrl : MODERN_BATCH_SUBFOLDER_DPS[sf.id];
    }
    return sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id];
  };

  const subjectMaterials = useMemo(() => {
    if (!safeSubjectId) return [];
    return studyMaterials.filter((m) =>
      doesMaterialBelongToSubject(m.subjectId, safeSubjectId, customFolders)
    );
  }, [studyMaterials, safeSubjectId, customFolders]);

  const currentSubFolders = useMemo(() => {
    const populatedBuckets = new Set(
      subjectMaterials.map((m) => resolveMaterialPrimarySubFolderId(m))
    );
    return subFolders.filter((sf) => {
      if (populatedBuckets.has(sf.id)) return true;
      if (!subject) return true;
      const baseSid = normalizeSubjectId(safeSubjectId).replace(/^(udaan|p45|abhay)_/, '');
      if (subject.allowedSubFolders && subject.allowedSubFolders.length > 0) {
        return subject.allowedSubFolders.includes(sf.id);
      }
      if (['math', 'maths'].includes(baseSid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology', 'science'].includes(baseSid) && sf.id === 'module') return false;
      if (['english', 'hindi', 'hindi_b', 'sanskrit', 'sst', 'social'].includes(baseSid) && ['acp', 'module'].includes(sf.id)) return false;
      return true;
    });
  }, [subFolders, subject, safeSubjectId, subjectMaterials]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    subjectMaterials.forEach((m) => {
      const ch = (m.chapter || '').trim();
      const lower = ch.toLowerCase();
      if (ch && lower !== 'general' && lower !== 'study notes') {
        set.add(ch);
      }
    });
    return Array.from(set);
  }, [subjectMaterials]);

  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    return subjectMaterials
      .filter((m) => {
        if (resolveMaterialPrimarySubFolderId(m) !== selectedSubFolderId) {
          return false;
        }

        if (selectedChapter !== 'all' && m.chapter?.trim() !== selectedChapter) {
          return false;
        }

        if (localSearch.trim()) {
          const q = localSearch.toLowerCase();
          const match =
            m.title.toLowerCase().includes(q) ||
            (m.chapter || '').toLowerCase().includes(q) ||
            (m.description || '').toLowerCase().includes(q);
          if (!match) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
        const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
        if (orderA !== orderB) return orderA - orderB;
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });
  }, [subjectMaterials, selectedSubFolderId, selectedChapter, localSearch]);

  const visibleMaterials = useMemo(() => {
    return activeMaterials.slice(0, visibleCount);
  }, [activeMaterials, visibleCount]);

  // Pre-warm video durations as soon as a subject opens so durations appear immediately inside lecture preview boxes.
  useEffect(() => {
    if (subjectMaterials.length === 0) return;
    if (selectedSubFolderId && selectedSubFolderId !== 'lecture') return;

    const timer = window.setTimeout(() => {
      const videoCandidates = subjectMaterials
        .filter((m) => {
          const sub = (m.subFolderId || '').trim().toLowerCase();
          if (sub === 'photos' || m.type === 'photo') return false;
          return (
            sub === 'lecture' ||
            m.type === 'video' ||
            normalizeSubjectId(m.subjectId) === 'marathon'
          );
        })
        .sort((a, b) => {
          const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
          const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
          if (orderA !== orderB) return orderA - orderB;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        })
        .map((m) => (m.driveUrl || m.pdfUrl || '').trim())
        .filter(Boolean);

      if (videoCandidates.length > 0) {
        prewarmVideoDurations(videoCandidates, 12);
      }
    }, 100);

    return () => window.clearTimeout(timer);
  }, [subjectMaterials, selectedSubFolderId]);

  // Course-progress predictive pre-loading: pre-buffers the next 30 seconds of the highest-probability videos
  useEffect(() => {
    if (studyMaterials.length === 0) return;
    const isLectureView = !selectedSubFolderId || selectedSubFolderId === 'lecture';
    if (!isLectureView) return;

    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          selectedSubjectId: safeSubjectId || selectedSubjectId,
          selectedSubFolderId: selectedSubFolderId || 'lecture',
          selectedCategoryFolderId: null,
          selectedChapter,
          maxCandidates: 2
        },
        220
      );
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    selectedSubFolderId,
    selectedSubjectId,
    safeSubjectId,
    selectedChapter,
    studyMaterials
  ]);

  const warmVideoMaterialUrl = (rawUrl: string) => {
    if (!rawUrl) return;
    if (isCloudFileUrl(rawUrl)) {
      prefetchCloudFile(rawUrl);
    } else {
      prefetchDriveVideoResolve(rawUrl);
    }
  };

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === selectedSubFolderId) return;
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const prepareMaterialForPreview = (mat: StudyMaterial): StudyMaterial => {
    const cleanSub = (mat.subFolderId || '').trim().toLowerCase();
    return {
      ...mat,
      subFolderId: cleanSub || mat.subFolderId
    };
  };

  const isYouTubeMaterial = (mat: StudyMaterial): boolean => {
    const rawUrl = mat.driveUrl || mat.pdfUrl || '';
    if (!rawUrl) return false;
    return Boolean(extractYouTubeId(rawUrl));
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    const normalizedMat = prepareMaterialForPreview(mat);
    const openUrl = (normalizedMat.driveUrl || normalizedMat.pdfUrl || '').trim();
    const openSub = (normalizedMat.subFolderId || '').trim().toLowerCase();
    if (
      openUrl &&
      !isYouTubeMaterial(normalizedMat) &&
      (normalizedMat.type === 'video' || openSub === 'lecture')
    ) {
      warmVideoMaterialUrl(openUrl);
    }
    if (
      !isAdmin &&
      !isOldUi &&
      saProKeyCodeRequired &&
      !isYouTubeMaterial(normalizedMat) &&
      !isDeviceVerified()
    ) {
      setPendingMaterial(normalizedMat);
      setIsDeviceKeyModalOpen(true);
      return;
    }

    setActivePreviewMaterial(normalizedMat);
    if (!isOldUi) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
    }
  };

  const handleDownloadMaterial = (e: React.MouseEvent, mat: StudyMaterial) => {
    e.stopPropagation();

    if (!isOldUi) {
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }

    void triggerDirectMaterialDownload(mat).then((result) => {
      if (result.ok) {
        showToast(result.message || `Downloading "${result.filename}"...`, 'success');
      } else {
        showToast(result.message || `Could not download "${mat.title}".`, 'error');
      }
    });
  };

  const handleDeviceKeySuccess = () => {
    setIsDeviceKeyModalOpen(false);
    if (pendingMaterial) {
      setActivePreviewMaterial(pendingMaterial);
      setPendingMaterial(null);
    }
    showToast('Device verified! Content unlocked.', 'success');
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirmDeleteId === id) {
      await deleteStudyMaterial(id);
      setConfirmDeleteId(null);
      showToast('Material deleted', 'info');
    } else {
      setConfirmDeleteId(id);
      showToast('Tap delete again to confirm removal', 'info');
      setTimeout(() => setConfirmDeleteId((curr) => (curr === id ? null : curr)), 3200);
    }
  };

  const isLectureFolder = selectedSubFolderId === 'lecture';
  const isPhotosFolder = selectedSubFolderId === 'photos';

  if (!subject) {
    return null;
  }

  if (isOldUi) {
    return (
      <div
        key={selectedSubjectId}
        className="space-y-5 pb-12 max-w-7xl mx-auto select-none font-sans text-zinc-100"
      >
        {/* StudyPanda Cascading Directory Breadcrumb & Actions Bar */}
        <div className="rounded-2xl bg-[#111111] border border-zinc-800/80 px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-inner">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                if (selectedSubFolderId) {
                  setSelectedSubFolderId(null);
                  return;
                }
                onBack();
              }}
              className="no-liquid inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black shrink-0 cursor-pointer transition-all shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[3]" />
              <span>Back</span>
            </button>

            <span className="h-4 w-px bg-zinc-800 shrink-0" />

            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <button
                type="button"
                onClick={onResetToBatches || onBack}
                className="no-liquid text-zinc-400 hover:text-white font-semibold cursor-pointer shrink-0 transition-colors"
              >
                Batches
              </button>
              {activeBatchTitle && activeBatchTitle !== subject.title && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={onBack}
                    className="no-liquid text-zinc-400 hover:text-white font-semibold cursor-pointer shrink-0 transition-colors truncate"
                  >
                    {activeBatchTitle}
                  </button>
                </>
              )}
              <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setSelectedSubFolderId(null);
                }}
                className={`no-liquid truncate cursor-pointer transition-colors ${
                  selectedSubFolderId
                    ? 'text-zinc-400 hover:text-white font-semibold'
                    : 'text-white font-bold'
                }`}
              >
                {subject.title}
              </button>
              {selectedSubFolderId && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <span className="font-bold text-emerald-400 truncate">
                    {selectedSubFolderId === 'photos'
                      ? 'Photos'
                      : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="no-liquid inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-black cursor-pointer transition-all shadow-[0_4px_12px_rgba(16,185,129,0.22)]"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Add Material</span>
              </button>
            )}
            {selectedSubFolderId ? (
              <button
                type="button"
                onClick={() => setSelectedSubFolderId(null)}
                className="no-liquid rounded-xl bg-zinc-900 border border-zinc-800 hover:border-emerald-500/45 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
              >
                All Folders
              </button>
            ) : (
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]">
                Free
              </span>
            )}
          </div>
        </div>

        {/* Subfolder Grid / Materials List with instant smooth entrance */}
        {!selectedSubFolderId ? (
          /* Subfolder Directory — Rectangle-Shaped Cards with Curved Edges (.sapro-folder-grid) */
          <motion.div
            key={`old-subfolders-${safeSubjectId}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  {subject.title} Folders
                </h2>
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {currentSubFolders.length} Folders
              </span>
            </div>

            <div className="sapro-folder-grid">
              {currentSubFolders.map((sf, idx) => {
                const displayTitle = sf.title;
                const standardDpImage = resolveSubFolderDpImage(sf);
                const cappedIdx = Math.min(idx, 7);

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      isLowEndDevice
                        ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
                        : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + cappedIdx * 0.06 }
                    }
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-2.5 sm:p-3.5 cursor-pointer"
                  >
                    <div className="sapro-portrait-folder-media relative z-10 bg-[#13161E] border border-zinc-800/75 flex items-center justify-center">
                      <SubfolderFormatDp
                        id={sf.id}
                        title={displayTitle}
                        blurredImageUrl={standardDpImage || subject.avatarUrl}
                        darkSurface={true}
                      />
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5 flex flex-col gap-2">
                      <div className="min-w-0">
                        <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors duration-100 truncate tracking-tight">
                          {displayTitle}
                        </h4>
                        <p className="hidden sm:block text-[11px] text-zinc-500 truncate mt-0.5">
                          {subject.title} · {sf.code}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                        <span className="text-[10px] sm:text-xs font-black text-emerald-400 uppercase tracking-widest drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]">
                          Free
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 group-hover:bg-emerald-400 text-black text-[10px] sm:text-xs font-bold uppercase tracking-wide transition-colors duration-100 shadow-[0_4px_10px_rgba(16,185,129,0.2)]">
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3 stroke-[3]" />
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          /* Materials List inside Selected Subfolder — StudyPanda Cards & Controls */
          <motion.div
            key={`old-materials-${safeSubjectId}-${selectedSubFolderId}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.1, ease: FAST_EASE }}
            className="space-y-5"
          >
              <div className="space-y-3">
                {/* StudyPanda Animated Subfolder Quick Switcher */}
                <ElasticScrollRow className="pb-1">
                  <div className="flex isolate relative items-center gap-2">
                    {currentSubFolders.map((sf) => {
                      const isActive = sf.id === selectedSubFolderId;
                      return (
                        <button
                          key={sf.id}
                          type="button"
                          onClick={() => handleSelectSubFolder(sf.id)}
                          className={`no-liquid relative z-10 px-3.5 py-2 rounded-[12px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            isActive
                              ? 'text-white'
                              : 'text-zinc-400 hover:text-zinc-200 bg-[#111111]/70 border border-zinc-800/70'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="old-ui-subfolder-tab"
                              transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                              className="absolute inset-0 rounded-[12px] bg-zinc-900 border border-emerald-500/45 shadow-[0_0_20px_rgba(0,0,0,0.65)] -z-10"
                            />
                          )}
                          <span>{sf.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </ElasticScrollRow>

                {/* StudyPanda Search Container */}
                <div className="space-y-2.5">
                  <div className="group flex items-center gap-2 bg-[#111111] border border-zinc-800/80 focus-within:border-emerald-500/50 p-1.5 rounded-2xl shadow-inner transition-colors">
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 group-focus-within:text-emerald-500 transition-colors" />
                      <input
                        type="text"
                        data-bare="true"
                        value={localSearch}
                        onChange={(e) => setLocalSearch(e.target.value)}
                        placeholder={`Search ${selectedSubFolderId} files...`}
                        className="w-full bg-transparent border-0 text-zinc-200 text-xs sm:text-sm rounded-xl pl-10 pr-4 py-2 placeholder:text-zinc-600 font-medium focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* StudyPanda Animated Chapter Filter Tabs */}
                {chapters.length > 0 && (
                  <ElasticScrollRow className="pb-1">
                    <div className="flex isolate relative items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedChapter('all')}
                        className={`no-liquid relative z-10 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          selectedChapter === 'all'
                            ? 'text-black'
                            : 'bg-[#111111] border border-zinc-800/80 text-zinc-400 hover:border-emerald-500/40 hover:text-white'
                        }`}
                      >
                        {selectedChapter === 'all' && (
                          <motion.span
                            layoutId="old-ui-chapter-tab"
                            transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                            className="absolute inset-0 rounded-xl bg-emerald-500 shadow-[0_4px_12px_rgba(16,185,129,0.28)] -z-10"
                          />
                        )}
                        <span>All Chapters</span>
                      </button>
                      {chapters.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => setSelectedChapter(ch)}
                          className={`no-liquid relative z-10 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            selectedChapter === ch
                              ? 'text-black'
                              : 'bg-[#111111] border border-zinc-800/80 text-zinc-400 hover:border-emerald-500/40 hover:text-white'
                          }`}
                        >
                          {selectedChapter === ch && (
                            <motion.span
                              layoutId="old-ui-chapter-tab"
                              transition={{ type: 'spring', stiffness: 580, damping: 36, mass: 0.5 }}
                              className="absolute inset-0 rounded-xl bg-emerald-500 shadow-[0_4px_12px_rgba(16,185,129,0.28)] -z-10"
                            />
                          )}
                          <span>{ch}</span>
                        </button>
                      ))}
                    </div>
                  </ElasticScrollRow>
                )}
              </div>

            {activeMaterials.length === 0 ? (
              <div className="rounded-[20px] bg-[#111111] border border-zinc-800/80 p-10 text-center space-y-2">
                <Layers className="w-8 h-8 mx-auto text-emerald-500/60" />
                <h3 className="text-sm font-bold text-white">
                  {isLectureFolder ? 'No Lectures Found' : 'No Files Found'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {localSearch ? 'No items matched your search query.' : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl);
                    }
                  };
                  return (
                    <LecturePreviewRow
                      key={mat.id}
                      material={mat}
                      subjectTitle={subject.title}
                      index={idx}
                      variant="old"
                      isAdmin={isAdmin}
                      confirmDeleteId={confirmDeleteId}
                      isLowEndDevice={isLowEndDevice}
                      onOpen={handleOpenMaterial}
                      onDelete={handleDelete}
                      onWarm={warmLecture}
                    />
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.14, ease: FAST_EASE }}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group old-ui-card-sheen flex flex-col rounded-[18px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] overflow-hidden cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-black border-b border-zinc-800/70">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        fallbackSrc="/liquid-glass-photos-dp.jpg"
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-105"
                      />
                    </div>
                    <div className="p-3.5 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2">
                          {mat.title}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-1 truncate">
                          {subject.title} · {mat.chapter || 'HD Study Diagram'}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-zinc-800/70 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 group-hover:bg-emerald-400 text-black py-2 px-3 text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-400'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : (
              /* PDF Documents / Notes / DPP / Q&A / Sample Papers — StudyPanda Cards */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleMaterials.map((mat, idx) => {
                  const subTag =
                    mat.subFolderId === 'dpp'
                      ? 'DPP Practice'
                      : mat.subFolderId === 'acp'
                      ? 'ACP Concept'
                      : mat.subFolderId === 'module'
                      ? 'Module Guide'
                      : mat.subFolderId === 'test'
                      ? 'Test Paper'
                      : mat.subFolderId === 'qna'
                      ? 'Q & A Bank'
                      : mat.subFolderId === 'sample_papers'
                      ? 'Sample Paper'
                      : 'PDF Notes';

                  const chapterLabel =
                    mat.chapter &&
                    !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                      ? mat.chapter
                      : subject.title;

                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';

                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.14, ease: FAST_EASE }}
                      onClick={() => handleOpenMaterial(mat)}
                      onMouseEnter={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onFocus={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onTouchStart={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      className="group old-ui-card-sheen flex flex-col justify-between rounded-[18px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-4 cursor-pointer"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-zinc-400">
                          <span className="text-emerald-400/90">{subTag} · {subject.title}</span>
                          <span className="font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-md">
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800">
                            {showPdfEmojiDp ? (
                              <CustomGoogleEmoji id="pdf" size="lg" />
                            ) : mat.thumbnailUrl ? (
                              <ProgressiveFolderImage
                                src={mat.thumbnailUrl}
                                alt={mat.title}
                                priority="auto"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Play className="w-5 h-5 text-emerald-400" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            <p className="text-xs text-zinc-400 truncate">
                              Chapter: {chapterLabel}
                            </p>
                            {mat.description && (
                              <p className="text-xs text-zinc-500 line-clamp-2">
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-zinc-800/70 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wide text-black bg-emerald-500 group-hover:bg-emerald-400 py-2 px-3.5 rounded-xl cursor-pointer transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.2)]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{showPdfEmojiDp ? 'Open Note' : 'Study'}</span>
                          <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="no-liquid inline-flex items-center justify-center gap-1.5 text-xs font-bold py-2 px-3 rounded-xl bg-zinc-900 hover:bg-emerald-500/15 border border-zinc-800 hover:border-emerald-500/45 text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>Download</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-400'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {activeMaterials.length > visibleCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className="no-liquid rounded-full bg-zinc-900 border border-emerald-500/35 hover:bg-emerald-500 hover:text-black text-emerald-400 px-6 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors duration-150 shadow-[0_0_15px_rgba(16,185,129,0.16)]"
                >
                  Show More ({activeMaterials.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </motion.div>
        )}

        {isAdmin && (
          <ExclusiveVideoUploadModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            targetSubjectId={safeSubjectId}
            targetSubjectTitle={subject.title}
            currentSubFolderId={selectedSubFolderId || 'lecture'}
            availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
          />
        )}
      </div>
    );
  }

  const isSudharshanUi = false;
  const isNextToppersTheme =
    activeBatchId === 'aarambh' ||
    activeBatchId === 'abhay_26' ||
    (!activeBatchId &&
      (AARAMBH_BATCH_SUBJECT_IDS.has(safeSubjectId.toLowerCase()) ||
        safeSubjectId.toLowerCase().startsWith('abhay_')));

  const countSubFolderItems = (sfId: string) =>
    subjectMaterials.filter((m) => resolveMaterialPrimarySubFolderId(m) === sfId).length;

  if (isNextToppersTheme) {
    return (
      <div
        key={selectedSubjectId}
        className="nt-dotted-canvas rounded-[20px] sm:rounded-[28px] border-[2.5px] sm:border-[3px] border-[#111322] shadow-[4px_4px_0_#111322] sm:shadow-[6px_6px_0_#111322] p-3 sm:p-6 space-y-3.5 sm:space-y-5 max-w-7xl mx-auto select-none text-[#111322] relative overflow-hidden"
      >
        {/* Next Toppers Neo-Brutalist Navigation Bar — Single-Row Horizontal */}
        <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[16px] sm:rounded-[20px] px-2.5 py-2 sm:px-4 sm:py-3 shadow-[3px_3px_0_#111322] sm:shadow-[4px_4px_0_#111322] flex flex-nowrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto min-w-0 flex-1 pr-1 scrollbar-none whitespace-nowrap">
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                if (selectedSubFolderId) {
                  setSelectedSubFolderId(null);
                  return;
                }
                onBack();
              }}
              className="no-liquid inline-flex items-center justify-center gap-1 rounded-xl bg-[#FFD43B] hover:bg-[#FCC419] border-[2px] sm:border-[2.5px] border-[#111322] h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-black text-[#111322] shadow-[2px_2px_0_#111322] sm:shadow-[3px_3px_0_#111322] active:translate-x-[1.5px] active:translate-y-[1.5px] active:shadow-none transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[2.8]" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={onResetToBatches || onBack}
              className="no-liquid hidden sm:inline font-bold text-[#4B5563] hover:text-[#7C3AED] shrink-0 cursor-pointer transition-colors"
            >
              Batches
            </button>

            {activeBatchTitle && activeBatchTitle !== subject.title && (
              <>
                <ChevronRight className="hidden sm:inline w-3.5 h-3.5 shrink-0 text-[#111322]" />
                <button
                  type="button"
                  onClick={onBack}
                  className="no-liquid hidden min-[420px]:inline font-bold text-[#4B5563] hover:text-[#7C3AED] shrink-0 cursor-pointer transition-colors truncate max-w-[140px] sm:max-w-none"
                >
                  {activeBatchId === 'aarambh'
                    ? 'Aarambh 2.0'
                    : activeBatchId === 'abhay_26'
                    ? 'Abhay 2027'
                    : activeBatchTitle}
                </button>
              </>
            )}

            <ChevronRight className="hidden min-[420px]:inline w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[#111322]" />

            <button
              type="button"
              onClick={() => setSelectedSubFolderId(null)}
              className="no-liquid text-[11px] sm:text-xs font-black text-[#111322] hover:text-[#7C3AED] truncate shrink-0 cursor-pointer transition-colors"
            >
              {subject.title}
            </button>

            {selectedSubFolderId && (
              <>
                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-[#111322]" />
                <span className="text-[11px] sm:text-xs font-black text-[#7C3AED] shrink-0">
                  {selectedSubFolderId === 'photos'
                    ? 'Photos'
                    : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setIsUploadModalOpen(true);
                }}
                className="no-liquid inline-flex items-center justify-center gap-1 rounded-xl h-8 sm:h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-black text-white bg-gradient-to-r from-[#7C3AED] via-[#EC4899] to-[#FF6B2C] border-[2px] sm:border-[2.5px] border-[#111322] shadow-[2px_2px_0_#111322] sm:shadow-[3px_3px_0_#111322] cursor-pointer whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add Material</span>
              </button>
            )}

            {selectedSubFolderId ? (
              <button
                type="button"
                onClick={() => setSelectedSubFolderId(null)}
                className="no-liquid inline-flex items-center justify-center rounded-xl h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-black bg-[#F5F3FF] hover:bg-[#DDD6FE] border-[2px] sm:border-[2.5px] border-[#111322] text-[#111322] shadow-[2px_2px_0_#111322] cursor-pointer whitespace-nowrap"
              >
                Folders
              </button>
            ) : (
              <span className="inline-flex items-center justify-center h-7 sm:h-8 px-2.5 rounded-lg sm:rounded-xl bg-[#DDD6FE] border-[2px] border-[#111322] text-[11px] font-black text-[#111322] tabular-nums whitespace-nowrap">
                {currentSubFolders.length} Folders
              </span>
            )}
          </div>
        </div>

        {/* Subfolders or Materials */}
        {!selectedSubFolderId ? (
          <motion.div
            key={`nt-subfolders-${safeSubjectId}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-3.5 sm:space-y-4"
          >
            <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[20px] shadow-[4px_4px_0_#111322] sm:shadow-[5px_5px_0_#111322] overflow-hidden">
              <div className="h-[5px] sm:h-[6px] w-full bg-gradient-to-r from-[#7C3AED] via-[#FF6B2C] to-[#FFD43B] border-b-[2.5px] sm:border-b-[3px] border-[#111322]" />
              <div className="p-3 sm:p-5 flex items-center justify-between gap-2.5 sm:gap-3.5">
                <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                  {(NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] || subject.avatarUrl) && (
                    <div className="w-16 h-11 sm:w-[96px] sm:h-[64px] shrink-0 rounded-lg sm:rounded-xl border-[2px] sm:border-[2.5px] border-[#111322] shadow-[2px_2px_0_#111322] sm:shadow-[3px_3px_0_#111322] overflow-hidden bg-[#F5F3FF]">
                      <ProgressiveFolderImage
                        src={NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] || subject.avatarUrl || '/aarambh-2-batch-hd.jpg'}
                        alt={subject.title}
                        priority="high"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] sm:text-xl font-black tracking-tight text-[#111322] truncate">
                      {subject.title}
                    </h2>
                    <p className="text-[11px] sm:text-xs font-bold text-[#4B5563] mt-0.5 line-clamp-1 sm:line-clamp-2">
                      Lectures, PDF notes, practice sheets &amp; tests
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center justify-center h-7 sm:h-8 px-2.5 sm:px-3 rounded-lg sm:rounded-xl bg-[#D1FAE5] border-[2px] border-[#111322] text-[11px] sm:text-xs font-black text-[#065F46] shrink-0 tabular-nums whitespace-nowrap">
                  {subjectMaterials.length} Items
                </span>
              </div>
            </div>

            <div className="nt-folder-grid">
              {currentSubFolders.map((sf, idx) => {
                const count = countSubFolderItems(sf.id);
                const accentTileClass =
                  sf.id === 'lecture'
                    ? 'bg-[#7C3AED] text-white'
                    : sf.id === 'notes'
                    ? 'bg-[#FFD43B] text-[#111322]'
                    : sf.id === 'test'
                    ? 'bg-[#FF6B2C] text-white'
                    : sf.id === 'dpp' || sf.id === 'acp'
                    ? 'bg-[#34D399] text-[#111322]'
                    : 'bg-[#DDD6FE] text-[#111322]';
                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14, delay: Math.min(idx, 6) * 0.03, ease: FAST_EASE }}
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group nt-folder-card p-1.5 sm:p-2.5 gap-1.5 sm:gap-2 cursor-pointer"
                  >
                    <div
                      className={`relative aspect-[16/9] w-full rounded-[10px] sm:rounded-[12px] border-[2px] border-[#111322] flex items-center justify-center gap-2 px-2.5 shrink-0 overflow-hidden ${accentTileClass}`}
                    >
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white/95 text-[#111322] border-[2px] border-[#111322] shadow-[2px_2px_0_#111322] flex items-center justify-center group-hover:scale-105 transition-transform duration-150 shrink-0">
                        {sf.id === 'lecture' ? (
                          <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#7C3AED] text-[#7C3AED]" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.6]" />
                        )}
                      </div>
                      <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider truncate">
                        {sf.symbol || sf.id}
                      </span>
                    </div>

                    <div className="pt-0.5 px-0.5 flex items-center justify-between gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs sm:text-sm font-black text-[#111322] group-hover:text-[#7C3AED] transition-colors truncate leading-tight">
                          {sf.title}
                        </h4>
                        <p className="text-[10px] sm:text-[11px] font-bold text-[#4B5563] tabular-nums truncate mt-0.5">
                          {count > 0
                            ? `${count} ${count === 1 ? 'Item' : 'Items'}`
                            : 'Empty'}
                        </p>
                      </div>
                      <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#F5F3FF] group-hover:bg-[#FFD43B] border-[2px] border-[#111322] flex items-center justify-center shrink-0 transition-colors">
                        <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#111322] stroke-[2.8]" />
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`nt-materials-${safeSubjectId}-${selectedSubFolderId}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12, ease: FAST_EASE }}
            className="space-y-3.5 sm:space-y-4"
          >
            {/* Neo-Brutalist Subfolder Switcher */}
            <ElasticScrollRow className="pb-1">
              <div className="inline-flex items-center gap-1.5 sm:gap-2">
                {currentSubFolders.map((sf) => {
                  const isActive = sf.id === selectedSubFolderId;
                  return (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => handleSelectSubFolder(sf.id)}
                      className={`no-liquid inline-flex items-center justify-center h-9 px-3 sm:px-4 rounded-xl text-[11px] sm:text-xs font-black whitespace-nowrap shrink-0 cursor-pointer border-[2px] sm:border-[2.5px] border-[#111322] transition-all ${
                        isActive
                          ? 'bg-[#FFD43B] text-[#111322] shadow-[2.5px_2.5px_0_#111322]'
                          : 'bg-white text-[#374151] hover:bg-[#F5F3FF]'
                      }`}
                    >
                      {sf.title}
                    </button>
                  );
                })}
              </div>
            </ElasticScrollRow>

            {/* Neo-Brutalist Search & Chapter Filter */}
            <div className="space-y-2.5 sm:space-y-3">
              <div className="relative w-full sm:max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#111322]" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={`Search ${selectedSubFolderId} files...`}
                  className="w-full h-10 sm:h-11 rounded-[14px] sm:rounded-2xl bg-white border-[2.5px] sm:border-[3px] border-[#111322] shadow-[3px_3px_0_#111322] sm:shadow-[4px_4px_0_#111322] focus:border-[#7C3AED] focus:shadow-[3px_3px_0_#7C3AED] pl-10 pr-9 text-xs sm:text-sm font-bold text-[#111322] placeholder:text-[#6B7280] focus:outline-none transition-all"
                />
                {localSearch && (
                  <button
                    type="button"
                    onClick={() => setLocalSearch('')}
                    className="no-liquid absolute right-3 top-1/2 -translate-y-1/2 text-[#111322] hover:text-[#7C3AED] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {chapters.length > 0 && (
                <ElasticScrollRow className="py-0.5">
                  <div className="inline-flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedChapter('all')}
                      className={`no-liquid inline-flex items-center justify-center h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-black whitespace-nowrap shrink-0 cursor-pointer border-[2px] border-[#111322] transition-all ${
                        selectedChapter === 'all'
                          ? 'bg-[#7C3AED] text-white shadow-[2px_2px_0_#111322]'
                          : 'bg-white text-[#111322] hover:bg-[#FFFBEB]'
                      }`}
                    >
                      All Chapters
                    </button>
                    {chapters.map((ch) => {
                      const active = selectedChapter === ch;
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => setSelectedChapter(ch)}
                          className={`no-liquid inline-flex items-center justify-center h-8 sm:h-9 px-3 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-black whitespace-nowrap shrink-0 cursor-pointer border-[2px] border-[#111322] transition-all ${
                            active
                              ? 'bg-[#7C3AED] text-white shadow-[2px_2px_0_#111322]'
                              : 'bg-white text-[#111322] hover:bg-[#FFFBEB]'
                          }`}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </ElasticScrollRow>
              )}
            </div>

            {/* Materials Rendering */}
            {activeMaterials.length === 0 ? (
              <div className="bg-white border-[2.5px] sm:border-[3px] border-[#111322] rounded-[18px] sm:rounded-[20px] shadow-[4px_4px_0_#111322] p-8 sm:p-10 text-center space-y-2">
                <Layers className="w-8 h-8 sm:w-9 sm:h-9 mx-auto text-[#7C3AED]" />
                <h3 className="text-sm sm:text-base font-black text-[#111322]">
                  {isLectureFolder ? 'No Lectures Found' : 'No Files Found'}
                </h3>
                <p className="text-xs font-bold text-[#4B5563]">
                  {localSearch
                    ? 'No items matched your search query.'
                    : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl);
                    }
                  };
                  return (
                    <div
                      key={mat.id}
                      className="rounded-[16px] sm:rounded-[20px] border-[2.5px] sm:border-[3px] border-[#111322] bg-white shadow-[3px_3px_0_#111322] sm:shadow-[4px_4px_0_#111322] overflow-hidden"
                    >
                      <LecturePreviewRow
                        material={mat}
                        subjectTitle={subject.title}
                        index={idx}
                        variant="varom"
                        isAdmin={isAdmin}
                        confirmDeleteId={confirmDeleteId}
                        isLowEndDevice={isLowEndDevice}
                        onOpen={handleOpenMaterial}
                        onDelete={handleDelete}
                        onWarm={warmLecture}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {visibleMaterials.map((mat) => {
                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isYouTubeMaterial(mat) ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';
                  const chapterLabel =
                    mat.chapter &&
                    !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                      ? mat.chapter
                      : subject.title;

                  return (
                    <div
                      key={mat.id}
                      onClick={() => handleOpenMaterial(mat)}
                      onMouseEnter={() => {
                        if (showPdfEmojiDp) prefetchPdfStream(matRawUrl);
                        else if (isVideoOrMp4Doc && matRawUrl) prefetchDriveVideoResolve(matRawUrl);
                      }}
                      onTouchStart={() => {
                        if (showPdfEmojiDp) prefetchPdfStream(matRawUrl);
                        else if (isVideoOrMp4Doc && matRawUrl) prefetchDriveVideoResolve(matRawUrl);
                      }}
                      className="group bg-white hover:bg-[#FFFBEB] border-[2.5px] sm:border-[3px] border-[#111322] rounded-[16px] sm:rounded-[20px] p-3 sm:p-4 shadow-[4px_4px_0_#111322] sm:shadow-[5px_5px_0_#111322] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0_#111322] transition-all cursor-pointer flex flex-col justify-between gap-3 sm:gap-4"
                    >
                      <div className="space-y-2.5 sm:space-y-3">
                        <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-black">
                          <span className="px-2 py-0.5 rounded-lg bg-[#DDD6FE] border-[2px] border-[#111322] text-[#111322] truncate">
                            {subject.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#FEF3C7] border-[2px] border-[#111322] text-[#111322] font-mono shrink-0">
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 sm:gap-3">
                          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl border-[2px] sm:border-[2.5px] border-[#111322] bg-[#F5F3FF] shadow-[2px_2px_0_#111322] flex items-center justify-center shrink-0 overflow-hidden">
                            {showPdfEmojiDp ? (
                              <CustomGoogleEmoji id="pdf" size="md" />
                            ) : (
                              <Play className="w-5 h-5 text-[#7C3AED] fill-[#7C3AED]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <h4 className="text-[13px] sm:text-sm font-black text-[#111322] group-hover:text-[#7C3AED] transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            <p className="text-[11px] sm:text-xs font-bold text-[#4B5563] truncate">
                              {chapterLabel}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2.5 sm:pt-3 border-t-[2px] border-dashed border-[#111322]/20 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl text-xs font-black text-white bg-gradient-to-r from-[#7C3AED] via-[#EC4899] to-[#FF6B2C] border-[2px] sm:border-[2.5px] border-[#111322] shadow-[2.5px_2.5px_0_#111322] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span>{showPdfEmojiDp ? 'Open PDF' : 'Open'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="no-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl text-xs font-black text-[#111322] bg-[#FFD43B] hover:bg-[#FCC419] border-[2px] sm:border-[2.5px] border-[#111322] shadow-[2.5px_2.5px_0_#111322] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer whitespace-nowrap shrink-0"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                          <span>Download</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-10 w-10 rounded-xl border-[2px] sm:border-[2.5px] border-[#111322] cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white'
                                : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeMaterials.length > visibleCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className="no-liquid inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFD43B] hover:bg-[#FCC419] border-[2.5px] border-[#111322] shadow-[3px_3px_0_#111322] h-10 px-6 text-xs font-black text-[#111322] cursor-pointer"
                >
                  <span>Show More ({activeMaterials.length - visibleCount} remaining)</span>
                </button>
              </div>
            )}
          </motion.div>
        )}

        {isAdmin && (
          <ExclusiveVideoUploadModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            targetSubjectId={safeSubjectId}
            targetSubjectTitle={subject.title}
            currentSubFolderId={selectedSubFolderId || 'lecture'}
            availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
          />
        )}

        {!isAdmin && (
          <DeviceAccessKeyModal
            isOpen={isDeviceKeyModalOpen}
            onClose={() => {
              setIsDeviceKeyModalOpen(false);
              setPendingMaterial(null);
            }}
            onSuccess={handleDeviceKeySuccess}
            targetTitle={pendingMaterial?.title}
          />
        )}
      </div>
    );
  }

  return (
    <div
      key={selectedSubjectId}
      className="space-y-5 pb-12 max-w-7xl mx-auto select-none px-1 sm:px-0 relative"
    >
      {/* Directory Navigation Bar */}
      <div
        className={`rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs ${
          isSudharshanUi
            ? 'bg-[#0E1015] border border-amber-500/25 shadow-[0_10px_28px_-10px_rgba(0,0,0,0.8)]'
            : 'liquid-acrylic-bar'
        }`}
      >
        <div className="flex items-center gap-2.5 overflow-x-auto min-w-0 pr-2 scrollbar-none">
          <button
            onClick={() => {
              playSound('click', soundEnabled);
              triggerHaptic('light', hapticsEnabled);
              if (selectedSubFolderId) {
                setSelectedSubFolderId(null);
                return;
              }
              onBack();
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer border transition-colors ${
              isSudharshanUi
                ? 'bg-[#141720] border-amber-500/35 text-amber-300 hover:bg-amber-500 hover:text-[#09090B]'
                : 'bg-white border-slate-200/90 text-[#14171F] hover:border-sky-400 hover:text-[#1A73E8] shadow-2xs'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <span
            className={`h-4 w-px shrink-0 ${
              isSudharshanUi ? 'bg-white/10' : 'bg-slate-200'
            }`}
          />

          <button
            onClick={onResetToBatches || onBack}
            className={`nav-segment-btn font-medium shrink-0 cursor-pointer transition-colors ${
              isSudharshanUi
                ? 'text-zinc-400 hover:text-amber-300'
                : 'text-[#5A6275] hover:text-[#1A73E8]'
            }`}
          >
            Batches
          </button>

          {activeBatchTitle && activeBatchTitle !== subject.title && (
            <>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
                }`}
              />
              <button
                onClick={onBack}
                className={`nav-segment-btn font-medium shrink-0 cursor-pointer transition-colors truncate ${
                  isSudharshanUi
                    ? 'text-zinc-400 hover:text-amber-300'
                    : 'text-[#5A6275] hover:text-[#1A73E8]'
                }`}
              >
                {activeBatchTitle}
              </button>
            </>
          )}

          <ChevronRight
            className={`w-3.5 h-3.5 shrink-0 ${
              isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
            }`}
          />

          <div className="flex items-center gap-2 shrink-0">
            {(subject.id === 'mps_works' || subject.avatarUrl) && (
              <div
                className={`relative w-6 h-6 rounded-lg overflow-hidden border shrink-0 ${
                  isSudharshanUi ? 'border-amber-500/35' : 'border-slate-200/90'
                }`}
              >
                {subject.id === 'mps_works' || subject.avatarUrl?.endsWith('.mp4') ? (
                  <MpsDpVideo
                    alt={subject.title}
                    className="w-full h-full object-cover"
                  />
                ) : !isAarambhBatchSubject ? (
                  <div
                    className={`w-full h-full flex items-center justify-center ${
                      isSudharshanUi ? 'bg-zinc-900' : 'bg-slate-100'
                    }`}
                  >
                    <CustomSubjectFolderEmoji
                      subjectId={subject.id}
                      title={subject.title}
                      size="sm"
                      className="!w-5 !h-5"
                    />
                  </div>
                ) : (
                  <ProgressiveFolderImage
                    src={subject.avatarUrl || '/mps-poster.jpg'}
                    alt={subject.title}
                    priority="high"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
            )}

            <button
              onClick={() => {
                setSelectedSubFolderId(null);
              }}
              className={`nav-segment-btn font-bold truncate shrink-0 cursor-pointer transition-colors ${
                isSudharshanUi
                  ? 'text-white hover:text-amber-300'
                  : 'text-[#14171F] hover:text-[#1A73E8]'
              }`}
            >
              {subject.title}
            </button>
          </div>

          {selectedSubFolderId && (
            <>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
                }`}
              />
              <span
                className={`font-semibold shrink-0 ${
                  isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                }`}
              >
                {selectedSubFolderId === 'photos'
                  ? 'Photos'
                  : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                playSound('pop', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                setIsUploadModalOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs cursor-pointer shadow-sm transition ${
                isSudharshanUi
                  ? 'font-extrabold text-[#09090B] bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 hover:brightness-105'
                  : 'font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Add Material</span>
            </button>
          )}

          {selectedSubFolderId ? (
            <button
              onClick={() => setSelectedSubFolderId(null)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                isSudharshanUi
                  ? 'bg-[#141720] border border-amber-500/30 hover:border-amber-400/60 text-amber-300'
                  : 'bg-white border border-slate-200/90 hover:border-sky-400 text-[#1A73E8]'
              }`}
            >
              All Folders
            </button>
          ) : (
            <span
              className={`text-[11px] font-medium ${
                isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
              }`}
            >
              Browse Folders
            </span>
          )}
        </div>
      </div>

      <div>
        {!selectedSubFolderId ? (
          /* SUBFOLDER DIRECTORY — Simple Faded Blurred Image + File Format Emoji DPs */
          <motion.div
            key={`subfolder-grid-${safeSubjectId}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className={`w-4 h-4 ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h2
                  className={`text-sm sm:text-base font-bold tracking-tight ${
                    isSudharshanUi ? 'text-white' : 'text-[#14171F]'
                  }`}
                >
                  {subject.title} Folders
                </h2>
              </div>
              <span className={`text-xs ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                {currentSubFolders.length} Folders · Tap to open
              </span>
            </div>

            <div className="sapro-folder-grid">
              {currentSubFolders.map((sf, idx) => {
                const displayTitle = sf.title;
                const standardDpImage = resolveSubFolderDpImage(sf);
                const cappedIdx = Math.min(idx, 7);

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      isLowEndDevice
                        ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
                        : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + cappedIdx * 0.06 }
                    }
                    data-cursor-target="card"
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className={`group sapro-portrait-folder coloros-folder-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                        : 'liquid-acrylic-card'
                    }`}
                  >
                    <div
                      className={`sapro-portrait-folder-media relative z-10 flex items-center justify-center ${
                        isSudharshanUi
                          ? 'bg-[#13161E] border border-white/10'
                          : 'bg-[#EFF4FA] border border-black/[0.06] dark:border-white/[0.08]'
                      }`}
                    >
                      <SubfolderFormatDp
                        id={sf.id}
                        title={displayTitle}
                        blurredImageUrl={standardDpImage || subject.avatarUrl}
                        darkSurface={isSudharshanUi}
                      />
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5">
                      <h4
                        className={`text-xs sm:text-sm md:text-[15px] font-bold transition-colors duration-100 truncate tracking-tight ${
                          isSudharshanUi
                            ? 'text-white group-hover:text-amber-300'
                            : 'text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400'
                        }`}
                      >
                        {displayTitle}
                      </h4>
                      <div
                        className={`flex items-center justify-between text-[11px] font-medium mt-1 ${
                          isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                        }`}
                      >
                        <span>Open Folder</span>
                        <ArrowRight
                          className={`w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform duration-100 ${
                            isSudharshanUi ? 'text-amber-400' : 'text-sky-600 dark:text-sky-400'
                          }`}
                        />
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ) : (
          /* MATERIALS LIST INSIDE SELECTED SUBFOLDER */
          <motion.div
            key={`std-materials-${safeSubjectId}-${selectedSubFolderId}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.1, ease: FAST_EASE }}
            className="space-y-5"
          >
            {/* Subfolder Quick Switcher & Chapter Filters */}
              <>
                <ElasticScrollRow className="pb-1">
                  <div
                    className={`inline-flex isolate relative items-center gap-1.5 p-1 rounded-full ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/20'
                        : 'liquid-acrylic-bar'
                    }`}
                  >
                    {currentSubFolders.map((sf) => {
                      const isActive = sf.id === selectedSubFolderId;
                      return (
                        <button
                          key={sf.id}
                          onClick={() => handleSelectSubFolder(sf.id)}
                          className={`nav-segment-btn relative z-10 px-4 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            isActive
                              ? isSudharshanUi
                                ? 'text-[#09090B] font-extrabold'
                                : 'text-white font-bold'
                              : isSudharshanUi
                              ? 'text-zinc-400 hover:text-amber-200 font-semibold'
                              : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="subfolder-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                              className={`absolute inset-0 rounded-full -z-10 ${
                                isSudharshanUi
                                  ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_rgba(245,158,11,0.3)]'
                                  : 'bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_rgba(26,115,232,0.3)]'
                              }`}
                            />
                          )}
                          {sf.title}
                        </button>
                      );
                    })}
                  </div>
                </ElasticScrollRow>

                {/* Search & Chapter Filter Controls */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search
                        className={`absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 ${
                          isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                        }`}
                      />
                      <input
                        type="text"
                        value={localSearch}
                        onChange={(e) => setLocalSearch(e.target.value)}
                        placeholder={`Search ${selectedSubFolderId} materials...`}
                        className={`w-full rounded-xl pl-11 pr-9 py-2.5 text-sm font-medium focus:outline-none transition ${
                          isSudharshanUi
                            ? 'bg-[#0E1015] border border-amber-500/25 focus:border-amber-400 text-white placeholder-zinc-500 focus:ring-2 focus:ring-amber-500/25'
                            : 'liquid-acrylic-input text-[#14171F] placeholder-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20'
                        }`}
                      />
                      {localSearch && (
                        <button
                          onClick={() => setLocalSearch('')}
                          className={`no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                            isSudharshanUi ? 'text-zinc-400 hover:text-white' : 'text-slate-400 hover:text-[#14171F]'
                          }`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {chapters.length > 0 && (
                    <ElasticScrollRow className="py-0.5">
                      <div
                        className={`inline-flex isolate relative items-center gap-1.5 p-1 rounded-full ${
                          isSudharshanUi
                            ? 'bg-[#0E1015] border border-amber-500/20'
                            : 'liquid-acrylic-bar'
                        }`}
                      >
                        <button
                          onClick={() => setSelectedChapter('all')}
                          className={`nav-segment-btn relative z-10 px-3.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedChapter === 'all'
                              ? isSudharshanUi
                                ? 'text-[#09090B] font-extrabold'
                                : 'text-white font-bold'
                              : isSudharshanUi
                              ? 'text-zinc-400 hover:text-amber-200 font-semibold'
                              : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                          }`}
                        >
                          {selectedChapter === 'all' && (
                            <motion.span
                              layoutId="chapter-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                              className={`absolute inset-0 rounded-full -z-10 ${
                                isSudharshanUi
                                  ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500'
                                  : 'bg-gradient-to-r from-sky-500 to-blue-600'
                              }`}
                            />
                          )}
                          All Chapters
                        </button>
                        {chapters.map((ch) => {
                          const active = selectedChapter === ch;
                          return (
                            <button
                              key={ch}
                              onClick={() => setSelectedChapter(ch)}
                              className={`nav-segment-btn relative z-10 px-3.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? isSudharshanUi
                                    ? 'text-[#09090B] font-extrabold'
                                    : 'text-white font-bold'
                                  : isSudharshanUi
                                  ? 'text-zinc-400 hover:text-amber-200 font-semibold'
                                  : 'text-[#5A6275] hover:text-[#14171F] font-semibold'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="chapter-droplet-pill"
                                  transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                                  className={`absolute inset-0 rounded-full -z-10 ${
                                    isSudharshanUi
                                      ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500'
                                      : 'bg-gradient-to-r from-sky-500 to-blue-600'
                                  }`}
                                />
                              )}
                              {ch}
                            </button>
                          );
                        })}
                      </div>
                    </ElasticScrollRow>
                  )}
                </div>
              </>

            {/* Materials Grid */}
            {isCatalogSyncing && activeMaterials.length === 0 ? (
              isLectureFolder ? (
                <div className="flex flex-col gap-2.5 sm:gap-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-3 sm:gap-4 rounded-[18px] sm:rounded-[20px] p-2.5 sm:p-3.5 animate-pulse ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/20'
                          : 'liquid-acrylic-card'
                      }`}
                    >
                      <div
                        className={`w-[112px] h-[66px] sm:w-[144px] sm:h-[82px] shrink-0 rounded-xl ${
                          isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-200/80'
                        }`}
                      />
                      <div className="flex-1 space-y-2.5">
                        <div
                          className={`h-4 w-3/4 rounded-full ${
                            isSudharshanUi ? 'bg-zinc-800' : 'bg-slate-200'
                          }`}
                        />
                        <div
                          className={`h-3 w-1/2 rounded-full ${
                            isSudharshanUi ? 'bg-zinc-800/70' : 'bg-slate-200/70'
                          }`}
                        />
                      </div>
                      <div
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0 ${
                          isSudharshanUi ? 'bg-zinc-800' : 'bg-slate-200'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="sapro-video-grid">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`rounded-[20px] overflow-hidden p-4 space-y-3 animate-pulse ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/20'
                          : 'liquid-acrylic-card'
                      }`}
                    >
                      <div
                        className={`aspect-video w-full rounded-[14px] ${
                          isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-200/80'
                        }`}
                      />
                      <div
                        className={`h-4 w-3/4 rounded-full ${
                          isSudharshanUi ? 'bg-zinc-800' : 'bg-slate-200'
                        }`}
                      />
                      <div
                        className={`h-3 w-1/2 rounded-full ${
                          isSudharshanUi ? 'bg-zinc-800/70' : 'bg-slate-200/70'
                        }`}
                      />
                      <div
                        className={`h-8 w-full rounded-xl mt-2 ${
                          isSudharshanUi ? 'bg-zinc-800/60' : 'bg-slate-200/60'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              )
            ) : activeMaterials.length === 0 ? (
              <div
                className={`rounded-[22px] p-12 text-center space-y-2.5 ${
                  isSudharshanUi
                    ? 'bg-[#0E1015] border border-amber-500/25'
                    : 'liquid-acrylic-card'
                }`}
              >
                <Layers className={`w-9 h-9 mx-auto ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h3 className={`text-base font-bold ${isSudharshanUi ? 'text-white' : 'text-[#14171F]'}`}>
                  {isLectureFolder ? 'No Lectures Found' : 'No Files Found'}
                </h3>
                <p className={`text-xs ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                  {localSearch
                    ? 'No items matched your search query.'
                    : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl);
                    }
                  };
                  return (
                    <LecturePreviewRow
                      key={mat.id}
                      material={mat}
                      subjectTitle={subject.title}
                      index={idx}
                      variant={isSudharshanUi ? 'sudharshan' : 'varom'}
                      isAdmin={isAdmin}
                      confirmDeleteId={confirmDeleteId}
                      isLowEndDevice={isLowEndDevice}
                      onOpen={handleOpenMaterial}
                      onDelete={handleDelete}
                      onWarm={warmLecture}
                    />
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={CARD_SPRING_DELAY(idx)}
                    data-cursor-target="card"
                    onClick={() => handleOpenMaterial(mat)}
                    className={`group relative flex flex-col rounded-[20px] overflow-visible cursor-pointer coloros-folder-card coloros17-note-card ${
                      isSudharshanUi
                        ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                        : 'liquid-acrylic-card hover:border-sky-400/70'
                    }`}
                  >
                    <div
                      className={`relative z-10 aspect-[4/3] w-full rounded-t-[19px] overflow-hidden ${
                        isSudharshanUi ? 'bg-[#141720]' : 'bg-slate-100'
                      }`}
                    >
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200 ease-out"
                      />
                    </div>
                    <div className="relative z-10 p-4 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3
                          className={`text-sm font-bold line-clamp-2 transition-colors ${
                            isSudharshanUi
                              ? 'text-white group-hover:text-amber-300'
                              : 'text-[#14171F] group-hover:text-[#1A73E8]'
                          }`}
                        >
                          {mat.title}
                        </h3>
                        <p className={`text-xs font-medium mt-1 truncate ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                          {subject.title} · {mat.chapter || 'HD Study Diagram'}
                        </p>
                      </div>

                      <div
                        className={`pt-2.5 border-t flex items-center gap-2 ${
                          isSudharshanUi ? 'border-white/[0.08]' : 'border-slate-200/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-xs cursor-pointer ${
                            isSudharshanUi
                              ? 'text-[#09090B] font-extrabold bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]'
                              : 'text-white font-bold bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View Photo</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-xl border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : isSudharshanUi
                                ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                                : 'bg-rose-50 border-rose-200 text-rose-600'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : (
              /* PDF / Notes / Q&A / Sample Papers / DPP Cards */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => {
                  const subTag =
                    mat.subFolderId === 'dpp'
                      ? 'DPP Practice'
                      : mat.subFolderId === 'acp'
                      ? 'ACP Concept'
                      : mat.subFolderId === 'module'
                      ? 'Module Guide'
                      : mat.subFolderId === 'test'
                      ? 'Test Paper'
                      : mat.subFolderId === 'qna'
                      ? 'Q & A Bank'
                      : mat.subFolderId === 'sample_papers'
                      ? 'Sample Paper'
                      : 'PDF Notes';

                  const chapterLabel =
                    mat.chapter &&
                    !['general', 'study notes'].includes(mat.chapter.trim().toLowerCase())
                      ? mat.chapter
                      : subject.title;

                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isYouTubeMaterial(mat) ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';

                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={CARD_SPRING_DELAY(idx)}
                      data-cursor-target="card"
                      onClick={() => handleOpenMaterial(mat)}
                      onMouseEnter={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onFocus={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      onTouchStart={() => {
                        if (showPdfEmojiDp) {
                          prefetchPdfStream(matRawUrl);
                        } else if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      className={`group relative flex flex-col justify-between rounded-[22px] p-5 cursor-pointer overflow-visible coloros-folder-card coloros17-note-card ${
                        isSudharshanUi
                          ? 'bg-[#0E1015] border border-amber-500/25 hover:border-amber-400/75'
                          : 'liquid-acrylic-card hover:border-sky-400/70'
                      }`}
                    >
                      <div className="relative z-10 space-y-3">
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold ${
                            isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                          }`}
                        >
                          <span>{subTag} · {subject.title}</span>
                          <span
                            className={`font-mono px-2 py-0.5 rounded-md ${
                              isSudharshanUi
                                ? 'text-zinc-400 bg-[#141720] border border-white/10'
                                : 'text-[#5A6275] bg-slate-100 border border-slate-200/80'
                            }`}
                          >
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div
                            data-cursor-target="tile"
                            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl overflow-hidden transition-transform duration-300 group-hover:scale-105 ${
                              showPdfEmojiDp
                                ? 'liquid-pdf-dp-tile'
                                : isSudharshanUi
                                ? 'bg-[#141720] border border-amber-500/25 text-amber-400'
                                : 'bg-sky-50 border border-sky-200 text-[#1A73E8]'
                            }`}
                          >
                            {showPdfEmojiDp ? (
                              <CustomGoogleEmoji
                                id="pdf"
                                size="lg"
                                className="relative z-10 group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : mat.thumbnailUrl ? (
                              <ProgressiveFolderImage
                                src={mat.thumbnailUrl}
                                alt={mat.title}
                                priority="auto"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Play className="w-5 h-5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4
                              className={`text-sm sm:text-base font-bold transition-colors line-clamp-2 leading-snug ${
                                isSudharshanUi
                                  ? 'text-white group-hover:text-amber-300'
                                  : 'text-[#14171F] group-hover:text-[#1A73E8]'
                              }`}
                            >
                              {mat.title}
                            </h4>
                            <p
                              className={`text-xs font-medium truncate ${
                                isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                              }`}
                            >
                              Chapter: {chapterLabel}
                            </p>
                            {mat.description && (
                              <p
                                className={`text-xs line-clamp-2 ${
                                  isSudharshanUi ? 'text-zinc-500' : 'text-slate-400'
                                }`}
                              >
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`relative z-10 mt-4 pt-3.5 border-t flex items-center gap-2.5 ${
                          isSudharshanUi ? 'border-white/[0.08]' : 'border-slate-200/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`open-doc flex-1 inline-flex items-center justify-center gap-1.5 text-xs py-2.5 px-4 rounded-xl cursor-pointer ${
                            isSudharshanUi
                              ? 'font-extrabold text-[#09090B] bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 shadow-[0_6px_16px_-4px_rgba(245,158,11,0.35)]'
                              : 'font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_-4px_rgba(26,115,232,0.32)]'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open Note</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className={`inline-flex items-center justify-center gap-1.5 text-xs font-bold py-2.5 px-3.5 rounded-xl cursor-pointer border transition-colors ${
                            isSudharshanUi
                              ? 'bg-[#141720] border-amber-500/25 hover:border-amber-400/60 text-zinc-200 hover:text-amber-300'
                              : 'bg-white border-slate-200/90 hover:border-sky-400 text-[#14171F] hover:text-[#1A73E8]'
                          }`}
                          title="Download"
                        >
                          <Download
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'
                            }`}
                          />
                          <span>Download</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-9 w-9 rounded-xl border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : isSudharshanUi
                                ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                                : 'bg-rose-50 border-rose-200 text-rose-600'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Pagination Load More Button */}
            {activeMaterials.length > visibleCount && (
              <div className="flex justify-center pt-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition cursor-pointer ${
                    isSudharshanUi
                      ? 'bg-[#0E1015] border border-amber-500/35 hover:bg-amber-500 hover:text-[#09090B] text-amber-300'
                      : 'liquid-acrylic-bar hover:border-sky-400 text-[#1A73E8]'
                  }`}
                >
                  <span>
                    Show More ({activeMaterials.length - visibleCount} remaining)
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        )}
      </div>

      {isAdmin && (
        <ExclusiveVideoUploadModal
          isOpen={isUploadModalOpen}
          onClose={() => setIsUploadModalOpen(false)}
          targetSubjectId={safeSubjectId}
          targetSubjectTitle={subject.title}
          currentSubFolderId={selectedSubFolderId || 'lecture'}
          availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
        />
      )}

      {!isAdmin && (
        <DeviceAccessKeyModal
          isOpen={isDeviceKeyModalOpen}
          onClose={() => {
            setIsDeviceKeyModalOpen(false);
            setPendingMaterial(null);
          }}
          onSuccess={handleDeviceKeySuccess}
          targetTitle={pendingMaterial?.title}
        />
      )}
    </div>
  );
};

function CARD_SPRING_DELAY(_idx: number) {
  return {
    duration: 0.14,
    ease: [0.16, 1, 0.3, 1] as const
  };
}
