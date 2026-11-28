import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import { getAutoLectureThumbnail } from '../utils/driveUtils';
import {
  analyzeLinkAgainstMaterials,
  DuplicateMaterialMatch
} from '../utils/linkIntelligence';
import { DuplicateLinkAlertBanner } from '../components/DuplicateLinkAlertBanner';
import {
  uploadFileToCloudFirestore,
  formatFileBytes
} from '../utils/cloudFileStorage';
import {
  UploadCloud,
  Download,
  RotateCcw,
  Plus,
  Trash2,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  FileText,
  Save,
  GripVertical,
  Image as ImageIcon,
  Check,
  X,
  Database,
  Key,
  Search,
  Radio,
  LogOut,
  Upload,
  FolderOpen,
  SlidersHorizontal,
  MonitorSmartphone,
  Sparkles,
  RefreshCw,
  ShieldCheck,
  CloudLightning
} from 'lucide-react';
import { AdminLiveClassesManager } from '../components/AdminLiveClassesManager';
import { AdminKeysPanel } from '../components/AdminKeysPanel';
import varomUiProfileImg from '../assets/images/varom_ui_profile_1795856918096.jpg';
import oldUiProfileImg from '../assets/images/old_ui_profile_1795856917417.jpg';
import { AdminLiveSessionsPanel } from '../components/AdminLiveSessionsPanel';
import { AdminStreamingSettingsPanel } from '../components/AdminStreamingSettingsPanel';
import { ElasticScrollRow } from '../components/ElasticScrollRow';
import {
  AdminCustomAvatar,
  ADMIN_AVATAR_OPTIONS,
  AdminAvatarVariant
} from '../components/AdminCustomAvatar';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  fetchTodayAuthAndUiRecords,
  deleteTodayAuthAndUiRecords,
  PRIMARY_ADMIN_EMAIL
} from '../services/authAndDeviceService';

interface AdminPortalPageProps {
  onSwitchToLiveMode: () => void;
}

