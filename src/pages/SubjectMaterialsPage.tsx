import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import { FolderIcon } from '../components/FolderIcon';
import { CustomGoogleEmoji } from '../components/CustomGoogleEmoji';
import { LectureThumbnail } from '../components/LectureThumbnail';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { isDirectVideoFileUrl } from '../utils/driveUtils';
import {
  prefetchPdfStream,
  triggerDirectMaterialDownload
} from '../utils/directDownloadService';
import { prefetchDriveVideoResolve } from '../services/googleWorkspaceService';
import { schedulePredictiveVideoPreload } from '../services/predictiveVideoPreloader';
import {
  ArrowLeft,
  ArrowRight,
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
import {
  ExclusiveSecretCodeModal,
  EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED,
  isExclusiveContentUnlocked
} from '../components/ExclusiveSecretCodeModal';
import { ExclusiveMaintenanceModal } from '../components/ExclusiveMaintenanceModal';
import { isDeviceVerified } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { EXCLUSIVE_VAULT_DPS, MPS_GLASS_SOURCES } from '../assets/mpsGlassAssets';
import { useMotionBlur } from '../context/MotionBlurContext';

const SUBFOLDER_DEFAULT_DPS: Record<string, string> = {
  lecture: '/lecture-dp.jpg',
  corn: EXCLUSIVE_VAULT_DPS.corn,
  leaks: EXCLUSIVE_VAULT_DPS.leaks,
  photos: '/liquid-glass-photos-dp.jpg',
  test: '/test-dp.jpg',
  module: '/module-dp.jpg',
  notes: '/notes-dp.jpg',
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

const FLUID_SPRING = { type: 'spring' as const, stiffness: 620, damping: 36, mass: 0.52 };

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  onBack
}) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    materialsBySubject,
    selectedSubjectId,
    selectedSubFolderId,
    setSelectedSubFolderId,
    setActivePreviewMaterial,
    deleteStudyMaterial,
    isAdmin,
    soundEnabled,
    hapticsEnabled,
    showToast,
    openFolderWithLoading,
    isCatalogSyncing,
    uiMode
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const isOldUi = uiMode === 'old';

  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [isDeviceKeyModalOpen, setIsDeviceKeyModalOpen] = useState<boolean>(false);
  const [pendingMaterial, setPendingMaterial] = useState<StudyMaterial | null>(null);
  const [exclusiveCategory, setExclusiveCategory] = useState<'corn' | 'leaks' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [isExclusiveLocked, setIsExclusiveLocked] = useState<boolean>(() => {
    if (isAdmin) return false;
    return selectedSubjectId?.startsWith('exclusive_') ? !isExclusiveContentUnlocked() : false;
  });

  useEffect(() => {
    if (isAdmin) {
      setIsExclusiveLocked(false);
    } else if (selectedSubjectId?.startsWith('exclusive_')) {
      setIsExclusiveLocked(!isExclusiveContentUnlocked());
    }
    setVisibleCount(24);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [selectedSubFolderId, selectedSubjectId, isAdmin]);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedChapter, localSearch, exclusiveCategory]);

  const normalizeSubjectId = (rawId: string | undefined | null): string => {
    const clean = (rawId || '').trim().toLowerCase().replace(/^aarambh[_-]/, '');
    if (clean === 'maths' || clean === 'mathematics') return 'math';
    if (clean === 'social' || clean === 'social_science' || clean === 'social_studies') return 'sst';
    if (clean === 'mps') return 'mps_works';
    return clean;
  };

  const subject = useMemo(() => {
    const targetNorm = normalizeSubjectId(selectedSubjectId);
    return (
      subjects.find((s) => s.id === selectedSubjectId) ||
      subjects.find((s) => normalizeSubjectId(s.id) === targetNorm) ||
      subjects[0]
    );
  }, [subjects, selectedSubjectId]);

  const safeSubjectId = subject?.id || '';
  const isExclusiveSubject = safeSubjectId.startsWith('exclusive_');
  const isMpsSubject = safeSubjectId === 'mps_works' || safeSubjectId === 'mps';

  const currentSubFolders = useMemo(() => {
    return subFolders.filter((sf) => {
      if (!subject) return true;
      const sid = safeSubjectId.toLowerCase();
      if (isExclusiveSubject) {
        return sf.id === 'lecture' || sf.id === 'photos';
      }
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      if (['english', 'hindi', 'sst', 'social'].includes(sid) && ['acp', 'module'].includes(sf.id)) return false;
      return subject.allowedSubFolders ? subject.allowedSubFolders.includes(sf.id) : true;
    });
  }, [subFolders, subject, safeSubjectId, isExclusiveSubject]);

  const subjectMaterials = useMemo(() => {
    const targetNorm = normalizeSubjectId(safeSubjectId);
    const indexed = materialsBySubject[targetNorm];
    if (indexed) return indexed;
    return studyMaterials.filter((m) => normalizeSubjectId(m.subjectId) === targetNorm);
  }, [materialsBySubject, studyMaterials, safeSubjectId]);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    subjectMaterials.forEach((m) => {
      if (m.chapter && m.chapter.trim()) set.add(m.chapter.trim());
    });
    return Array.from(set);
  }, [subjectMaterials]);

  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    return subjectMaterials
      .filter((m) => {
        if (isExclusiveSubject && exclusiveCategory) {
          const itemCat = m.categoryFolderId || (m.subFolderId === 'leaks' ? 'leaks' : 'corn');
          if (itemCat !== exclusiveCategory) return false;
        }

        const sub = (m.subFolderId || 'notes').trim().toLowerCase();
        const isItemPhoto = sub === 'photos' || m.type === 'photo';

        const matchesSub =
          selectedSubFolderId === 'acp'
            ? !isItemPhoto && (sub === 'acp' || /\bacp\b/i.test(m.title))
            : selectedSubFolderId === 'module'
            ? !isItemPhoto && (sub === 'module' || /\bmodule\b/i.test(m.title))
            : selectedSubFolderId === 'dpp'
            ? !isItemPhoto && (sub === 'dpp' || /\bdpp\b/i.test(m.title))
            : selectedSubFolderId === 'test'
            ? !isItemPhoto && (sub === 'test' || /\b(mock test|unit test|test paper|test)\b/i.test(m.title))
            : selectedSubFolderId === 'lecture'
            ? !isItemPhoto && (sub === 'lecture' || sub === 'corn' || sub === 'leaks' || normalizeSubjectId(m.subjectId) === 'marathon')
            : selectedSubFolderId === 'photos'
            ? isItemPhoto
            : !isItemPhoto && sub === selectedSubFolderId;

        if (!matchesSub) return false;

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
  }, [subjectMaterials, selectedSubFolderId, selectedChapter, localSearch, isExclusiveSubject, exclusiveCategory]);

  const visibleMaterials = useMemo(() => {
    return activeMaterials.slice(0, visibleCount);
  }, [activeMaterials, visibleCount]);

  // Course-progress predictive pre-loading: pre-buffers the next 30 seconds of the highest-probability videos
  // (e.g. resuming an in-progress lecture at its saved timestamp, or next unwatched lecture in sequence)
  useEffect(() => {
    if (isExclusiveLocked || studyMaterials.length === 0) return;
    const isLectureView =
      !selectedSubFolderId ||
      selectedSubFolderId === 'lecture' ||
      (isExclusiveSubject && (selectedSubFolderId === 'lecture' || Boolean(exclusiveCategory)));
    if (!isLectureView) return;

    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          selectedSubjectId: safeSubjectId || selectedSubjectId,
          selectedSubFolderId: selectedSubFolderId || 'lecture',
          selectedChapter,
          maxCandidates: 2
        },
        120
      );
    }, 240);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    selectedSubFolderId,
    selectedSubjectId,
    safeSubjectId,
    selectedChapter,
    isExclusiveSubject,
    exclusiveCategory,
    isExclusiveLocked,
    studyMaterials
  ]);

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === selectedSubFolderId) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const isExclusiveMaterial = (mat: StudyMaterial) =>
    isExclusiveSubject || (mat.subjectId || '').startsWith('exclusive_');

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
    return /(youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(rawUrl);
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    const normalizedMat = prepareMaterialForPreview(mat);
    const openUrl = (normalizedMat.driveUrl || normalizedMat.pdfUrl || '').trim();
    const openSub = (normalizedMat.subFolderId || '').trim().toLowerCase();
    if (
      openUrl &&
      !isYouTubeMaterial(normalizedMat) &&
      (normalizedMat.type === 'video' || openSub === 'lecture' || openSub === 'corn' || openSub === 'leaks')
    ) {
      prefetchDriveVideoResolve(openUrl);
    }
    if (
      !isAdmin &&
      !isOldUi &&
      !isExclusiveMaterial(normalizedMat) &&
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
    if (
      !isAdmin &&
      !isOldUi &&
      !isExclusiveMaterial(mat) &&
      !isYouTubeMaterial(mat) &&
      !isDeviceVerified()
    ) {
      setPendingMaterial(prepareMaterialForPreview(mat));
      setIsDeviceKeyModalOpen(true);
      return;
    }

    showToast(`Downloading "${mat.title}" directly...`, 'info');
    if (!isOldUi) {
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }

    void triggerDirectMaterialDownload(mat).then((result) => {
      if (!result.ok) {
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

  if (isExclusiveSubject && EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED) {
    return (
      <ExclusiveMaintenanceModal
        isOpen={true}
        onClose={onBack}
      />
    );
  }

  if (isExclusiveSubject && isExclusiveLocked) {
    return (
      <ExclusiveSecretCodeModal
        isOpen={true}
        onClose={onBack}
        onSuccess={() => setIsExclusiveLocked(false)}
      />
    );
  }

  if (!subject) {
    return null;
  }

  if (isOldUi) {
    return (
      <div
        key={selectedSubjectId}
        className="space-y-5 pb-24 md:pb-12 max-w-7xl mx-auto select-none font-sans text-slate-100"
      >
        {/* Clean Opaque Path & Actions Bar */}
        <div className="rounded-xl bg-[#070B12] border border-blue-900/60 px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                if (selectedSubFolderId) {
                  setSelectedSubFolderId(null);
                  return;
                }
                if (isExclusiveSubject && exclusiveCategory) {
                  setExclusiveCategory(null);
                  return;
                }
                onBack();
              }}
              className="no-liquid inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-semibold text-white shrink-0 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            <span className="h-4 w-px bg-blue-900/70 shrink-0" />

            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <button
                type="button"
                onClick={onBack}
                className="no-liquid text-slate-400 hover:text-white font-medium cursor-pointer shrink-0"
              >
                Home
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setSelectedSubFolderId(null);
                  if (isExclusiveSubject) setExclusiveCategory(null);
                }}
                className={`no-liquid truncate cursor-pointer ${
                  selectedSubFolderId || exclusiveCategory
                    ? 'text-slate-400 hover:text-white font-medium'
                    : 'text-white font-bold'
                }`}
              >
                {subject.title}
              </button>
              {isExclusiveSubject && exclusiveCategory && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setSelectedSubFolderId(null)}
                    className={`no-liquid truncate cursor-pointer ${
                      selectedSubFolderId ? 'text-slate-400 hover:text-white font-medium' : 'text-white font-bold'
                    }`}
                  >
                    {exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'}
                  </button>
                </>
              )}
              {selectedSubFolderId && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="font-bold text-emerald-400 truncate">
                    {selectedSubFolderId === 'lecture' && isExclusiveSubject
                      ? 'Videos'
                      : selectedSubFolderId === 'photos'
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
                className="no-liquid inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Add Material</span>
              </button>
            )}
            {selectedSubFolderId ? (
              <button
                type="button"
                onClick={() => setSelectedSubFolderId(null)}
                className="no-liquid rounded-lg bg-[#0D1523] border border-blue-900/60 hover:border-blue-500/70 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer transition-colors"
              >
                All Folders
              </button>
            ) : isExclusiveSubject && exclusiveCategory ? (
              <button
                type="button"
                onClick={() => setExclusiveCategory(null)}
                className="no-liquid rounded-lg bg-[#0D1523] border border-blue-900/60 hover:border-blue-500/70 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer transition-colors"
              >
                All Categories
              </button>
            ) : (
              <span className="text-[11px] font-medium text-emerald-400">
                Free Access
              </span>
            )}
          </div>
        </div>

        {/* Exclusive Category Selection in Old UI — Same Present DPs */}
        {isExclusiveSubject && !exclusiveCategory ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm sm:text-base font-bold text-white">
                  Exclusive Vault Folders
                </h2>
              </div>
              <span className="text-xs text-slate-400">Tap a folder to explore</span>
            </div>

            <div className="grid grid-cols-2 max-w-lg mx-auto sm:max-w-xl gap-4">
              <div
                onClick={() => {
                  playSound('pop', soundEnabled);
                  setExclusiveCategory('corn');
                }}
                className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-blue-500/80 p-3.5 flex flex-col items-center text-center cursor-pointer transition-colors"
              >
                <div className="aspect-[16/11] w-full rounded-xl overflow-hidden bg-black border border-blue-950/80 mb-2.5">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.corn}
                    alt="Porn"
                    priority="high"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
                <span className="text-sm sm:text-base font-bold text-white group-hover:text-blue-400 transition-colors">
                  Porn
                </span>
                <span className="text-xs text-slate-400 mt-0.5">Videos &amp; Photos</span>
              </div>

              <div
                onClick={() => {
                  playSound('pop', soundEnabled);
                  setExclusiveCategory('leaks');
                }}
                className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/80 p-3.5 flex flex-col items-center text-center cursor-pointer transition-colors"
              >
                <div className="aspect-[16/11] w-full rounded-xl overflow-hidden bg-black border border-blue-950/80 mb-2.5">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.leaks}
                    alt="Leaks"
                    priority="high"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
                <span className="text-sm sm:text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                  Leaks
                </span>
                <span className="text-xs text-slate-400 mt-0.5">Videos &amp; Photos</span>
              </div>
            </div>
          </div>
        ) : !selectedSubFolderId ? (
          /* Subfolder Directory — Exact Same Present DPs */
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  {isExclusiveSubject && exclusiveCategory
                    ? `${exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'} Folders`
                    : 'Select Folder'}
                </h2>
              </div>
              <span className="text-xs text-slate-400">
                {currentSubFolders.length} Folders
              </span>
            </div>

            <div
              className={`grid ${
                isExclusiveSubject
                  ? 'grid-cols-2 max-w-lg mx-auto sm:max-w-xl'
                  : isMpsSubject
                  ? 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-4'
                  : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
              } gap-3.5 sm:gap-4`}
            >
              {currentSubFolders.map((sf) => {
                const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title;
                const customMpsGlassDp = isMpsSubject ? MPS_GLASS_DPS[sf.id] : undefined;
                const standardDpImage = isMpsSubject
                  ? customMpsGlassDp
                  : isExclusiveSubject && sf.id === 'lecture'
                  ? '/liquid-glass-videos-dp.jpg'
                  : sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id];

                return (
                  <div
                    key={sf.id}
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/75 p-3 flex flex-col justify-between cursor-pointer transition-colors"
                  >
                    <div className="aspect-[16/11] w-full rounded-xl overflow-hidden bg-black border border-blue-950/80 flex items-center justify-center">
                      {standardDpImage ? (
                        <ProgressiveFolderImage
                          src={standardDpImage}
                          alt={displayTitle}
                          priority="high"
                          className="w-full h-full object-cover object-center"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#0B121D]">
                          <FolderIcon
                            type="subfolder"
                            id={sf.id}
                            title={displayTitle}
                            symbol={sf.symbol}
                            size="md"
                            noGlow
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 w-full pt-3 pb-0.5">
                      <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-emerald-400 transition-colors truncate tracking-tight">
                        {displayTitle}
                      </h4>
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 mt-1">
                        <span>Open Folder</span>
                        <ArrowRight className="w-3.5 h-3.5 text-blue-400 group-hover:text-emerald-400 transition-colors" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Materials List inside Selected Subfolder — Same Present DPs, Classy Dark Cards */
          <div className="space-y-5">
            {!isExclusiveSubject && (
              <div className="space-y-3">
                {/* Subfolder Quick Switcher */}
                <div className="flex flex-wrap gap-2">
                  {currentSubFolders.map((sf) => {
                    const isActive = sf.id === selectedSubFolderId;
                    return (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => handleSelectSubFolder(sf.id)}
                        className={`no-liquid px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'bg-[#080D15] border-blue-900/60 text-slate-300 hover:border-emerald-500/60 hover:text-white'
                        }`}
                      >
                        {sf.title}
                      </button>
                    );
                  })}
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400" />
                  <input
                    type="text"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder={`Search ${selectedSubFolderId} files...`}
                    className="w-full rounded-xl bg-[#080D15] border border-blue-900/60 pl-10 pr-4 py-2.5 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                {/* Chapter Filter Tabs */}
                {chapters.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedChapter('all')}
                      className={`no-liquid px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        selectedChapter === 'all'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-[#080D15] border-blue-900/60 text-slate-300 hover:border-blue-500/70 hover:text-white'
                      }`}
                    >
                      All Chapters
                    </button>
                    {chapters.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setSelectedChapter(ch)}
                        className={`no-liquid px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          selectedChapter === ch
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : 'bg-[#080D15] border-blue-900/60 text-slate-300 hover:border-blue-500/70 hover:text-white'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeMaterials.length === 0 ? (
              <div className="rounded-2xl bg-[#080D15] border border-blue-900/60 p-10 text-center space-y-2">
                <Layers className="w-8 h-8 mx-auto text-blue-400/70" />
                <h3 className="text-sm font-bold text-white">
                  {isLectureFolder ? (isExclusiveSubject ? 'No Videos Found' : 'No Lectures Found') : 'No Files Found'}
                </h3>
                <p className="text-xs text-slate-400">
                  {localSearch ? 'No items matched your search query.' : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      prefetchDriveVideoResolve(lectureRawUrl);
                    }
                  };
                  return (
                  <div
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat)}
                    onMouseEnter={warmLecture}
                    onFocus={warmLecture}
                    onTouchStart={warmLecture}
                    className="group flex flex-col rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-blue-500/80 overflow-hidden cursor-pointer transition-colors"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black flex items-center justify-center">
                      <LectureThumbnail
                        url={mat.driveUrl || mat.pdfUrl}
                        thumbnailUrl={mat.thumbnailUrl}
                        title={mat.title}
                        chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                        isExclusive={isExclusiveSubject || (mat.subjectId || '').startsWith('exclusive_')}
                        priority={idx < 4}
                      />
                      <div className="absolute bottom-2 right-2 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-bold bg-black/80 border border-blue-900/60 text-emerald-300 px-2 py-0.5 rounded-md">
                        <Play className="w-2.5 h-2.5 text-emerald-400 fill-emerald-400" />
                        <span>{mat.size && !/google drive/i.test(mat.size) ? mat.size : 'HD Video'}</span>
                      </div>
                    </div>

                    <div className="p-3.5 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 truncate">
                          {subject.title} · {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : 'Full Lecture'}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-blue-950/80 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white py-2 px-3 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{isExclusiveSubject ? 'Play Video' : 'Play Lecture'}</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-[#0C1422] border-blue-900/70 text-slate-300 hover:border-blue-500'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {visibleMaterials.map((mat, idx) => (
                  <div
                    key={mat.id}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group flex flex-col rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/80 overflow-hidden cursor-pointer transition-colors"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-black">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3.5 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-bold text-white line-clamp-2">{mat.title}</h3>
                        <p className="text-xs text-slate-400 mt-1 truncate">
                          {subject.title} · {mat.chapter || 'HD Study Diagram'}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-blue-950/80 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white py-2 px-3 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View Photo</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-[#0C1422] border-blue-900/70 text-slate-300 hover:border-blue-500'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* PDF Documents / Notes / DPP / Q&A / Sample Papers — Same PDF Emoji DP */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleMaterials.map((mat) => {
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
                    mat.chapter && mat.chapter.trim().toLowerCase() !== 'general'
                      ? mat.chapter
                      : subject.title;

                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const showPdfEmojiDp = !isVideoOrMp4Doc && mat.type !== 'photo';

                  return (
                    <div
                      key={mat.id}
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
                        if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      className="group flex flex-col justify-between rounded-2xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/75 p-4 cursor-pointer transition-colors"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-blue-400">
                          <span>{subTag} · {subject.title}</span>
                          <span className="font-mono text-emerald-400">
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl overflow-hidden bg-[#0D1625] border border-blue-800/60">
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
                              <Play className="w-5 h-5 text-blue-400" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="text-sm font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            <p className="text-xs text-slate-400 truncate">
                              Chapter: {chapterLabel}
                            </p>
                            {mat.description && (
                              <p className="text-xs text-slate-400 line-clamp-2">
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-blue-950/80 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="no-liquid flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 py-2 px-3.5 rounded-lg cursor-pointer transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open Note</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="no-liquid inline-flex items-center justify-center gap-1.5 text-xs font-semibold py-2 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/45 text-emerald-300 hover:text-white cursor-pointer transition-colors"
                          title="Direct Download"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>Save</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-8 w-8 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-[#0C1422] border-blue-900/70 text-slate-300 hover:border-blue-500'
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
                  className="no-liquid rounded-xl bg-[#080D15] border border-blue-900/60 hover:border-emerald-500/70 text-slate-200 hover:text-emerald-400 px-5 py-2.5 text-xs font-semibold cursor-pointer transition-colors"
                >
                  Show More ({activeMaterials.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </div>
        )}

        {isAdmin && (
          <ExclusiveVideoUploadModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            targetSubjectId={safeSubjectId}
            targetSubjectTitle={subject.title}
            currentSubFolderId={selectedSubFolderId || 'lecture'}
            categoryFolderId={exclusiveCategory}
            availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
          />
        )}
      </div>
    );
  }

  return (
    <div key={selectedSubjectId} className="space-y-5 pb-24 md:pb-12 max-w-7xl mx-auto select-none px-1 sm:px-0 relative">

      {/* Unified Varom UI Curved-Edge Liquid Acrylic Navigation Bar */}
      <div className="rounded-[24px] liquid-acrylic-bar px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 overflow-x-auto min-w-0 pr-2 scrollbar-none">
          <button
            onClick={() => {
              playSound('click', soundEnabled);
              triggerHaptic('light', hapticsEnabled);
              if (selectedSubFolderId) {
                setSelectedSubFolderId(null);
                return;
              }
              if (isExclusiveSubject && exclusiveCategory) {
                setExclusiveCategory(null);
                return;
              }
              onBack();
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer border ${
              isExclusiveSubject
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300'
                : 'bg-sky-500/15 border-sky-500/35 text-sky-800 dark:text-sky-200'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <span className="h-4 w-px bg-black/10 dark:bg-white/15 shrink-0" />

          <div className="flex items-center gap-2 shrink-0">
            {(subject.id === 'mps_works' || subject.avatarUrl) && (
              <div className="w-6 h-6 rounded-xl overflow-hidden border border-black/10 dark:border-white/15 shrink-0">
                <ProgressiveFolderImage
                  src={subject.avatarUrl && !subject.avatarUrl.endsWith('.mp4') ? subject.avatarUrl : '/mps-poster.jpg'}
                  alt={subject.title}
                  priority="high"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <button
              onClick={() => {
                setSelectedSubFolderId(null);
                if (isExclusiveSubject) setExclusiveCategory(null);
              }}
              className="nav-segment-btn text-[#14171F] dark:text-[#F2F4F8] font-bold truncate shrink-0 cursor-pointer hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              {subject.title}
            </button>
          </div>

          {isExclusiveSubject && exclusiveCategory && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#5A6275]/60 dark:text-[#9AA3B8]/60 shrink-0" />
              <button
                onClick={() => setSelectedSubFolderId(null)}
                className="nav-segment-btn text-rose-600 dark:text-rose-400 font-semibold shrink-0 cursor-pointer"
              >
                {exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'}
              </button>
            </>
          )}

          {selectedSubFolderId && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#5A6275]/60 dark:text-[#9AA3B8]/60 shrink-0" />
              <span className="text-sky-600 dark:text-sky-400 font-semibold shrink-0">
                {selectedSubFolderId === 'lecture' && isExclusiveSubject
                  ? 'Videos'
                  : selectedSubFolderId === 'photos'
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
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer shadow-sm transition ${
                isExclusiveSubject
                  ? 'bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500'
                  : 'bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Add Material</span>
            </button>
          )}

          {selectedSubFolderId ? (
            <button
              onClick={() => setSelectedSubFolderId(null)}
              className="rounded-full bg-white/85 dark:bg-slate-800/85 border border-slate-300/80 dark:border-white/15 px-3.5 py-1.5 text-xs font-bold text-[#0F172A] dark:text-[#F2F4F8] cursor-pointer shadow-sm"
            >
              All Folders
            </button>
          ) : isExclusiveSubject && exclusiveCategory ? (
            <button
              onClick={() => setExclusiveCategory(null)}
              className="rounded-full bg-white/85 dark:bg-slate-800/85 border border-slate-300/80 dark:border-white/15 px-3.5 py-1.5 text-xs font-bold text-[#0F172A] dark:text-[#F2F4F8] cursor-pointer shadow-sm"
            >
              All Categories
            </button>
          ) : (
            <span className="text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8]">
              Browse Folders
            </span>
          )}
        </div>
      </div>

      <div>
        {isExclusiveSubject && !exclusiveCategory ? (
          <motion.div
            key="exclusive-categories-grid"
            initial={isOldUi ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={isOldUi ? { opacity: 1 } : { opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-rose-500" />
                <h2 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  Exclusive Vault Folders
                </h2>
              </div>
              <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                Tap a folder to explore
              </span>
            </div>

            <div className="grid grid-cols-2 max-w-lg mx-auto sm:max-w-xl gap-4">
              <motion.div
                data-cursor-target="card"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setExclusiveCategory('corn');
                }}
                className="group coloros-folder-card liquid-acrylic-card rounded-[24px] p-4 flex flex-col items-center text-center cursor-pointer overflow-visible"
              >
                <div className="relative z-10 aspect-[16/11] w-full rounded-[16px] overflow-hidden bg-slate-900 border border-white/10 mb-2">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.corn}
                    alt="Porn"
                    priority="high"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <span className="relative z-10 text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] mt-1">
                  Porn
                </span>
                <span className="relative z-10 text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                  Videos &amp; Photos
                </span>
              </motion.div>

              <motion.div
                data-cursor-target="card"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setExclusiveCategory('leaks');
                }}
                className="group coloros-folder-card liquid-acrylic-card rounded-[24px] p-4 flex flex-col items-center text-center cursor-pointer overflow-visible"
              >
                <div className="relative aspect-[16/11] w-full rounded-[16px] overflow-hidden bg-slate-900 border border-white/10 mb-2">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.leaks}
                    alt="Leaks"
                    priority="high"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <span className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] mt-1">
                  Leaks
                </span>
                <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                  Videos &amp; Photos
                </span>
              </motion.div>
            </div>
          </motion.div>
        ) : !selectedSubFolderId ? (
          /* SUBFOLDER DIRECTORY */
          <motion.div
            key={`subfolder-grid-${exclusiveCategory || 'main'}`}
            initial={isOldUi ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={isOldUi ? { opacity: 1 } : { opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="space-y-4"
          >
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8] tracking-tight">
                  {isExclusiveSubject && exclusiveCategory
                    ? `${exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'} Folders`
                    : 'Select Folder'}
                </h2>
              </div>
              <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                Tap a folder to open files
              </span>
            </div>

            <div className={`grid ${isExclusiveSubject ? 'grid-cols-2 max-w-lg mx-auto sm:max-w-xl' : isMpsSubject ? 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'} gap-3.5 sm:gap-4`}>
              {currentSubFolders.map((sf, index) => {
                const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title;

                // STRICT RULE: Authentic /lecture-dp.jpg for Aarambh Batch; MPS glass DPs for MPS Works; liquid-glass-videos-dp for Exclusive Resources
                const customMpsGlassDp = isMpsSubject ? MPS_GLASS_DPS[sf.id] : undefined;
                const standardDpImage = isMpsSubject
                  ? customMpsGlassDp
                  : isExclusiveSubject && sf.id === 'lecture'
                  ? '/liquid-glass-videos-dp.jpg'
                  : (sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id]);

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, y: isLowEndDevice ? 2 : 8, scale: isLowEndDevice ? 1 : 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={isLowEndDevice ? { duration: 0.14 } : { ...FLUID_SPRING, delay: Math.min(index * 0.012, 0.06) }}
                    data-cursor-target="card"
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group coloros-folder-card liquid-acrylic-card relative flex flex-col justify-between p-3 sm:p-3.5 rounded-[24px] cursor-pointer overflow-visible"
                  >
                    <div className="relative z-10 aspect-[16/11] w-full rounded-[16px] overflow-hidden bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
                      {standardDpImage ? (
                        <ProgressiveFolderImage
                          src={standardDpImage}
                          alt={displayTitle}
                          priority="high"
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-900">
                          <FolderIcon
                            type="subfolder"
                            id={sf.id}
                            title={displayTitle}
                            symbol={sf.symbol}
                            size="md"
                            noGlow={isMpsSubject}
                          />
                        </div>
                      )}
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-3 pb-0.5">
                      <h4 className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate tracking-tight">
                        {displayTitle}
                      </h4>
                      <div className="flex items-center justify-between text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                        <span>Open Folder</span>
                        <ArrowRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 group-hover:translate-x-0.5 transition-transform" />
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
            key={selectedSubFolderId}
            initial={isOldUi ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={isOldUi ? { opacity: 1 } : { opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="space-y-5"
          >
            {/* Elastic Liquid Droplet Subfolder Quick Switcher & Chapter Filters (Hidden in Exclusive Content for a clean, simple environment) */}
            {!isExclusiveSubject && (
              <>
                <ElasticScrollRow className="pb-1">
                  <div className="inline-flex items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar">
                    {currentSubFolders.map((sf) => {
                      const isActive = sf.id === selectedSubFolderId;
                      return (
                        <button
                          key={sf.id}
                          onClick={() => handleSelectSubFolder(sf.id)}
                          className={`nav-segment-btn relative z-10 px-4 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            isActive
                              ? 'text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-semibold'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="subfolder-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                              className="absolute inset-0 rounded-full -z-10 bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_6px_16px_rgba(14,165,233,0.3)]"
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
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8]" />
                      <input
                        type="text"
                        value={localSearch}
                        onChange={(e) => setLocalSearch(e.target.value)}
                        placeholder={`Search ${selectedSubFolderId} materials...`}
                        className="w-full rounded-full liquid-acrylic-input pl-11 pr-9 py-2.5 text-sm font-medium text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-sky-500/35 transition"
                      />
                      {localSearch && (
                        <button
                          onClick={() => setLocalSearch('')}
                          className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5A6275] hover:text-[#14171F] dark:text-[#9AA3B8] dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {chapters.length > 0 && (
                    <ElasticScrollRow className="py-0.5">
                      <div className="inline-flex items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar">
                        <button
                          onClick={() => setSelectedChapter('all')}
                          className={`nav-segment-btn relative z-10 px-3.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedChapter === 'all'
                              ? 'text-white font-bold'
                              : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-semibold'
                          }`}
                        >
                          {selectedChapter === 'all' && (
                            <motion.span
                              layoutId="chapter-droplet-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                              className="absolute inset-0 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 -z-10"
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
                                  ? 'text-white font-bold'
                                  : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-semibold'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="chapter-droplet-pill"
                                  transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                                  className="absolute inset-0 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 -z-10"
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
            )}

            {/* Materials Grid */}
            {isCatalogSyncing && activeMaterials.length === 0 ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-[26px] liquid-acrylic-card overflow-hidden p-4 space-y-3 animate-pulse"
                  >
                    <div className="aspect-video w-full rounded-[18px] bg-slate-800/60" />
                    <div className="h-4 w-3/4 rounded-full bg-slate-700/50" />
                    <div className="h-3 w-1/2 rounded-full bg-slate-700/40" />
                    <div className="h-8 w-full rounded-full bg-slate-700/35 mt-2" />
                  </div>
                ))}
              </div>
            ) : activeMaterials.length === 0 ? (
              <div className="rounded-[28px] liquid-acrylic-card p-12 text-center space-y-2.5">
                <Layers className="w-9 h-9 mx-auto text-[#5A6275] dark:text-[#9AA3B8]" />
                <h3 className="text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  {isLectureFolder ? (isExclusiveSubject ? 'No Videos Found' : 'No Lectures Found') : 'No Files Found'}
                </h3>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                  {localSearch
                    ? 'No items matched your search query.'
                    : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      prefetchDriveVideoResolve(lectureRawUrl);
                    }
                  };
                  return (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: isLowEndDevice ? 2 : 16, scale: isLowEndDevice ? 1 : 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={isLowEndDevice ? { duration: 0.12 } : { ...CARD_SPRING_DELAY(idx) }}
                    data-cursor-target="card"
                    onClick={() => handleOpenMaterial(mat)}
                    onMouseEnter={warmLecture}
                    onFocus={warmLecture}
                    onTouchStart={warmLecture}
                    className="group relative flex flex-col rounded-[26px] overflow-visible cursor-pointer coloros-folder-card coloros17-note-card liquid-acrylic-card"
                  >
                    <div className="relative z-10 aspect-video w-full rounded-t-[25px] overflow-hidden bg-slate-900 flex items-center justify-center">
                      <LectureThumbnail
                        url={mat.driveUrl || mat.pdfUrl}
                        thumbnailUrl={mat.thumbnailUrl}
                        title={mat.title}
                        chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                        isExclusive={isExclusiveSubject || (mat.subjectId || '').startsWith('exclusive_')}
                        priority={idx < 4}
                      />

                      <div className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1 text-[10px] font-mono font-extrabold bg-black/75 text-white px-2.5 py-0.5 rounded-full">
                        <Play className="w-3 h-3 text-sky-400 fill-sky-400" />
                        <span>{mat.size && !/google drive/i.test(mat.size) ? mat.size : 'HD VIDEO'}</span>
                      </div>
                    </div>

                    <div className="relative z-10 p-4 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm sm:text-[15px] font-extrabold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h3>
                        <p className="text-xs font-bold text-[#5A6275] dark:text-[#9AA3B8] mt-1.5 truncate">
                          {subject.title} · {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : 'Full Lecture'}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-full text-white py-2.5 px-4 text-xs font-extrabold cursor-pointer ${
                            isOldUi
                              ? 'bg-sky-600 hover:bg-sky-500'
                              : 'liquid-btn coloros17-liquid-cta bg-gradient-to-r from-sky-500 to-cyan-500'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{isExclusiveSubject ? 'Play Video' : 'Play Lecture'}</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: 16, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ ...CARD_SPRING_DELAY(idx) }}
                    data-cursor-target="card"
                    onClick={() => handleOpenMaterial(mat)}
                    className="group relative flex flex-col rounded-[26px] overflow-visible cursor-pointer coloros-folder-card coloros17-note-card liquid-acrylic-card"
                  >
                    <div className="relative z-10 aspect-[4/3] w-full rounded-t-[25px] overflow-hidden bg-slate-900">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="relative z-10 p-4 flex flex-col justify-between flex-1 space-y-3">
                      <div>
                        <h3 className="text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8] line-clamp-2">
                          {mat.title}
                        </h3>
                        <p className="text-xs font-bold text-[#5A6275] dark:text-[#9AA3B8] mt-1 truncate">
                          {subject.title} · {mat.chapter || 'HD Study Diagram'}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-full text-white py-2.5 px-4 text-xs font-extrabold cursor-pointer ${
                            isOldUi
                              ? 'bg-rose-600 hover:bg-rose-500'
                              : 'liquid-btn coloros17-liquid-cta bg-gradient-to-r from-rose-500 to-pink-500'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>View Photo</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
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
              /* PDF / Notes / Q&A / Sample Papers / DPP Cards — Detailed & Bold in Varom UI, Simple in Old UI */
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
                    mat.chapter && mat.chapter.trim().toLowerCase() !== 'general'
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
                      initial={{ opacity: 0, y: isLowEndDevice ? 2 : 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={isLowEndDevice ? { duration: 0.08 } : { ...CARD_SPRING_DELAY(idx) }}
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
                        if (isVideoOrMp4Doc && matRawUrl) {
                          prefetchDriveVideoResolve(matRawUrl);
                        }
                      }}
                      className="group relative flex flex-col justify-between rounded-[26px] p-5 cursor-pointer overflow-visible coloros-folder-card coloros17-note-card liquid-acrylic-card"
                    >
                      <div className="relative z-10 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold text-sky-600 dark:text-sky-400">
                          <span>{subTag} · {subject.title}</span>
                          <span className="font-mono text-[#5A6275] dark:text-[#9AA3B8]">
                            {mat.size && !/google drive/i.test(mat.size) ? mat.size : 'PDF'}
                          </span>
                        </div>

                        <div className="flex items-start gap-3.5">
                          <div
                            data-cursor-target="tile"
                            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] overflow-hidden transition-transform duration-300 group-hover:scale-105 ${
                              showPdfEmojiDp
                                ? 'liquid-pdf-dp-tile'
                                : 'liquid-acrylic-tile text-sky-600 dark:text-sky-400'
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
                            <h4 className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2 leading-snug">
                              {mat.title}
                            </h4>
                            <p className="text-xs font-bold text-[#5A6275] dark:text-[#9AA3B8] truncate">
                              Chapter: {chapterLabel}
                            </p>
                            {mat.description && (
                              <p className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8] line-clamp-2">
                                {mat.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="relative z-10 mt-4 pt-3.5 border-t border-black/[0.07] dark:border-white/[0.1] flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`open-doc flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-white py-2.5 px-4 rounded-full cursor-pointer ${
                            isOldUi
                              ? 'bg-sky-600 hover:bg-sky-500'
                              : 'liquid-btn coloros17-liquid-cta bg-gradient-to-r from-sky-500 to-cyan-500'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open Note</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className={`liquid-btn inline-flex items-center justify-center gap-1.5 text-xs font-extrabold py-2.5 px-3.5 rounded-full cursor-pointer border shadow-sm ${
                            isOldUi
                              ? 'bg-slate-800 border-white/20 text-white hover:bg-slate-700'
                              : 'bg-white/95 dark:bg-slate-800/90 border-slate-300/80 dark:border-white/20 text-[#0F172A] dark:text-white'
                          }`}
                          title="Download / Save"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Save</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-8 w-8 rounded-full border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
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
                  className="inline-flex items-center gap-2 rounded-full liquid-acrylic-bar px-6 py-2.5 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] hover:text-sky-600 dark:hover:text-sky-400 transition cursor-pointer"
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
          categoryFolderId={exclusiveCategory}
          availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
        />
      )}

      {!isExclusiveSubject && !isAdmin && !isOldUi && (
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
  return { duration: 0.12, ease: 'easeOut' as const, delay: Math.min(idx * 0.005, 0.025) };
}
