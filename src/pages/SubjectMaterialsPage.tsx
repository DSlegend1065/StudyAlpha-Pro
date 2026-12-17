import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { NEXT_TOPPERS_SUBJECT_DPS } from '../data/initialData';
import {
  doesMaterialBelongToSubject,
  resolveConsolidatedScienceSubjectId,
  resolveMaterialPrimarySubFolderId,
  getLanguageCourseTracksForSubject,
  resolveMaterialLanguageCourseTrack,
  LanguageCourseTrackId
} from '../utils/scienceConsolidation';
import { StudyMaterial } from '../types';
import { SubfolderFormatDp, SubjectFolderFadedDp } from '../components/FolderIcon';
import { CustomSubjectFolderEmoji, CustomGoogleEmoji } from '../components/CustomGoogleEmoji';
import { LecturePreviewRow } from '../components/LecturePreviewRow';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { isDirectVideoFileUrl, extractYouTubeId } from '../utils/driveUtils';
import { deduplicateMaterialsList } from '../utils/materialDedupe';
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
import { useMotionBlur, emitCrispBlurTransition } from '../context/MotionBlurContext';
import { isPrimaryAdminUser } from '../firebase/config';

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
    authUser,
    signInWithGoogle,
    saProKeyCodeRequired,
    pwKeyCodeRequired,
    soundEnabled,
    hapticsEnabled,
    showToast,
    openFolderWithLoading,
    isCatalogSyncing,
    uiMode
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';

  const [selectedCourseTrackId, setSelectedCourseTrackId] = useState<LanguageCourseTrackId | null>(null);
  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [isDeviceKeyModalOpen, setIsDeviceKeyModalOpen] = useState<boolean>(false);
  const [pendingMaterial, setPendingMaterial] = useState<StudyMaterial | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);

  useEffect(() => {
    setSelectedCourseTrackId(null);
  }, [selectedSubjectId]);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedCourseTrackId, selectedSubFolderId, selectedSubjectId, selectedChapter, localSearch]);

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
  const isPwBatchSubject = useMemo(() => {
    const bLower = (activeBatchId || '').trim().toLowerCase();
    if (bLower === 'pw' || bLower === 'project_45' || bLower === 'udaan_10') return true;
    const sLower = safeSubjectId.trim().toLowerCase();
    if (
      sLower === 'pw' ||
      sLower === 'project_45' ||
      sLower === 'udaan_10' ||
      sLower.startsWith('p45_') ||
      sLower.startsWith('udaan_')
    ) {
      return true;
    }
    const visited = new Set<string>();
    let cursor = sLower;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
      if (!cf) break;
      const pLower = (cf.parentId || '').trim().toLowerCase();
      if (pLower === 'pw' || pLower === 'project_45' || pLower === 'udaan_10') return true;
      cursor = pLower;
    }
    return false;
  }, [activeBatchId, safeSubjectId, customFolders]);

  const activeKeyCodeRequired = isPwBatchSubject ? pwKeyCodeRequired : saProKeyCodeRequired;

  // If an admin turns OFF the active keycode requirement while the prompt is open, unlock immediately
  useEffect(() => {
    if (!activeKeyCodeRequired && isDeviceKeyModalOpen) {
      setIsDeviceKeyModalOpen(false);
      if (pendingMaterial) {
        setActivePreviewMaterial(pendingMaterial);
        setPendingMaterial(null);
      }
    }
  }, [activeKeyCodeRequired, isDeviceKeyModalOpen, pendingMaterial, setActivePreviewMaterial]);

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

  const courseTrackOptions = useMemo(
    () => getLanguageCourseTracksForSubject(safeSubjectId),
    [safeSubjectId]
  );
  const hasCourseTrackLevel = courseTrackOptions.length > 0;
  const activeCourseTrack = useMemo(
    () => courseTrackOptions.find((t) => t.id === selectedCourseTrackId) || null,
    [courseTrackOptions, selectedCourseTrackId]
  );

  const trackScopedMaterials = useMemo(() => {
    if (!hasCourseTrackLevel) return subjectMaterials;
    if (!selectedCourseTrackId) return subjectMaterials;
    return subjectMaterials.filter(
      (m) => resolveMaterialLanguageCourseTrack(m, customFolders) === selectedCourseTrackId
    );
  }, [hasCourseTrackLevel, selectedCourseTrackId, subjectMaterials, customFolders]);

  const getCourseTrackStats = (trackId: LanguageCourseTrackId) => {
    let lectures = 0;
    let docs = 0;
    for (const m of subjectMaterials) {
      if (resolveMaterialLanguageCourseTrack(m, customFolders) !== trackId) continue;
      if (resolveMaterialPrimarySubFolderId(m) === 'lecture') lectures += 1;
      else docs += 1;
    }
    return { lectures, docs, total: lectures + docs };
  };

  const currentSubFolders = useMemo(() => {
    const populatedBuckets = new Set(
      trackScopedMaterials.map((m) => resolveMaterialPrimarySubFolderId(m))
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
  }, [subFolders, subject, safeSubjectId, trackScopedMaterials]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    trackScopedMaterials.forEach((m) => {
      const ch = (m.chapter || '').trim();
      const lower = ch.toLowerCase();
      if (ch && lower !== 'general' && lower !== 'study notes') {
        set.add(ch);
      }
    });
    return Array.from(set);
  }, [trackScopedMaterials]);

  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    const filtered = trackScopedMaterials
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

    return deduplicateMaterialsList(filtered);
  }, [trackScopedMaterials, selectedSubFolderId, selectedChapter, localSearch]);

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
          selectedCategoryFolderId: selectedCourseTrackId,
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
    selectedCourseTrackId,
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

  const handleSelectCourseTrack = (trackId: LanguageCourseTrackId) => {
    if (trackId === selectedCourseTrackId) return;
    openFolderWithLoading(() => {
      setSelectedCourseTrackId(trackId);
      setSelectedSubFolderId(null);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === selectedSubFolderId) return;
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const handleBackNavigation = () => {
    playSound('click', soundEnabled);
    if (!isOldUi) {
      triggerHaptic('light', hapticsEnabled);
    }
    if (selectedSubFolderId) {
      emitCrispBlurTransition('crisp');
      setSelectedSubFolderId(null);
      return;
    }
    if (hasCourseTrackLevel && selectedCourseTrackId) {
      emitCrispBlurTransition('crisp');
      setSelectedCourseTrackId(null);
      setSelectedChapter('all');
      setLocalSearch('');
      return;
    }
    onBack();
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
      activeKeyCodeRequired &&
      !isYouTubeMaterial(normalizedMat) &&
      !isDeviceVerified()
    ) {
      emitCrispBlurTransition('micro');
      setPendingMaterial(normalizedMat);
      setIsDeviceKeyModalOpen(true);
      return;
    }

    emitCrispBlurTransition('hard');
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
      emitCrispBlurTransition('hard');
      setActivePreviewMaterial(pendingMaterial);
      setPendingMaterial(null);
    }
    showToast('Device verified! Content unlocked.', 'success');
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      if (!isAdmin) {
        showToast('Admin access required to delete materials.', 'error');
        return;
      }
      await deleteStudyMaterial(id);
    } else {
      setConfirmDeleteId(id);
      showToast('Tap delete again to confirm permanent removal', 'info');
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
        <div className="rounded-2xl bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleBackNavigation}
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
                  setSelectedCourseTrackId(null);
                  setSelectedSubFolderId(null);
                }}
                className={`no-liquid truncate cursor-pointer transition-colors ${
                  selectedSubFolderId || activeCourseTrack
                    ? 'text-zinc-400 hover:text-white font-semibold'
                    : 'text-white font-bold'
                }`}
              >
                {subject.title}
              </button>
              {activeCourseTrack && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSubFolderId(null);
                    }}
                    className={`no-liquid truncate cursor-pointer transition-colors ${
                      selectedSubFolderId
                        ? 'text-zinc-400 hover:text-white font-semibold'
                        : 'text-emerald-400 font-bold'
                    }`}
                  >
                    {activeCourseTrack.title}
                  </button>
                </>
              )}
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

        {/* Course Track / Subfolder Grid / Materials List */}
        {hasCourseTrackLevel && !selectedCourseTrackId ? (
          <motion.div
            key={`old-tracks-${safeSubjectId}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  {subject.title} Courses
                </h2>
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {courseTrackOptions.length} Courses
              </span>
            </div>

            <div className="sapro-folder-grid">
              {courseTrackOptions.map((track, idx) => {
                const stats = getCourseTrackStats(track.id);
                const cappedIdx = Math.min(idx, 7);
                return (
                  <motion.div
                    key={track.id}
                    initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      isLowEndDevice
                        ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
                        : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + cappedIdx * 0.06 }
                    }
                    onClick={() => handleSelectCourseTrack(track.id)}
                    className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 hover:border-emerald-400/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.18)] p-2.5 sm:p-3.5 cursor-pointer"
                  >
                    <div className="sapro-portrait-folder-media relative z-10 bg-[#13161E] border border-zinc-800/75 flex items-center justify-center">
                      <SubjectFolderFadedDp
                        subjectId={track.id}
                        title={track.title}
                        blurredImageUrl={subject.avatarUrl}
                        darkSurface={true}
                        className="w-full h-full group-hover:scale-[1.03] transition-transform duration-100"
                      />
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5 px-0.5 flex flex-col gap-2">
                      <div className="min-w-0">
                        <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors duration-100 truncate tracking-tight">
                          {track.title}
                        </h4>
                        <p className="hidden sm:block text-[11px] text-zinc-500 truncate mt-0.5">
                          {stats.total > 0 ? `${stats.total} Files · ${track.code}` : track.subtitle}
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
        ) : !selectedSubFolderId ? (
          /* Subfolder Directory — Rectangle-Shaped Cards with Curved Edges (.sapro-folder-grid) */
          <motion.div
            key={`old-subfolders-${safeSubjectId}-${selectedCourseTrackId || 'direct'}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  {activeCourseTrack ? activeCourseTrack.title : subject.title} Folders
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
                    className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 hover:border-emerald-400/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.18)] p-2.5 sm:p-3.5 cursor-pointer"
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
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-5"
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
                  <div className="group flex items-center gap-2 bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 focus-within:border-emerald-400/55 p-1.5 rounded-2xl shadow-inner transition-colors">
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

              </div>

            {activeMaterials.length === 0 ? (
              <div className="rounded-[20px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 p-10 text-center space-y-2">
                <Layers className="w-8 h-8 mx-auto text-emerald-500/60" />
                <h3 className="text-sm font-bold text-white">
                  {isLectureFolder ? 'No Lectures Found' : 'No Files Found'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {localSearch ? 'No items matched your search query.' : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 sm:gap-3">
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
                      subjectId={subject.id}
                      subjectTitle={subject.title}
                      batchId={activeBatchId}
                      batchTitle={activeBatchTitle}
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
                    initial={{ opacity: 0, y: 12, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={CARD_SPRING_DELAY(idx)}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group old-ui-card-sheen flex flex-col rounded-[18px] sm:rounded-[22px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 hover:border-emerald-400/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.18)] overflow-hidden cursor-pointer"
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

                  const rawChapter = (mat.chapter || '').trim();
                  const chapterLabel =
                    rawChapter &&
                    !['general', 'study notes', subject.title.trim().toLowerCase()].includes(
                      rawChapter.toLowerCase()
                    )
                      ? rawChapter
                      : '';
                  const rawDesc = (mat.description || '').trim();
                  const cleanDescription =
                    rawDesc &&
                    !/study resource\.$/i.test(rawDesc) &&
                    !/^topic:\s*general$/i.test(rawDesc) &&
                    rawDesc.toLowerCase() !== mat.title.trim().toLowerCase()
                      ? rawDesc
                      : '';

                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';

                  return (
                    <motion.div
                      key={mat.id}
                      initial={{ opacity: 0, y: 12, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={CARD_SPRING_DELAY(idx)}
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
                      className="group old-ui-card-sheen flex flex-col justify-between rounded-[18px] sm:rounded-[22px] bg-[#0e1412]/80 backdrop-blur-xl border border-emerald-500/18 hover:border-emerald-400/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.18)] p-4 cursor-pointer"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-zinc-400">
                          <span className="text-emerald-400/90">{subTag}</span>
                          <span className="font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-md">
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800">
                            {showPdfEmojiDp ? (
                              <CustomGoogleEmoji id="pdf" size="lg" />
                            ) : (
                              <Play className="w-5 h-5 text-emerald-400 fill-current ml-0.5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            {chapterLabel && (
                              <p className="text-xs text-zinc-400 truncate">
                                {chapterLabel}
                              </p>
                            )}
                            {cleanDescription && (
                              <p className="text-xs text-zinc-500 line-clamp-2">
                                {cleanDescription}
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
            targetSubjectTitle={activeCourseTrack ? `${subject.title} · ${activeCourseTrack.title}` : subject.title}
            targetCourseTrackId={selectedCourseTrackId}
            courseTrackOptions={courseTrackOptions}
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

  const isSudharshanUi = false;
  const isNextToppersTheme =
    activeBatchId === 'aarambh' ||
    activeBatchId === 'abhay_26' ||
    (!activeBatchId &&
      (AARAMBH_BATCH_SUBJECT_IDS.has(safeSubjectId.toLowerCase()) ||
        safeSubjectId.toLowerCase().startsWith('abhay_')));

  const countSubFolderItems = (sfId: string) =>
    trackScopedMaterials.filter((m) => resolveMaterialPrimarySubFolderId(m) === sfId).length;

  if (isNextToppersTheme) {
    return (
      <div
        key={selectedSubjectId}
        className="space-y-4 sm:space-y-6 max-w-7xl mx-auto select-none text-[#111827] relative"
      >
        {/* Clean White Sticky Navigation Bar */}
        <div className="sticky top-[max(0.5rem,env(safe-area-inset-top))] z-40 nt-web-bar rounded-2xl px-3 sm:px-4 py-2 flex flex-nowrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto min-w-0 flex-1 pr-1 scrollbar-none whitespace-nowrap">
            <button
              type="button"
              onClick={handleBackNavigation}
              className="no-liquid inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 h-9 px-3 sm:px-3.5 text-xs font-semibold text-slate-800 active:scale-[0.97] transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-slate-700" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={onResetToBatches || onBack}
              className="no-liquid hidden sm:inline font-medium text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer transition-colors"
            >
              Batches
            </button>

            {activeBatchTitle && activeBatchTitle !== subject.title && (
              <>
                <ChevronRight className="hidden sm:inline w-3.5 h-3.5 shrink-0 text-emerald-500 drop-shadow-[0_0_5px_rgba(16,185,129,0.7)]" />
                <button
                  type="button"
                  onClick={onBack}
                  className="no-liquid hidden min-[420px]:inline font-medium text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer transition-colors truncate max-w-[140px] sm:max-w-none"
                >
                  {activeBatchId === 'aarambh'
                    ? 'Aarambh 2.0'
                    : activeBatchId === 'abhay_26'
                    ? '10TH Abhay Batch 2027'
                    : activeBatchTitle}
                </button>
              </>
            )}

            <ChevronRight className="hidden min-[420px]:inline w-3.5 h-3.5 shrink-0 text-emerald-500 drop-shadow-[0_0_5px_rgba(16,185,129,0.7)]" />

            <button
              type="button"
              onClick={() => {
                setSelectedCourseTrackId(null);
                setSelectedSubFolderId(null);
              }}
              className={`no-liquid text-xs truncate shrink-0 cursor-pointer transition-colors ${
                selectedSubFolderId || activeCourseTrack
                  ? 'font-medium text-slate-500 hover:text-slate-900'
                  : 'font-bold text-slate-900'
              }`}
            >
              {subject.title}
            </button>

            {activeCourseTrack && (
              <>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-emerald-500 drop-shadow-[0_0_5px_rgba(16,185,129,0.7)]" />
                <button
                  type="button"
                  onClick={() => setSelectedSubFolderId(null)}
                  className={`no-liquid text-xs truncate shrink-0 cursor-pointer transition-colors ${
                    selectedSubFolderId
                      ? 'font-medium text-slate-500 hover:text-slate-900'
                      : 'font-bold text-slate-900'
                  }`}
                >
                  {activeCourseTrack.title}
                </button>
              </>
            )}

            {selectedSubFolderId && (
              <>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-emerald-500 drop-shadow-[0_0_5px_rgba(16,185,129,0.7)]" />
                <span className="text-xs font-bold text-[#00A884] shrink-0">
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
                className="no-liquid inline-flex items-center justify-center gap-1.5 rounded-xl h-9 px-3 sm:px-4 text-xs font-bold text-white bg-[#00A884] hover:bg-[#009474] cursor-pointer transition-colors whitespace-nowrap shadow-sm"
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
                className="no-liquid inline-flex items-center justify-center rounded-xl h-9 px-3 sm:px-3.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 cursor-pointer transition-colors whitespace-nowrap"
              >
                Folders
              </button>
            ) : (
              <span className="text-[11px] sm:text-xs font-semibold text-slate-500 tabular-nums whitespace-nowrap pr-1">
                {hasCourseTrackLevel && !selectedCourseTrackId
                  ? `${courseTrackOptions.length} Courses`
                  : `${currentSubFolders.length} Folders`}
              </span>
            )}
          </div>
        </div>

        {/* Course Tracks, Subfolders, or Materials */}
        {hasCourseTrackLevel && !selectedCourseTrackId ? (
          <motion.div
            key={`nt-tracks-${safeSubjectId}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-4 sm:space-y-5"
          >
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {(NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] || subject.avatarUrl) && (
                  <div className="w-16 h-10 sm:w-[88px] sm:h-[52px] shrink-0 rounded-lg border border-slate-200 overflow-hidden bg-slate-100">
                    <ProgressiveFolderImage
                      src={NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] || subject.avatarUrl || '/aarambh-2-batch-hd.jpg'}
                      alt={subject.title}
                      priority="high"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                    {subject.title}
                  </h2>
                  <p className="text-xs font-medium text-slate-500 truncate">
                    Choose {courseTrackOptions.map((t) => t.title).join(' or ')}
                  </p>
                </div>
              </div>
              {subjectMaterials.length > 0 && (
                <span className="text-xs font-semibold text-slate-500 shrink-0 tabular-nums whitespace-nowrap">
                  {subjectMaterials.length} {subjectMaterials.length === 1 ? 'Item' : 'Items'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {courseTrackOptions.map((track, idx) => {
                const stats = getCourseTrackStats(track.id);
                const ntBanner =
                  NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] ||
                  subject.avatarUrl ||
                  '/aarambh-2-batch-hd.jpg';
                const countParts = [
                  stats.lectures > 0 ? `${stats.lectures} ${stats.lectures === 1 ? 'Video' : 'Videos'}` : null,
                  stats.docs > 0 ? `${stats.docs} ${stats.docs === 1 ? 'PDF' : 'PDFs'}` : null
                ].filter(Boolean);

                return (
                  <motion.div
                    key={track.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.12, delay: Math.min(idx, 6) * 0.025, ease: FAST_EASE }}
                    onClick={() => handleSelectCourseTrack(track.id)}
                    className="group bg-white border border-slate-200 hover:border-[#00A884] rounded-xl p-3 sm:p-3.5 flex items-center gap-3.5 cursor-pointer transition-colors"
                  >
                    <div className="relative w-[108px] sm:w-[128px] aspect-[16/9] overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shrink-0">
                      <ProgressiveFolderImage
                        src={ntBanner}
                        alt={track.title}
                        priority="high"
                        className="w-full h-full object-cover object-center"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm sm:text-[15px] font-bold text-slate-900 group-hover:text-[#00A884] transition-colors leading-snug break-words">
                        {track.title}
                      </h4>
                      <p className="text-xs font-medium text-slate-500 tabular-nums mt-0.5 truncate">
                        {countParts.length > 0 ? countParts.join(' · ') : track.subtitle}
                      </p>
                    </div>

                    <span className="w-8 h-8 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-600 shadow-[0_0_12px_rgba(16,185,129,0.28)] group-hover:bg-emerald-100 group-hover:border-emerald-400 group-hover:text-emerald-700 group-hover:shadow-[0_0_16px_rgba(16,185,129,0.48)] flex items-center justify-center shrink-0 transition-all">
                      <ChevronRight className="w-4 h-4 drop-shadow-[0_0_5px_rgba(16,185,129,0.75)]" />
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        ) : !selectedSubFolderId ? (
          <motion.div
            key={`nt-subfolders-${safeSubjectId}-${selectedCourseTrackId || 'direct'}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-4 sm:space-y-5"
          >
            {/* Clean White Subject Title Header */}
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {(NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] || subject.avatarUrl) && (
                  <div className="w-16 h-10 sm:w-[88px] sm:h-[52px] shrink-0 rounded-lg border border-slate-200 overflow-hidden bg-slate-100">
                    <ProgressiveFolderImage
                      src={NEXT_TOPPERS_SUBJECT_DPS[safeSubjectId.toLowerCase()] || subject.avatarUrl || '/aarambh-2-batch-hd.jpg'}
                      alt={activeCourseTrack ? activeCourseTrack.title : subject.title}
                      priority="high"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                  {activeCourseTrack ? activeCourseTrack.title : subject.title}
                </h2>
              </div>
              {trackScopedMaterials.length > 0 && (
                <span className="text-xs font-semibold text-slate-500 shrink-0 tabular-nums whitespace-nowrap">
                  {trackScopedMaterials.length} {trackScopedMaterials.length === 1 ? 'Item' : 'Items'}
                </span>
              )}
            </div>

            {/* Clean Official Next Toppers Subfolder List (Full Visible Names, Zero Fake Pastel DPs) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentSubFolders.map((sf, idx) => {
                const count = countSubFolderItems(sf.id);
                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.12, delay: Math.min(idx, 6) * 0.025, ease: FAST_EASE }}
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group bg-white border border-slate-200 hover:border-[#00A884] rounded-xl p-3.5 flex items-center gap-3.5 cursor-pointer transition-colors"
                  >
                    <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 group-hover:bg-emerald-50 group-hover:border-emerald-200 group-hover:text-[#00A884] flex items-center justify-center shrink-0 transition-colors">
                      {sf.id === 'lecture' ? (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      ) : sf.id === 'photos' ? (
                        <ImageIcon className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold text-slate-900 group-hover:text-[#00A884] transition-colors leading-snug break-words">
                        {sf.title}
                      </h4>
                      <p className="text-xs font-medium text-slate-500 tabular-nums mt-0.5">
                        {count > 0
                          ? `${count} ${count === 1 ? 'Item' : 'Items'}`
                          : '0 Items'}
                      </p>
                    </div>

                    <span className="w-8 h-8 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-600 shadow-[0_0_12px_rgba(16,185,129,0.28)] group-hover:bg-emerald-100 group-hover:border-emerald-400 group-hover:text-emerald-700 group-hover:shadow-[0_0_16px_rgba(16,185,129,0.48)] flex items-center justify-center shrink-0 transition-all">
                      <ChevronRight className="w-4 h-4 drop-shadow-[0_0_5px_rgba(16,185,129,0.75)]" />
                    </span>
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
            className="sapro-crisp-blur-in space-y-4"
          >
            {/* Clean Subfolder Tabs */}
            <ElasticScrollRow className="pb-1">
              <div className="inline-flex items-center gap-1.5">
                {currentSubFolders.map((sf) => {
                  const isActive = sf.id === selectedSubFolderId;
                  return (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => handleSelectSubFolder(sf.id)}
                      className={`no-liquid inline-flex items-center justify-center h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                        isActive
                          ? 'bg-[#00A884] border-[#00A884] text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      {sf.title}
                    </button>
                  );
                })}
              </div>
            </ElasticScrollRow>

            {/* Clean White Search Bar */}
            <div className="relative w-full sm:max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search..."
                className="nt-web-input w-full h-10 rounded-lg pl-10 pr-9 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none transition-all"
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={() => setLocalSearch('')}
                  aria-label="Clear search"
                  className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Materials Rendering */}
            {activeMaterials.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center">
                <p className="text-sm font-medium text-slate-500">
                  {localSearch ? 'No matching items found' : 'No content available'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 sm:gap-3">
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
                      subjectId={subject.id}
                      subjectTitle={subject.title}
                      batchId={activeBatchId}
                      batchTitle={activeBatchTitle}
                      index={idx}
                      variant="nexttoppers"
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
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {visibleMaterials.map((mat, idx) => (
                  <div
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group bg-white border border-slate-200 hover:border-[#00A884] rounded-xl overflow-hidden cursor-pointer flex flex-col transition-colors"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 border-b border-slate-200">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        fallbackSrc="/liquid-glass-photos-dp.jpg"
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-semibold text-slate-900 group-hover:text-[#00A884] transition-colors line-clamp-2 min-w-0 flex-1">
                        {mat.title}
                      </h3>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={(e) => handleDelete(e, mat.id)}
                          className={`no-liquid flex items-center justify-center h-8 w-8 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                            confirmDeleteId === mat.id
                              ? 'bg-rose-600 text-white border-rose-500'
                              : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
                          }`}
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* Clean Official Next Toppers File List Format (Zero Custom Emojis) */
              <div className="space-y-2.5">
                {visibleMaterials.map((mat) => {
                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isYouTubeMaterial(mat) ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const isPdfDoc = !isVideoOrMp4Doc && mat.type !== 'photo';
                  const fileFormatLabel =
                    mat.size && !/google drive/i.test(mat.size) ? mat.size : isPdfDoc ? 'PDF' : 'File';

                  return (
                    <div
                      key={mat.id}
                      onClick={() => handleOpenMaterial(mat)}
                      onMouseEnter={() => {
                        if (isPdfDoc) prefetchPdfStream(matRawUrl);
                        else if (isVideoOrMp4Doc && matRawUrl) prefetchDriveVideoResolve(matRawUrl);
                      }}
                      onTouchStart={() => {
                        if (isPdfDoc) prefetchPdfStream(matRawUrl);
                        else if (isVideoOrMp4Doc && matRawUrl) prefetchDriveVideoResolve(matRawUrl);
                      }}
                      className="group bg-white border border-slate-200 hover:border-[#00A884] rounded-xl px-3.5 py-3 cursor-pointer flex items-center gap-3 sm:gap-4 transition-colors"
                    >
                      {/* Clean Vector PDF / File Icon (No Custom Emojis) */}
                      <div
                        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex items-center justify-center shrink-0 ${
                          isPdfDoc
                            ? 'bg-red-50 border-red-200 text-red-600'
                            : 'bg-emerald-50 border-emerald-200 text-[#00A884]'
                        }`}
                      >
                        {isPdfDoc ? (
                          <FileText className="w-5 h-5" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </div>

                      {/* Exact File Title & Format */}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h4 className="text-sm font-semibold text-slate-900 group-hover:text-[#00A884] transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h4>
                        <p className="text-xs font-medium text-slate-500">
                          {fileFormatLabel}
                        </p>
                      </div>

                      {/* Clean File Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid inline-flex items-center justify-center h-9 px-3 sm:px-4 rounded-lg text-xs font-semibold text-white bg-[#00A884] hover:bg-[#009474] cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {isPdfDoc ? 'View PDF' : 'Open'}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="no-liquid inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 cursor-pointer transition-colors shrink-0"
                          title="Download"
                          aria-label={`Download ${mat.title}`}
                        >
                          <Download className="w-4 h-4" />
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-9 w-9 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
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
                  className="no-liquid inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 h-10 px-6 text-xs font-semibold text-slate-800 cursor-pointer transition-colors shadow-sm"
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
            targetSubjectTitle={activeCourseTrack ? `${subject.title} · ${activeCourseTrack.title}` : subject.title}
            targetCourseTrackId={selectedCourseTrackId}
            courseTrackOptions={courseTrackOptions}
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
            onClick={handleBackNavigation}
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
                setSelectedCourseTrackId(null);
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

          {activeCourseTrack && (
            <>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSudharshanUi ? 'text-zinc-600' : 'text-slate-400'
                }`}
              />
              <button
                type="button"
                onClick={() => setSelectedSubFolderId(null)}
                className={`nav-segment-btn font-semibold truncate shrink-0 cursor-pointer transition-colors ${
                  selectedSubFolderId
                    ? isSudharshanUi
                      ? 'text-zinc-300 hover:text-amber-300'
                      : 'text-[#5A6275] hover:text-[#1A73E8]'
                    : isSudharshanUi
                    ? 'text-amber-400 font-bold'
                    : 'text-[#1A73E8] font-bold'
                }`}
              >
                {activeCourseTrack.title}
              </button>
            </>
          )}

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
              {hasCourseTrackLevel && !selectedCourseTrackId ? 'Choose Course' : 'Browse Folders'}
            </span>
          )}
        </div>
      </div>

      <div>
        {hasCourseTrackLevel && !selectedCourseTrackId ? (
          <motion.div
            key={`track-grid-${safeSubjectId}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className={`w-4 h-4 ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h2
                  className={`text-sm sm:text-base font-bold tracking-tight ${
                    isSudharshanUi ? 'text-white' : 'text-[#14171F]'
                  }`}
                >
                  {subject.title} Courses
                </h2>
              </div>
              <span className={`text-xs ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
                {courseTrackOptions.length} Courses · Tap to open
              </span>
            </div>

            <div className="sapro-folder-grid">
              {courseTrackOptions.map((track, idx) => {
                const stats = getCourseTrackStats(track.id);
                const cappedIdx = Math.min(idx, 7);

                return (
                  <motion.div
                    key={track.id}
                    initial={{ opacity: 0, scale: isLowEndDevice ? 0.86 : 0.74, y: isLowEndDevice ? 14 : 26 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={
                      isLowEndDevice
                        ? { duration: 0.25, ease: FAST_EASE, delay: 0.03 + cappedIdx * 0.045 }
                        : { type: 'spring', stiffness: 430, damping: 17, mass: 0.7, delay: 0.04 + cappedIdx * 0.06 }
                    }
                    data-cursor-target="card"
                    onClick={() => handleSelectCourseTrack(track.id)}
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
                      <SubjectFolderFadedDp
                        subjectId={track.id}
                        title={track.title}
                        blurredImageUrl={subject.avatarUrl}
                        darkSurface={isSudharshanUi}
                        className="w-full h-full group-hover:scale-[1.03] transition-transform duration-100"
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
                        {track.title}
                      </h4>
                      <div
                        className={`flex items-center justify-between text-[11px] font-medium mt-1 ${
                          isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275] dark:text-[#9AA3B8]'
                        }`}
                      >
                        <span>
                          {stats.total > 0 ? `${stats.total} ${stats.total === 1 ? 'File' : 'Files'}` : 'Open Folder'}
                        </span>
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
        ) : !selectedSubFolderId ? (
          /* SUBFOLDER DIRECTORY — Simple Faded Blurred Image + File Format Emoji DPs */
          <motion.div
            key={`subfolder-grid-${safeSubjectId}-${selectedCourseTrackId || 'direct'}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className={`w-4 h-4 ${isSudharshanUi ? 'text-amber-400' : 'text-[#1A73E8]'}`} />
                <h2
                  className={`text-sm sm:text-base font-bold tracking-tight ${
                    isSudharshanUi ? 'text-white' : 'text-[#14171F]'
                  }`}
                >
                  {activeCourseTrack ? activeCourseTrack.title : subject.title} Folders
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
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: FAST_EASE }}
            className="sapro-crisp-blur-in space-y-5"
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
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 sm:gap-3">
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
                      subjectId={subject.id}
                      subjectTitle={subject.title}
                      batchId={activeBatchId}
                      batchTitle={activeBatchTitle}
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
                    initial={{ opacity: 0, y: 12, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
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

                  const rawChapter = (mat.chapter || '').trim();
                  const chapterLabel =
                    rawChapter &&
                    !['general', 'study notes', subject.title.trim().toLowerCase()].includes(
                      rawChapter.toLowerCase()
                    )
                      ? rawChapter
                      : '';
                  const rawDesc = (mat.description || '').trim();
                  const cleanDescription =
                    rawDesc &&
                    !/study resource\.$/i.test(rawDesc) &&
                    !/^topic:\s*general$/i.test(rawDesc) &&
                    rawDesc.toLowerCase() !== mat.title.trim().toLowerCase()
                      ? rawDesc
                      : '';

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
                      initial={{ opacity: 0, y: 12, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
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
                          <span>{subTag}</span>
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
                            ) : (
                              <Play className="w-5 h-5 fill-current ml-0.5" />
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
                            {chapterLabel && (
                              <p
                                className={`text-xs font-medium truncate ${
                                  isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'
                                }`}
                              >
                                {chapterLabel}
                              </p>
                            )}
                            {cleanDescription && (
                              <p
                                className={`text-xs line-clamp-2 ${
                                  isSudharshanUi ? 'text-zinc-500' : 'text-slate-400'
                                }`}
                              >
                                {cleanDescription}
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
          targetSubjectTitle={activeCourseTrack ? `${subject.title} · ${activeCourseTrack.title}` : subject.title}
          targetCourseTrackId={selectedCourseTrackId}
          courseTrackOptions={courseTrackOptions}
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

function CARD_SPRING_DELAY(idx: number) {
  return {
    type: 'spring' as const,
    stiffness: 420,
    damping: 26,
    mass: 0.72,
    delay: Math.min(idx, 6) * 0.03
  };
}
