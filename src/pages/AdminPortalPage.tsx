import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { CustomFolderKind, StudyMaterial } from '../types';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import {
  UploadCloud,
  Download,
  RotateCcw,
  Plus,
  Trash2,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  ChevronsUp,
  ChevronsDown,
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
  FolderPlus,
  SlidersHorizontal,
  MonitorSmartphone,
  Sparkles,
  RefreshCw,
  ShieldCheck,
  CloudLightning,
  PowerOff,
  Clock,
  ChevronRight,
  Layers,
  PlayCircle,
  BookOpen,
  FileJson,
  Wand2,
  MessageSquare
} from 'lucide-react';
import { AdminBulkJsonImportModal } from '../components/AdminBulkJsonImportModal';
import { AdminYukiChatsPanel } from '../components/AdminYukiChatsPanel';
import { AdminAiNotepadUploader } from '../components/AdminAiNotepadUploader';
import {
  AdminLiveClassesManager,
  LiveClassVoicePrefill
} from '../components/AdminLiveClassesManager';
import {
  AdminVoiceAssistantBar,
  AdminVoiceCatalogTarget,
  AdminVoiceSelectionResult
} from '../components/AdminVoiceAssistantBar';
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
import { fetchApiWithFallback } from '../utils/liveVoiceClient';
import {
  extractDriveFileId,
  extractYouTubeId,
  getYouTubeThumbnail,
  resolveMediaUrl,
  sanitizeInputUrl
} from '../utils/driveUtils';
import {
  fetchTodayAuthAndUiRecords,
  deleteTodayAuthAndUiRecords,
  PRIMARY_ADMIN_EMAIL
} from '../services/authAndDeviceService';

interface AdminPortalPageProps {
  onSwitchToLiveMode: () => void;
}

const AVATAR_STORAGE_KEY = 'study_alpha_admin_dp_variant';
const ADMIN_RECENT_DESTS_KEY = 'study_alpha_admin_recent_dests_v1';
const FLUID_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };

type AdminBatchCategoryKey =
  | 'aarambh'
  | 'udaan'
  | 'p45'
  | 'abhay'
  | 'partner'
  | 'exclusive'
  | 'custom';

interface AdminRecentDestination {
  batchKey: AdminBatchCategoryKey;
  subjectId: string;
  subFolderId: string;
  exclusiveCategory?: 'corn' | 'leaks';
  label: string;
}

const AARAMBH_SUBJECT_IDS = new Set([
  'math',
  'physics',
  'chemistry',
  'biology',
  'english',
  'hindi',
  'hindi_b',
  'sanskrit',
  'sst',
  'it',
  'marathon'
]);

const BATCH_CATEGORY_META: Array<{
  key: AdminBatchCategoryKey;
  label: string;
  shortLabel: string;
  accentActive: string;
  dotColor: string;
}> = [
  {
    key: 'aarambh',
    label: 'Aarambh Batch',
    shortLabel: 'Aarambh',
    accentActive: 'bg-sky-500/16 border-sky-500/55 text-sky-700 dark:text-sky-300',
    dotColor: 'bg-sky-500'
  },
  {
    key: 'udaan',
    label: 'Udaan Batch',
    shortLabel: 'Udaan',
    accentActive: 'bg-indigo-500/16 border-indigo-500/55 text-indigo-700 dark:text-indigo-300',
    dotColor: 'bg-indigo-500'
  },
  {
    key: 'p45',
    label: 'Project 45',
    shortLabel: 'Project 45',
    accentActive: 'bg-orange-500/16 border-orange-500/55 text-orange-700 dark:text-orange-300',
    dotColor: 'bg-orange-500'
  },
  {
    key: 'abhay',
    label: 'Abhay Batch',
    shortLabel: 'Abhay',
    accentActive: 'bg-emerald-500/16 border-emerald-500/55 text-emerald-700 dark:text-emerald-300',
    dotColor: 'bg-emerald-500'
  },
  {
    key: 'partner',
    label: 'Partner & MPS',
    shortLabel: 'Partner / MPS',
    accentActive: 'bg-amber-500/16 border-amber-500/55 text-amber-700 dark:text-amber-300',
    dotColor: 'bg-amber-500'
  },
  {
    key: 'exclusive',
    label: 'Exclusive',
    shortLabel: 'Exclusive',
    accentActive: 'bg-pink-500/16 border-pink-500/55 text-pink-700 dark:text-pink-300',
    dotColor: 'bg-pink-500'
  },
  {
    key: 'custom',
    label: 'Custom Folders',
    shortLabel: 'Custom',
    accentActive: 'bg-violet-500/16 border-violet-500/55 text-violet-700 dark:text-violet-300',
    dotColor: 'bg-violet-500'
  }
];

const SUBFOLDER_HINT_LABELS: Record<string, string> = {
  lecture: 'Video Class',
  notes: 'PDF Notes',
  dpp: 'Daily Practice',
  module: 'Study Module',
  acp: 'Adv. Problems',
  test: 'Exam / Test',
  qna: 'Q & A Set',
  sample_papers: 'Sample Paper',
  photos: 'Photos / Diagrams'
};

function classifyTargetBatch(
  id: string,
  isCustom = false
): { batchKey: AdminBatchCategoryKey; batchLabel: string; baseSubjectKey: string } {
  const key = (id || '').toLowerCase();
  if (isCustom) {
    return { batchKey: 'custom', batchLabel: 'Custom Folders', baseSubjectKey: key };
  }
  if (AARAMBH_SUBJECT_IDS.has(key)) {
    return { batchKey: 'aarambh', batchLabel: 'Aarambh Batch', baseSubjectKey: key };
  }
  if (key.startsWith('udaan_')) {
    return {
      batchKey: 'udaan',
      batchLabel: 'Udaan Batch',
      baseSubjectKey: key.replace(/^udaan_/, '')
    };
  }
  if (key.startsWith('p45_')) {
    return {
      batchKey: 'p45',
      batchLabel: 'Project 45',
      baseSubjectKey: key.replace(/^p45_/, '')
    };
  }
  if (key.startsWith('abhay_')) {
    return {
      batchKey: 'abhay',
      batchLabel: 'Abhay Batch',
      baseSubjectKey: key.replace(/^abhay_/, '')
    };
  }
  if (key.startsWith('exclusive_')) {
    return { batchKey: 'exclusive', batchLabel: 'Exclusive Content', baseSubjectKey: key };
  }
  return { batchKey: 'partner', batchLabel: 'Partner & MPS', baseSubjectKey: key };
}

function loadRecentDestinations(): AdminRecentDestination[] {
  try {
    const raw = localStorage.getItem(ADMIN_RECENT_DESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.subjectId === 'string' && typeof item.subFolderId === 'string')
      .slice(0, 4);
  } catch {
    return [];
  }
}