const AVATAR_STORAGE_KEY = 'study_alpha_admin_dp_variant';
const FLUID_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ onSwitchToLiveMode }) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    createStudyMaterial,
    updateStudyMaterial,
    deleteStudyMaterial,
    reorderStudyMaterials,
    pushAllLocalMaterialsToCloud,
    restoreAutoErasedData,
    resetToDefaultLibrary,
    exportBackupJson,
    importBackupJson,
    logoutAdmin,
    showToast,
    soundEnabled,
    hapticsEnabled,
    isFirebaseConnected,
    uiMode,
    completeOnboardingChoice,
    authUser,
    authLoading,
    signInWithGoogle
  } = useStudy();

  const isPrimaryAdminGoogleSignedIn = Boolean(
    authUser &&
      authUser.emailVerified &&
      authUser.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL
  );

  const [activeAdminTab, setActiveAdminTab] = useState<
    'materials' | 'live_classes' | 'live_sessions' | 'streaming' | 'ai_manager' | 'reorder' | 'keys' | 'backup'
  >('materials');

  const [avatarVariant, setAvatarVariant] = useState<AdminAvatarVariant>(() => {
    try {
      const saved = localStorage.getItem(AVATAR_STORAGE_KEY) as AdminAvatarVariant | null;
      if (saved && ['scholar', 'mentor', 'creator', 'host'].includes(saved)) {
        return saved;
      }
    } catch {}
    return 'scholar';
  });
  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false);
  const [uiProfileImgFailed, setUiProfileImgFailed] = useState<{ varom?: boolean; old?: boolean }>({});

  const handleSelectAvatar = (variant: AdminAvatarVariant) => {
    setAvatarVariant(variant);
    setIsAvatarMenuOpen(false);
    try {
      localStorage.setItem(AVATAR_STORAGE_KEY, variant);
    } catch {}
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast('Profile picture updated.', 'success');
  };

  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isResettingLibrary, setIsResettingLibrary] = useState(false);
  const [confirmResetLibrary, setConfirmResetLibrary] = useState(false);
  const [isPublishingOrder, setIsPublishingOrder] = useState(false);
  const [todaySummary, setTodaySummary] = useState<{ users: number; decisions: number } | null>(null);
  const [isCheckingToday, setIsCheckingToday] = useState(false);
  const [isClearingToday, setIsClearingToday] = useState(false);
  const [confirmClearToday, setConfirmClearToday] = useState(false);

  const [aiStatusData, setAiStatusData] = useState<{
    configured: boolean;
    models: {
      triage: { id: string; role: string; calls: number; avgLatencyMs: number };
      orchestrator: { id: string; role: string; calls: number; avgLatencyMs: number };
    };
    cacheHits: number;
    totalFailures: number;
    lastSuccessAt: number | null;
    lastError: { code: string; message: string; statusCode: number; at: number } | null;
    recentEvents: Array<{ at: number; pipeline: string; detail: string; ok: boolean }>;
  } | null>(null);
  const [isLoadingAiStatus, setIsLoadingAiStatus] = useState(false);
  const [isRunningAiAudit, setIsRunningAiAudit] = useState(false);
  const [aiAuditError, setAiAuditError] = useState<string | null>(null);
  const [aiAuditResult, setAiAuditResult] = useState<{
    overallHealth: string;
    triageModelSummary: string;
    orchestratorModelAnalysis: string;
    recommendedActions: string[];
    driveBypassReadiness: string;
    modelsUsed: string[];
    generatedAt: number;
  } | null>(null);

  const fetchAiManagerStatus = async () => {
    setIsLoadingAiStatus(true);
    try {
      const resp = await fetch('/api/ai/manager-status');
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && ct.includes('application/json')) {
        const data = await resp.json();
        setAiStatusData(data);
      }
    } catch {}
    finally {
      setIsLoadingAiStatus(false);
    }
  };

  useEffect(() => {
    if (activeAdminTab === 'ai_manager') {
      void fetchAiManagerStatus();
    }
  }, [activeAdminTab]);

  const handleRunAiAudit = async () => {
    setIsRunningAiAudit(true);
    setAiAuditError(null);
    playSound('click', soundEnabled);
    try {
      const driveCount = studyMaterials.filter((m) =>
        (m.driveUrl || '').toLowerCase().includes('drive.google.com')
      ).length;
      const resp = await fetch('/api/ai/admin-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          totalMaterials: studyMaterials.length,
          driveMaterialsCount: driveCount,
          nonDriveMaterialsCount: Math.max(0, studyMaterials.length - driveCount)
        })
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const data = ct.includes('application/json') ? await resp.json().catch(() => null) : null;
      if (!resp.ok || !data) {
        const msg =
          data?.message ||
          (!ct.includes('application/json')
            ? 'AI audit requires the backend API server (unavailable on static hosting).'
            : `API returned status ${resp.status}.`);
        setAiAuditError(msg);
        showToast(msg, 'error');
        return;
      }
      setAiAuditResult(data);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      void fetchAiManagerStatus();
    } catch (err: any) {
      setAiAuditError(err?.message || 'Failed to contact backend.');
    } finally {
      setIsRunningAiAudit(false);
    }
  };

  const handleCheckTodayRecords = async () => {
    if (!isPrimaryAdminGoogleSignedIn) {
      showToast(
        `Sign in with Admin Google account (${PRIMARY_ADMIN_EMAIL}) first to check cloud user records.`,
        'info'
      );
      return;
    }
    setIsCheckingToday(true);
    try {
      const res = await fetchTodayAuthAndUiRecords();
      if (res.requiresAdminGoogleAuth) {
        showToast(
          `Sign in with Admin Google account (${PRIMARY_ADMIN_EMAIL}) first to check cloud user records.`,
          'info'
        );
        return;
      }
      setTodaySummary({ users: res.todayUsers.length, decisions: res.todayDecisions.length });
      showToast(
        `Found ${res.todayUsers.length} sign-ins & ${res.todayDecisions.length} UI choices from today`,
        'info'
      );
    } catch (err: any) {
      showToast(err?.message || 'Sign in with admin Google account first to query Firebase.', 'error');
    } finally {
      setIsCheckingToday(false);
    }
  };

  const handleDeleteTodayRecords = async () => {
    if (!isPrimaryAdminGoogleSignedIn) {
      setConfirmClearToday(false);
      showToast(
        `Sign in with Admin Google account (${PRIMARY_ADMIN_EMAIL}) first to delete today records.`,
        'info'
      );
      return;
    }
    setIsClearingToday(true);
    try {
      const res = await deleteTodayAuthAndUiRecords();
      if (res.requiresAdminGoogleAuth) {
        setConfirmClearToday(false);
        showToast(
          `Sign in with Admin Google account (${PRIMARY_ADMIN_EMAIL}) first to delete today records.`,
          'info'
        );
        return;
      }
      setTodaySummary({ users: 0, decisions: 0 });
      setConfirmClearToday(false);
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      showToast(
        `Deleted ${res.deletedUsers} today sign-ins & ${res.deletedDecisions} today UI selections`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Admin Google Sign-In required to delete today records.', 'error');
    } finally {
      setIsClearingToday(false);
    }
  };

  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState('physics');
  const [newSubFolderId, setNewSubFolderId] = useState('lecture');
  const [newCategoryFolderId, setNewCategoryFolderId] = useState<'corn' | 'leaks'>('corn');
  const [newUrl, setNewUrl] = useState('');
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('');
  const [newChapter, setNewChapter] = useState('');
  const [newSize, setNewSize] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingDeviceFile, setIsUploadingDeviceFile] = useState(false);
  const [deviceUploadStatus, setDeviceUploadStatus] = useState('');
  const [deviceUploadPct, setDeviceUploadPct] = useState(0);
  const [uploadedDeviceFileName, setUploadedDeviceFileName] = useState('');
  const [materialsSearch, setMaterialsSearch] = useState('');
  const [confirmDeleteMaterialId, setConfirmDeleteMaterialId] = useState<string | null>(null);
  const [editingStreamMatId, setEditingStreamMatId] = useState<string | null>(null);
  const [editPrimaryUrl, setEditPrimaryUrl] = useState('');
  const [allowDuplicateAdd, setAllowDuplicateAdd] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const directFileUploadInputRef = useRef<HTMLInputElement>(null);
  const lectureDpInputRef = useRef<HTMLInputElement>(null);
  const editDpInputRef = useRef<HTMLInputElement>(null);
  const savedLessonsSectionRef = useRef<HTMLDivElement>(null);
  const lastAlertedLinkKeyRef = useRef<string>('');
  const [editingMaterialForDp, setEditingMaterialForDp] = useState<StudyMaterial | null>(null);

  const [filterSubject, setFilterSubject] = useState<string>('physics');
  const [filterSubFolder, setFilterSubFolder] = useState<string>('lecture');
  const [reorderList, setReorderList] = useState<StudyMaterial[]>([]);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [hasReorderChanges, setHasReorderChanges] = useState(false);

  const getAvailableSubFolders = (subjectId: string) => {
    const sid = (subjectId || '').toLowerCase();
    if (sid.startsWith('exclusive_')) {
      return subFolders.filter((sf) => sf.id === 'lecture' || sf.id === 'photos');
    }
    const targetSubject = subjects.find((s) => s.id.toLowerCase() === sid);
    if (targetSubject && Array.isArray(targetSubject.allowedSubFolders)) {
      return subFolders.filter((sf) => targetSubject.allowedSubFolders.includes(sf.id));
    }

    return subFolders.filter((sf) => {
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      if (['english', 'sst', 'social', 'hindi', 'it'].includes(sid) && ['acp', 'module'].includes(sf.id)) {
        return false;
      }
      return true;
    });
  };

  const availableSubFolders = useMemo(
    () => getAvailableSubFolders(newSubjectId),
    [newSubjectId, subjects, subFolders]
  );

  const reorderAvailableSubFolders = useMemo(
    () => getAvailableSubFolders(filterSubject),
    [filterSubject, subjects, subFolders]
  );

  useEffect(() => {
    if (!availableSubFolders.some((sf) => sf.id === newSubFolderId) && availableSubFolders.length > 0) {
      const lectureFolder = availableSubFolders.find((sf) => sf.id === 'lecture');
      setNewSubFolderId(lectureFolder ? lectureFolder.id : availableSubFolders[0].id);
    }
  }, [availableSubFolders, newSubFolderId]);

  useEffect(() => {
    if (
      !reorderAvailableSubFolders.some((sf) => sf.id === filterSubFolder) &&
      reorderAvailableSubFolders.length > 0
    ) {
      setFilterSubFolder(reorderAvailableSubFolders[0].id);
    }
  }, [reorderAvailableSubFolders, filterSubFolder]);

  useEffect(() => {
    const list = studyMaterials
      .filter((m) => m.subjectId === filterSubject && (m.subFolderId || 'notes') === filterSubFolder)
      .sort((a, b) => (a.orderIndex ?? 9999) - (b.orderIndex ?? 9999));
    setReorderList(list);
    setHasReorderChanges(false);
  }, [filterSubject, filterSubFolder, studyMaterials]);

  const filteredExistingMaterials = useMemo(() => {
    const q = materialsSearch.trim().toLowerCase();
    if (!q) return studyMaterials.slice(0, 40);
    return studyMaterials
      .filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.subjectId.toLowerCase().includes(q) ||
          (m.chapter || '').toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [studyMaterials, materialsSearch]);

  const newUrlAnalysis = useMemo(
    () =>
      analyzeLinkAgainstMaterials(newUrl, studyMaterials, subjects, subFolders, {
        targetSubjectId: newSubjectId,
        targetSubFolderId: newSubFolderId,
        includeExclusive: true
      }),
    [newUrl, studyMaterials, subjects, subFolders, newSubjectId, newSubFolderId]
  );

  const editUrlAnalysis = useMemo(
    () =>
      editingStreamMatId
        ? analyzeLinkAgainstMaterials(editPrimaryUrl, studyMaterials, subjects, subFolders, {
            excludeMaterialId: editingStreamMatId,
            includeExclusive: true
          })
        : null,
    [editPrimaryUrl, editingStreamMatId, studyMaterials, subjects, subFolders]
  );

  // Reset duplicate override & trigger subtle feedback when a duplicate link is first recognized
  useEffect(() => {
    setAllowDuplicateAdd(false);
    const key = newUrlAnalysis.fingerprint.canonicalKey;
    if (newUrlAnalysis.isDuplicate && key && lastAlertedLinkKeyRef.current !== key) {
      lastAlertedLinkKeyRef.current = key;
      playSound('pop', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    } else if (!newUrlAnalysis.isDuplicate) {
      lastAlertedLinkKeyRef.current = '';
    }
  }, [
    newUrl,
    newUrlAnalysis.isDuplicate,
    newUrlAnalysis.fingerprint.canonicalKey,
    soundEnabled,
    hapticsEnabled
  ]);

  const handleInspectExistingMatch = (match: DuplicateMaterialMatch) => {
    setMaterialsSearch(match.material.title);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimeout(() => {
      savedLessonsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleDirectDeviceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingDeviceFile(true);
    setDeviceUploadPct(5);
    setDeviceUploadStatus('Preparing file for live cloud upload...');
    setUploadedDeviceFileName(file.name);

    if (!newTitle.trim()) {
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setNewTitle(cleanName);
    }
    if (!newSize.trim()) {
      setNewSize(formatFileBytes(file.size));
    }

    try {
      const uploaded = await uploadFileToCloudFirestore(file, (pct, msg) => {
        setDeviceUploadPct(pct);
        setDeviceUploadStatus(msg);
      });
      setNewUrl(uploaded.cloudUrl);
      if (uploaded.fileType === 'photo' && !newThumbnailUrl) {
        setNewThumbnailUrl(uploaded.cloudUrl);
      }
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast(`"${file.name}" uploaded to Cloud! Click Save Lesson to publish live.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not upload file to cloud', 'error');
      setUploadedDeviceFileName('');
    } finally {
      setIsUploadingDeviceFile(false);
      setDeviceUploadStatus('');
      setDeviceUploadPct(0);
      e.target.value = '';
    }
  };

  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>, isEditMode = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (.jpg or .png)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxDim = isEditMode ? 480 : newSubFolderId === 'photos' ? 960 : 480;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const compressedBase64 = canvas.toDataURL('image/jpeg', 0.75);

            if (isEditMode && editingMaterialForDp) {
              updateStudyMaterial(editingMaterialForDp.id, { thumbnailUrl: compressedBase64 });
              showToast(`Updated photo for "${editingMaterialForDp.title}".`, 'success');
              setEditingMaterialForDp(null);
            } else {
              setNewThumbnailUrl(compressedBase64);
              // If the user is adding to the Photos subfolder and hasn't entered a link, use the photo as the primary URL too
              if (newSubFolderId === 'photos' && !newUrl.trim()) {
                setNewUrl(compressedBase64);
              }
              showToast('Photo ready for live cloud sync.', 'success');
            }
            playSound('pop', soundEnabled);
            triggerHaptic('medium', hapticsEnabled);
          }
        };
        img.src = result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveUrl = newUrl.trim() || (newSubFolderId === 'photos' ? newThumbnailUrl.trim() : '');
    if (!newTitle.trim() || !effectiveUrl) {
      showToast('Please enter a title and either paste a link or upload a file from your device', 'error');
      return;
    }

    if (newUrlAnalysis.isDuplicate && !allowDuplicateAdd) {
      const existing = newUrlAnalysis.matches[0];
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      showToast(
        `This content is already added as "${existing.material.title}" in ${existing.locationLabel}.`,
        'error'
      );
      return;
    }

    setIsSubmitting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const isPhoto = newSubFolderId === 'photos';
      const isExplicitPdfUrl = /\.pdf(?:$|[?#&%])/i.test(effectiveUrl);
      const isLectureFolder =
        newSubFolderId === 'lecture' ||
        newSubFolderId === 'corn' ||
        newSubFolderId === 'leaks' ||
        newSubjectId === 'marathon';
      const inferredType: StudyMaterial['type'] = isPhoto
        ? 'photo'
        : isExplicitPdfUrl
        ? 'pdf'
        : isLectureFolder
        ? 'video'
        : ['dpp', 'test', 'qna', 'sample_papers'].includes(newSubFolderId)
        ? 'questions'
        : 'notes';

      await createStudyMaterial({
        title: newTitle.trim(),
        subjectId: newSubjectId,
        subFolderId: newSubFolderId,
        categoryFolderId: newSubjectId === 'exclusive_content' ? newCategoryFolderId : undefined,
        driveUrl: effectiveUrl,
        thumbnailUrl: newThumbnailUrl.trim() || undefined,
        type: inferredType,
        chapter: newChapter.trim() || 'General',
        size:
          newSize.trim() ||
          (isPhoto ? 'Photo' : inferredType === 'video' ? 'HD Video' : 'PDF')
      });

      setNewTitle('');
      setNewUrl('');
      setNewThumbnailUrl('');
      setNewChapter('');
      setNewSize('');
      setUploadedDeviceFileName('');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Lesson saved & broadcasted live to all devices.', 'success');
    } catch {
      showToast('Could not save lesson', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const updated = [...reorderList];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
  };

  const handleMoveDown = (index: number) => {
    if (index >= reorderList.length - 1) return;
    const updated = [...reorderList];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggingIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggingIndex === null || draggingIndex === index) return;
    const updated = [...reorderList];
    const item = updated.splice(draggingIndex, 1)[0];
    updated.splice(index, 0, item);
    setDraggingIndex(index);
    setReorderList(updated);
    setHasReorderChanges(true);
  };

  const handleDragEnd = () => {
    setDraggingIndex(null);
  };

  const handleSaveReorder = async () => {
    setIsPublishingOrder(true);
    playSound('click', soundEnabled);
    try {
      const itemsToUpdate = reorderList.map((item, index) => ({
        ...item,
        orderIndex: index + 1
      }));
      await reorderStudyMaterials(itemsToUpdate);
      setHasReorderChanges(false);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('New order saved.', 'success');
    } catch {
      showToast('Could not save order', 'error');
    } finally {
      setIsPublishingOrder(false);
    }
  };

  const handleBroadcast = async () => {
    setIsBroadcasting(true);
    playSound('click', soundEnabled);
    try {
      await pushAllLocalMaterialsToCloud();
      playSound('success', soundEnabled);
      showToast('Everything saved to cloud.', 'success');
    } catch {
      showToast('Cloud save failed', 'error');
    } finally {
      setIsBroadcasting(false);
    }
  };

  const handleRestoreAutoErased = async () => {
    setIsRestoring(true);
    playSound('click', soundEnabled);
    try {
      const res = await restoreAutoErasedData();
      if (res.success) {
        playSound('success', soundEnabled);
      }
    } catch {
      showToast('Could not recover files', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleResetToDefaultLibrary = async () => {
    setConfirmResetLibrary(false);
    setIsResettingLibrary(true);
    playSound('click', soundEnabled);
    try {
      const res = await resetToDefaultLibrary();
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      }
    } catch {
      showToast('Could not reload folders', 'error');
    } finally {
      setIsResettingLibrary(false);
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      const res = await importBackupJson(text);
      if (res.success) {
        showToast('Backup loaded.', 'success');
      } else {
        showToast(res.error || 'That file is not a valid backup', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const currentSubjectObj = subjects.find((s) => s.id === filterSubject);
  const currentSubFolderObj = subFolders.find((sf) => sf.id === filterSubFolder);

  const folderAvailabilityHint = useMemo(() => {
    const sid = newSubjectId.toLowerCase();
    if (sid === 'math' || sid === 'maths') return 'ACP folder is hidden for Mathematics';
    if (['physics', 'chemistry', 'biology'].includes(sid)) return 'Module folder is hidden for Science';
    if (['english', 'sst', 'social', 'hindi', 'it'].includes(sid)) {
      return 'ACP and Module folders are hidden here';
    }
    return 'Pick the folder where this item belongs';
  }, [newSubjectId]);

  const adminTabs: {
    id: 'materials' | 'live_classes' | 'live_sessions' | 'streaming' | 'ai_manager' | 'reorder' | 'keys' | 'backup';
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'materials', label: 'Add Material', icon: <Plus className="w-4 h-4" /> },
    { id: 'streaming', label: 'Streaming Engine', icon: <CloudLightning className="w-4 h-4" /> },
    { id: 'live_sessions', label: 'Live Devices', icon: <MonitorSmartphone className="w-4 h-4" /> },
    { id: 'live_classes', label: 'Live Classes', icon: <Radio className="w-4 h-4" /> },
    { id: 'ai_manager', label: 'AI Manager', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'reorder', label: 'Manage & Sort', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'keys', label: 'Access Codes', icon: <Key className="w-4 h-4" /> },
    { id: 'backup', label: 'Backup & Sync', icon: <Database className="w-4 h-4" /> }
  ];

  return (
    <div className="space-y-6 pb-20 md:pb-12 max-w-6xl mx-auto select-none">
      {/* 1. Top Profile & Navigation Bar */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FLUID_SPRING}
        className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 relative">
            <button
              type="button"
              onClick={() => setIsAvatarMenuOpen((prev) => !prev)}
              className="group no-liquid relative cursor-pointer focus:outline-none rounded-2xl focus-visible:ring-2 focus-visible:ring-sky-500"
              title="Change Admin Profile Picture"
            >
              <AdminCustomAvatar
                variant={avatarVariant}
                size="lg"
                className="group-hover:border-sky-400 transition"
              />
              <span className="mt-1 block text-[10px] font-bold text-sky-600 dark:text-sky-400 text-center">
                Edit DP
              </span>
            </button>

            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#14171F] dark:text-[#F2F4F8] tracking-tight">
                Admin Panel
              </h1>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                {studyMaterials.length} lessons saved
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{isFirebaseConnected ? 'Cloud connected' : 'Saving locally'}</span>
              </p>
            </div>

            {isAvatarMenuOpen && (
              <div className="absolute left-0 top-full mt-2 z-30 rounded-[22px] liquid-glass-modal p-3.5 w-72 max-w-[calc(100vw-2.5rem)]">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Choose Profile Picture
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAvatarMenuOpen(false)}
                    className="no-liquid text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {ADMIN_AVATAR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectAvatar(opt.id)}
                      className={`flex flex-col items-center gap-1 p-1.5 rounded-[14px] border transition cursor-pointer ${
                        avatarVariant === opt.id
                          ? 'border-sky-500 bg-sky-500/12'
                          : 'liquid-acrylic-tile'
                      }`}
                    >
                      <AdminCustomAvatar variant={opt.id} size="sm" />
                      <span className="text-[10px] font-bold text-[#14171F] dark:text-[#F2F4F8]">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center shrink-0">
            {/* Admin UI Mode Power Switcher (Varom UI vs Old UI) */}
            <div className="inline-flex items-center gap-1 p-1 rounded-full liquid-acrylic-bar border border-black/10 dark:border-white/15">
              <button
                type="button"
                onClick={() => completeOnboardingChoice('varom')}
                className={`inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                  uiMode === 'varom'
                    ? 'bg-[#1A73E8] text-white shadow-sm'
                    : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white'
                }`}
              >
                {uiProfileImgFailed.varom ? (
                  <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[10px] font-black flex items-center justify-center border border-white/50">
                    V
                  </span>
                ) : (
                  <img
                    src={varomUiProfileImg}
                    alt="Varom UI"
                    draggable={false}
                    onError={() => setUiProfileImgFailed((p) => ({ ...p, varom: true }))}
                    className="w-5 h-5 rounded-full object-cover border border-white/50 pointer-events-none select-none"
                  />
                )}
                <span>Varom UI</span>
              </button>
              <button
                type="button"
                onClick={() => completeOnboardingChoice('old')}
                className={`inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                  uiMode === 'old'
                    ? 'bg-emerald-500 text-black shadow-[0_0_14px_rgba(16,185,129,0.4)]'
                    : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white'
                }`}
              >
                {uiProfileImgFailed.old ? (
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center border border-emerald-400/50">
                    O
                  </span>
                ) : (
                  <img
                    src={oldUiProfileImg}
                    alt="Old UI"
                    draggable={false}
                    onError={() => setUiProfileImgFailed((p) => ({ ...p, old: true }))}
                    className="w-5 h-5 rounded-full object-cover border border-emerald-400/50 pointer-events-none select-none"
                  />
                )}
                <span>Old UI</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSwitchToLiveMode}
              className="liquid-btn flex items-center gap-1.5 px-4 py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              <ArrowLeft className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Back to App</span>
            </button>

            <button
              type="button"
              onClick={() => {
                logoutAdmin();
                onSwitchToLiveMode();
              }}
              className="liquid-btn flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-rose-500/30 bg-rose-500/12 hover:bg-rose-500/20 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        {/* Liquid Droplet Admin Tab Bar */}
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
          <ElasticScrollRow>
            <nav
              aria-label="Admin sections"
              className="inline-flex items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar"
            >
              {adminTabs.map((tab) => {
                const isActive = activeAdminTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveAdminTab(tab.id);
                      playSound('pop', soundEnabled);
                    }}
                    className={`nav-segment-btn relative z-10 px-4 py-2 rounded-full text-xs font-semibold transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[40px] ${
                      isActive
                        ? 'text-white'
                        : 'text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="admin-droplet-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                        className={`absolute inset-0 rounded-full -z-10 ${
                          tab.id === 'live_classes'
                            ? 'bg-gradient-to-r from-rose-500 to-pink-500 shadow-sm'
                            : 'bg-gradient-to-r from-sky-500 to-cyan-500 shadow-sm'
                        }`}
                      />
                    )}
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </ElasticScrollRow>
        </div>
      </motion.div>

      {/* TAB 1: ADD MATERIAL */}
      {activeAdminTab === 'materials' && (
        <div className="space-y-6">
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-6">
            <div className="border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
              <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Add New Lesson or File
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                Pick a subject and folder, paste your link, and click save.
              </p>
            </div>

            <form onSubmit={handleAddMaterial} className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                  Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Example: Light Chapter - Part 1"
                  className="w-full rounded-full liquid-acrylic-input px-4 py-3 text-sm text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Subject *</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {subjects.map((sub) => {
                    const isSelected = newSubjectId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          setNewSubjectId(sub.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`flex items-center justify-between gap-2 px-4 py-3 rounded-full border text-left transition cursor-pointer min-h-[44px] ${
                          isSelected
                            ? 'bg-sky-500/14 border-sky-500/45 text-sky-700 dark:text-sky-300'
                            : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                        }`}
                      >
                        <span className="text-xs font-bold truncate">{sub.title}</span>
                        {isSelected && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Folder *
                  </label>
                  <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                    {folderAvailabilityHint}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {availableSubFolders.map((sf) => {
                    const isSelected = newSubFolderId === sf.id;
                    return (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => {
                          setNewSubFolderId(sf.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`flex items-center justify-between gap-2 px-4 py-3 rounded-full border text-left transition cursor-pointer min-h-[44px] ${
                          isSelected
                            ? 'bg-sky-500/14 border-sky-500/45 text-sky-700 dark:text-sky-300'
                            : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {sf.id === 'lecture' ? (
                            <FolderOpen className="w-4 h-4 text-sky-500 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                          )}
                          <span className="text-xs font-bold truncate">
                            {newSubjectId === 'exclusive_content' && sf.id === 'lecture' ? 'Resources' : sf.title}
                          </span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {newSubjectId === 'exclusive_content' && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    Exclusive Category Folder *
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['corn', 'leaks'] as const).map((cat) => {
                      const isSelected = newCategoryFolderId === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setNewCategoryFolderId(cat);
                            playSound('pop', soundEnabled);
                          }}
                          className={`flex items-center justify-between gap-2 px-5 py-3 rounded-full border text-left transition cursor-pointer min-h-[44px] ${
                            isSelected
                              ? 'bg-pink-500/14 border-pink-500/45 text-pink-700 dark:text-pink-300'
                              : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                          }`}
                        >
                          <span className="text-xs font-bold uppercase tracking-wider">
                            {cat === 'corn' ? 'Porn' : 'Leaks'}
                          </span>
                          {isSelected && <Check className="w-4 h-4 text-pink-500 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    Resource Link (or Upload File from Device) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="file"
                    ref={directFileUploadInputRef}
                    accept="video/*,image/*,application/pdf,.mp4,.webm,.mov,.pdf,.jpg,.jpeg,.png"
                    onChange={handleDirectDeviceFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => directFileUploadInputRef.current?.click()}
                    disabled={isUploadingDeviceFile}
                    className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isUploadingDeviceFile
                        ? `Uploading (${deviceUploadPct}%)...`
                        : 'Upload File from Device'}
                    </span>
                  </button>
                </div>

                <input
                  type="text"
                  required={!newThumbnailUrl || newSubFolderId !== 'photos'}
                  value={newUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewUrl(val);
                    const autoThumb = getAutoLectureThumbnail(val);
                    if (
                      autoThumb &&
                      (!newThumbnailUrl ||
                        newThumbnailUrl.includes('drive.google.com/thumbnail') ||
                        newThumbnailUrl.includes('img.youtube.com'))
                    ) {
                      setNewThumbnailUrl(autoThumb);
                    }
                  }}
                  placeholder="Paste Video, PDF, or Image link"
                  className={`w-full rounded-full liquid-acrylic-input px-4 py-3 text-xs text-[#14171F] dark:text-[#F2F4F8] font-mono placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:outline-none min-h-[44px] ${
                    newUrlAnalysis.isDuplicate
                      ? 'border-amber-500/70 focus:ring-amber-500/40'
                      : 'focus:ring-sky-500/35'
                  }`}
                />

                <DuplicateLinkAlertBanner
                  analysis={newUrlAnalysis}
                  variant={uiMode === 'old' ? 'old' : 'adaptive'}
                  allowDuplicateOverride={allowDuplicateAdd}
                  onToggleAllowDuplicate={setAllowDuplicateAdd}
                  onClearLink={() => {
                    setNewUrl('');
                    setAllowDuplicateAdd(false);
                  }}
                  onInspectMatch={handleInspectExistingMatch}
                  inspectButtonLabel="Show in List"
                />

                {isUploadingDeviceFile && deviceUploadStatus && (
                  <div className="p-3 rounded-[16px] bg-sky-500/12 border border-sky-500/30 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono font-bold text-sky-700 dark:text-sky-300">
                      <span>{deviceUploadStatus}</span>
                      <span>{deviceUploadPct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-200"
                        style={{ width: `${Math.max(5, deviceUploadPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                {uploadedDeviceFileName && !isUploadingDeviceFile && (
                  <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    ✓ Cloud file ready: {uploadedDeviceFileName}
                  </p>
                )}
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Cover Photo (Optional)
                  </label>
                  <span className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                    Shown only on this lesson
                  </span>
                </div>

                <input
                  type="file"
                  ref={lectureDpInputRef}
                  accept="image/*"
                  onChange={(e) => handleImageFileSelect(e, false)}
                  className="hidden"
                />

                {newThumbnailUrl ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-[18px] liquid-acrylic-tile">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={newThumbnailUrl}
                        alt="Cover preview"
                        className="w-12 h-12 rounded-[12px] object-cover border border-black/10 dark:border-white/15 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
                          Photo added
                        </p>
                        <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] truncate">
                          Ready to save with this lesson
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => lectureDpInputRef.current?.click()}
                        className="liquid-btn px-3.5 py-1.5 rounded-full liquid-acrylic-tile text-xs font-bold cursor-pointer min-h-[36px]"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewThumbnailUrl('')}
                        className="liquid-btn p-2 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 cursor-pointer"
                        title="Remove photo"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => lectureDpInputRef.current?.click()}
                    className="liquid-btn w-full flex items-center justify-center gap-2 py-3.5 px-5 rounded-full border border-dashed border-black/20 dark:border-white/25 hover:border-sky-500 liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer min-h-[48px]"
                  >
                    <UploadCloud className="w-4 h-4 text-sky-500" />
                    <span>Choose Photo from Device</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    Chapter Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={newChapter}
                    onChange={(e) => setNewChapter(e.target.value)}
                    placeholder="Example: Chapter 1"
                    className="w-full rounded-full liquid-acrylic-input px-4 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[44px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    Size or Length (Optional)
                  </label>
                  <input
                    type="text"
                    value={newSize}
                    onChange={(e) => setNewSize(e.target.value)}
                    placeholder="Example: 2 MB or 45 Min"
                    className="w-full rounded-full liquid-acrylic-input px-4 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[44px]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="liquid-btn w-full flex items-center justify-center gap-2 py-3.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-sm font-bold shadow-lg shadow-sky-500/20 cursor-pointer disabled:opacity-50 min-h-[48px]"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{isSubmitting ? 'Saving Lesson...' : 'Save Lesson'}</span>
              </button>
            </form>
          </div>

          <div
            ref={savedLessonsSectionRef}
            className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Saved Lessons ({studyMaterials.length})
              </h3>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={materialsSearch}
                  onChange={(e) => setMaterialsSearch(e.target.value)}
                  placeholder="Search saved lessons..."
                  className="w-full rounded-full liquid-acrylic-input pl-9 pr-8 py-2 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[40px]"
                />
                {materialsSearch && (
                  <button
                    type="button"
                    onClick={() => setMaterialsSearch('')}
                    className="no-liquid absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6275] hover:text-[#14171F] dark:text-[#9AA3B8] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <input
              type="file"
              ref={editDpInputRef}
              accept="image/*"
              onChange={(e) => handleImageFileSelect(e, true)}
              className="hidden"
            />

            {filteredExistingMaterials.length === 0 ? (
              <div className="p-8 rounded-[18px] liquid-acrylic-tile text-center">
                <p className="text-sm text-[#14171F] dark:text-[#F2F4F8] font-semibold">
                  No lessons saved yet.
                </p>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                  Add your first lesson using the form above.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] max-h-[420px] overflow-y-auto pr-1">
                {filteredExistingMaterials.map((mat) => {
                  const isEditingStream = editingStreamMatId === mat.id;
                  return (
                    <div
                      key={mat.id}
                      className="py-3 px-2 rounded-[14px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex items-center gap-3">
                          {mat.thumbnailUrl ? (
                            <img
                              src={mat.thumbnailUrl}
                              alt={mat.title}
                              className="w-10 h-10 rounded-[12px] object-cover border border-black/10 dark:border-white/15 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-[12px] bg-rose-500/15 border border-rose-500/25 flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-400">
                              <FileText className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                              {mat.title}
                            </p>
                            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] truncate flex flex-wrap items-center gap-1.5">
                              <span>
                                {mat.subjectId} / {mat.subFolderId || 'notes'}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingStream) {
                                setEditingStreamMatId(null);
                              } else {
                                setEditingStreamMatId(mat.id);
                                setEditPrimaryUrl(mat.driveUrl || mat.pdfUrl || '');
                              }
                            }}
                            className={`liquid-btn p-2 rounded-full liquid-acrylic-tile cursor-pointer min-h-[36px] ${
                              isEditingStream
                                ? 'text-sky-600 dark:text-sky-300 ring-1 ring-sky-500/50'
                                : 'text-sky-600 dark:text-sky-400'
                            }`}
                            title="Edit resource link"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingMaterialForDp(mat);
                              editDpInputRef.current?.click();
                            }}
                            className="liquid-btn p-2 rounded-full liquid-acrylic-tile text-amber-600 dark:text-amber-300 cursor-pointer min-h-[36px]"
                            title="Change cover photo"
                          >
                            <ImageIcon className="w-4 h-4" />
                          </button>

                          {confirmDeleteMaterialId === mat.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                deleteStudyMaterial(mat.id);
                                setConfirmDeleteMaterialId(null);
                                showToast('Lesson removed.', 'info');
                              }}
                              className="liquid-btn px-3 py-1.5 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer flex items-center gap-1 min-h-[36px]"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMaterialId(mat.id)}
                              className="liquid-btn p-2 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer min-h-[36px]"
                              title="Delete lesson"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditingStream && (
                        <div className="p-3 rounded-[16px] bg-black/[0.04] dark:bg-white/[0.04] border border-black/10 dark:border-white/10 space-y-2.5">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-[#14171F] dark:text-[#F2F4F8]">
                              Resource URL (Video, PDF, or Image)
                            </label>
                            <input
                              type="text"
                              value={editPrimaryUrl}
                              onChange={(e) => setEditPrimaryUrl(e.target.value)}
                              className="w-full rounded-full liquid-acrylic-input px-3.5 py-2 text-xs font-mono text-[#14171F] dark:text-[#F2F4F8] focus:outline-none"
                            />
                          </div>
                          {editUrlAnalysis && editUrlAnalysis.isDuplicate && (
                            <DuplicateLinkAlertBanner
                              analysis={editUrlAnalysis}
                              variant={uiMode === 'old' ? 'old' : 'adaptive'}
                              compact
                              showFreshConfirmation={false}
                            />
                          )}
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingStreamMatId(null)}
                              className="liquid-btn px-3 py-1.5 rounded-full liquid-acrylic-tile text-xs font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const trimmedPrimary = editPrimaryUrl.trim();
                                if (!trimmedPrimary) {
                                  showToast('Resource URL cannot be empty.', 'error');
                                  return;
                                }
                                await updateStudyMaterial(mat.id, {
                                  driveUrl: trimmedPrimary
                                });
                                setEditingStreamMatId(null);
                              }}
                              className="liquid-btn px-4 py-1.5 rounded-full bg-sky-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>Save Link</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE CLASSES */}
      {activeAdminTab === 'live_classes' && (
        <AdminLiveClassesManager
          subjects={subjects}
          soundEnabled={soundEnabled}
          hapticsEnabled={hapticsEnabled}
          showToast={showToast}
        />
      )}

      {/* TAB 2B: LIVE USER SESSIONS & DEVICES MONITOR */}
      {activeAdminTab === 'live_sessions' && <AdminLiveSessionsPanel />}

      {/* TAB 2C: STREAMING ENGINE (CLOUDFLARE WORKER URL & SETUP GUIDE) */}
      {activeAdminTab === 'streaming' && <AdminStreamingSettingsPanel />}

      {/* TAB 3: MANAGE & SORT */}
      {activeAdminTab === 'reorder' && (
        <div className="space-y-5">
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Change Order or Remove Lessons
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                Pick a subject and folder below, then move items up or down.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                1. Pick Subject
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {subjects.map((sub) => {
                  const isSelected = filterSubject === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setFilterSubject(sub.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`px-4 py-2.5 rounded-full border text-left text-xs font-bold transition cursor-pointer truncate min-h-[42px] ${
                        isSelected
                          ? 'bg-sky-500/14 border-sky-500/45 text-sky-700 dark:text-sky-300'
                          : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                      }`}
                    >
                      {sub.title}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                2. Pick Folder
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {reorderAvailableSubFolders.map((sf) => {
                  const isSelected = filterSubFolder === sf.id;
                  return (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => {
                        setFilterSubFolder(sf.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`px-4 py-2.5 rounded-full border text-left text-xs font-bold transition cursor-pointer truncate min-h-[42px] ${
                        isSelected
                          ? 'bg-sky-500/14 border-sky-500/45 text-sky-700 dark:text-sky-300'
                          : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                      }`}
                    >
                      {sf.title}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
              {currentSubjectObj?.title}
              <span className="mx-1.5 text-[#5A6275] dark:text-[#9AA3B8]" aria-hidden="true">/</span>
              {currentSubFolderObj?.title} ({reorderList.length} items)
            </span>

            {hasReorderChanges && (
              <button
                type="button"
                onClick={handleSaveReorder}
                disabled={isPublishingOrder}
                className="liquid-btn flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold cursor-pointer min-h-[42px]"
              >
                <Save className="w-4 h-4" />
                <span>{isPublishingOrder ? 'Saving...' : 'Save New Order'}</span>
              </button>
            )}
          </div>

          <div className="rounded-[26px] liquid-acrylic-card p-4 sm:p-5">
            {reorderList.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                Nothing in this folder yet.
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {reorderList.map((mat, index) => (
                  <div
                    key={mat.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, index)}
                    onDragOver={(e) => handleDragOver(e, index)}
                    onDragEnd={handleDragEnd}
                    className={`py-3 px-2 flex items-center justify-between gap-3 cursor-move rounded-[14px] transition ${
                      draggingIndex === index
                        ? 'opacity-50 bg-sky-500/12'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-mono tabular-nums text-[#5A6275] dark:text-[#9AA3B8] w-6 text-center">
                        {index + 1}
                      </span>
                      <GripVertical className="w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] shrink-0" />

                      {mat.thumbnailUrl ? (
                        <img
                          src={mat.thumbnailUrl}
                          alt={mat.title}
                          className="w-10 h-10 rounded-[12px] object-cover border border-black/10 dark:border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-[12px] bg-rose-500/15 border border-rose-500/25 flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-400">
                          <FileText className="w-4 h-4" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                          {mat.title}
                        </p>
                        <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] truncate">
                          {mat.chapter}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveUp(index)}
                        disabled={index === 0}
                        className="liquid-btn p-2 rounded-full liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] disabled:opacity-30 cursor-pointer"
                        title="Move up"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveDown(index)}
                        disabled={index === reorderList.length - 1}
                        className="liquid-btn p-2 rounded-full liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] disabled:opacity-30 cursor-pointer"
                        title="Move down"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>

                      {confirmDeleteMaterialId === mat.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            deleteStudyMaterial(mat.id);
                            setConfirmDeleteMaterialId(null);
                            showToast('Removed item.', 'info');
                          }}
                          className="liquid-btn px-3 py-1.5 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMaterialId(mat.id)}
                          className="liquid-btn p-2 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3B: DUAL GEMINI AI MANAGER */}
      {activeAdminTab === 'ai_manager' && (
        <div className="space-y-4">
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-sky-500" />
                  <span>Dual Gemini System Manager</span>
                </h2>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                  Coordinated server-side dual-model system managing runtime tuning, diagnostics, and catalog health.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchAiManagerStatus()}
                  disabled={isLoadingAiStatus}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAiStatus ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunAiAudit()}
                  disabled={isRunningAiAudit}
                  className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isRunningAiAudit ? 'Analyzing...' : 'Run Dual-Gemini Audit'}</span>
                </button>
              </div>
            </div>

            {/* Model A & Model B Live Status Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-[20px] liquid-acrylic-tile space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    Model A · Fast Triage
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-500/15 text-sky-600 dark:text-sky-300">
                    {aiStatusData?.models.triage.id || 'gemini-3.1-flash-lite'}
                  </span>
                </div>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                  {aiStatusData?.models.triage.role ||
                    'Fast Triage, Telemetry Classification & Anomaly Detection'}
                </p>
                <div className="pt-1 flex items-center gap-4 text-xs font-mono font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  <span>Calls: {aiStatusData?.models.triage.calls ?? 0}</span>
                  <span>Avg: {aiStatusData?.models.triage.avgLatencyMs ?? 0}ms</span>
                </div>
              </div>

              <div className="p-4 rounded-[20px] liquid-acrylic-tile space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Model B · Deep Orchestrator
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                    {aiStatusData?.models.orchestrator.id || 'gemini-4-hydrogen'}
                  </span>
                </div>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                  {aiStatusData?.models.orchestrator.role ||
                    'Deep Runtime Orchestration, Glitch Remediation & System Health Planning'}
                </p>
                <div className="pt-1 flex items-center gap-4 text-xs font-mono font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  <span>Calls: {aiStatusData?.models.orchestrator.calls ?? 0}</span>
                  <span>Avg: {aiStatusData?.models.orchestrator.avgLatencyMs ?? 0}ms</span>
                </div>
              </div>
            </div>

            {/* AI Runtime & Catalog Telemetry */}
            <div className="p-4 rounded-[20px] liquid-acrylic-tile space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>AI Runtime &amp; Catalog Telemetry</span>
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    aiStatusData?.configured
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {aiStatusData?.configured ? 'Dual Gemini Active' : 'Check Settings > Secrets'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-[10px] text-[#5A6275] dark:text-[#9AA3B8]">Total AI Calls</p>
                  <p className="font-mono font-extrabold text-sm text-[#14171F] dark:text-[#F2F4F8]">
                    {(aiStatusData?.models.triage.calls ?? 0) + (aiStatusData?.models.orchestrator.calls ?? 0)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-[10px] text-[#5A6275] dark:text-[#9AA3B8]">AI Cache Hits</p>
                  <p className="font-mono font-extrabold text-sm text-[#14171F] dark:text-[#F2F4F8]">
                    {aiStatusData?.cacheHits ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-[10px] text-[#5A6275] dark:text-[#9AA3B8]">Saved Materials</p>
                  <p className="font-mono font-extrabold text-sm text-[#14171F] dark:text-[#F2F4F8]">
                    {studyMaterials.length}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <p className="text-[10px] text-[#5A6275] dark:text-[#9AA3B8]">Total Failures</p>
                  <p className="font-mono font-extrabold text-sm text-[#14171F] dark:text-[#F2F4F8]">
                    {aiStatusData?.totalFailures ?? 0}
                  </p>
                </div>
              </div>
            </div>

            {/* Real Upstream / Config Error Propagation */}
            {(aiAuditError || aiStatusData?.lastError) && (
              <div className="p-4 rounded-[18px] border border-amber-500/35 bg-amber-500/10 text-xs space-y-1">
                <p className="font-extrabold text-amber-700 dark:text-amber-300">
                  Gemini API Notice
                </p>
                <p className="text-[#14171F] dark:text-[#F2F4F8]">
                  {aiAuditError || aiStatusData?.lastError?.message}
                </p>
              </div>
            )}

            {/* Live Dual-Gemini Audit Output */}
            {aiAuditResult && (
              <div className="p-4 rounded-[20px] border border-sky-500/30 bg-sky-500/8 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                    Dual-Model Health Report ({aiAuditResult.overallHealth.toUpperCase()})
                  </span>
                  <span className="font-mono text-[10px] text-sky-600 dark:text-sky-300">
                    {aiAuditResult.modelsUsed.join(' + ')}
                  </span>
                </div>
                <p className="text-[#14171F] dark:text-[#F2F4F8] leading-relaxed">
                  <strong>Triage:</strong> {aiAuditResult.triageModelSummary}
                </p>
                <p className="text-[#14171F] dark:text-[#F2F4F8] leading-relaxed">
                  <strong>Orchestrator:</strong> {aiAuditResult.orchestratorModelAnalysis}
                </p>
                <p className="text-emerald-700 dark:text-emerald-300 font-semibold">
                  <strong>Catalog Readiness:</strong> {aiAuditResult.driveBypassReadiness}
                </p>
                {aiAuditResult.recommendedActions.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-[#5A6275] dark:text-[#9AA3B8]">
                    {aiAuditResult.recommendedActions.map((act, i) => (
                      <li key={i}>{act}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ACCESS CODES */}
      {activeAdminTab === 'keys' && (
        <AdminKeysPanel
          soundEnabled={soundEnabled}
          hapticsEnabled={hapticsEnabled}
          showToast={showToast}
        />
      )}

      {/* TAB 5: BACKUP & SYNC */}
      {activeAdminTab === 'backup' && (
        <div className="space-y-4">
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Cloud Sync &amp; File Backup
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                Save your lessons online, recover files if browser storage clears, or download a backup copy.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-[20px] liquid-acrylic-tile flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Save All Lessons Online
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 leading-relaxed">
                    Push all lessons you added on this device to the online database so students see them right away.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleBroadcast}
                  disabled={isBroadcasting}
                  className="liquid-btn w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{isBroadcasting ? 'Saving...' : 'Save to Cloud'}</span>
                </button>
              </div>

              <div className="p-4 rounded-[20px] liquid-acrylic-tile flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Recover Lost Files
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 leading-relaxed">
                    Bring back lessons if your browser storage cleared. Items you deleted by hand stay deleted.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRestoreAutoErased}
                  disabled={isRestoring}
                  className="liquid-btn w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                >
                  <RotateCcw className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
                  <span>{isRestoring ? 'Recovering...' : 'Recover Files'}</span>
                </button>
              </div>

              <div className="p-4 rounded-[20px] liquid-acrylic-tile flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Backup File (.JSON)
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 leading-relaxed">
                    Download a copy of all lessons to your phone or computer, or restore from a saved copy.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const json = exportBackupJson();
                        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const stamp = new Date().toISOString().slice(0, 10);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = `study-alpha-pro-backup-${stamp}.json`;
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                        showToast('Backup JSON downloaded!', 'success');
                      } catch {
                        showToast('Failed to export backup file.', 'error');
                      }
                    }}
                    className="liquid-btn flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full liquid-acrylic-card text-[#14171F] dark:text-[#F2F4F8] text-xs font-bold cursor-pointer min-h-[44px]"
                  >
                    <Download className="w-4 h-4 text-sky-500" />
                    <span>Download</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="liquid-btn flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full liquid-acrylic-card text-[#14171F] dark:text-[#F2F4F8] text-xs font-bold cursor-pointer min-h-[44px]"
                  >
                    <Upload className="w-4 h-4 text-emerald-500" />
                    <span>Import</span>
                  </button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImportBackup}
                    accept=".json"
                    className="hidden"
                  />
                </div>
              </div>

              <div className="p-4 rounded-[20px] liquid-acrylic-tile flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Reload Starter Library
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 leading-relaxed">
                    Reset folders back to the default setup across all subjects.
                  </p>
                </div>
                {!confirmResetLibrary ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetLibrary(true)}
                    disabled={isResettingLibrary}
                    className="liquid-btn w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer min-h-[44px]"
                  >
                    <Database className="w-4 h-4" />
                    <span>{isResettingLibrary ? 'Reloading...' : 'Reload Folders'}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetToDefaultLibrary}
                      className="liquid-btn flex-1 py-2.5 rounded-full bg-amber-500 text-white text-xs font-bold cursor-pointer min-h-[44px]"
                    >
                      Confirm Reload
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetLibrary(false)}
                      className="liquid-btn px-4 py-2.5 rounded-full liquid-acrylic-card text-[#5A6275] dark:text-[#9AA3B8] text-xs font-bold cursor-pointer min-h-[44px]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              <div className="p-4 rounded-[20px] liquid-acrylic-tile flex flex-col justify-between gap-4 md:col-span-2">
                <div>
                  <h3 className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
                    Firebase Management · Delete Today&apos;s UI &amp; Sign-In Data
                  </h3>
                  <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1 leading-relaxed">
                    Removes only today&apos;s signed-in user accounts and UI selection records (Old UI / Varom UI) from Firebase so the web app starts completely new for everyone. Study files remain untouched.
                  </p>
                  {!isPrimaryAdminGoogleSignedIn && (
                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-2">
                      Requires Admin Google Sign-In ({PRIMARY_ADMIN_EMAIL}) to read or clear cloud user records.
                    </p>
                  )}
                  {todaySummary && (
                    <p className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400 mt-2">
                      Today in Firebase: {todaySummary.users} sign-ins · {todaySummary.decisions} UI choices
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {!isPrimaryAdminGoogleSignedIn && (
                    <button
                      type="button"
                      onClick={signInWithGoogle}
                      disabled={authLoading}
                      className="liquid-btn px-4 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 min-h-[44px]"
                    >
                      {authLoading ? 'Signing in...' : 'Sign in with Admin Google Account'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCheckTodayRecords}
                    disabled={isCheckingToday || isClearingToday}
                    className="liquid-btn px-4 py-2.5 rounded-full liquid-acrylic-card text-[#14171F] dark:text-[#F2F4F8] text-xs font-bold cursor-pointer min-h-[44px]"
                  >
                    {isCheckingToday ? 'Checking Firebase...' : "Check Today's Records"}
                  </button>

                  {!confirmClearToday ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isPrimaryAdminGoogleSignedIn) {
                          showToast(
                            `Sign in with Admin Google account (${PRIMARY_ADMIN_EMAIL}) first to delete today records.`,
                            'info'
                          );
                          return;
                        }
                        setConfirmClearToday(true);
                      }}
                      disabled={isClearingToday}
                      className="liquid-btn flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer min-h-[44px]"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Today&apos;s Sign-Ins &amp; UI Choices</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDeleteTodayRecords}
                        disabled={isClearingToday}
                        className="liquid-btn px-4 py-2.5 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer min-h-[44px]"
                      >
                        {isClearingToday ? 'Deleting...' : "Confirm Delete Today's Data"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearToday(false)}
                        disabled={isClearingToday}
                        className="liquid-btn px-4 py-2.5 rounded-full liquid-acrylic-card text-[#5A6275] dark:text-[#9AA3B8] text-xs font-bold cursor-pointer min-h-[44px]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
