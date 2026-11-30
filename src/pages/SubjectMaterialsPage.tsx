import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import { FolderIcon } from '../components/FolderIcon';
import { CustomGoogleEmoji } from '../components/CustomGoogleEmoji';
import { LectureThumbnail } from '../components/LectureThumbnail';
import { LecturePreviewRow } from '../components/LecturePreviewRow';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import { isDirectVideoFileUrl } from '../utils/driveUtils';
import { isCloudFileUrl, prefetchCloudFile } from '../utils/cloudFileStorage';
import {
  prefetchPdfStream,
  triggerDirectMaterialDownload
} from '../utils/directDownloadService';
import { prefetchDriveVideoResolve } from '../services/googleWorkspaceService';
import { schedulePredictiveVideoPreload } from '../services/predictiveVideoPreloader';
import { prewarmFolderVideoMidframes } from '../utils/videoMidframeExtractor';
import { prewarmVideoDurations, useVideoDuration } from '../utils/videoDurationService';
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
import { MpsDpVideo } from '../components/MpsDpVideo';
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

const VideoPictureDurationLabel: React.FC<{
  url?: string;
  size?: string;
  fallbackText: string;
  priority?: boolean;
}> = ({ url, size, fallbackText, priority }) => {
  const { formattedDuration } = useVideoDuration(url, size, {
    priority,
    enabled: Boolean(url)
  });
  const fallbackLabel =
    size && !/google drive/i.test(size) ? size : fallbackText;
  return (
    <span className={formattedDuration ? 'inline tabular-nums' : 'hidden sm:inline'}>
      {formattedDuration || fallbackLabel}
    </span>
  );
};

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
    saProKeyCodeRequired,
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

  // Pre-warm video durations (all subjects) and video midframes (Exclusive Content only)
  // as soon as a subject opens so durations appear immediately inside lecture/video preview boxes.
  useEffect(() => {
    if (isExclusiveLocked || subjectMaterials.length === 0) return;
    if (selectedSubFolderId && selectedSubFolderId !== 'lecture') return;

    const timer = window.setTimeout(() => {
      const videoCandidates = subjectMaterials
        .filter((m) => {
          const sub = (m.subFolderId || '').trim().toLowerCase();
          if (sub === 'photos' || m.type === 'photo') return false;
          if (isExclusiveSubject && exclusiveCategory) {
            const itemCat = m.categoryFolderId || (sub === 'leaks' ? 'leaks' : 'corn');
            if (itemCat !== exclusiveCategory) return false;
          }
          return (
            sub === 'lecture' ||
            sub === 'corn' ||
            sub === 'leaks' ||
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
        if (isExclusiveSubject) {
          prewarmFolderVideoMidframes(videoCandidates, true, 6);
        }
      }
    }, 100);

    return () => window.clearTimeout(timer);
  }, [isExclusiveLocked, subjectMaterials, selectedSubFolderId, isExclusiveSubject, exclusiveCategory]);

  // Course-progress predictive pre-loading: pre-buffers the next 30 seconds of the highest-probability videos
  // (including Exclusive Content corn/leaks categories and cloudfile:// videos as soon as the vault opens)
  useEffect(() => {
    if (isExclusiveLocked || studyMaterials.length === 0) return;
    const isLectureView =
      !selectedSubFolderId ||
      selectedSubFolderId === 'lecture' ||
      isExclusiveSubject;
    if (!isLectureView) return;

    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          selectedSubjectId: safeSubjectId || selectedSubjectId,
          selectedSubFolderId: selectedSubFolderId || 'lecture',
          selectedCategoryFolderId: isExclusiveSubject ? exclusiveCategory : null,
          selectedChapter,
          maxCandidates: 2
        },
        isExclusiveSubject ? 260 : 220
      );
    }, isExclusiveSubject ? 350 : 280);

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

  // Gently warm lightweight Drive resolve metadata for top Exclusive Content videos
  // without competing with user taps or saturating mobile/Firestore connections
  useEffect(() => {
    if (!isExclusiveSubject || isExclusiveLocked || visibleMaterials.length === 0) return;

    const timer = window.setTimeout(() => {
      const topUrls = visibleMaterials
        .filter((m) => !isYouTubeMaterial(m))
        .map((m) => (m.driveUrl || m.pdfUrl || '').trim())
        .filter(Boolean)
        .slice(0, 2);
      for (const url of topUrls) {
        if (isCloudFileUrl(url)) {
          prefetchCloudFile(url);
        } else {
          prefetchDriveVideoResolve(url);
        }
      }
    }, 1400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isExclusiveSubject, isExclusiveLocked, exclusiveCategory, visibleMaterials]);

  const warmVideoMaterialUrl = (rawUrl: string, _isExclusiveVideo: boolean = false) => {
    if (!rawUrl) return;
    if (isCloudFileUrl(rawUrl)) {
      prefetchCloudFile(rawUrl);
    } else {
      prefetchDriveVideoResolve(rawUrl);
    }
  };

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === selectedSubFolderId) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    openFolderWithLoading(() => {
      setSelectedSubFolderId(sfId);
      setSelectedChapter('all');
      setLocalSearch('');
    });
  };

  const isExclusiveMaterial = (mat: StudyMaterial) => {
    const subLower = (mat.subFolderId || '').trim().toLowerCase();
    return (
      isExclusiveSubject ||
      (mat.subjectId || '').startsWith('exclusive_') ||
      Boolean(mat.categoryFolderId) ||
      subLower === 'corn' ||
      subLower === 'leaks'
    );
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
      warmVideoMaterialUrl(openUrl, isExclusiveMaterial(normalizedMat));
    }
    if (
      !isAdmin &&
      !isOldUi &&
      saProKeyCodeRequired &&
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

    showToast(`Preparing "${mat.title}" download...`, 'info');
    if (!isOldUi) {
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    }

    void triggerDirectMaterialDownload(mat).then((result) => {
      if (result.ok) {
        showToast(result.message || `Saved "${result.filename}"`, 'success');
      } else {
        showToast(result.message || `Could not download "${mat.title}".`, 'error');
      }
    });
  };

  const handleDeviceKeySuccess = () => {
    setIsDeviceKeyModalOpen(false);
    if (isExclusiveContentUnlocked()) {
      setIsExclusiveLocked(false);
    }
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
        className="space-y-5 pb-24 md:pb-12 max-w-7xl mx-auto select-none font-sans text-zinc-100"
      >
        {/* StudyPanda Breadcrumb & Actions Bar */}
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
                if (isExclusiveSubject && exclusiveCategory) {
                  setExclusiveCategory(null);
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
                onClick={onBack}
                className="no-liquid text-zinc-400 hover:text-white font-semibold cursor-pointer shrink-0 transition-colors"
              >
                Home
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setSelectedSubFolderId(null);
                  if (isExclusiveSubject) setExclusiveCategory(null);
                }}
                className={`no-liquid truncate cursor-pointer transition-colors ${
                  selectedSubFolderId || exclusiveCategory
                    ? 'text-zinc-400 hover:text-white font-semibold'
                    : 'text-white font-bold'
                }`}
              >
                {subject.title}
              </button>
              {isExclusiveSubject && exclusiveCategory && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setSelectedSubFolderId(null)}
                    className={`no-liquid truncate cursor-pointer transition-colors ${
                      selectedSubFolderId ? 'text-zinc-400 hover:text-white font-semibold' : 'text-white font-bold'
                    }`}
                  >
                    {exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'}
                  </button>
                </>
              )}
              {selectedSubFolderId && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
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
            ) : isExclusiveSubject && exclusiveCategory ? (
              <button
                type="button"
                onClick={() => setExclusiveCategory(null)}
                className="no-liquid rounded-xl bg-zinc-900 border border-zinc-800 hover:border-emerald-500/45 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
              >
                All Categories
              </button>
            ) : (
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]">
                Free
              </span>
            )}
          </div>
        </div>

        {/* Exclusive Category Selection in Old UI — StudyPanda Portrait Folders */}
        {isExclusiveSubject && !exclusiveCategory ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  Exclusive Vault Folders
                </h2>
              </div>
              <span className="text-xs font-semibold text-zinc-500">Tap a folder to explore</span>
            </div>

            <div className="sapro-folder-grid-pair">
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  playSound('pop', soundEnabled);
                  setExclusiveCategory('corn');
                }}
                className="group sapro-portrait-folder old-ui-card-sheen bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-3 sm:p-4 items-center text-center cursor-pointer transition-all duration-200"
              >
                <div className="sapro-portrait-folder-media relative z-10 bg-black border border-zinc-800/75 mb-2.5">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.corn}
                    fallbackSrc="/exclusive-content-dp.jpg"
                    alt="Porn"
                    priority="high"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                    <div className="w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-lg">
                      <Play className="w-5 h-5 fill-black text-black ml-0.5" />
                    </div>
                  </div>
                </div>
                <div className="relative z-10 w-full pt-0.5">
                  <span className="block text-sm sm:text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                    Porn
                  </span>
                  <span className="block text-xs text-zinc-400 mt-0.5">Videos &amp; Photos</span>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.24, delay: 0.05, ease: [0.16, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  playSound('pop', soundEnabled);
                  setExclusiveCategory('leaks');
                }}
                className="group sapro-portrait-folder old-ui-card-sheen bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-3 sm:p-4 items-center text-center cursor-pointer transition-all duration-200"
              >
                <div className="sapro-portrait-folder-media relative z-10 bg-black border border-zinc-800/75 mb-2.5">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.leaks}
                    fallbackSrc="/exclusive-content-dp.jpg"
                    alt="Leaks"
                    priority="high"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                    <div className="w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-lg">
                      <Play className="w-5 h-5 fill-black text-black ml-0.5" />
                    </div>
                  </div>
                </div>
                <div className="relative z-10 w-full pt-0.5">
                  <span className="block text-sm sm:text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                    Leaks
                  </span>
                  <span className="block text-xs text-zinc-400 mt-0.5">Videos &amp; Photos</span>
                </div>
              </motion.div>
            </div>
          </div>
        ) : !selectedSubFolderId ? (
          /* Subfolder Directory — Same Portrait Curved Folder Shape as Varom UI */
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                  {isExclusiveSubject && exclusiveCategory
                    ? `${exclusiveCategory === 'corn' ? 'Porn' : 'Leaks'} Folders`
                    : 'Select Folder'}
                </h2>
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {currentSubFolders.length} Folders
              </span>
            </div>

            <div className={isExclusiveSubject ? 'sapro-folder-grid-pair' : 'sapro-folder-grid'}>
              {currentSubFolders.map((sf, idx) => {
                const displayTitle = isExclusiveSubject && sf.id === 'lecture' ? 'Videos' : sf.title;
                const customMpsGlassDp = isMpsSubject ? MPS_GLASS_DPS[sf.id] : undefined;
                const standardDpImage = isMpsSubject
                  ? customMpsGlassDp
                  : isExclusiveSubject && sf.id === 'lecture'
                  ? '/liquid-glass-videos-dp.jpg'
                  : sf.avatarUrl || SUBFOLDER_DEFAULT_DPS[sf.id];
                const fallbackDpImage = isMpsSubject
                  ? MPS_GLASS_DPS[sf.id] || '/notes-dp.jpg'
                  : SUBFOLDER_DEFAULT_DPS[sf.id] || '/notes-dp.jpg';

                return (
                  <motion.div
                    key={sf.id}
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.035, 0.24), ease: [0.16, 1, 0.36, 1] }}
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleSelectSubFolder(sf.id)}
                    className="group sapro-portrait-folder old-ui-card-sheen relative bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-2.5 sm:p-3.5 cursor-pointer transition-all duration-200"
                  >
                    <div className="sapro-portrait-folder-media relative z-10 bg-black border border-zinc-800/75 flex items-center justify-center">
                      {standardDpImage ? (
                        <ProgressiveFolderImage
                          src={standardDpImage}
                          fallbackSrc={fallbackDpImage}
                          alt={displayTitle}
                          priority="high"
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-zinc-950">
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
                      <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                        <div className="w-9 h-9 sm:w-11 sm:h-11 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-lg">
                          <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-black text-black ml-0.5" />
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 min-w-0 w-full pt-2.5 sm:pt-3 pb-0.5 px-0.5 flex flex-col gap-2">
                      <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors truncate tracking-tight">
                        {displayTitle}
                      </h4>
                      <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                        <span className="text-[10px] font-black text-emerald-400 uppercase tracking-widest drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]">
                          Free
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 group-hover:bg-emerald-400 text-black text-[10px] font-bold uppercase tracking-wide transition-colors shadow-[0_4px_10px_rgba(16,185,129,0.2)]">
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3 stroke-[3]" />
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Materials List inside Selected Subfolder — StudyPanda Cards & Controls */
          <div className="space-y-5">
            {!isExclusiveSubject && (
              <div className="space-y-3">
                {/* StudyPanda Animated Subfolder Quick Switcher */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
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
                            transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
                            className="absolute inset-0 rounded-[12px] bg-zinc-900 border border-emerald-500/45 shadow-[0_0_20px_rgba(0,0,0,0.65)] -z-10"
                          />
                        )}
                        <span>{sf.title}</span>
                      </button>
                    );
                  })}
                </div>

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
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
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
                          transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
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
                            transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
                            className="absolute inset-0 rounded-xl bg-emerald-500 shadow-[0_4px_12px_rgba(16,185,129,0.28)] -z-10"
                          />
                        )}
                        <span>{ch}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeMaterials.length === 0 ? (
              <div className="rounded-[20px] bg-[#111111] border border-zinc-800/80 p-10 text-center space-y-2">
                <Layers className="w-8 h-8 mx-auto text-emerald-500/60" />
                <h3 className="text-sm font-bold text-white">
                  {isLectureFolder ? (isExclusiveSubject ? 'No Videos Found' : 'No Lectures Found') : 'No Files Found'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {localSearch ? 'No items matched your search query.' : 'No materials have been added to this folder yet.'}
                </p>
              </div>
            ) : isLectureFolder && !isExclusiveSubject ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, false);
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
            ) : isLectureFolder ? (
              <div className="sapro-video-grid">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isMatExclusive = isExclusiveMaterial(mat);
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, isMatExclusive);
                    }
                  };
                  return (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: 12, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.22), ease: [0.16, 1, 0.36, 1] }}
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.985 }}
                    onClick={() => handleOpenMaterial(mat)}
                    onMouseEnter={warmLecture}
                    onFocus={warmLecture}
                    onTouchStart={warmLecture}
                    className="group old-ui-card-sheen h-full min-w-0 flex flex-col rounded-[16px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] overflow-hidden cursor-pointer transition-all duration-200"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black flex items-center justify-center border-b border-zinc-800/70">
                      <LectureThumbnail
                        url={mat.driveUrl || mat.pdfUrl}
                        thumbnailUrl={mat.thumbnailUrl}
                        title={mat.title}
                        chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                        isExclusive={isMatExclusive}
                        priority={idx < 8}
                      />
                      <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none z-10">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-[0_0_24px_rgba(16,185,129,0.55)]">
                          <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-black text-black ml-0.5" />
                        </div>
                      </div>
                      <div className="absolute bottom-1.5 right-1.5 sm:bottom-2.5 sm:right-2.5 z-20 inline-flex items-center gap-1 text-[9px] sm:text-[11px] font-mono font-bold bg-black/80 border border-emerald-500/35 text-emerald-400 px-1.5 sm:px-2.5 py-0.5 rounded-lg">
                        <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-400 fill-emerald-400" />
                        <VideoPictureDurationLabel
                          url={mat.driveUrl || mat.pdfUrl}
                          size={mat.size}
                          fallbackText="HD Video"
                          priority={idx < 8}
                        />
                      </div>
                    </div>

                    <div className="p-2.5 sm:p-4 flex flex-col justify-between flex-1 gap-2 sm:gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[11.5px] sm:text-sm md:text-[15px] font-bold text-white group-hover:text-emerald-400 transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h3>
                        <p className="hidden sm:block text-xs text-zinc-400 mt-1 truncate">
                          {subject.title} · {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : 'Full Lecture'}
                        </p>
                      </div>

                      <div className="pt-2 sm:pt-3 border-t border-zinc-800/70 flex items-center justify-between gap-1.5 sm:gap-2">
                        <div className="hidden sm:flex flex-col shrink-0">
                          <span className="text-[9px] font-black text-zinc-500 uppercase tracking-widest leading-none mb-0.5">
                            Access
                          </span>
                          <span className="text-sm font-black text-emerald-400 uppercase tracking-widest leading-none drop-shadow-[0_0_10px_rgba(52,211,153,0.6)]">
                            Free
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-1 sm:flex-initial justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenMaterial(mat);
                            }}
                            className="no-liquid flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg sm:rounded-xl bg-emerald-500 group-hover:bg-emerald-400 text-black py-1.5 sm:py-2 px-2.5 sm:px-4 text-[10px] sm:text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors shadow-[0_4px_12px_rgba(16,185,129,0.22)]"
                          >
                            <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-black text-black shrink-0" />
                            <span className="sm:hidden">Play</span>
                            <span className="hidden sm:inline truncate">{isExclusiveSubject ? 'Watch' : 'Study'}</span>
                            <ArrowRight className="hidden sm:inline w-3.5 h-3.5 stroke-[3] shrink-0" />
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleDelete(e, mat.id)}
                              className={`no-liquid flex items-center justify-center h-7 w-7 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl border transition-colors cursor-pointer shrink-0 ${
                                confirmDeleteId === mat.id
                                  ? 'bg-rose-600 text-white border-rose-500'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-400'
                              }`}
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3 sm:w-4 sm:h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: 12, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.22), ease: [0.16, 1, 0.36, 1] }}
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.985 }}
                    onClick={() => handleOpenMaterial(mat)}
                    className="group old-ui-card-sheen flex flex-col rounded-[18px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] overflow-hidden cursor-pointer transition-all duration-200"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-black border-b border-zinc-800/70">
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        fallbackSrc="/liquid-glass-photos-dp.jpg"
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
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
                      initial={{ opacity: 0, y: 12, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, delay: Math.min(idx * 0.028, 0.2), ease: [0.16, 1, 0.36, 1] }}
                      whileHover={{ y: -4 }}
                      whileTap={{ scale: 0.985 }}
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
                      className="group old-ui-card-sheen flex flex-col justify-between rounded-[18px] sm:rounded-[22px] bg-[#111111] border border-zinc-800/85 hover:border-emerald-500/50 hover:shadow-[0_12px_32px_rgba(16,185,129,0.14)] p-4 cursor-pointer transition-all duration-200"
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
                          <span>Study</span>
                          <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="no-liquid inline-flex items-center justify-center gap-1.5 text-xs font-bold py-2 px-3 rounded-xl bg-zinc-900 hover:bg-emerald-500/15 border border-zinc-800 hover:border-emerald-500/45 text-zinc-300 hover:text-emerald-400 cursor-pointer transition-colors"
                          title="Direct Download"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>Save</span>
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
                  className="no-liquid rounded-full bg-zinc-900 border border-emerald-500/35 hover:bg-emerald-500 hover:text-black text-emerald-400 px-6 py-2.5 text-xs font-bold uppercase tracking-wider cursor-pointer transition-all shadow-[0_0_15px_rgba(16,185,129,0.16)]"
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
              <div className="relative w-6 h-6 rounded-xl overflow-hidden border border-black/10 dark:border-white/15 shrink-0">
                {subject.id === 'mps_works' || subject.avatarUrl?.endsWith('.mp4') ? (
                  <MpsDpVideo
                    alt={subject.title}
                    className="w-full h-full object-cover"
                  />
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
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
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

            <div className="sapro-folder-grid-pair">
              <motion.div
                data-cursor-target="card"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setExclusiveCategory('corn');
                }}
                className="group sapro-portrait-folder coloros-folder-card liquid-acrylic-card p-3 sm:p-4 items-center text-center cursor-pointer overflow-visible"
              >
                <div className="sapro-portrait-folder-media relative z-10 bg-slate-900 border border-white/10 mb-2.5">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.corn}
                    alt="Porn"
                    priority="high"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="relative z-10 w-full pt-0.5">
                  <span className="block text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Porn
                  </span>
                  <span className="block text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                    Videos &amp; Photos
                  </span>
                </div>
              </motion.div>

              <motion.div
                data-cursor-target="card"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setExclusiveCategory('leaks');
                }}
                className="group sapro-portrait-folder coloros-folder-card liquid-acrylic-card p-3 sm:p-4 items-center text-center cursor-pointer overflow-visible"
              >
                <div className="sapro-portrait-folder-media relative z-10 bg-slate-900 border border-white/10 mb-2.5">
                  <ProgressiveFolderImage
                    src={EXCLUSIVE_VAULT_DPS.leaks}
                    alt="Leaks"
                    priority="high"
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="relative z-10 w-full pt-0.5">
                  <span className="block text-sm sm:text-base font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Leaks
                  </span>
                  <span className="block text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                    Videos &amp; Photos
                  </span>
                </div>
              </motion.div>
            </div>
          </motion.div>
        ) : !selectedSubFolderId ? (
          /* SUBFOLDER DIRECTORY */
          <motion.div
            key={`subfolder-grid-${exclusiveCategory || 'main'}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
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

            <div className={isExclusiveSubject ? 'sapro-folder-grid-pair' : 'sapro-folder-grid'}>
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
                    className="group sapro-portrait-folder coloros-folder-card liquid-acrylic-card relative p-2.5 sm:p-3.5 cursor-pointer overflow-visible"
                  >
                    <div className="sapro-portrait-folder-media relative z-10 bg-slate-200 dark:bg-slate-900 border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center">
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

                    <div className="relative z-10 min-w-0 w-full pt-2.5 sm:pt-3 pb-0.5 px-0.5">
                      <h4 className="text-xs sm:text-sm md:text-[15px] font-bold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate tracking-tight">
                        {displayTitle}
                      </h4>
                      <div className="hidden sm:flex items-center justify-between text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8] mt-1">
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
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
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
              isLectureFolder && !isExclusiveSubject ? (
                <div className="flex flex-col gap-2.5 sm:gap-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 sm:gap-4 rounded-[18px] sm:rounded-[20px] p-2.5 sm:p-3.5 bg-white/80 dark:bg-[#121624]/80 border border-slate-200/70 dark:border-white/[0.06] animate-pulse"
                    >
                      <div className="w-[112px] h-[66px] sm:w-[144px] sm:h-[82px] shrink-0 rounded-xl bg-slate-900/90" />
                      <div className="flex-1 space-y-2.5">
                        <div className="h-4 w-3/4 rounded-full bg-slate-300/60 dark:bg-slate-700/50" />
                        <div className="h-3 w-1/2 rounded-full bg-slate-300/45 dark:bg-slate-700/35" />
                      </div>
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-200/70 dark:bg-slate-800/70 shrink-0" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="sapro-video-grid">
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
              )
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
            ) : isLectureFolder && !isExclusiveSubject ? (
              <div className="flex flex-col gap-2.5 sm:gap-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, false);
                    }
                  };
                  return (
                    <LecturePreviewRow
                      key={mat.id}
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
                  );
                })}
              </div>
            ) : isLectureFolder ? (
              <div className="sapro-video-grid">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const isMatExclusive = isExclusiveMaterial(mat);
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl, isMatExclusive);
                    }
                  };
                  return (
                  <motion.div
                    key={mat.id}
                    initial={{ opacity: 0, y: isLowEndDevice ? 2 : 14, scale: isLowEndDevice ? 1 : 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={isLowEndDevice ? { duration: 0.12 } : { ...CARD_SPRING_DELAY(idx) }}
                    data-cursor-target="card"
                    onClick={() => handleOpenMaterial(mat)}
                    onMouseEnter={warmLecture}
                    onFocus={warmLecture}
                    onTouchStart={warmLecture}
                    className="group relative h-full min-w-0 flex flex-col rounded-2xl sm:rounded-[24px] overflow-hidden cursor-pointer coloros-folder-card coloros17-note-card liquid-acrylic-card"
                  >
                    <div className="relative z-10 aspect-video w-full overflow-hidden bg-slate-900 flex items-center justify-center">
                      <LectureThumbnail
                        url={mat.driveUrl || mat.pdfUrl}
                        thumbnailUrl={mat.thumbnailUrl}
                        title={mat.title}
                        chapter={mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : subject.title}
                        isExclusive={isMatExclusive}
                        priority={idx < 8}
                      />

                      <div className="absolute bottom-1.5 right-1.5 sm:bottom-2.5 sm:right-2.5 z-20 inline-flex items-center gap-1 text-[9px] sm:text-[11px] font-mono font-extrabold bg-black/75 text-white px-1.5 sm:px-2.5 py-0.5 rounded-full">
                        <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-sky-400 fill-sky-400" />
                        <VideoPictureDurationLabel
                          url={mat.driveUrl || mat.pdfUrl}
                          size={mat.size}
                          fallbackText="HD VIDEO"
                          priority={idx < 8}
                        />
                      </div>
                    </div>

                    <div className="relative z-10 p-2 sm:p-3.5 md:p-4 flex flex-col justify-between flex-1 gap-2 sm:gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[11.5px] sm:text-sm md:text-[15px] font-extrabold text-[#14171F] dark:text-[#F2F4F8] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2 leading-snug">
                          {mat.title}
                        </h3>
                        <p className="hidden sm:block text-xs font-bold text-[#5A6275] dark:text-[#9AA3B8] mt-1 truncate">
                          {subject.title} · {mat.chapter && mat.chapter.trim().toLowerCase() !== 'general' ? mat.chapter : 'Full Lecture'}
                        </p>
                      </div>

                      <div className="pt-1.5 sm:pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-1.5 sm:gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full text-white py-1.5 sm:py-2.5 px-2 sm:px-4 text-[11px] sm:text-xs md:text-sm font-extrabold cursor-pointer liquid-btn coloros17-liquid-cta bg-gradient-to-r from-sky-500 to-cyan-500"
                        >
                          <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current shrink-0" />
                          <span className="sm:hidden">Play</span>
                          <span className="hidden sm:inline truncate">{isExclusiveSubject ? 'Play Video' : 'Play Lecture'}</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`flex items-center justify-center h-7 w-7 sm:h-9 sm:w-9 rounded-lg sm:rounded-full border transition cursor-pointer shrink-0 ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3 h-3 sm:w-4 sm:h-4" />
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
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-full text-white py-2.5 px-4 text-xs font-extrabold cursor-pointer liquid-btn coloros17-liquid-cta bg-gradient-to-r from-rose-500 to-pink-500"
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
                          className="open-doc flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-white py-2.5 px-4 rounded-full cursor-pointer liquid-btn coloros17-liquid-cta bg-gradient-to-r from-sky-500 to-cyan-500"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open Note</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDownloadMaterial(e, mat)}
                          className="liquid-btn inline-flex items-center justify-center gap-1.5 text-xs font-extrabold py-2.5 px-3.5 rounded-full cursor-pointer border shadow-sm bg-white/95 dark:bg-slate-800/90 border-slate-300/80 dark:border-white/20 text-[#0F172A] dark:text-white"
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

      {!isExclusiveSubject && !isAdmin && (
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