function extractAutoLectureDpFromUrl(rawUrl: string): string {
  const url = sanitizeInputUrl(rawUrl);
  if (!url) return '';
  if (/\.(jpg|jpeg|png|webp|gif|avif)(?:$|[?#])/i.test(url)) {
    return url;
  }
  const ytThumb = getYouTubeThumbnail(url, 'hq');
  if (ytThumb) {
    return ytThumb;
  }
  const driveId = extractDriveFileId(url);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`;
  }
  return '';
}

function compressImageFileToBase64(file: File, maxDim = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) {
        reject(new Error('Empty image data'));
        return;
      }
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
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
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ onSwitchToLiveMode }) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    createStudyMaterial,
    bulkCreateStudyMaterials,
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
    signInWithGoogle,
    saProKeyCodeRequired,
    setSaProKeyCodeRequired,
    lightsOutEnabled,
    setLightsOutEnabled,
    customFolders,
    folderDpOverrides,
    createCustomFolderLive,
    updateFolderDpLive,
    deleteCustomFolderLive
  } = useStudy();

  const isPrimaryAdminGoogleSignedIn = Boolean(
    authUser &&
      authUser.emailVerified &&
      authUser.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL
  );

  const [activeAdminTab, setActiveAdminTab] = useState<
    | 'materials'
    | 'ai_notepad'
    | 'folders'
    | 'reorder'
    | 'live_classes'
    | 'live_sessions'
    | 'yuki_chats'
    | 'streaming'
    | 'ai_manager'
    | 'keys'
    | 'backup'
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
  const [isTogglingSaProKey, setIsTogglingSaProKey] = useState(false);
  const [isTogglingLightsOut, setIsTogglingLightsOut] = useState(false);

  const handleQuickToggleSaProKey = async () => {
    if (isTogglingSaProKey) return;
    const nextValue = !saProKeyCodeRequired;
    setIsTogglingSaProKey(true);
    playSound('click', soundEnabled);
    try {
      const res = await setSaProKeyCodeRequired(nextValue);
      if (res.ok) {
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        showToast(
          nextValue
            ? 'Live SA-PRO keycode requirement is now ON.'
            : 'Live SA-PRO keycode requirement is now OFF (SA-PRO only).',
          'success'
        );
      } else {
        showToast(res.error || 'Could not update SA-PRO keycode setting.', 'error');
      }
    } catch {
      showToast('Could not update SA-PRO keycode setting.', 'error');
    } finally {
      setIsTogglingSaProKey(false);
    }
  };

  const handleQuickToggleLightsOut = async () => {
    if (isTogglingLightsOut) return;
    const nextValue = !lightsOutEnabled;
    setIsTogglingLightsOut(true);
    playSound('click', soundEnabled);
    try {
      const res = await setLightsOutEnabled(nextValue);
      if (res.ok) {
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        showToast(
          nextValue
            ? 'Lights Out is ON — Website is now shut down for users (Admins only).'
            : 'Lights Out is OFF — Website is now live for all users.',
          'success'
        );
      } else {
        showToast(res.error || 'Could not update Lights Out mode.', 'error');
      }
    } catch {
      showToast('Could not update Lights Out mode.', 'error');
    } finally {
      setIsTogglingLightsOut(false);
    }
  };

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
    let timer: number | null = null;
    try {
      const controller = new AbortController();
      timer = window.setTimeout(() => controller.abort(), 8000);
      const resp = await fetchApiWithFallback('/api/ai/manager-status', {
        signal: controller.signal
      }, { perOriginTimeoutMs: 4500 });
      window.clearTimeout(timer);
      timer = null;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && ct.includes('application/json')) {
        const data = await resp.json();
        setAiStatusData(data);
      }
    } catch {
      if (timer !== null) window.clearTimeout(timer);
    } finally {
      if (timer !== null) window.clearTimeout(timer);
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
    let timer: number | null = null;
    try {
      const driveCount = studyMaterials.filter((m) =>
        (m.driveUrl || '').toLowerCase().includes('drive.google.com')
      ).length;
      const controller = new AbortController();
      timer = window.setTimeout(() => controller.abort(), 20000);
      const resp = await fetchApiWithFallback('/api/ai/admin-analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          totalMaterials: studyMaterials.length,
          driveMaterialsCount: driveCount,
          nonDriveMaterialsCount: Math.max(0, studyMaterials.length - driveCount)
        })
      }, { perOriginTimeoutMs: 9000 });
      window.clearTimeout(timer);
      timer = null;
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
      if (timer !== null) window.clearTimeout(timer);
      const msg =
        err?.name === 'AbortError'
          ? 'AI audit timed out. Please try again.'
          : err?.message || 'Failed to contact backend.';
      setAiAuditError(msg);
    } finally {
      if (timer !== null) window.clearTimeout(timer);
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

  // Add Material Form State (including Live Lecture DP & Categorized Quick Picker)
  const [selectedAddBatchKey, setSelectedAddBatchKey] = useState<AdminBatchCategoryKey>('aarambh');
  const [quickTargetSearch, setQuickTargetSearch] = useState('');
  const [recentDestinations, setRecentDestinations] = useState<AdminRecentDestination[]>(() =>
    loadRecentDestinations()
  );
  const [liveClassVoicePrefill, setLiveClassVoicePrefill] =
    useState<LiveClassVoicePrefill | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState('physics');
  const [newSubFolderId, setNewSubFolderId] = useState('lecture');
  const [newCategoryFolderId, setNewCategoryFolderId] = useState<'corn' | 'leaks'>('corn');
  const [newUrl, setNewUrl] = useState('');
  const [newLectureDpUrl, setNewLectureDpUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [materialsSearch, setMaterialsSearch] = useState('');
  const [confirmDeleteMaterialId, setConfirmDeleteMaterialId] = useState<string | null>(null);
  const [editingStreamMatId, setEditingStreamMatId] = useState<string | null>(null);
  const [editPrimaryUrl, setEditPrimaryUrl] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editDpInputRef = useRef<HTMLInputElement>(null);
  const newMaterialDpInputRef = useRef<HTMLInputElement>(null);
  const newFolderDpInputRef = useRef<HTMLInputElement>(null);
  const overrideFolderDpInputRef = useRef<HTMLInputElement>(null);

  const [editingMaterialForDp, setEditingMaterialForDp] = useState<StudyMaterial | null>(null);
  const [editingFolderIdForDp, setEditingFolderIdForDp] = useState<string | null>(null);

  // Admin Folder Creator State
  const [folderKind, setFolderKind] = useState<CustomFolderKind>('batch');
  const [folderTitle, setFolderTitle] = useState('');
  const [folderParentId, setFolderParentId] = useState('root');
  const [folderDpUrl, setFolderDpUrl] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

  // Reorder State
  const [reorderBatchKey, setReorderBatchKey] = useState<AdminBatchCategoryKey>('aarambh');
  const [filterSubject, setFilterSubject] = useState<string>('physics');
  const [filterSubFolder, setFilterSubFolder] = useState<string>('lecture');
  const [reorderList, setReorderList] = useState<StudyMaterial[]>([]);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [hasReorderChanges, setHasReorderChanges] = useState(false);
  const [reorderSearchQuery, setReorderSearchQuery] = useState('');

  // Auto-detect actual Lecture DP preview from the entered link if admin hasn't uploaded a custom photo yet
  const autoDetectedLectureDp = useMemo(() => extractAutoLectureDpFromUrl(newUrl), [newUrl]);
  const effectiveNewLectureDp = newLectureDpUrl.trim() || autoDetectedLectureDp;

  // All selectable target subjects/batches for adding materials (categorized by Batch)
  const allMaterialTargetFolders = useMemo(() => {
    const seen = new Set<string>();
    const combined: Array<{
      id: string;
      title: string;
      cleanTitle: string;
      code: string;
      description: string;
      avatarUrl?: string;
      batchKey: AdminBatchCategoryKey;
      batchLabel: string;
      baseSubjectKey: string;
      isCustom: boolean;
    }> = [];

    for (const s of subjects) {
      const key = s.id.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        const cls = classifyTargetBatch(s.id, false);
        const batchSuffix =
          cls.batchKey === 'udaan'
            ? ' (Udaan)'
            : cls.batchKey === 'p45'
            ? ' (Project 45)'
            : cls.batchKey === 'abhay'
            ? ' (Abhay)'
            : cls.batchKey === 'aarambh'
            ? ' (Aarambh)'
            : '';
        combined.push({
          ...s,
          cleanTitle: s.title,
          title: `${s.title}${batchSuffix}`,
          batchKey: cls.batchKey,
          batchLabel: cls.batchLabel,
          baseSubjectKey: cls.baseSubjectKey,
          isCustom: false
        });
      }
    }

    for (const f of customFolders) {
      const key = f.id.toLowerCase();
      if (
        (f.kind === 'batch' || f.kind === 'sub_batch' || f.kind === 'subject') &&
        !seen.has(key)
      ) {
        seen.add(key);
        const cls = classifyTargetBatch(f.id, true);
        combined.push({
          id: f.id,
          cleanTitle: f.title,
          title: `${f.title} (${f.kind === 'batch' ? 'Batch' : f.kind === 'sub_batch' ? 'Sub-Batch' : 'Subject'})`,
          code: f.code || 'CUSTOM',
          description: f.description || '',
          avatarUrl: folderDpOverrides[f.id] || f.avatarUrl,
          batchKey: cls.batchKey,
          batchLabel: cls.batchLabel,
          baseSubjectKey: cls.baseSubjectKey,
          isCustom: true
        });
      }
    }

    return combined;
  }, [subjects, customFolders, folderDpOverrides]);

  const batchCategoryGroups = useMemo(() => {
    return BATCH_CATEGORY_META.map((meta) => ({
      ...meta,
      items: allMaterialTargetFolders.filter((t) => t.batchKey === meta.key)
    })).filter((g) => g.items.length > 0);
  }, [allMaterialTargetFolders]);

  const activeAddBatchItems = useMemo(() => {
    const group = batchCategoryGroups.find((g) => g.key === selectedAddBatchKey);
    return group ? group.items : allMaterialTargetFolders;
  }, [batchCategoryGroups, selectedAddBatchKey, allMaterialTargetFolders]);

  const activeReorderBatchItems = useMemo(() => {
    const group = batchCategoryGroups.find((g) => g.key === reorderBatchKey);
    return group ? group.items : allMaterialTargetFolders;
  }, [batchCategoryGroups, reorderBatchKey, allMaterialTargetFolders]);

  const quickSearchTargetMatches = useMemo(() => {
    const q = quickTargetSearch.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return allMaterialTargetFolders
      .filter((item) => {
        const hay = `${item.cleanTitle} ${item.batchLabel} ${item.id} ${item.code}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 12);
  }, [quickTargetSearch, allMaterialTargetFolders]);

  const selectedAddTargetMeta = useMemo(() => {
    return (
      allMaterialTargetFolders.find((t) => t.id === newSubjectId) ||
      allMaterialTargetFolders[0] ||
      null
    );
  }, [allMaterialTargetFolders, newSubjectId]);

  const handleSelectAddBatch = (batchKey: AdminBatchCategoryKey) => {
    setSelectedAddBatchKey(batchKey);
    const group = batchCategoryGroups.find((g) => g.key === batchKey);
    if (group && group.items.length > 0) {
      const currentBase = selectedAddTargetMeta?.baseSubjectKey || '';
      const equivalent = currentBase
        ? group.items.find((item) => item.baseSubjectKey === currentBase)
        : undefined;
      setNewSubjectId((equivalent || group.items[0]).id);
    }
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleSelectReorderBatch = (batchKey: AdminBatchCategoryKey) => {
    setReorderBatchKey(batchKey);
    const group = batchCategoryGroups.find((g) => g.key === batchKey);
    if (group && group.items.length > 0) {
      const current = allMaterialTargetFolders.find((t) => t.id === filterSubject);
      const equivalent = current
        ? group.items.find((item) => item.baseSubjectKey === current.baseSubjectKey)
        : undefined;
      setFilterSubject((equivalent || group.items[0]).id);
    }
    playSound('pop', soundEnabled);
  };

  const getAvailableSubFolders = (subjectId: string) => {
    const sid = (subjectId || '').toLowerCase();
    if (sid.startsWith('exclusive_')) {
      return subFolders.filter((sf) => sf.id === 'lecture' || sf.id === 'photos');
    }
    const targetSubject = subjects.find((s) => s.id.toLowerCase() === sid);
    if (targetSubject && Array.isArray(targetSubject.allowedSubFolders)) {
      const customSubFolderIds = new Set(
        customFolders.filter((f) => f.kind === 'sub_folder').map((f) => f.id)
      );
      return subFolders.filter(
        (sf) => targetSubject.allowedSubFolders!.includes(sf.id) || customSubFolderIds.has(sf.id)
      );
    }

    return subFolders.filter((sf) => {
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      if (['english', 'sst', 'social', 'hindi', 'hindi_b', 'sanskrit', 'it'].includes(sid) && ['acp', 'module'].includes(sf.id)) {
        return false;
      }
      return true;
    });
  };

  const availableSubFolders = useMemo(
    () => getAvailableSubFolders(newSubjectId),
    [newSubjectId, subjects, subFolders, customFolders]
  );

  const voiceCatalogTargets = useMemo<AdminVoiceCatalogTarget[]>(
    () =>
      allMaterialTargetFolders.map((t) => ({
        id: t.id,
        title: t.cleanTitle,
        batchKey: t.batchKey,
        batchLabel: t.batchLabel,
        allowedSubFolders: getAvailableSubFolders(t.id).map((sf) => sf.id)
      })),
    [allMaterialTargetFolders, subjects, subFolders, customFolders]
  );

  const voiceCatalogSubFolders = useMemo(
    () => subFolders.map((sf) => ({ id: sf.id, title: sf.title })),
    [subFolders]
  );

  const aiNotepadTargets = useMemo(
    () =>
      allMaterialTargetFolders.map((t) => ({
        id: t.id,
        batchKey: t.batchKey,
        batchLabel: t.batchLabel,
        cleanTitle: t.cleanTitle,
        allowedSubFolders: getAvailableSubFolders(t.id).map((sf) => sf.id)
      })),
    [allMaterialTargetFolders, subjects, subFolders, customFolders]
  );

  const handleApplyVoiceSelection = (result: AdminVoiceSelectionResult) => {
    if (result.targetAction === 'live_class') {
      setLiveClassVoicePrefill({
        nonce: Date.now(),
        title: result.suggestedTitle || undefined,
        subjectId: result.subjectId || undefined,
        teacherName: result.liveTeacherName || undefined,
        scheduledTime: result.liveScheduledTime || undefined
      });
      setActiveAdminTab('live_classes');
      showToast(result.summary || 'Switched to Live Classes with AI selection.', 'success');
      return;
    }

    if (result.targetAction === 'folder') {
      if (result.suggestedTitle) {
        setFolderTitle(result.suggestedTitle);
      }
      setActiveAdminTab('folders');
      showToast(result.summary || 'Opened Folder Creator.', 'success');
      return;
    }

    const rawSubId = (result.subjectId || '').toLowerCase();
    const matchedTarget =
      allMaterialTargetFolders.find((t) => t.id.toLowerCase() === rawSubId) ||
      (result.batchKey
        ? allMaterialTargetFolders.find(
            (t) =>
              t.batchKey.toLowerCase() === result.batchKey.toLowerCase() &&
              (t.id.toLowerCase().includes(rawSubId) || t.cleanTitle.toLowerCase().includes(rawSubId))
          )
        : undefined);
    if (matchedTarget) {
      setSelectedAddBatchKey(matchedTarget.batchKey);
      setNewSubjectId(matchedTarget.id);
      if (result.subFolderId) {
        const targetFolders = getAvailableSubFolders(matchedTarget.id);
        const exactFolder = targetFolders.find(
          (sf) => sf.id.toLowerCase() === result.subFolderId.toLowerCase()
        );
        setNewSubFolderId(exactFolder ? exactFolder.id : result.subFolderId);
      }
    } else if (result.subFolderId) {
      setNewSubFolderId(result.subFolderId);
    }
    if (
      (matchedTarget?.id || result.subjectId) === 'exclusive_content' &&
      (result.exclusiveCategory === 'corn' || result.exclusiveCategory === 'leaks')
    ) {
      setNewCategoryFolderId(result.exclusiveCategory);
    }
    if (result.suggestedTitle) {
      setNewTitle(result.suggestedTitle);
    }
    setQuickTargetSearch('');
    setActiveAdminTab('materials');
    showToast(result.summary || 'AI auto-selected the batch & folder for you!', 'success');
  };

  const reorderAvailableSubFolders = useMemo(
    () => getAvailableSubFolders(filterSubject),
    [filterSubject, subjects, subFolders, customFolders]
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

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (.jpg or .png)', 'error');
      return;
    }
    try {
      const compressedBase64 = await compressImageFileToBase64(file, 540);
      if (editingMaterialForDp) {
        await updateStudyMaterial(editingMaterialForDp.id, { thumbnailUrl: compressedBase64 });
        showToast(`Updated Lecture DP for "${editingMaterialForDp.title}" live!`, 'success');
        setEditingMaterialForDp(null);
        playSound('pop', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
      }
    } catch {
      showToast('Failed to process image file', 'error');
    }
  };

  const handleNewMaterialDpFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (.jpg or .png)', 'error');
      return;
    }
    try {
      const compressed = await compressImageFileToBase64(file, 640);
      setNewLectureDpUrl(compressed);
      playSound('pop', soundEnabled);
      showToast('Lecture DP photo loaded and ready to broadcast live!', 'success');
    } catch {
      showToast('Failed to load Lecture DP photo', 'error');
    }
  };

  const handleNewFolderDpFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (.jpg or .png)', 'error');
      return;
    }
    try {
      const compressed = await compressImageFileToBase64(file, 640);
      setFolderDpUrl(compressed);
      playSound('pop', soundEnabled);
      showToast('Folder DP photo loaded!', 'success');
    } catch {
      showToast('Failed to load Folder DP photo', 'error');
    }
  };

  const handleOverrideFolderDpFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingFolderIdForDp) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (.jpg or .png)', 'error');
      return;
    }
    try {
      const compressed = await compressImageFileToBase64(file, 640);
      await updateFolderDpLive(editingFolderIdForDp, compressed);
      setEditingFolderIdForDp(null);
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    } catch {
      showToast('Failed to update folder DP', 'error');
    }
  };

  const handleCreateCustomFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderTitle.trim()) {
      showToast('Please enter a folder name', 'error');
      return;
    }
    setIsCreatingFolder(true);
    playSound('click', soundEnabled);
    try {
      const effectiveParent =
        folderKind === 'batch' || folderKind === 'sub_folder'
          ? 'root'
          : folderParentId || 'aarambh';
      await createCustomFolderLive({
        title: folderTitle.trim(),
        kind: folderKind,
        parentId: effectiveParent,
        avatarUrl: folderDpUrl.trim() || EXTRA_BATCH_DPS.aarambh,
        description: `${folderTitle.trim()} Folder`
      });
      setFolderTitle('');
      setFolderDpUrl('');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } catch {
      showToast('Could not create folder', 'error');
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveUrl = sanitizeInputUrl(newUrl);
    if (!newTitle.trim() || !effectiveUrl) {
      showToast('Please enter the material name and link', 'error');
      return;
    }

    setIsSubmitting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const resolved = resolveMediaUrl(effectiveUrl);
      const isPhoto = newSubFolderId === 'photos' || resolved.type === 'image';
      const isAudio = !isPhoto && resolved.type === 'audio';
      const isYouTubeUrl = Boolean(!isPhoto && !isAudio && (resolved.type === 'youtube' || extractYouTubeId(effectiveUrl)));
      const isPlatformEmbedUrl = !isPhoto && !isAudio && resolved.type === 'embed';
      const isHlsOrDirectVideo = !isPhoto && !isAudio && (resolved.type === 'hls' || resolved.type === 'video');
      const isExplicitDocUrl =
        resolved.type === 'document' || /\.pdf(?:$|[?#&%])/i.test(effectiveUrl);
      const isLectureFolder =
        newSubFolderId === 'lecture' ||
        newSubFolderId === 'corn' ||
        newSubFolderId === 'leaks' ||
        newSubjectId === 'marathon';
      const inferredType: StudyMaterial['type'] = isPhoto
        ? 'photo'
        : isYouTubeUrl || isPlatformEmbedUrl || isHlsOrDirectVideo
        ? 'video'
        : isExplicitDocUrl
        ? 'pdf'
        : isLectureFolder && resolved.type !== 'external'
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
        thumbnailUrl: effectiveNewLectureDp || undefined,
        type: inferredType,
        chapter: '',
        size: isPhoto
          ? 'Photo'
          : isAudio
          ? 'Audio'
          : isYouTubeUrl
          ? 'YouTube Video'
          : isPlatformEmbedUrl
          ? resolved.providerLabel || 'Embedded Media'
          : resolved.type === 'hls'
          ? 'HLS Stream'
          : inferredType === 'video'
          ? 'HD Video'
          : resolved.type === 'external'
          ? resolved.providerLabel || 'Web Link'
          : resolved.providerLabel || 'PDF'
      });

      setNewTitle('');
      setNewUrl('');
      setNewLectureDpUrl('');

      // Save destination into Quick-Access Recent Destinations for 1-tap repeat uploads
      if (selectedAddTargetMeta) {
        const sfObj = availableSubFolders.find((sf) => sf.id === newSubFolderId);
        const sfLabel =
          newSubjectId === 'exclusive_content' && newSubFolderId === 'lecture'
            ? 'Resources'
            : sfObj?.title || newSubFolderId;
        const nextEntry: AdminRecentDestination = {
          batchKey: selectedAddTargetMeta.batchKey,
          subjectId: newSubjectId,
          subFolderId: newSubFolderId,
          exclusiveCategory: newSubjectId === 'exclusive_content' ? newCategoryFolderId : undefined,
          label: `${selectedAddTargetMeta.batchLabel.replace(' Batch', '')} › ${selectedAddTargetMeta.cleanTitle} › ${sfLabel}`
        };
        setRecentDestinations((prev) => {
          const deduped = prev.filter(
            (p) =>
              !(
                p.subjectId === nextEntry.subjectId &&
                p.subFolderId === nextEntry.subFolderId &&
                p.exclusiveCategory === nextEntry.exclusiveCategory
              )
          );
          const updated = [nextEntry, ...deduped].slice(0, 4);
          try {
            localStorage.setItem(ADMIN_RECENT_DESTS_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage quota errors
          }
          return updated;
        });
      }

      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Lesson & Lecture DP saved and broadcasted live to all devices.', 'success');
    } catch {
      showToast('Could not save lesson', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMoveToPosition = (fromIndex: number, toIndex: number) => {
    const clampedTo = Math.max(0, Math.min(reorderList.length - 1, toIndex));
    if (fromIndex === clampedTo) return;
    const updated = [...reorderList];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(clampedTo, 0, moved);
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    handleMoveToPosition(index, index - 1);
  };

  const handleMoveDown = (index: number) => {
    if (index >= reorderList.length - 1) return;
    handleMoveToPosition(index, index + 1);
  };

  const handleMoveToTop = (index: number) => {
    if (index <= 0) return;
    handleMoveToPosition(index, 0);
  };

  const handleMoveToBottom = (index: number) => {
    if (index >= reorderList.length - 1) return;
    handleMoveToPosition(index, reorderList.length - 1);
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
      showToast('New file arrangement saved & broadcasted live!', 'success');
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

  const currentSubjectObj = allMaterialTargetFolders.find((s) => s.id === filterSubject);
  const currentSubFolderObj = subFolders.find((sf) => sf.id === filterSubFolder);

  // Directory of all built-in + custom folders for live DP editing
  const allFoldersForDpManager = useMemo(() => {
    const builtInBatches = [
      { id: 'next_toppers', title: 'Next Toppers', kindLabel: 'Root Batch', defaultDp: EXTRA_BATCH_DPS.next_toppers, isCustom: false },
      { id: 'pw', title: 'Physics Wallah', kindLabel: 'Root Batch', defaultDp: EXTRA_BATCH_DPS.pw, isCustom: false },
      { id: 'science_and_fun', title: 'Science and Fun', kindLabel: 'Root Batch', defaultDp: EXTRA_BATCH_DPS.science_and_fun, isCustom: false },
      { id: 'exclusive', title: 'Exclusive Content', kindLabel: 'Root Batch', defaultDp: '/exclusive-content-dp.jpg', isCustom: false },
      { id: 'mps', title: 'MPS Works', kindLabel: 'Root Batch', defaultDp: '/mps-poster.jpg', isCustom: false },
      { id: 'aarambh', title: '10th Aarambh Batch 2.0', kindLabel: 'Sub-Batch', defaultDp: EXTRA_BATCH_DPS.aarambh, isCustom: false },
      { id: 'abhay_26', title: '10th Abhay Batch 2027', kindLabel: 'Sub-Batch', defaultDp: EXTRA_BATCH_DPS.abhay_26, isCustom: false },
      { id: 'udaan_10', title: '10th Udaan Batch 2027', kindLabel: 'Sub-Batch', defaultDp: EXTRA_BATCH_DPS.udaan_10, isCustom: false },
      { id: 'project_45', title: 'Project 45 Class 10th', kindLabel: 'Sub-Batch', defaultDp: EXTRA_BATCH_DPS.project_45, isCustom: false }
    ];

    const customList = customFolders.map((f) => ({
      id: f.id,
      title: f.title,
      kindLabel:
        f.kind === 'batch'
          ? 'Custom Batch'
          : f.kind === 'sub_batch'
          ? 'Custom Sub-Batch'
          : f.kind === 'subject'
          ? 'Custom Subject'
          : 'Custom Sub-Folder',
      defaultDp: f.avatarUrl || EXTRA_BATCH_DPS.aarambh,
      isCustom: true
    }));

    const seenIds = new Set<string>();
    const result: Array<{
      id: string;
      title: string;
      kindLabel: string;
      defaultDp: string;
      isCustom: boolean;
    }> = [];

    for (const item of [...customList, ...builtInBatches]) {
      const key = item.id.toLowerCase();
      if (!seenIds.has(key)) {
        seenIds.add(key);
        result.push(item);
      }
    }

    for (const s of subjects) {
      const key = s.id.toLowerCase();
      if (!seenIds.has(key)) {
        seenIds.add(key);
        const kindLabel = key.startsWith('udaan_')
          ? 'Udaan Subject'
          : key.startsWith('p45_')
          ? 'Project 45 Subject'
          : key.startsWith('abhay_')
          ? 'Abhay Subject'
          : 'Subject Folder';
        result.push({
          id: s.id,
          title: s.title,
          kindLabel,
          defaultDp: s.avatarUrl || EXTRA_BATCH_DPS.aarambh,
          isCustom: false
        });
      }
    }

    return result;
  }, [subjects, customFolders]);

  const adminTabs: {
    id:
      | 'materials'
      | 'ai_notepad'
      | 'folders'
      | 'reorder'
      | 'live_classes'
      | 'live_sessions'
      | 'yuki_chats'
      | 'streaming'
      | 'ai_manager'
      | 'keys'
      | 'backup';
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'materials', label: 'Add Material & DP', icon: <Plus className="w-4 h-4" /> },
    { id: 'ai_notepad', label: 'AI Notepad (.txt)', icon: <Wand2 className="w-4 h-4" /> },
    { id: 'folders', label: 'Folders & DP Studio', icon: <FolderPlus className="w-4 h-4" /> },
    { id: 'reorder', label: 'Arrange & Sort Files', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'yuki_chats', label: 'Yuki AI Chats', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'live_sessions', label: 'Live Devices', icon: <MonitorSmartphone className="w-4 h-4" /> },
    { id: 'streaming', label: 'Streaming Engine', icon: <CloudLightning className="w-4 h-4" /> },
    { id: 'live_classes', label: 'Live Classes', icon: <Radio className="w-4 h-4" /> },
    { id: 'ai_manager', label: 'AI Manager', icon: <Sparkles className="w-4 h-4" /> },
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
              <span className="mt-1 block text-[10px] font-bold text-sky-600 dark:text-amber-400 text-center">
                Edit DP
              </span>
            </button>

            <div>
              <h1 className="font-display-serif text-lg sm:text-xl font-bold text-[#14171F] dark:text-white tracking-tight">
                Admin Panel
              </h1>
              <p className="text-xs text-[#5A6275] dark:text-zinc-400 font-medium mt-0.5">
                {studyMaterials.length} lessons · {customFolders.length} custom folders
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{isFirebaseConnected ? 'Cloud Live Sync Active' : 'Saving locally'}</span>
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
            {/* Admin Preview Switcher (Clean UI vs Griffin OS) */}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full liquid-acrylic-tile">
              <button
                type="button"
                onClick={() => completeOnboardingChoice('varom')}
                className={`inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                  uiMode === 'varom'
                    ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                    : 'text-[#5A6275] dark:text-zinc-400 hover:text-[#14171F] dark:hover:text-white'
                }`}
              >
                {uiProfileImgFailed.varom ? (
                  <span className="w-5 h-5 rounded-full bg-sky-500 text-white text-[10px] font-black flex items-center justify-center border border-sky-300/60">
                    C
                  </span>
                ) : (
                  <img
                    src={varomUiProfileImg}
                    alt="Clean UI"
                    draggable={false}
                    onError={() => setUiProfileImgFailed((p) => ({ ...p, varom: true }))}
                    className="w-5 h-5 rounded-full object-cover border border-sky-400/50 pointer-events-none select-none"
                  />
                )}
                <span>Clean UI</span>
              </button>
              <button
                type="button"
                onClick={() => completeOnboardingChoice('old')}
                className={`inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                  uiMode === 'old'
                    ? 'bg-emerald-500 text-black shadow-[0_0_14px_rgba(16,185,129,0.4)]'
                    : 'text-[#5A6275] dark:text-zinc-400 hover:text-[#14171F] dark:hover:text-white'
                }`}
              >
                {uiProfileImgFailed.old ? (
                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center border border-emerald-400/50">
                    G
                  </span>
                ) : (
                  <img
                    src={oldUiProfileImg}
                    alt="Griffin OS"
                    draggable={false}
                    onError={() => setUiProfileImgFailed((p) => ({ ...p, old: true }))}
                    className="w-5 h-5 rounded-full object-cover border border-emerald-400/50 pointer-events-none select-none"
                  />
                )}
                <span>Griffin OS</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onSwitchToLiveMode}
              className="liquid-btn flex items-center gap-1.5 px-4 py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold text-[#14171F] dark:text-white cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              <ArrowLeft className="w-4 h-4 text-[#1A73E8] dark:text-amber-400" />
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

        {/* Live SA-PRO Keycode Quick Control Strip */}
        <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-[12px] flex items-center justify-center shrink-0 text-white ${
                saProKeyCodeRequired
                  ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                  : 'bg-gradient-to-br from-amber-500 to-orange-500'
              }`}
            >
              <Key className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Live SA-PRO Keycode
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    saProKeyCodeRequired
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {saProKeyCodeRequired ? 'Required (ON)' : 'Bypassed (OFF)'}
                </span>
              </div>
              <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-medium truncate">
                Controls SA-PRO access key prompt live across all devices.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={saProKeyCodeRequired}
            aria-label="Toggle live SA-PRO keycode requirement"
            disabled={isTogglingSaProKey}
            onClick={handleQuickToggleSaProKey}
            className="no-liquid inline-flex items-center gap-2.5 self-start sm:self-center shrink-0 px-3 py-1.5 rounded-full liquid-acrylic-tile cursor-pointer disabled:opacity-60"
          >
            <span className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
              {isTogglingSaProKey ? 'Syncing...' : saProKeyCodeRequired ? 'ON' : 'OFF'}
            </span>
            <span
              className={`relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-200 ${
                saProKeyCodeRequired
                  ? 'bg-emerald-500'
                  : 'bg-slate-400/75 dark:bg-slate-600'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
                  saProKeyCodeRequired ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Lights Out Website Quick Control Strip */}
        <div
          className={`pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl transition-colors ${
            lightsOutEnabled
              ? 'bg-rose-500/[0.08] dark:bg-rose-500/[0.12] px-3.5 py-3 border border-rose-500/30'
              : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-[12px] flex items-center justify-center shrink-0 text-white ${
                lightsOutEnabled
                  ? 'bg-gradient-to-br from-rose-500 to-red-600 shadow-[0_6px_18px_rgba(225,29,72,0.35)]'
                  : 'bg-gradient-to-br from-slate-600 to-slate-800'
              }`}
            >
              <PowerOff className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Lights Out Website
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    lightsOutEnabled
                      ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {lightsOutEnabled ? 'Shut Down (ON)' : 'Website Live (OFF)'}
                </span>
              </div>
              <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                {lightsOutEnabled
                  ? 'Maintenance pop-up is blocking all users. Only verified Admins can access the site until turned OFF.'
                  : 'Turn ON to temporarily switch off the website for maintenance. Only Admins can unlock via keycode.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={lightsOutEnabled}
            aria-label="Toggle Lights Out website maintenance shutdown"
            disabled={isTogglingLightsOut}
            onClick={handleQuickToggleLightsOut}
            className="no-liquid inline-flex items-center gap-2.5 self-start sm:self-center shrink-0 px-3 py-1.5 rounded-full liquid-acrylic-tile cursor-pointer disabled:opacity-60"
          >
            <span
              className={`text-xs font-extrabold ${
                lightsOutEnabled
                  ? 'text-rose-600 dark:text-rose-300'
                  : 'text-[#14171F] dark:text-[#F2F4F8]'
              }`}
            >
              {isTogglingLightsOut ? 'Syncing...' : lightsOutEnabled ? 'ON' : 'OFF'}
            </span>
            <span
              className={`relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-200 ${
                lightsOutEnabled
                  ? 'bg-rose-500'
                  : 'bg-slate-400/75 dark:bg-slate-600'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
                  lightsOutEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Liquid Droplet Admin Tab Bar */}
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
          <ElasticScrollRow>
            <nav
              aria-label="Admin sections"
              className="inline-flex isolate relative items-center gap-1.5 p-1 rounded-full liquid-acrylic-bar"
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
                    className={`nav-segment-btn relative z-10 px-4 py-2 rounded-full text-xs transition cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[40px] ${
                      isActive
                        ? tab.id === 'live_classes'
                          ? 'text-white font-bold'
                          : 'text-white dark:text-[#09090B] font-extrabold'
                        : 'text-[#475569] hover:text-[#14171F] dark:text-zinc-400 dark:hover:text-amber-200 font-semibold'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="admin-droplet-pill"
                        transition={{ type: 'spring', stiffness: 450, damping: 28, mass: 0.85 }}
                        className={`absolute inset-0 rounded-full -z-10 ${
                          tab.id === 'live_classes'
                            ? 'bg-gradient-to-r from-rose-500 to-pink-500 shadow-sm'
                            : 'bg-gradient-to-r from-sky-500 to-blue-600 dark:from-amber-400 dark:via-amber-500 dark:to-yellow-500 shadow-sm'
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

      {/* TAB 1: ADD MATERIAL + AI VOICE QUICK-SELECT + CATEGORIZED PICKER */}
      {activeAdminTab === 'materials' && (
        <div className="space-y-6">
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Add Classes &amp; Study Material (Live to All Devices)
                </h2>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                  Speak with AI or pick Batch → Subject → Folder in 3 quick taps.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveAdminTab('ai_notepad');
                    playSound('pop', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-sky-500/15 border border-sky-500/45 text-xs font-extrabold text-sky-700 dark:text-sky-300 cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>AI Notepad (.txt)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkImportOpen(true);
                    playSound('pop', soundEnabled);
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-violet-500/15 border border-violet-500/45 text-xs font-extrabold text-violet-700 dark:text-violet-300 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  <span>Bulk JSON Import</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAdminTab('live_classes');
                    playSound('pop', soundEnabled);
                  }}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/14 border border-rose-500/40 text-xs font-extrabold text-rose-600 dark:text-rose-300 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Add Live Class</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveAdminTab('folders')}
                  className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-500/15 border border-amber-500/40 text-xs font-extrabold text-amber-600 dark:text-amber-300 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>New Folder / DP</span>
                </button>
              </div>
            </div>

            {/* AI VOICE MIC QUICK-SELECT BAR */}
            <AdminVoiceAssistantBar
              targets={voiceCatalogTargets}
              subFolders={voiceCatalogSubFolders}
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              onApplySelection={handleApplyVoiceSelection}
              showToast={showToast}
            />

            {/* QUICK-ACCESS BAR: INSTANT SEARCH + RECENT DESTINATIONS */}
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quickTargetSearch}
                  onChange={(e) => setQuickTargetSearch(e.target.value)}
                  placeholder='Quick jump to any batch or subject (e.g. "Udaan Physics", "Project 45 Maths", "SST")...'
                  className="w-full rounded-full liquid-acrylic-input pl-10 pr-10 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[42px]"
                />
                {quickTargetSearch && (
                  <button
                    type="button"
                    onClick={() => setQuickTargetSearch('')}
                    className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5A6275] hover:text-[#14171F] dark:text-[#9AA3B8] dark:hover:text-white cursor-pointer"
                    aria-label="Clear quick jump search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {quickTargetSearch.trim() && (
                <div className="rounded-[18px] liquid-acrylic-tile p-3 space-y-2 border border-sky-500/30">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    Quick Jump Matches ({quickSearchTargetMatches.length})
                  </p>
                  {quickSearchTargetMatches.length === 0 ? (
                    <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] py-1">
                      No matching batch or subject found.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {quickSearchTargetMatches.map((match) => {
                        const isSelected = newSubjectId === match.id;
                        return (
                          <button
                            key={match.id}
                            type="button"
                            onClick={() => {
                              setSelectedAddBatchKey(match.batchKey);
                              setNewSubjectId(match.id);
                              setQuickTargetSearch('');
                              playSound('pop', soundEnabled);
                              triggerHaptic('light', hapticsEnabled);
                            }}
                            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] border text-left transition cursor-pointer ${
                              isSelected
                                ? 'bg-sky-500/16 border-sky-500/50 text-sky-700 dark:text-sky-300'
                                : 'bg-black/[0.03] dark:bg-white/[0.04] border-black/[0.06] dark:border-white/[0.08] hover:border-sky-500/40 text-[#14171F] dark:text-[#F2F4F8]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold truncate">{match.cleanTitle}</p>
                              <p className="text-[10px] font-semibold text-[#5A6275] dark:text-[#9AA3B8] truncate">
                                {match.batchLabel}
                              </p>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {recentDestinations.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#5A6275] dark:text-[#9AA3B8]">
                    <Clock className="w-3.5 h-3.5 text-amber-500" />
                    Recent:
                  </span>
                  {recentDestinations.map((dest) => {
                    const isCurrent =
                      newSubjectId === dest.subjectId &&
                      newSubFolderId === dest.subFolderId &&
                      (dest.subjectId !== 'exclusive_content' ||
                        newCategoryFolderId === dest.exclusiveCategory);
                    return (
                      <button
                        key={`${dest.subjectId}_${dest.subFolderId}_${dest.exclusiveCategory || ''}`}
                        type="button"
                        onClick={() => {
                          setSelectedAddBatchKey(dest.batchKey);
                          setNewSubjectId(dest.subjectId);
                          setNewSubFolderId(dest.subFolderId);
                          if (dest.exclusiveCategory) {
                            setNewCategoryFolderId(dest.exclusiveCategory);
                          }
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`no-liquid px-3 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                          isCurrent
                            ? 'bg-amber-500/18 border-amber-500/55 text-amber-700 dark:text-amber-300'
                            : 'bg-black/[0.04] dark:bg-white/[0.05] border-black/[0.07] dark:border-white/[0.08] hover:border-amber-500/40 text-[#14171F] dark:text-[#E2E8F0]'
                        }`}
                      >
                        {dest.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form onSubmit={handleAddMaterial} className="space-y-5">
              {/* STEP 1: CHOOSE BATCH / SECTION */}
              <div className="space-y-2.5">
                <label className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-sky-500 text-white text-[11px] font-black inline-flex items-center justify-center">
                    1
                  </span>
                  <Layers className="w-4 h-4 text-sky-500" />
                  <span>Choose Batch / Section</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {batchCategoryGroups.map((group) => {
                    const isSelected = selectedAddBatchKey === group.key;
                    return (
                      <button
                        key={group.key}
                        type="button"
                        onClick={() => handleSelectAddBatch(group.key)}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[16px] border text-left transition cursor-pointer min-h-[46px] ${
                          isSelected
                            ? group.accentActive
                            : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] hover:border-sky-500/30'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${group.dotColor}`} />
                          <span className="text-xs font-extrabold truncate">{group.label}</span>
                        </div>
                        <span className="text-[10px] font-mono font-bold opacity-75 shrink-0">
                          {group.items.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 2: CHOOSE SUBJECT INSIDE SELECTED BATCH */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-sky-500 text-white text-[11px] font-black inline-flex items-center justify-center">
                      2
                    </span>
                    <BookOpen className="w-4 h-4 text-indigo-500" />
                    <span>
                      Choose Subject in{' '}
                      <span className="text-sky-600 dark:text-sky-400">
                        {batchCategoryGroups.find((g) => g.key === selectedAddBatchKey)?.label ||
                          'Batch'}
                      </span>
                    </span>
                  </label>
                  <span className="text-[11px] font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
                    {activeAddBatchItems.length} subjects
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {activeAddBatchItems.map((sub) => {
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
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] border text-left transition cursor-pointer min-h-[44px] ${
                          isSelected
                            ? 'bg-sky-500/16 border-sky-500/55 text-sky-700 dark:text-sky-300 shadow-sm'
                            : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] hover:border-sky-500/30'
                        }`}
                      >
                        <span className="text-xs font-bold truncate">{sub.cleanTitle}</span>
                        {isSelected && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 3: CHOOSE CONTENT TYPE / SUB-FOLDER */}
              <div className="space-y-2.5">
                <label className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-sky-500 text-white text-[11px] font-black inline-flex items-center justify-center">
                    3
                  </span>
                  <FolderOpen className="w-4 h-4 text-amber-500" />
                  <span>Choose Content Type / Folder</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {availableSubFolders.map((sf) => {
                    const isSelected = newSubFolderId === sf.id;
                    const displayLabel =
                      newSubjectId === 'exclusive_content' && sf.id === 'lecture'
                        ? 'Resources'
                        : sf.title;
                    const hint =
                      newSubjectId === 'exclusive_content' && sf.id === 'lecture'
                        ? 'Video / File'
                        : SUBFOLDER_HINT_LABELS[sf.id] || 'Study Folder';
                    return (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => {
                          setNewSubFolderId(sf.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] border text-left transition cursor-pointer min-h-[50px] ${
                          isSelected
                            ? 'bg-sky-500/16 border-sky-500/55 text-sky-700 dark:text-sky-300 shadow-sm'
                            : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] hover:border-sky-500/30'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {sf.id === 'lecture' ? (
                            <PlayCircle className="w-4 h-4 text-sky-500 shrink-0" />
                          ) : sf.id === 'photos' ? (
                            <ImageIcon className="w-4 h-4 text-pink-500 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold truncate">{displayLabel}</p>
                            <p className="text-[10px] font-medium text-[#5A6275] dark:text-[#9AA3B8] truncate">
                              {hint}
                            </p>
                          </div>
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
                          className={`flex items-center justify-between gap-2 px-5 py-3 rounded-[14px] border text-left transition cursor-pointer min-h-[44px] ${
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

              {/* LIVE DESTINATION BREADCRUMB SUMMARY */}
              {selectedAddTargetMeta && (
                <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 rounded-[14px] bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <span className="text-[11px] uppercase tracking-wider opacity-80 mr-1">
                    Saving to:
                  </span>
                  <span>{selectedAddTargetMeta.batchLabel}</span>
                  <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  <span>{selectedAddTargetMeta.cleanTitle}</span>
                  <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  <span>
                    {newSubjectId === 'exclusive_content' && newSubFolderId === 'lecture'
                      ? 'Resources'
                      : availableSubFolders.find((sf) => sf.id === newSubFolderId)?.title ||
                        newSubFolderId}
                  </span>
                  {newSubjectId === 'exclusive_content' && (
                    <>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                      <span>{newCategoryFolderId === 'corn' ? 'Porn' : 'Leaks'}</span>
                    </>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    Material Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Enter lecture or PDF title"
                    className="w-full rounded-full liquid-acrylic-input px-4 py-3 text-sm text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[44px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    Lecture / File Link <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder="Any URL — Drive, YouTube, Vimeo, HLS (.m3u8), MP4, MP3, PDF, Dropbox, GitHub, Canva, or web link"
                    className="w-full rounded-full liquid-acrylic-input px-4 py-3 text-xs text-[#14171F] dark:text-[#F2F4F8] font-mono placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[44px]"
                  />
                  {newUrl.trim() && (() => {
                    const sanitized = sanitizeInputUrl(newUrl);
                    if (!sanitized) {
                      return (
                        <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 px-1">
                          Unsupported or unsafe URL scheme. Please paste an http/https link.
                        </p>
                      );
                    }
                    const previewInfo = resolveMediaUrl(sanitized);
                    return (
                      <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 px-1 truncate">
                        Detected: {previewInfo.providerLabel || previewInfo.type} ({previewInfo.type})
                      </p>
                    );
                  })()}
                </div>
              </div>

              {/* ACTUAL LIVE LECTURE DP SECTION */}
              <div className="rounded-[20px] liquid-acrylic-tile p-4 space-y-3 border border-amber-500/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-amber-500" />
                      <span>Actual Lecture DP (Cover Thumbnail Live Across Devices)</span>
                    </label>
                    <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                      Auto-detects the actual lecture thumbnail from your link, or upload/paste the exact Lecture DP below.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={newMaterialDpInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleNewMaterialDpFileSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => newMaterialDpInputRef.current?.click()}
                      className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-500 text-[#09090B] text-xs font-extrabold cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Lecture DP</span>
                    </button>
                    {newLectureDpUrl && (
                      <button
                        type="button"
                        onClick={() => setNewLectureDpUrl('')}
                        className="liquid-btn px-3 py-2 rounded-full liquid-acrylic-card text-xs font-bold text-rose-500 cursor-pointer"
                      >
                        Clear Custom DP
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="w-28 aspect-video rounded-[12px] overflow-hidden bg-black/40 border border-white/15 flex items-center justify-center shrink-0">
                    {effectiveNewLectureDp ? (
                      <img
                        src={effectiveNewLectureDp}
                        alt="Lecture DP Preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] font-bold text-zinc-400 text-center px-2">
                        Auto Frame / Preview
                      </span>
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <input
                      type="text"
                      value={newLectureDpUrl}
                      onChange={(e) => setNewLectureDpUrl(e.target.value)}
                      placeholder={
                        autoDetectedLectureDp
                          ? `Auto-detected Lecture DP: ${autoDetectedLectureDp}`
                          : 'Optional: Paste direct Lecture DP image URL or upload photo'
                      }
                      className="w-full rounded-full liquid-acrylic-input px-4 py-2.5 text-xs font-mono text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none"
                    />
                    <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {newLectureDpUrl
                        ? 'Custom Lecture DP attached — will appear live on all devices.'
                        : autoDetectedLectureDp
                        ? 'Actual Lecture DP automatically extracted from lecture link.'
                        : 'Video frame & Drive thumbnail will render automatically.'}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="liquid-btn w-full flex items-center justify-center gap-2 py-3.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-sm font-bold shadow-lg shadow-sky-500/20 cursor-pointer disabled:opacity-50 min-h-[48px]"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>{isSubmitting ? 'Saving & Broadcasting...' : 'Save & Broadcast Lesson Live'}</span>
              </button>
            </form>
          </div>

          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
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
              onChange={handleImageFileSelect}
              className="hidden"
            />

            {filteredExistingMaterials.length === 0 ? (
              <div className="p-8 rounded-[18px] liquid-acrylic-tile text-center">
                <p className="text-sm text-[#14171F] dark:text-[#F2F4F8] font-semibold">
                  No lessons saved yet.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] max-h-[440px] overflow-y-auto pr-1">
                {filteredExistingMaterials.map((mat) => {
                  const isEditingStream = editingStreamMatId === mat.id;
                  const previewThumb =
                    mat.thumbnailUrl || extractAutoLectureDpFromUrl(mat.driveUrl || mat.pdfUrl || '');
                  return (
                    <div
                      key={mat.id}
                      className="py-3 px-2 rounded-[14px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex items-center gap-3">
                          {previewThumb ? (
                            <img
                              src={previewThumb}
                              alt={mat.title}
                              referrerPolicy="no-referrer"
                              className="w-14 aspect-video rounded-[10px] object-cover border border-black/10 dark:border-white/15 shrink-0 bg-black"
                            />
                          ) : (
                            <div className="w-14 aspect-video rounded-[10px] bg-rose-500/15 border border-rose-500/25 flex items-center justify-center shrink-0 text-rose-600 dark:text-rose-400">
                              <FileText className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                              {mat.title}
                            </p>
                            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] truncate">
                              {mat.subjectId} / {mat.subFolderId || 'notes'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMaterialForDp(mat);
                              editDpInputRef.current?.click();
                            }}
                            className="liquid-btn px-3 py-1.5 rounded-full liquid-acrylic-tile text-amber-600 dark:text-amber-300 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 min-h-[36px]"
                            title="Upload or change Lecture DP"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Change DP</span>
                          </button>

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
                                const trimmedPrimary = sanitizeInputUrl(editPrimaryUrl);
                                if (!trimmedPrimary) {
                                  showToast('Resource URL cannot be empty.', 'error');
                                  return;
                                }
                                const isYt = Boolean(extractYouTubeId(trimmedPrimary));
                                await updateStudyMaterial(mat.id, {
                                  driveUrl: trimmedPrimary,
                                  ...(isYt
                                    ? {
                                        type: 'video',
                                        size: 'YouTube Video',
                                        thumbnailUrl:
                                          getYouTubeThumbnail(trimmedPrimary, 'hq') || mat.thumbnailUrl
                                      }
                                    : {})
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

      {/* TAB 1B: FOLDERS & DP STUDIO (ADMIN CUSTOM FOLDER CREATOR + LIVE DP SYNC) */}
      {activeAdminTab === 'folders' && (
        <div className="space-y-6">
          {/* Create Any Type of Folder with Custom DP */}
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-6">
            <div className="border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
              <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
                <FolderPlus className="w-5 h-5 text-amber-400" />
                <span>Create Custom Folder &amp; Custom DP (Live Across All Devices)</span>
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                Admins can create new Root Batch folders, Sub-Batch folders, Subject folders, or Material Tab Sub-Folders with custom DPs that sync live to every user device.
              </p>
            </div>

            <form onSubmit={handleCreateCustomFolder} className="space-y-5">
              {/* Folder Kind Selector */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                  1. Choose Folder Type *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(
                    [
                      {
                        id: 'batch',
                        title: 'Root Batch Folder',
                        desc: 'Square Batch Folder on Main Home Page (like Next Toppers, PW)'
                      },
                      {
                        id: 'sub_batch',
                        title: 'Sub-Batch Folder',
                        desc: 'Square Sub-Batch inside a Parent Batch (like Aarambh 2.0)'
                      },
                      {
                        id: 'subject',
                        title: 'Subject Folder',
                        desc: 'Subject card inside a Batch (like Physics, Mathematics)'
                      },
                      {
                        id: 'sub_folder',
                        title: 'Material Tab Folder',
                        desc: 'Tab inside Subjects (like Lecture, Notes, DPP)'
                      }
                    ] as const
                  ).map((item) => {
                    const isSelected = folderKind === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setFolderKind(item.id);
                          if (item.id === 'sub_batch') setFolderParentId('next_toppers');
                          if (item.id === 'subject') setFolderParentId('aarambh');
                          if (item.id === 'batch' || item.id === 'sub_folder') setFolderParentId('root');
                          playSound('pop', soundEnabled);
                        }}
                        className={`p-3.5 rounded-[18px] border text-left transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-500/60 text-amber-700 dark:text-amber-400'
                            : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold">{item.title}</span>
                          {isSelected && <Check className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
                        </div>
                        <span className="text-[11px] text-[#5A6275] dark:text-zinc-400 leading-snug">
                          {item.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Parent Batch Selector for sub_batch or subject */}
              {(folderKind === 'sub_batch' || folderKind === 'subject') && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                    2. Select Parent Batch Where This Folder Will Appear *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    {[
                      { id: 'aarambh', title: '10th Aarambh Batch 2.0' },
                      { id: 'abhay_26', title: '10th Abhay Batch 2027' },
                      { id: 'udaan_10', title: '10th Udaan Batch 2027' },
                      { id: 'project_45', title: 'Project 45 Class 10th' },
                      { id: 'next_toppers', title: 'Next Toppers' },
                      { id: 'pw', title: 'Physics Wallah' },
                      { id: 'science_and_fun', title: 'Science and Fun' },
                      ...customFolders
                        .filter(
                          (f) =>
                            (f.kind === 'batch' || f.kind === 'sub_batch') &&
                            ![
                              'aarambh',
                              'abhay_26',
                              'udaan_10',
                              'project_45',
                              'next_toppers',
                              'pw',
                              'science_and_fun'
                            ].includes(f.id.toLowerCase())
                        )
                        .map((f) => ({ id: f.id, title: f.title }))
                    ].map((parent) => {
                      const isSelected = folderParentId === parent.id;
                      return (
                        <button
                          key={parent.id}
                          type="button"
                          onClick={() => {
                            setFolderParentId(parent.id);
                            playSound('pop', soundEnabled);
                          }}
                          className={`flex items-center justify-between gap-2 px-4 py-2.5 rounded-full border text-left transition cursor-pointer ${
                            isSelected
                              ? 'bg-sky-500/15 border-sky-500/50 text-sky-700 dark:text-sky-400'
                              : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                          }`}
                        >
                          <span className="text-xs font-bold truncate">{parent.title}</span>
                          {isSelected && <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Folder Title Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                  Folder Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={folderTitle}
                  onChange={(e) => setFolderTitle(e.target.value)}
                  placeholder="e.g., Udaan 2027 Batch, Test Series, Chemistry Revision..."
                  className="w-full rounded-full liquid-acrylic-input px-4 py-3 text-sm text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none min-h-[44px]"
                />
              </div>

              {/* Folder Custom DP Input */}
              <div className="rounded-[20px] liquid-acrylic-tile p-4 space-y-3 border border-amber-500/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-amber-400" />
                      <span>Custom Folder DP (Square / Cover Photo)</span>
                    </label>
                    <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                      Upload a photo from your device or paste an image link for this folder&apos;s DP.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={newFolderDpInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleNewFolderDpFileSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => newFolderDpInputRef.current?.click()}
                      className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-500 text-[#09090B] text-xs font-extrabold cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Folder DP</span>
                    </button>
                    {folderDpUrl && (
                      <button
                        type="button"
                        onClick={() => setFolderDpUrl('')}
                        className="liquid-btn px-3 py-2 rounded-full liquid-acrylic-card text-xs font-bold text-rose-500 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 aspect-square rounded-[16px] overflow-hidden bg-black/40 border border-amber-500/35 shrink-0 flex items-center justify-center">
                    <img
                      src={folderDpUrl || EXTRA_BATCH_DPS.aarambh}
                      alt="Folder DP Preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <input
                    type="text"
                    value={folderDpUrl}
                    onChange={(e) => setFolderDpUrl(e.target.value)}
                    placeholder="Or paste direct image URL for Folder DP..."
                    className="flex-1 rounded-full liquid-acrylic-input px-4 py-2.5 text-xs font-mono text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreatingFolder}
                className="liquid-btn w-full flex items-center justify-center gap-2 py-3.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] text-sm font-extrabold shadow-lg cursor-pointer disabled:opacity-50 min-h-[48px]"
              >
                <FolderPlus className="w-4 h-4 stroke-[2.5]" />
                <span>
                  {isCreatingFolder
                    ? 'Creating & Broadcasting Folder...'
                    : 'Create Folder & Broadcast Live to All Devices'}
                </span>
              </button>
            </form>
          </div>

          {/* Live Folder DP Manager & Custom Folders Directory */}
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                All Batch &amp; Subject Folders — Live DP Studio ({allFoldersForDpManager.length})
              </h3>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
                Tap &ldquo;Change DP&rdquo; on any batch or subject folder to upload a new photo live across all user devices.
              </p>
            </div>

            <input
              ref={overrideFolderDpInputRef}
              type="file"
              accept="image/*"
              onChange={handleOverrideFolderDpFileSelect}
              className="hidden"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {allFoldersForDpManager.map((folder) => {
                const activeDp = folderDpOverrides[folder.id] || folder.defaultDp;
                return (
                  <div
                    key={folder.id}
                    className="p-3.5 rounded-[20px] liquid-acrylic-tile flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-14 h-14 aspect-square rounded-[16px] overflow-hidden bg-black border border-white/15 shrink-0">
                        <img
                          src={activeDp}
                          alt={folder.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                          {folder.kindLabel}
                        </span>
                        <h4 className="text-sm font-bold text-[#14171F] dark:text-white truncate">
                          {folder.title}
                        </h4>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFolderIdForDp(folder.id);
                          overrideFolderDpInputRef.current?.click();
                        }}
                        className="liquid-btn px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-400 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
                        title="Change Folder DP Live"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>DP</span>
                      </button>

                      {folder.isCustom && (
                        <button
                          type="button"
                          onClick={() => void deleteCustomFolderLive(folder.id)}
                          className="liquid-btn p-2 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-400 hover:bg-rose-500 hover:text-white cursor-pointer"
                          title="Delete Custom Folder Live"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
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
          voicePrefill={liveClassVoicePrefill}
        />
      )}

      {/* TAB 2B: LIVE USER SESSIONS & DEVICES MONITOR */}
      {activeAdminTab === 'live_sessions' && <AdminLiveSessionsPanel />}

      {/* TAB 2B2: YUKI AI USER CHATS (ADMIN ONLY) */}
      {activeAdminTab === 'yuki_chats' && <AdminYukiChatsPanel />}

      {/* TAB 2C: STREAMING ENGINE */}
      {activeAdminTab === 'streaming' && <AdminStreamingSettingsPanel />}

      {/* TAB 3: ARRANGE & SORT FILES (HIGH-CONTRAST READABLE ORGANIZER) */}
      {activeAdminTab === 'reorder' && (
        <div className="space-y-5">
          <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Arrange &amp; Re-Order Study Files
                </h2>
                <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                  Select a subject and folder, then type a position number, use Top / Up / Down / Bottom buttons, or drag rows to rearrange.
                </p>
              </div>

              {hasReorderChanges && (
                <button
                  type="button"
                  onClick={handleSaveReorder}
                  disabled={isPublishingOrder}
                  className="liquid-btn flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-emerald-500/25 cursor-pointer min-h-[44px]"
                >
                  <Save className="w-4 h-4" />
                  <span>{isPublishingOrder ? 'Broadcasting Order...' : 'Save & Broadcast New Order Live'}</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                1. Pick Batch / Section
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {batchCategoryGroups.map((group) => {
                  const isSelected = reorderBatchKey === group.key;
                  return (
                    <button
                      key={group.key}
                      type="button"
                      onClick={() => handleSelectReorderBatch(group.key)}
                      className={`px-3 py-2 rounded-[14px] border text-left text-xs font-extrabold transition cursor-pointer truncate min-h-[40px] ${
                        isSelected
                          ? group.accentActive
                          : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                      }`}
                    >
                      {group.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                2. Pick Subject
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {activeReorderBatchItems.map((sub) => {
                  const isSelected = filterSubject === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setFilterSubject(sub.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`px-4 py-2.5 rounded-[14px] border text-left text-xs font-bold transition cursor-pointer truncate min-h-[42px] ${
                        isSelected
                          ? 'bg-sky-500/18 border-sky-500/60 text-sky-600 dark:text-sky-400'
                          : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                      }`}
                    >
                      {sub.cleanTitle}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block">
                3. Pick Sub-Folder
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
                          ? 'bg-amber-500/20 border-amber-500/60 text-amber-700 dark:text-amber-400'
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

          {/* Sticky Status & Filter Header */}
          <div className="rounded-[22px] liquid-acrylic-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-xs font-extrabold text-amber-700 dark:text-amber-400">
                {reorderList.length} Files
              </span>
              <span className="text-sm font-extrabold text-[#14171F] dark:text-white">
                {currentSubjectObj?.title}
                <span className="mx-1.5 text-slate-400 dark:text-zinc-500">/</span>
                <span className="text-sky-600 dark:text-sky-400">{currentSubFolderObj?.title}</span>
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#5A6275] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reorderSearchQuery}
                  onChange={(e) => setReorderSearchQuery(e.target.value)}
                  placeholder="Highlight file by name..."
                  className="w-full rounded-full liquid-acrylic-input pl-9 pr-4 py-1.5 text-xs text-[#14171F] dark:text-white placeholder-[#5A6275] dark:placeholder-zinc-400 focus:outline-none"
                />
              </div>
              {hasReorderChanges && (
                <button
                  type="button"
                  onClick={handleSaveReorder}
                  disabled={isPublishingOrder}
                  className="liquid-btn flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-500 text-black text-xs font-extrabold cursor-pointer shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isPublishingOrder ? 'Saving...' : 'Save Order'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-[26px] liquid-acrylic-card p-4 sm:p-5">
            {reorderList.length === 0 ? (
              <div className="py-12 text-center text-sm font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
                No files in this folder yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reorderList.map((mat, index) => {
                  const isHighlighted =
                    reorderSearchQuery.trim().length > 0 &&
                    mat.title.toLowerCase().includes(reorderSearchQuery.trim().toLowerCase());
                  const thumbUrl =
                    mat.thumbnailUrl || extractAutoLectureDpFromUrl(mat.driveUrl || mat.pdfUrl || '');
                  return (
                    <div
                      key={mat.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, index)}
                      onDragOver={(e) => handleDragOver(e, index)}
                      onDragEnd={handleDragEnd}
                      className={`p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[18px] border transition ${
                        draggingIndex === index
                          ? 'opacity-50 bg-sky-500/15 border-sky-400'
                          : isHighlighted
                          ? 'bg-amber-500/15 border-amber-400/70'
                          : 'bg-black/[0.03] dark:bg-white/[0.04] border-black/10 dark:border-white/10 hover:border-sky-500/45'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {/* High-Contrast Rank Number Badge */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <GripVertical className="w-4 h-4 text-[#5A6275] dark:text-zinc-400 cursor-grab shrink-0" />
                          <span className="inline-flex items-center justify-center min-w-[36px] h-9 px-2 rounded-xl bg-amber-500/20 border border-amber-500/45 text-amber-700 dark:text-amber-300 font-mono text-xs sm:text-sm font-black tabular-nums">
                            #{index + 1}
                          </span>
                        </div>

                        {/* Thumbnail Preview */}
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={mat.title}
                            referrerPolicy="no-referrer"
                            className="w-16 aspect-video rounded-[10px] object-cover border border-black/10 dark:border-white/15 shrink-0 bg-black"
                          />
                        ) : (
                          <div className="w-16 aspect-video rounded-[10px] bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0 text-sky-600 dark:text-sky-400">
                            <FileText className="w-4 h-4" />
                          </div>
                        )}

                        {/* Full Readable Title & Type Badge */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-white leading-snug break-words">
                            {mat.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-400 uppercase">
                              {mat.type}
                            </span>
                            <span className="text-[#5A6275] dark:text-zinc-400">
                              {currentSubjectObj?.title} · {currentSubFolderObj?.title}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Clear Rearrangement Controls: Position Input + Top / Up / Down / Bottom + Delete */}
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-black/10 dark:border-white/10">
                        <div className="flex items-center gap-1 mr-1">
                          <span className="text-[10px] font-bold uppercase text-[#5A6275] dark:text-zinc-400">Pos:</span>
                          <input
                            type="number"
                            min={1}
                            max={reorderList.length}
                            value={index + 1}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (!Number.isNaN(val)) {
                                handleMoveToPosition(index, val - 1);
                              }
                            }}
                            className="w-14 rounded-lg bg-white dark:bg-black/30 border border-slate-300 dark:border-white/15 px-2 py-1 text-center text-xs font-mono font-bold text-[#14171F] dark:text-white focus:border-sky-500 dark:focus:border-amber-400 focus:outline-none"
                            title="Jump to exact position number"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleMoveToTop(index)}
                          disabled={index === 0}
                          className="liquid-btn px-2.5 py-2 rounded-xl liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-white disabled:opacity-30 cursor-pointer inline-flex items-center gap-1"
                          title="Move to Top (#1)"
                        >
                          <ChevronsUp className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span className="hidden md:inline">Top</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMoveUp(index)}
                          disabled={index === 0}
                          className="liquid-btn px-2.5 py-2 rounded-xl liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-white disabled:opacity-30 cursor-pointer inline-flex items-center gap-1"
                          title="Move Up 1 Spot"
                        >
                          <ChevronUp className="w-4 h-4 text-sky-400" />
                          <span>Up</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMoveDown(index)}
                          disabled={index === reorderList.length - 1}
                          className="liquid-btn px-2.5 py-2 rounded-xl liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-white disabled:opacity-30 cursor-pointer inline-flex items-center gap-1"
                          title="Move Down 1 Spot"
                        >
                          <ChevronDown className="w-4 h-4 text-sky-400" />
                          <span>Down</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMoveToBottom(index)}
                          disabled={index === reorderList.length - 1}
                          className="liquid-btn px-2.5 py-2 rounded-xl liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-white disabled:opacity-30 cursor-pointer inline-flex items-center gap-1"
                          title="Move to Bottom"
                        >
                          <ChevronsDown className="w-3.5 h-3.5 text-amber-400" />
                          <span className="hidden md:inline">Bottom</span>
                        </button>

                        {confirmDeleteMaterialId === mat.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              deleteStudyMaterial(mat.id);
                              setConfirmDeleteMaterialId(null);
                              showToast('Removed item.', 'info');
                            }}
                            className="liquid-btn px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMaterialId(mat.id)}
                            className="liquid-btn p-2 rounded-xl liquid-acrylic-tile text-zinc-400 hover:text-rose-400 cursor-pointer"
                            title="Delete file"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1B: SMART AI NOTEPAD (.TXT) REAL-TIME AUTO-UPLOADER */}
      {activeAdminTab === 'ai_notepad' && (
        <AdminAiNotepadUploader
          targets={aiNotepadTargets}
          subFolders={voiceCatalogSubFolders}
          defaultSubjectId={newSubjectId}
          defaultSubFolderId={newSubFolderId}
          onUploadSingleMaterial={(mat) => createStudyMaterial(mat, { silent: true })}
          showToast={showToast}
          soundEnabled={soundEnabled}
          hapticsEnabled={hapticsEnabled}
        />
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
                    Removes only today&apos;s signed-in user accounts and UI selection records (Clean UI / Varom UI / Griffin OS) from Firebase so the web app starts fresh for everyone. Study files remain untouched.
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

      <AdminBulkJsonImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        batchGroups={batchCategoryGroups}
        initialBatchKey={selectedAddBatchKey}
        initialSubjectId={newSubjectId}
        initialExclusiveCategory={newCategoryFolderId}
        onImportMaterials={async (items, destinationLabel) => {
          const res = await bulkCreateStudyMaterials(items);
          if (res.success) {
            playSound('success', soundEnabled);
            triggerHaptic('success', hapticsEnabled);
            showToast(
              res.syncedCloud
                ? `Imported ${res.count} items into ${destinationLabel} and broadcasted live!`
                : `Imported ${res.count} items locally into ${destinationLabel}; Cloud sync will resume online.`,
              res.syncedCloud ? 'success' : 'info'
            );
          } else {
            showToast('Could not import lectures. Please check your JSON and try again.', 'error');
          }
          return res;
        }}
      />
    </div>
  );
};
