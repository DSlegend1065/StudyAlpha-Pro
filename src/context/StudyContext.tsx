import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useRef
} from 'react';
import { User } from 'firebase/auth';
import { StudyMaterial, Subject, SubFolder, CustomFolderRecord } from '../types';
import { INITIAL_SUBJECTS, SUB_FOLDERS, MASTER_DRIVE_FOLDER_URL, INITIAL_MATERIALS } from '../data/initialData';
import {
  isSeparateScienceBranch,
  resolveConsolidatedScienceSubjectId
} from '../utils/scienceConsolidation';
import { db } from '../firebase/config';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  limit,
  writeBatch
} from 'firebase/firestore';
import {
  UiExperienceMode,
  DeviceKeyMismatchDetails,
  getCachedLockedUiMode,
  getCachedLockedUiModeForUid,
  getOrCreateRecognizedDeviceId,
  getOrCreateUniqueDeviceKey,
  runFreshEpochResetIfNeeded,
  waitForInitialAuthState,
  subscribeToAuthState,
  signInWithGoogleAccount,
  signOutGoogleAccount,
  resolveDeviceAndUserUiDecision,
  lockPermanentUiDecision,
  lockLocalUiDecisionDeferred,
  saveActiveUiOverride,
  subscribeToUserDeviceKeyGuard,
  upsertLiveSessionHeartbeat,
  subscribeToOwnLiveSessionReset,
  clearLocalUiAndTempStateOnRemoteReset,
  purgeLegacyAndPreEpochDevicesOnBoot,
  subscribeToGlobalDeviceRestart,
  clearLocalStateForFullDeviceRestart,
  removeOwnLiveSessionDoc
} from '../services/authAndDeviceService';
import {
  getYouTubeThumbnail,
  getAutoLectureThumbnail,
  extractYouTubeId,
  sanitizeInputUrl
} from '../utils/driveUtils';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getCachedMaterialsFromIndexedDB,
  saveMaterialsToIndexedDB
} from '../utils/indexedDbCache';
import { detectUserDeviceName } from '../utils/deviceKeyVerification';
import { clearAllLocalKeyActivations } from '../utils/twentyThousandKeys';
import { clearFolderDpIndexedDbCache } from '../utils/imagePreloader';
import {
  getStoredWorkerBaseUrl,
  subscribeToWorkerBaseUrl,
  saveWorkerBaseUrlToCloudAndLocal
} from '../services/streamingConfigService';
import {
  SaProKeyCodeConfig,
  getCachedSaProKeyCodeConfig,
  subscribeToSaProKeyCodeConfig,
  saveSaProKeyCodeRequirement
} from '../services/saProKeyCodeConfigService';
import {
  PwKeyCodeConfig,
  getCachedPwKeyCodeConfig,
  subscribeToPwKeyCodeConfig,
  savePwKeyCodeRequirement
} from '../services/pwKeyCodeConfigService';
import {
  LightsOutConfig,
  getCachedLightsOutConfig,
  subscribeToLightsOutConfig,
  saveLightsOutState
} from '../services/lightsOutConfigService';
import {
  DEFAULT_DRIVE_GMAIL,
  getAccessTokenSync,
  subscribeToDriveTokenState,
  signInForGoogleDrive,
  logoutGoogle
} from '../services/googleWorkspaceService';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'theme';
}

interface StudyContextType {
  subjects: Subject[];
  subFolders: SubFolder[];
  studyMaterials: StudyMaterial[];
  materialsBySubject: Record<string, StudyMaterial[]>;
  deletedMaterials: StudyMaterial[];
  selectedSubjectId: string | null;
  setSelectedSubjectId: (id: string | null) => void;
  selectedSubFolderId: string | null;
  setSelectedSubFolderId: (id: string | null) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activePreviewMaterial: StudyMaterial | null;
  setActivePreviewMaterial: (mat: StudyMaterial | null) => void;
  isAdmin: boolean;
  setIsAdmin: (val: boolean) => void;
  unlockAdminWithPin: (pin: string) => Promise<{ success: boolean; message?: string }>;
  logoutAdmin: () => void;
  soundEnabled: boolean;
  setSoundEnabled: (val: boolean) => void;
  hapticsEnabled: boolean;
  setHapticsEnabled: (val: boolean) => void;
  theme: 'amoled' | 'dark' | 'light';
  setTheme: (t: 'amoled' | 'dark' | 'light') => void;
  createStudyMaterial: (
    mat: Omit<StudyMaterial, 'id' | 'createdAt'>,
    options?: { silent?: boolean }
  ) => Promise<void>;
  bulkCreateStudyMaterials: (
    items: Array<Omit<StudyMaterial, 'id' | 'createdAt'>>
  ) => Promise<{ success: boolean; count: number; syncedCloud: boolean }>;
  updateStudyMaterial: (id: string, updates: Partial<StudyMaterial>) => Promise<void>;
  deleteStudyMaterial: (id: string) => Promise<void>;
  restoreStudyMaterial: (id: string) => Promise<void>;
  restoreAllDeletedMaterials: () => Promise<{ success: boolean; count: number; error?: string }>;
  reorderStudyMaterials: (reordered: StudyMaterial[]) => Promise<{ success: boolean; count: number }>;
  pushAllLocalMaterialsToCloud: () => Promise<{ success: boolean; count: number; error?: string }>;
  restoreAllDataFromGoogleDriveBackup: () => Promise<{ success: boolean; count: number; error?: string }>;
  restoreAutoErasedData: () => Promise<{ success: boolean; restoredCount: number; skippedManualCount: number; message?: string; error?: string }>;
  resetToDefaultLibrary: () => Promise<{ success: boolean; count: number; error?: string }>;
  exportBackupJson: () => string;
  importBackupJson: (jsonString: string) => Promise<{ success: boolean; count: number; error?: string }>;
  masterDriveFolderUrl: string;
  toasts: ToastMessage[];
  showToast: (message: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  removeToast: (id: string) => void;
  isFirebaseConnected: boolean;
  isCatalogSyncing: boolean;
  isFolderLoading: boolean;
  setIsFolderLoading: (val: boolean) => void;
  openFolderWithLoading: (onLoadAction: () => void) => void;
  authUser: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  isSignInDeferred: boolean;
  uiMode: UiExperienceMode;
  modeSwitchTransition: UiExperienceMode | null;
  onboardingRequired: boolean;
  deviceDecisionLoading: boolean;
  recognizedDeviceName: string;
  uniqueDeviceKey: string;
  deviceKeyMismatch: DeviceKeyMismatchDetails | null;
  signInWithGoogle: () => Promise<void>;
  deferSignIn: () => void;
  openSignInGate: () => void;
  signOutUser: () => Promise<void>;
  completeOnboardingChoice: (choice: UiExperienceMode) => Promise<void>;
  switchUiMode: (mode: UiExperienceMode) => void;
  streamWorkerBaseUrl: string;
  updateStreamWorkerBaseUrl: (url: string) => Promise<{ ok: boolean; normalized: string; syncedCloud: boolean; error?: string }>;
  saProKeyCodeRequired: boolean;
  saProKeyCodeConfig: SaProKeyCodeConfig;
  setSaProKeyCodeRequired: (required: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; error?: string }>;
  pwKeyCodeRequired: boolean;
  pwKeyCodeConfig: PwKeyCodeConfig;
  setPwKeyCodeRequired: (required: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; error?: string }>;
  lightsOutEnabled: boolean;
  lightsOutConfig: LightsOutConfig;
  setLightsOutEnabled: (enabled: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; error?: string }>;
  driveAccessToken: string | null;
  driveConnectedEmail: string | null;
  isDriveSigningIn: boolean;
  connectGoogleDriveAccount: (preferredEmail?: string) => Promise<boolean>;
  disconnectGoogleDriveAccount: () => Promise<void>;
  customFolders: CustomFolderRecord[];
  folderDpOverrides: Record<string, string>;
  createCustomFolderLive: (folder: Omit<CustomFolderRecord, 'id' | 'createdAt'>) => Promise<void>;
  updateFolderDpLive: (folderId: string, avatarUrl: string) => Promise<void>;
  deleteCustomFolderLive: (folderId: string) => Promise<void>;
}

const StudyContext = createContext<StudyContextType | undefined>(undefined);

const SYNCED_MATERIALS_KEY = 'study_alpha_synced_materials_v3';
const PERMANENT_VAULT_KEY = 'study_alpha_permanent_vault_v4';
const SESSION_META_CACHE_KEY = 'sapro_meta_cache_v1';
const SESSION_DIR_TREE_CACHE_KEY = 'sapro_dir_tree_v1';
const DELETED_IDS_KEY = 'study_alpha_deleted_ids_v1';
const MANUALLY_DELETED_KEY = 'study_alpha_manually_deleted_ids_v1';

// Module-level RAM cache for 0ms synchronous folder & tab switching across re-mounts
let RAM_DIRECTORY_TREE_CACHE: Record<string, StudyMaterial[]> | null = null;
const SOUND_KEY = 'study_alpha_sound_enabled';
const HAPTICS_KEY = 'study_alpha_haptics_enabled';
const THEME_KEY = 'study_alpha_theme';
const ADMIN_PIN_KEY = 'study_alpha_admin_pin_unlocked';
const ADMIN_DEVICE_CLAIMED_KEY = 'study_alpha_admin_device_claimed_v1';
const DEFERRED_SIGNIN_KEY = 'sapro_signin_deferred_v8';
const CUSTOM_FOLDERS_STORAGE_KEY = 'study_alpha_custom_folders_v1';
const FOLDER_DP_OVERRIDES_STORAGE_KEY = 'study_alpha_folder_dp_overrides_v1';

function isDeprecatedUdaanOverride(url: string): boolean {
  const val = url.trim();
  if (!val) return true;
  return (
    val.includes('udaan-10th-batch') ||
    val.includes('/assets/aistudio/') ||
    val.includes('ytimg.com') ||
    val === '/udaan-2027-hd.png'
  );
}

function isDeprecatedAarambhOverride(url: string): boolean {
  const val = url.trim();
  if (!val) return true;
  return (
    val.includes('aarambh-batch') ||
    val.includes('aarambh-2027-batch') ||
    val.includes('/assets/aistudio/') ||
    val.includes('ytimg.com') ||
    val === '/aarambh-2-batch-hd.jpg'
  );
}

function sanitizeFolderDpOverrides(raw: Record<string, string>): Record<string, string> {
  const next = { ...raw };
  if (next.udaan_10 && isDeprecatedUdaanOverride(next.udaan_10)) {
    delete next.udaan_10;
  }
  if (next.aarambh && isDeprecatedAarambhOverride(next.aarambh)) {
    delete next.aarambh;
  }
  return next;
}

function getStoredCustomFolders(): CustomFolderRecord[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function getStoredFolderDpOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(FOLDER_DP_OVERRIDES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return sanitizeFolderDpOverrides(parsed as Record<string, string>);
      }
    }
  } catch {}
  return {};
}

function clearLegacyAdminDeviceClaim(): void {
  try {
    localStorage.removeItem(ADMIN_DEVICE_CLAIMED_KEY);
    localStorage.removeItem(ADMIN_PIN_KEY);
  } catch {}
}

/**
 * Filter that allows genuine user/admin-uploaded media (Google Drive, YouTube, Cloud files, direct streams)
 * and rejects pre-seeded demo/mock placeholder items.
 */
function isAllowedUserDriveMaterial(mat: Partial<StudyMaterial> | null | undefined): boolean {
  if (!mat || !mat.id) return false;
  const id = String(mat.id).toLowerCase();
  const title = String(mat.title || '').toLowerCase();
  const driveUrl = String(mat.driveUrl || '');
  const pdfUrl = String(mat.pdfUrl || '');
  const thumbUrl = String(mat.thumbnailUrl || '');
  const combinedUrls = `${driveUrl} ${pdfUrl} ${thumbUrl}`.toLowerCase();

  // Reject only known sample/demo placeholder links
  if (
    combinedUrls.includes('1bximvs0xra5nfmdkvbdbzjgmllqptlbs') ||
    combinedUrls.includes('1bximvs0xra5nfmdkvbdbzjgmuuqptlbs') ||
    combinedUrls.includes('1xlj77jjon81nu5oxejpoilqri6wjq1nr')
  ) {
    return false;
  }

  // Reject any dummy, mock, or sample seeded items
  if (
    id.includes('dummy') ||
    id.includes('mock_mat') ||
    id.startsWith('sample_') ||
    id.startsWith('extra_') ||
    id.startsWith('init_') ||
    id.startsWith('yt_') ||
    title.includes('dummy') ||
    title.includes('sample mock lecture') ||
    title.includes('test sample')
  ) {
    return false;
  }

  // Must have a real link or direct uploaded file URL
  const primaryUrl = (driveUrl || pdfUrl).trim();
  if (!primaryUrl) return false;

  return true;
}

// Ensure v2 epoch cleanup executes once synchronously before any state reads localStorage
const DID_EPOCH_RESET_ON_BOOT =
  typeof window !== 'undefined' ? runFreshEpochResetIfNeeded() : false;

function getManuallyDeletedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(MANUALLY_DELETED_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch {}
  return new Set();
}

function addManuallyDeletedId(id: string) {
  try {
    const set = getManuallyDeletedIds();
    set.add(id);
    localStorage.setItem(MANUALLY_DELETED_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function getDeletedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch {}
  return new Set();
}

function addDeletedId(id: string) {
  try {
    const set = getDeletedIds();
    set.add(id);
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function removeDeletedId(id: string) {
  try {
    const set = getDeletedIds();
    set.delete(id);
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function clearDeletedIds() {
  try {
    localStorage.removeItem(DELETED_IDS_KEY);
  } catch {}
}

function getSessionMetadataCache(): StudyMaterial[] {
  try {
    const raw = sessionStorage.getItem(SESSION_META_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
}

function saveSessionMetadataCache(materials: StudyMaterial[]): void {
  try {
    // Store compact metadata without oversized inline base64 thumbnail strings so sessionStorage stays snappy
    const compact = materials.slice(0, 350).map((m) => ({
      ...m,
      thumbnailUrl:
        m.thumbnailUrl && m.thumbnailUrl.startsWith('data:') && m.thumbnailUrl.length > 16000
          ? undefined
          : m.thumbnailUrl
    }));
    sessionStorage.setItem(SESSION_META_CACHE_KEY, JSON.stringify(compact));
  } catch {}
}

function getMaterialsSignature(list: StudyMaterial[]): string {
  if (!list || list.length === 0) return '0';
  let sig = `${list.length}:`;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    sig += `${m.id}|${m.title || ''}|${m.subFolderId || ''}|${m.chapter || ''}|${m.driveUrl || ''}|${m.updatedAt || ''}|${m.orderIndex ?? ''};`;
  }
  return sig;
}

// Module-level In-Memory (RAM) Cache for Instant 0ms Folder & File Rendering
let RAM_MATERIALS_CACHE: StudyMaterial[] | null = null;

function getStoredVault(): StudyMaterial[] {
  if (RAM_MATERIALS_CACHE !== null) {
    return RAM_MATERIALS_CACHE;
  }
  try {
    const sessionCached = getSessionMetadataCache();
    const rawPrimary = localStorage.getItem(PERMANENT_VAULT_KEY);
    const rawSynced = localStorage.getItem(SYNCED_MATERIALS_KEY);
    const combinedRaw: StudyMaterial[] = [...sessionCached];

    if (rawPrimary) {
      try {
        const parsed = JSON.parse(rawPrimary);
        if (Array.isArray(parsed)) combinedRaw.push(...parsed);
      } catch {}
    }
    if (rawSynced) {
      try {
        const parsed = JSON.parse(rawSynced);
        if (Array.isArray(parsed)) combinedRaw.push(...parsed);
      } catch {}
    }

    if (combinedRaw.length > 0) {
      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      const map = new Map<string, StudyMaterial>();

      for (const m of combinedRaw) {
        if (!m || !m.id || deleted.has(m.id) || manualDeleted.has(m.id)) continue;
        if (!isAllowedUserDriveMaterial(m)) continue;
        map.set(m.id, m);
      }
      const resolved = Array.from(map.values());
      RAM_MATERIALS_CACHE = resolved;
      return resolved;
    }
  } catch {}
  RAM_MATERIALS_CACHE = [];
  return [];
}

let vaultPersistTimer: number | null = null;
let pendingVaultMaterials: StudyMaterial[] | null = null;

function flushVaultToStorage() {
  const clean = pendingVaultMaterials;
  pendingVaultMaterials = null;
  vaultPersistTimer = null;
  if (!clean) return;
  try {
    saveSessionMetadataCache(clean);
    const serialized = JSON.stringify(clean);
    localStorage.setItem(PERMANENT_VAULT_KEY, serialized);
    localStorage.setItem(SYNCED_MATERIALS_KEY, serialized);
    saveMaterialsToIndexedDB(clean).catch(() => {});
  } catch (e) {
    console.warn('Vault storage write note:', e);
  }
}

function saveVault(materials: StudyMaterial[]) {
  try {
    const deleted = getDeletedIds();
    const clean = materials.filter(
      (m) => m && m.id && !deleted.has(m.id) && isAllowedUserDriveMaterial(m)
    );
    // Keep RAM cache 100% synchronous for instant reads, defer heavy JSON serialization off the render frame
    RAM_MATERIALS_CACHE = clean;
    pendingVaultMaterials = clean;
    if (typeof window === 'undefined') {
      flushVaultToStorage();
      return;
    }
    if (vaultPersistTimer !== null) {
      window.clearTimeout(vaultPersistTimer);
    }
    vaultPersistTimer = window.setTimeout(() => {
      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
      if (typeof ric === 'function') {
        ric(flushVaultToStorage, { timeout: 600 });
      } else {
        flushVaultToStorage();
      }
    }, 120);
  } catch (e) {
    console.warn('Vault storage write note:', e);
  }
}

function cleanObject<T extends Record<string, any>>(obj: T): T {
  const result: any = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date) ? cleanObject(v) : v;
    }
  }
  return result;
}

const VALID_MATERIAL_TYPES = new Set([
  'video',
  'notes',
  'questions',
  'pdf',
  'photo',
  'link',
  'dpp',
  'module',
  'acp',
  'test'
]);

const SUBJECT_ALLOWED_SUBFOLDERS_MAP = new Map<string, Set<string>>(
  INITIAL_SUBJECTS.map((s) => [
    s.id.toLowerCase(),
    new Set((s.allowedSubFolders || []).map((f) => f.toLowerCase()))
  ])
);

function normalizeContextSubjectId(rawId: string | undefined | null): string {
  const clean = (rawId || '')
    .trim()
    .toLowerCase()
    .replace(/^(aarambh|ar27|snf)[_-]/, '');
  const consolidated = resolveConsolidatedScienceSubjectId(clean, getStoredCustomFolders()).toLowerCase();
  if (consolidated === 'maths' || consolidated === 'mathematics') return 'math';
  if (consolidated === 'social' || consolidated === 'social_science' || consolidated === 'social_studies') return 'sst';
  if (consolidated === 'mps') return 'mps_works';
  return consolidated;
}

function isSubFolderAllowedForSubject(subjectId: string | undefined | null, subFolderId: string): boolean {
  const norm = normalizeContextSubjectId(subjectId);
  const allowed = SUBJECT_ALLOWED_SUBFOLDERS_MAP.get(norm);
  if (!allowed || allowed.size === 0) return true;
  return allowed.has(subFolderId.toLowerCase());
}

function sanitizeMaterialForFirestore(mat: StudyMaterial): StudyMaterial {
  const safeId = String(mat.id || `mat_${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  const safeTitle = String(mat.title || 'Untitled Study Material').trim().slice(0, 295) || 'Untitled Study Material';
  const rawSubjectId = String(mat.subjectId || 'science').trim().slice(0, 95) || 'science';
  const safeSubjectId =
    resolveConsolidatedScienceSubjectId(rawSubjectId, getStoredCustomFolders()).slice(0, 95) || 'science';
  const sub = mat.subFolderId ? String(mat.subFolderId).trim().toLowerCase().slice(0, 95) : undefined;
  const rawType = String(mat.type || 'notes').toLowerCase();
  const primaryUrl = sanitizeInputUrl(mat.driveUrl || mat.pdfUrl || '').slice(0, 700000) || undefined;
  const rawUrlCheck = primaryUrl || '';
  const isPhoto =
    sub === 'photos' ||
    rawType === 'photo' ||
    rawUrlCheck.startsWith('data:image/') ||
    /[?&]type=photo/i.test(rawUrlCheck);
  const isYouTube = Boolean(!isPhoto && primaryUrl && extractYouTubeId(primaryUrl));
  const isLectureSub =
    !isPhoto &&
    (sub === 'lecture' ||
      sub === 'corn' ||
      sub === 'leaks' ||
      normalizeContextSubjectId(safeSubjectId) === 'marathon');
  const safeType: any = isPhoto
    ? 'photo'
    : isYouTube
    ? 'video'
    : VALID_MATERIAL_TYPES.has(rawType)
    ? rawType
    : isLectureSub
    ? 'video'
    : 'notes';

  const isPrimaryDataUri = Boolean(primaryUrl && primaryUrl.startsWith('data:'));
  const rawPdfCandidate = (!isPhoto ? primaryUrl || sanitizeInputUrl(mat.pdfUrl || '') : '').trim();
  const secondaryPdfUrl =
    !isPrimaryDataUri && rawPdfCandidate && rawPdfCandidate.length <= 700000
      ? rawPdfCandidate
      : undefined;

  const autoThumb = !isPhoto
    ? getAutoLectureThumbnail(primaryUrl || secondaryPdfUrl) ||
      getYouTubeThumbnail(primaryUrl || secondaryPdfUrl, 'hq')
    : undefined;

  let safeThumb =
    mat.thumbnailUrl && String(mat.thumbnailUrl).length <= 350000
      ? String(mat.thumbnailUrl)
      : autoThumb || undefined;

  // Avoid storing the exact same large data:image URI twice in both driveUrl and thumbnailUrl
  if (isPrimaryDataUri && safeThumb === primaryUrl && (primaryUrl?.length || 0) > 120000) {
    safeThumb = undefined;
  }

  const rawSize = mat.size ? String(mat.size).trim().slice(0, 90) : '';
  const safeSize = isYouTube && (!rawSize || rawSize === 'PDF') ? 'YouTube Video' : rawSize || undefined;

  return cleanObject({
    ...mat,
    id: safeId,
    title: safeTitle,
    subjectId: safeSubjectId,
    subFolderId: sub || (isPhoto ? 'photos' : isYouTube ? 'lecture' : 'notes'),
    type: safeType,
    driveUrl: primaryUrl,
    pdfUrl: secondaryPdfUrl,
    chapter: mat.chapter ? String(mat.chapter).trim().slice(0, 290) : undefined,
    size: safeSize,
    thumbnailUrl: safeThumb,
    createdAt: mat.createdAt ? String(mat.createdAt).slice(0, 60) : new Date().toISOString(),
    updatedAt: mat.updatedAt ? String(mat.updatedAt).slice(0, 60) : new Date().toISOString()
  });
}

function mergeMaterials(firestoreList: StudyMaterial[] = [], localList: StudyMaterial[] = []): StudyMaterial[] {
  const map = new Map<string, StudyMaterial>();
  const deleted = getDeletedIds();
  const manualDeleted = getManuallyDeletedIds();

  // Load vault (filtered to user's Google Drive / uploaded materials only)
  const vault = getStoredVault();
  for (const m of vault) {
    if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
      map.set(m.id, m);
    }
  }

  // Local list
  for (const m of localList) {
    if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
      map.set(m.id, m);
    }
  }

  // Firestore list takes precedence
  for (const m of firestoreList) {
    if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
      map.set(m.id, m);
    }
  }

  const isRemovedExclusiveMaterial = (mat: StudyMaterial): boolean => {
    const subj = (mat.subjectId || '').trim().toLowerCase();
    const sub = (mat.subFolderId || '').trim().toLowerCase();
    return subj === 'exclusive' || subj.startsWith('exclusive_') || sub === 'corn' || sub === 'leaks';
  };

  const customFoldersHint = getStoredCustomFolders();
  const result = Array.from(map.values())
    .filter((mat) => !isRemovedExclusiveMaterial(mat))
    .map((mat) => {
    const consolidatedSubjectId = resolveConsolidatedScienceSubjectId(mat.subjectId, customFoldersHint);
    const cleanDriveUrl = mat.driveUrl ? sanitizeInputUrl(mat.driveUrl) : mat.driveUrl;
    const cleanPdfUrl = mat.pdfUrl ? sanitizeInputUrl(mat.pdfUrl) : mat.pdfUrl;
    const rawSub = (mat.subFolderId || '').trim().toLowerCase();
    const isPhoto = rawSub === 'photos' || mat.type === 'photo';
    const isYouTube = Boolean(!isPhoto && extractYouTubeId(cleanDriveUrl || cleanPdfUrl));
    const isLectureSub =
      !isPhoto &&
      (rawSub === 'lecture' ||
        ((consolidatedSubjectId || '').trim().toLowerCase() === 'marathon' &&
          !rawSub &&
          String(mat.type || '').toLowerCase() !== 'pdf' &&
          String(mat.type || '').toLowerCase() !== 'notes'));

    let sub = rawSub || undefined;
    if (!isLectureSub && !isPhoto && !sub) {
      if (/\b(acp|advanced concept problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'acp')) sub = 'acp';
      else if (/\b(dpp|daily practice problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'dpp')) sub = 'dpp';
      else if (/\b(module|theory compendium)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'module')) sub = 'module';
      else if (/\b(mock test|unit test|test paper|pyq)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'test')) sub = 'test';
    } else if (!isLectureSub && !isPhoto && sub === 'notes') {
      if (/\b(acp|advanced concept problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'acp')) sub = 'acp';
      else if (/\b(dpp|daily practice problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'dpp')) sub = 'dpp';
      else if (/\b(module|theory compendium)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'module')) sub = 'module';
      else if (/\b(mock test|unit test|test paper|pyq)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'test')) sub = 'test';
    }

    let finalType: any = mat.type;
    if (isPhoto) finalType = 'photo';
    else if (isYouTube) finalType = 'video';
    else if (isLectureSub) finalType = mat.type === 'pdf' ? 'pdf' : 'video';
    else if (['notes', 'acp', 'module'].includes(sub || '')) finalType = 'notes';
    else if (['dpp', 'test', 'qna', 'sample_papers'].includes(sub || '')) finalType = 'questions';
    else finalType = finalType || 'notes';

    const autoThumb = !isPhoto
      ? getAutoLectureThumbnail(cleanDriveUrl || cleanPdfUrl) ||
        getYouTubeThumbnail(cleanDriveUrl || cleanPdfUrl, 'hq')
      : undefined;
    return {
      ...mat,
      subjectId: consolidatedSubjectId,
      driveUrl: cleanDriveUrl,
      pdfUrl: cleanPdfUrl,
      subFolderId: sub || (isPhoto ? 'photos' : isLectureSub || isYouTube ? 'lecture' : 'notes'),
      type: finalType,
      size: isYouTube && (!mat.size || mat.size === 'PDF') ? 'YouTube Video' : mat.size,
      thumbnailUrl: mat.thumbnailUrl || autoThumb || undefined
    };
  });

  result.sort((a, b) => {
    const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
    const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
    if (orderA !== orderB) return orderA - orderB;
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    return timeB - timeA;
  });

  return result;
}

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customFolders, setCustomFolders] = useState<CustomFolderRecord[]>(() => getStoredCustomFolders());
  const [folderDpOverrides, setFolderDpOverrides] = useState<Record<string, string>>(() => getStoredFolderDpOverrides());

  const subjects = useMemo<Subject[]>(() => {
    const base = INITIAL_SUBJECTS.map((s) =>
      folderDpOverrides[s.id] ? { ...s, avatarUrl: folderDpOverrides[s.id] } : s
    );
    const existingIds = new Set(base.map((s) => s.id.toLowerCase()));
    const customSubjects: Subject[] = customFolders
      .filter((cf) => {
        const idLow = (cf.id || '').toLowerCase();
        return (
          cf.kind === 'subject' &&
          !existingIds.has(idLow) &&
          idLow !== 'exclusive' &&
          !idLow.startsWith('exclusive_') &&
          !isSeparateScienceBranch(cf.id) &&
          !isSeparateScienceBranch(cf.title)
        );
      })
      .map((cf) => ({
        id: cf.id,
        title: cf.title,
        code: cf.code || 'CUSTOM-101',
        description: cf.description || `${cf.title} Lectures, Notes & Study Materials.`,
        gradient: 'from-sky-500 via-blue-600 to-indigo-600',
        accentHex: '#0ea5e9',
        badgeBg: 'bg-sky-500/15 border-sky-500/30',
        badgeText: 'text-sky-400',
        iconName: 'BookOpen',
        dpGradient: 'from-sky-600 via-blue-700 to-indigo-800',
        symbol: (cf.title || 'SUB').slice(0, 3).toUpperCase(),
        avatarUrl: folderDpOverrides[cf.id] || cf.avatarUrl || '/IMG_20261013_231032.jpg',
        allowedSubFolders: ['lecture', 'notes', 'dpp', 'test', 'acp', 'module', 'photos']
      }));
    return [...base, ...customSubjects];
  }, [customFolders, folderDpOverrides]);

  const subFolders = useMemo<SubFolder[]>(() => {
    const base = SUB_FOLDERS.map((sf) =>
      folderDpOverrides[sf.id] ? { ...sf, avatarUrl: folderDpOverrides[sf.id] } : sf
    );
    const existingIds = new Set(base.map((sf) => sf.id.toLowerCase()));
    const customSubFolders: SubFolder[] = customFolders
      .filter((cf) => {
        const idLow = (cf.id || '').toLowerCase();
        return (
          cf.kind === 'sub_folder' &&
          !existingIds.has(idLow) &&
          idLow !== 'corn' &&
          idLow !== 'leaks'
        );
      })
      .map((cf) => ({
        id: cf.id,
        title: cf.title,
        code: cf.code || 'DIR',
        description: cf.description || `${cf.title} Folder`,
        gradient: 'from-amber-500 to-orange-600',
        accentHex: '#f59e0b',
        badgeBg: 'bg-amber-500/15 border-amber-500/30',
        badgeText: 'text-amber-400',
        iconName: 'Folder',
        dpGradient: 'from-amber-600 to-orange-700',
        symbol: (cf.title || 'DIR').slice(0, 3).toUpperCase(),
        avatarUrl: folderDpOverrides[cf.id] || cf.avatarUrl || '/notes-dp.jpg'
      }));
    return [...base, ...customSubFolders];
  }, [customFolders, folderDpOverrides]);

  const [materials, setMaterials] = useState<StudyMaterial[]>(() => mergeMaterials([]));
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedSubFolderId, setSelectedSubFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activePreviewMaterial, setActivePreviewMaterial] = useState<StudyMaterial | null>(null);
  const [streamWorkerBaseUrl, setStreamWorkerBaseUrl] = useState<string>(() => getStoredWorkerBaseUrl());
  const [saProKeyCodeConfig, setSaProKeyCodeConfig] = useState<SaProKeyCodeConfig>(() =>
    getCachedSaProKeyCodeConfig()
  );
  const [pwKeyCodeConfig, setPwKeyCodeConfig] = useState<PwKeyCodeConfig>(() =>
    getCachedPwKeyCodeConfig()
  );
  const [lightsOutConfig, setLightsOutConfig] = useState<LightsOutConfig>(() =>
    getCachedLightsOutConfig()
  );
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() => getAccessTokenSync());
  const [driveConnectedEmail, setDriveConnectedEmail] = useState<string | null>(null);
  const [isDriveSigningIn, setIsDriveSigningIn] = useState<boolean>(false);

  useEffect(() => {
    const unsub = subscribeToWorkerBaseUrl((nextUrl) => {
      setStreamWorkerBaseUrl(nextUrl);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeToSaProKeyCodeConfig((nextConfig) => {
      setSaProKeyCodeConfig(nextConfig);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeToPwKeyCodeConfig((nextConfig) => {
      setPwKeyCodeConfig(nextConfig);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeToLightsOutConfig((nextConfig) => {
      setLightsOutConfig(nextConfig);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeToDriveTokenState(({ token, user }) => {
      setDriveAccessToken(token);
      setDriveConnectedEmail(token && user?.email ? user.email : null);
    });
    return () => unsub();
  }, []);

  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    clearLegacyAdminDeviceClaim();
    return false;
  });

  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_KEY);
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  const [hapticsEnabled, setHapticsEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(HAPTICS_KEY);
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  const [isFolderLoading, setIsFolderLoading] = useState<boolean>(false);

  const openFolderWithLoading = useCallback((onLoadAction: () => void) => {
    try {
      playSound('pop', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
    } catch {}
    onLoadAction();
  }, [soundEnabled, hapticsEnabled]);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSignInDeferred, setIsSignInDeferred] = useState<boolean>(true);
  const [deviceDecisionLoading, setDeviceDecisionLoading] = useState<boolean>(false);
  const hasCompletedSessionIntroRef = useRef<boolean>(false);
  const [onboardingRequired, setOnboardingRequired] = useState<boolean>(
    () => !getCachedLockedUiMode()
  );
  const [recognizedDeviceName, setRecognizedDeviceName] = useState<string>('Recognizing Device...');
  const [uniqueDeviceKey, setUniqueDeviceKey] = useState<string>(() => getOrCreateUniqueDeviceKey());
  const [deviceKeyMismatch, setDeviceKeyMismatch] = useState<DeviceKeyMismatchDetails | null>(null);
  const [uiMode, setUiModeState] = useState<UiExperienceMode>('varom');
  const [modeSwitchTransition, setModeSwitchTransition] = useState<UiExperienceMode | null>(null);
  const modeSwitchTimerRef = useRef<number | null>(null);

  const [theme, setThemeState] = useState<'amoled' | 'dark' | 'light'>('light');

  const pendingEpochSignOutRef = useRef<boolean>(DID_EPOCH_RESET_ON_BOOT);
  const authSeqRef = useRef<number>(0);
  const didBootPurgeRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (modeSwitchTimerRef.current) {
        window.clearTimeout(modeSwitchTimerRef.current);
        modeSwitchTimerRef.current = null;
      }
    };
  }, []);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((message: string, type: 'info' | 'success' | 'error' | 'theme' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const setSoundEnabled = useCallback((val: boolean) => {
    setSoundEnabledState(val);
    try {
      localStorage.setItem(SOUND_KEY, String(val));
    } catch {}
  }, []);

  const setHapticsEnabled = useCallback((val: boolean) => {
    setHapticsEnabledState(val);
    try {
      localStorage.setItem(HAPTICS_KEY, String(val));
    } catch {}
  }, []);

  const applyThemeToDom = useCallback((_nextTheme: 'amoled' | 'dark' | 'light', _mode: UiExperienceMode = uiMode) => {
    try {
      const root = document.documentElement;
      root.setAttribute('data-ui-mode', 'varom');
      root.classList.add('varom-ui-active');
      root.classList.remove('sudharshan-ui-active', 'old-ui-active', 'studyos-ui-active', 'dark', 'amoled');
      root.removeAttribute('data-studyos-tone');
      root.removeAttribute('data-sos-wobble');
      root.removeAttribute('data-sos-jiggle');
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      root.style.colorScheme = 'light';
      if (metaTheme) metaTheme.setAttribute('content', '#F5F7FA');
    } catch {}
  }, [uiMode]);

  const setTheme = useCallback((_nextTheme: 'amoled' | 'dark' | 'light') => {
    setThemeState('light');
    try {
      localStorage.setItem(THEME_KEY, 'light');
    } catch {}
    applyThemeToDom('light', 'varom');
  }, [applyThemeToDom]);

  useLayoutEffect(() => {
    applyThemeToDom('light', 'varom');
  }, [theme, uiMode, applyThemeToDom]);

  // Real Firebase Auth Listener + Atomic Initial Boot & Device Resolution
  useEffect(() => {
    let active = true;
    let initialAuthSettled = false;
    let resolvingInFlight = false;

    getOrCreateRecognizedDeviceId();
    detectUserDeviceName().then((name) => {
      if (active && name) setRecognizedDeviceName(name);
    }).catch(() => {});

    const applyResolvedMode = (_mode: UiExperienceMode) => {
      hasCompletedSessionIntroRef.current = true;
      setUiModeState('varom');
      setOnboardingRequired(false);
      setThemeState('light');
      applyThemeToDom('light', 'varom');
    };

    const resolveFallbackWithoutUser = () => {
      const cached = getCachedLockedUiMode();
      setIsSignInDeferred(true);
      if (cached) {
        applyResolvedMode(cached);
      } else {
        setOnboardingRequired(true);
      }
      setDeviceDecisionLoading(false);
      setAuthReady(true);
    };

    // Fast Auth settlement fallback (1.2s max)
    const authSafetyTimeout = window.setTimeout(() => {
      if (!active || initialAuthSettled || resolvingInFlight) return;
      initialAuthSettled = true;
      resolveFallbackWithoutUser();
    }, 1200);

    waitForInitialAuthState().catch(() => null);

    const unsubAuth = subscribeToAuthState(async (user) => {
      if (!active) return;
      const eventSeq = ++authSeqRef.current;
      resolvingInFlight = true;
      window.clearTimeout(authSafetyTimeout);

      // On first launch after the v2 fresh reset, sign out any stale session so all users start new
      if (pendingEpochSignOutRef.current && user) {
        pendingEpochSignOutRef.current = false;
        await signOutGoogleAccount().catch(() => {});
        return;
      }
      pendingEpochSignOutRef.current = false;

      setAuthError(null);

      if (!user) {
        initialAuthSettled = true;
        resolvingInFlight = false;
        setAuthUser(null);
        setDeviceKeyMismatch(null);
        setUniqueDeviceKey(getOrCreateUniqueDeviceKey());
        resolveFallbackWithoutUser();
        return;
      }

      // Authenticated user: clear any previous deferred prompt state
      try {
        localStorage.removeItem(DEFERRED_SIGNIN_KEY);
      } catch {}
      setIsSignInDeferred(false);
      setUniqueDeviceKey(getOrCreateUniqueDeviceKey(user.uid));

      // Fast path if THIS exact UID already locked a UI choice locally, while still verifying
      // the authorized uniqueDeviceKey in Firestore to block concurrent logins
      const cachedUiForUid = getCachedLockedUiModeForUid(user.uid);
      if (cachedUiForUid) {
        initialAuthSettled = true;
        resolvingInFlight = false;
        setAuthUser(user);
        applyResolvedMode(cachedUiForUid);
        setDeviceDecisionLoading(false);
        setAuthReady(true);

        resolveDeviceAndUserUiDecision(user)
          .then((res) => {
            if (!active) return;
            setRecognizedDeviceName(res.deviceName);
            setUniqueDeviceKey(res.uniqueDeviceKey);
            if (res.status === 'device_key_mismatch' && res.mismatchDetails) {
              setDeviceKeyMismatch(res.mismatchDetails);
              showToast('Concurrent login blocked: unauthorized device key', 'error');
            } else {
              setDeviceKeyMismatch(null);
            }
          })
          .catch(() => {});
        return;
      }

      // Hold screen cleanly (splash on initial boot, Sign-In spinner if interactive) until resolved
      setDeviceDecisionLoading(true);
      setAuthUser(user);
      try {
        const res = await Promise.race([
          resolveDeviceAndUserUiDecision(user),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500))
        ]);
        if (!active || eventSeq !== authSeqRef.current) return;

        if (!res) {
          const cachedAny = getCachedLockedUiMode();
          if (cachedAny) {
            applyResolvedMode(cachedAny);
          } else {
            setOnboardingRequired(true);
          }
          return;
        }

        setRecognizedDeviceName(res.deviceName);
        setUniqueDeviceKey(res.uniqueDeviceKey);

        if (res.status === 'device_key_mismatch' && res.mismatchDetails) {
          setDeviceKeyMismatch(res.mismatchDetails);
          setOnboardingRequired(false);
          showToast('Concurrent login blocked: unauthorized device key', 'error');
        } else if (res.status === 'locked') {
          setDeviceKeyMismatch(null);
          applyResolvedMode(res.uiMode);
        } else {
          setDeviceKeyMismatch(null);
          setOnboardingRequired(true);
        }
      } catch (err) {
        if (!active || eventSeq !== authSeqRef.current) return;
        console.error('Device UI resolution failed:', err);
        const cachedAny = getCachedLockedUiMode();
        if (cachedAny) {
          applyResolvedMode(cachedAny);
        } else {
          setOnboardingRequired(true);
        }
      } finally {
        if (active && eventSeq === authSeqRef.current) {
          initialAuthSettled = true;
          resolvingInFlight = false;
          setDeviceDecisionLoading(false);
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      window.clearTimeout(authSafetyTimeout);
      unsubAuth();
    };
  }, [showToast]);

  const recognizedDeviceNameRef = useRef(recognizedDeviceName);
  recognizedDeviceNameRef.current = recognizedDeviceName;

  // Real-time Firestore guard on users/{uid} to block concurrent logins if uniqueDeviceKey mismatches.
  // Keyed only on authUser?.uid so resolving recognizedDeviceName never tears down & re-subscribes the listener.
  useEffect(() => {
    if (!authUser) return;
    const unsubGuard = subscribeToUserDeviceKeyGuard(
      authUser,
      () => recognizedDeviceNameRef.current,
      (mismatch) => {
        setDeviceKeyMismatch(mismatch);
        setActivePreviewMaterial(null);
      }
    );
    return () => {
      unsubGuard();
    };
  }, [authUser]);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogleAccount();
      try {
        localStorage.removeItem(DEFERRED_SIGNIN_KEY);
        localStorage.removeItem('study_alpha_telegram_welcomed');
      } catch {}
      window.dispatchEvent(new CustomEvent('study-alpha-user-logged-in'));
      setIsSignInDeferred(false);
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    } catch (err: any) {
      const code = err?.code || '';
      const friendly =
        code === 'auth/popup-closed-by-user'
          ? 'Sign-in popup was closed. Please try again.'
          : code === 'auth/popup-blocked'
          ? 'Popup was blocked by your browser. Allow popups and tap Continue with Google again.'
          : code === 'auth/network-request-failed'
          ? 'Network error reaching Google Auth (auth/network-request-failed). Check your internet, disable ad-blockers/Private DNS if active, or tap Later to browse Study Alpha pro now.'
          : err?.message || 'Google Sign-In failed. Please try again.';
      setAuthError(friendly);
      showToast(friendly, 'error');
    } finally {
      setAuthLoading(false);
    }
  }, [soundEnabled, hapticsEnabled, showToast]);

  const deferSignIn = useCallback(() => {
    try {
      localStorage.setItem(DEFERRED_SIGNIN_KEY, 'true');
    } catch {}
    setIsSignInDeferred(true);
    setAuthError(null);

    setUiModeState('varom');
    setOnboardingRequired(false);
    setThemeState('light');
    applyThemeToDom('light', 'varom');

    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast('Entered Study Alpha pro — you can sign in anytime', 'info');
  }, [applyThemeToDom, soundEnabled, hapticsEnabled, showToast]);

  const openSignInGate = useCallback(() => {
    try {
      localStorage.removeItem(DEFERRED_SIGNIN_KEY);
    } catch {}
    setAuthError(null);
    setIsSignInDeferred(false);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  }, [soundEnabled, hapticsEnabled]);

  const signOutUser = useCallback(async () => {
    try {
      try {
        localStorage.removeItem(DEFERRED_SIGNIN_KEY);
        localStorage.removeItem('study_alpha_telegram_welcomed');
      } catch {}
      setIsSignInDeferred(false);
      setDeviceKeyMismatch(null);
      await signOutGoogleAccount();
      setIsAdmin(false);
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      showToast('Signed out of Study Alpha pro', 'info');
    } catch {
      showToast('Could not sign out cleanly', 'error');
    }
  }, [showToast]);

  const completeOnboardingChoice = useCallback(
    async (choice: UiExperienceMode) => {
      const res = authUser
        ? await lockPermanentUiDecision(authUser, choice)
        : lockLocalUiDecisionDeferred(choice, recognizedDeviceName);
      saveActiveUiOverride('varom', authUser?.uid);
      hasCompletedSessionIntroRef.current = true;
      setUiModeState('varom');
      setOnboardingRequired(false);
      setModeSwitchTransition(null);
      if (modeSwitchTimerRef.current) {
        window.clearTimeout(modeSwitchTimerRef.current);
        modeSwitchTimerRef.current = null;
      }
      setThemeState('light');
      applyThemeToDom('light', 'varom');
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      showToast('Locked & Entered Light Solid UI', 'success');
    },
    [authUser, recognizedDeviceName, applyThemeToDom, soundEnabled, hapticsEnabled, showToast]
  );

  const switchUiMode = useCallback(
    (_mode: UiExperienceMode) => {
      saveActiveUiOverride('varom', authUser?.uid);
      setUiModeState('varom');
      setOnboardingRequired(false);
      setThemeState('light');
      applyThemeToDom('light', 'varom');
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      showToast('Switched to Light Solid UI', 'success');
    },
    [authUser?.uid, applyThemeToDom, soundEnabled, hapticsEnabled, showToast]
  );

  // Instant content availability: Pre-warm RAM cache & load high-performance IndexedDB cache in background at startup
  useEffect(() => {
    let active = true;
    getStoredVault();
    getCachedMaterialsFromIndexedDB()
      .then((cached) => {
        if (!active || !Array.isArray(cached) || cached.length === 0) return;
        const deleted = getDeletedIds();
        const valid = cached.filter((m) => m && m.id && !deleted.has(m.id));
        if (valid.length > 0) {
          setMaterials((curr) => {
            const merged = mergeMaterials([], [...curr, ...valid]);
            RAM_MATERIALS_CACHE = merged;
            return merged;
          });
        }
      })
      .catch((e) => console.debug('IndexedDB initial hydration note:', e));

    return () => {
      active = false;
    };
  }, []);

  const [isFirebaseConnected, setIsFirebaseConnected] = useState<boolean>(true);
  // Start syncing indicator only if vault is initially empty; cleared as soon as server data arrives
  const [isCatalogSyncing, setIsCatalogSyncing] = useState<boolean>(() => {
    const initial = getStoredVault();
    return initial.length === 0;
  });
  const autoSyncedIdsRef = useRef<Set<string>>(new Set());
  const lastMaterialsSigRef = useRef<string>('');

  const applyThemeToDomRef = useRef(applyThemeToDom);
  applyThemeToDomRef.current = applyThemeToDom;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Mount-once stable Firestore listeners for Admin remote restart/reset commands.
  // Isolated from heartbeat state so UI mode or profile updates never churn Firestore watch targets.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;

    // Automatically purge stale pre-Epoch devices, IndexedDB DP cache & access keys once on startup
    if (!didBootPurgeRef.current) {
      didBootPurgeRef.current = true;
      if (DID_EPOCH_RESET_ON_BOOT) {
        void clearFolderDpIndexedDbCache().catch(() => {});
      }
      void purgeLegacyAndPreEpochDevicesOnBoot();
    }

    const unsubGlobalRestart = subscribeToGlobalDeviceRestart((triggeredAt, triggeredBy) => {
      if (!active) return;
      void removeOwnLiveSessionDoc();
      clearLocalStateForFullDeviceRestart(triggeredAt);
      clearAllLocalKeyActivations();
      void signOutGoogleAccount().catch(() => {});
      setActivePreviewMaterial(null);
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setSearchQuery('');
      setIsSignInDeferred(false);
      setOnboardingRequired(true);
      showToastRef.current(
        `App updated & restarting device${triggeredBy ? ` (${triggeredBy})` : ''}...`,
        'info'
      );
      window.setTimeout(() => {
        window.location.reload();
      }, 450);
    });

    const unsubRemoteReset = subscribeToOwnLiveSessionReset((resetRequestedAt, resetBy) => {
      if (!active) return;
      clearLocalUiAndTempStateOnRemoteReset(resetRequestedAt);
      clearAllLocalKeyActivations();
      setActivePreviewMaterial(null);
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setSearchQuery('');
      setUiModeState('varom');
      setThemeState('light');
      applyThemeToDomRef.current('light', 'varom');
      setIsSignInDeferred(false);
      setOnboardingRequired(true);

      try {
        window.dispatchEvent(
          new CustomEvent('study-alpha-remote-reset', { detail: { resetRequestedAt, resetBy } })
        );
      } catch {}

      showToastRef.current(`Reset to starting screen${resetBy ? ` by ${resetBy}` : ''}`, 'info');
      playSound('pop', soundEnabledRef.current);
    });

    return () => {
      active = false;
      unsubGlobalRestart();
      unsubRemoteReset();
    };
  }, []);

  // Live session heartbeat publisher (writes only; decoupled from onSnapshot listeners)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;

    const pushHeartbeat = (isOnline: boolean) => {
      if (!active) return;
      upsertLiveSessionHeartbeat({
        uid: authUser?.uid || null,
        email: authUser?.email || null,
        displayName: authUser?.displayName || null,
        deviceName: recognizedDeviceName || 'Smart Device',
        uiMode: onboardingRequired ? 'pending' : uiMode,
        isActive: isOnline
      }).catch(() => {});
    };

    pushHeartbeat(true);
    const heartbeatTimer = window.setInterval(() => {
      pushHeartbeat(document.visibilityState !== 'hidden');
    }, 25000);

    const handleVisibility = () => {
      pushHeartbeat(document.visibilityState !== 'hidden');
    };
    const handlePageHide = () => {
      pushHeartbeat(false);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      active = false;
      window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [
    authUser?.uid,
    authUser?.email,
    authUser?.displayName,
    recognizedDeviceName,
    uiMode,
    onboardingRequired
  ]);

  // Real-time Firestore sync across ALL devices and BOTH UI modes (Old UI & Varom UI share 100% identical data)
  useEffect(() => {
    let active = true;

    let matChannel: BroadcastChannel | null = null;
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        matChannel = new BroadcastChannel('study_alpha_materials_channel_v1');
        matChannel.onmessage = (ev) => {
          if (!active) return;
          const { type, payload } = ev.data || {};
          if (type === 'MATERIALS_SYNC' && Array.isArray(payload)) {
            setMaterials((curr) => {
              const merged = mergeMaterials(payload, curr);
              const sig = getMaterialsSignature(merged);
              if (sig === lastMaterialsSigRef.current) return curr;
              lastMaterialsSigRef.current = sig;
              saveVault(merged);
              return merged;
            });
          } else if (type === 'MATERIAL_DELETED' && typeof payload === 'string') {
            addDeletedId(payload);
            setMaterials((curr) => {
              const filtered = curr.filter((m) => m.id !== payload);
              lastMaterialsSigRef.current = getMaterialsSignature(filtered);
              saveVault(filtered);
              return filtered;
            });
          }
        };
      }
    } catch {}

    const syncDeletedSnapshot = (snap: any, isManualCollection = false) => {
      if (!active) return;
      const localDeleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      let changed = false;

      snap.docChanges().forEach((change: any) => {
        const docId = change.doc.id;
        if (change.type === 'removed' && !isManualCollection) {
          if (!manualDeleted.has(docId) && localDeleted.has(docId)) {
            localDeleted.delete(docId);
            changed = true;
          }
        } else {
          if (!localDeleted.has(docId)) {
            localDeleted.add(docId);
            changed = true;
          }
          if (isManualCollection && !manualDeleted.has(docId)) {
            manualDeleted.add(docId);
            try {
              localStorage.setItem(MANUALLY_DELETED_KEY, JSON.stringify(Array.from(manualDeleted)));
            } catch {}
          }
        }
      });

      if (changed) {
        try {
          localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(localDeleted)));
        } catch {}
        setMaterials((curr) => {
          const filtered = curr.filter((m) => !localDeleted.has(m.id));
          lastMaterialsSigRef.current = getMaterialsSignature(filtered);
          saveVault(filtered);
          return filtered;
        });
      }
    };

    const unsubDeleted = onSnapshot(
      query(collection(db, 'deletedMaterials'), limit(250)),
      (snap) => syncDeletedSnapshot(snap, false),
      () => {}
    );

    const unsubManualDeleted = onSnapshot(
      query(collection(db, 'manuallyDeletedMaterials'), limit(250)),
      (snap) => syncDeletedSnapshot(snap, true),
      () => {}
    );

    // Clear stale automatic-deletion locks that are not developer manual deletions so real cloud docs never vanish
    try {
      const manualDeletedSet = getManuallyDeletedIds();
      const autoDeletedSet = getDeletedIds();
      let cleanedAutoLocks = false;
      autoDeletedSet.forEach((id) => {
        if (!manualDeletedSet.has(id)) {
          autoDeletedSet.delete(id);
          cleanedAutoLocks = true;
        }
      });
      if (cleanedAutoLocks) {
        localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(autoDeletedSet)));
      }
    } catch {}

    const syncSafetyTimer = window.setTimeout(() => {
      if (active) setIsCatalogSyncing(false);
    }, 700);

    let vaultFallbackRequested = false;

    const handleCollectionSnapshot = (snap: any) => {
      if (!active) return;
      setIsFirebaseConnected(true);
      setIsCatalogSyncing(false);

      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      const incoming: StudyMaterial[] = [];
      const cloudIds = new Set<string>();

      snap.forEach((d: any) => {
        const rawData = { ...(d.data() as any), id: d.id } as StudyMaterial;
        if (!isAllowedUserDriveMaterial(rawData)) {
          // Purge any pre-seeded dummy or mock item from Firestore automatically
          deleteDoc(doc(db, 'studyMaterials', d.id)).catch(() => {});
          deleteDoc(doc(db, 'permanentCloudVault', d.id)).catch(() => {});
          return;
        }
        cloudIds.add(d.id);
        if (!deleted.has(d.id) && !manualDeleted.has(d.id)) {
          incoming.push(rawData);
        }
      });

      setMaterials((curr) => {
        const aliveCurr = curr.filter((m) => !deleted.has(m.id) && !manualDeleted.has(m.id));
        const merged = mergeMaterials(incoming, aliveCurr);
        const sig = getMaterialsSignature(merged);
        if (sig === lastMaterialsSigRef.current) return curr;
        lastMaterialsSigRef.current = sig;
        saveVault(merged);
        return merged;
      });

      // Automatic background cloud backfill: push any local vault materials not yet in Firestore
      const localVault = getStoredVault().filter(
        (m) =>
          m &&
          m.id &&
          !deleted.has(m.id) &&
          !manualDeleted.has(m.id) &&
          !cloudIds.has(m.id) &&
          !autoSyncedIdsRef.current.has(m.id) &&
          !(m.driveUrl || '').startsWith('blob:')
      );

      if (localVault.length > 0 && !snap.metadata?.fromCache) {
        localVault.slice(0, 20).forEach((mat) => {
          autoSyncedIdsRef.current.add(mat.id);
          const cleanMat = sanitizeMaterialForFirestore(mat);
          setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {
            autoSyncedIdsRef.current.delete(mat.id);
          });
          setDoc(doc(db, 'permanentCloudVault', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
        });
      }
    };

    const unsubMaterials = onSnapshot(
      query(collection(db, 'studyMaterials'), limit(600)),
      (snap) => {
        handleCollectionSnapshot(snap);
        if (snap.empty && !vaultFallbackRequested && active) {
          vaultFallbackRequested = true;
          getDocs(query(collection(db, 'permanentCloudVault'), limit(400)))
            .then((vaultSnap) => {
              if (active && !vaultSnap.empty) {
                handleCollectionSnapshot(vaultSnap);
              }
            })
            .catch(() => {});
        }
      },
      (err) => {
        setIsCatalogSyncing(false);
        if ((err as any)?.code === 'unavailable' || (err as any)?.code === 'failed-precondition') {
          setIsFirebaseConnected(false);
          return;
        }
        console.warn('Real-time studyMaterials listener status:', err?.message || err);
      }
    );

    const liveConfigDocRef = doc(db, 'liveMaterialsConfig', 'current');
    const unsubLiveConfig = onSnapshot(
      liveConfigDocRef,
      (docSnap) => {
        if (!active || !docSnap.exists()) return;
        const data = docSnap.data();
        const deleted = getDeletedIds();
        const manualDeleted = getManuallyDeletedIds();
        const extraItems: StudyMaterial[] = [];
        if (
          data?.lastAdded &&
          data.lastAdded.id &&
          !deleted.has(data.lastAdded.id) &&
          !manualDeleted.has(data.lastAdded.id)
        ) {
          extraItems.push(data.lastAdded as StudyMaterial);
        }
        if (Array.isArray(data?.materials)) {
          data.materials.forEach((m: StudyMaterial) => {
            if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id)) {
              extraItems.push(m);
            }
          });
        }
        if (extraItems.length > 0) {
          setMaterials((curr) => {
            const merged = mergeMaterials(extraItems, curr);
            const sig = getMaterialsSignature(merged);
            if (sig === lastMaterialsSigRef.current) return curr;
            lastMaterialsSigRef.current = sig;
            saveVault(merged);
            return merged;
          });
        }
      },
      () => {}
    );

    const handleOnlineSync = () => {
      if (!active) return;
      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      const vault = getStoredVault().filter(
        (m) => m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && !(m.driveUrl || '').startsWith('blob:')
      );
      vault.slice(0, 25).forEach((mat) => {
        const cleanMat = sanitizeMaterialForFirestore(mat);
        setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
        setDoc(doc(db, 'permanentCloudVault', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
      });
    };

    const handleStorageEvent = (e: StorageEvent) => {
      if (!active) return;
      if (e.key === PERMANENT_VAULT_KEY || e.key === SYNCED_MATERIALS_KEY) {
        setMaterials((curr) => {
          const merged = mergeMaterials(getStoredVault(), curr);
          const sig = getMaterialsSignature(merged);
          if (sig === lastMaterialsSigRef.current) return curr;
          lastMaterialsSigRef.current = sig;
          return merged;
        });
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnlineSync);
      window.addEventListener('storage', handleStorageEvent);
    }

    return () => {
      active = false;
      window.clearTimeout(syncSafetyTimer);
      if (matChannel) {
        try {
          matChannel.close();
        } catch {}
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnlineSync);
        window.removeEventListener('storage', handleStorageEvent);
      }
      unsubDeleted();
      unsubManualDeleted();
      unsubMaterials();
      unsubLiveConfig();
    };
  }, [authUser?.uid]);

  // Admin PIN verification (active session only — never permanently remembered on device)
  const unlockAdminWithPin = useCallback(async (pin: string) => {
    const cleanPin = pin.trim().toUpperCase();
    if (
      cleanPin === 'ADMIN1065' ||
      cleanPin === 'DSLEGEND1065' ||
      cleanPin === '8249953796' ||
      cleanPin === '691469' ||
      cleanPin === 'ADMIN-SUPER-ACCESS-8249953796'
    ) {
      clearLegacyAdminDeviceClaim();
      setIsAdmin(true);
      return { success: true };
    }
    return { success: false, message: 'Invalid verification code. Access denied.' };
  }, []);

  const logoutAdmin = useCallback(() => {
    clearLegacyAdminDeviceClaim();
    setIsAdmin(false);
    showToast('Logged out of Admin Portal', 'info');
  }, [showToast]);

  // Create Material
  const createStudyMaterial = useCallback(
    async (
      matData: Omit<StudyMaterial, 'id' | 'createdAt'>,
      options?: { silent?: boolean }
    ) => {
      const cleanSub = (matData.subFolderId || '').trim().toLowerCase();
      const sanitizedDriveUrl = matData.driveUrl ? sanitizeInputUrl(matData.driveUrl) : undefined;
      const sanitizedPdfUrl = matData.pdfUrl ? sanitizeInputUrl(matData.pdfUrl) : undefined;
      const primaryMediaUrl = sanitizedDriveUrl || sanitizedPdfUrl || '';
      const isPhoto = cleanSub === 'photos' || matData.type === 'photo';
      const isYouTube = Boolean(!isPhoto && extractYouTubeId(primaryMediaUrl));
      const isLectureSub =
        !isPhoto &&
        (cleanSub === 'lecture' ||
          cleanSub === 'corn' ||
          cleanSub === 'leaks' ||
          (matData.subjectId || '').trim().toLowerCase() === 'marathon');

      let sub = cleanSub || matData.subFolderId;
      if (!isLectureSub && !isPhoto && (!sub || sub === 'notes')) {
        if (/\b(acp|advanced concept problem)\b/i.test(matData.title) && isSubFolderAllowedForSubject(matData.subjectId, 'acp')) sub = 'acp';
        else if (/\b(dpp|daily practice problem)\b/i.test(matData.title) && isSubFolderAllowedForSubject(matData.subjectId, 'dpp')) sub = 'dpp';
      }

      const type = isPhoto
        ? 'photo'
        : isYouTube
        ? 'video'
        : isLectureSub
        ? matData.type === 'pdf'
          ? 'pdf'
          : 'video'
        : ['notes', 'acp', 'module'].includes(sub || '')
        ? 'notes'
        : ['dpp', 'test', 'qna', 'sample_papers'].includes(sub || '')
        ? 'questions'
        : matData.type || 'notes';

      const autoThumb = !isPhoto
        ? getAutoLectureThumbnail(primaryMediaUrl) || getYouTubeThumbnail(primaryMediaUrl, 'hq')
        : undefined;
      const nowIso = new Date().toISOString();
      const newMat: StudyMaterial = sanitizeMaterialForFirestore({
        ...matData,
        subFolderId: sub,
        type,
        driveUrl: sanitizedDriveUrl || matData.driveUrl,
        pdfUrl: sanitizedPdfUrl || (!isPhoto ? sanitizedDriveUrl || matData.driveUrl : undefined),
        size: isYouTube && (!matData.size || matData.size === 'PDF') ? 'YouTube Video' : matData.size,
        thumbnailUrl: matData.thumbnailUrl || autoThumb || undefined,
        id: `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      autoSyncedIdsRef.current.add(newMat.id);

      setMaterials((curr) => {
        const next = [newMat, ...curr.filter((m) => m.id !== newMat.id)];
        lastMaterialsSigRef.current = getMaterialsSignature(next);
        saveVault(next);
        try {
          if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
            const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
            bc.postMessage({ type: 'MATERIALS_SYNC', payload: next });
            bc.close();
          }
        } catch {}
        return next;
      });

      try {
        await setDoc(doc(db, 'studyMaterials', newMat.id), newMat, { merge: true });
        await setDoc(doc(db, 'permanentCloudVault', newMat.id), newMat, { merge: true }).catch(() => {});
        // Keep liveMaterialsConfig lightweight (strip large base64 thumbnailUrl so config doc stays tiny)
        const lightLastAdded = cleanObject({
          ...newMat,
          thumbnailUrl:
            newMat.thumbnailUrl && !newMat.thumbnailUrl.startsWith('data:')
              ? newMat.thumbnailUrl
              : undefined
        });
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          cleanObject({
            lastAdded: lightLastAdded,
            materialsCount: materials.length + 1,
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            updatedAt: nowIso
          }),
          { merge: true }
        ).catch(() => {});
        setIsFirebaseConnected(true);
        if (!options?.silent) {
          showToast(`Material "${newMat.title}" broadcasted live to all devices!`, 'success');
          playSound('success', soundEnabled);
          triggerHaptic('success', hapticsEnabled);
        }
      } catch (err) {
        console.warn('Broadcasting notice (stored locally):', err);
        autoSyncedIdsRef.current.delete(newMat.id);
        if (!options?.silent) {
          showToast('Saved locally in vault; Cloud sync will resume online.', 'info');
        }
      }
    },
    [materials.length, showToast, soundEnabled, hapticsEnabled]
  );

  // Bulk Create Materials (atomic batch insert + live cloud sync)
  const bulkCreateStudyMaterials = useCallback(
    async (items: Array<Omit<StudyMaterial, 'id' | 'createdAt'>>) => {
      if (!Array.isArray(items) || items.length === 0) {
        return { success: false, count: 0, syncedCloud: false };
      }

      const baseTime = Date.now();
      const createdList: StudyMaterial[] = items.map((matData, idx) => {
        const cleanSub = (matData.subFolderId || '').trim().toLowerCase();
        const sanitizedDriveUrl = matData.driveUrl ? sanitizeInputUrl(matData.driveUrl) : undefined;
        const sanitizedPdfUrl = matData.pdfUrl ? sanitizeInputUrl(matData.pdfUrl) : undefined;
        const primaryMediaUrl = sanitizedDriveUrl || sanitizedPdfUrl || '';
        const isPhoto = cleanSub === 'photos' || matData.type === 'photo';
        const isYouTube = Boolean(!isPhoto && extractYouTubeId(primaryMediaUrl));
        const isLectureSub =
          !isPhoto &&
          (cleanSub === 'lecture' ||
            cleanSub === 'corn' ||
            cleanSub === 'leaks' ||
            (matData.subjectId || '').trim().toLowerCase() === 'marathon');

        const sub = cleanSub || matData.subFolderId || (isPhoto ? 'photos' : isYouTube ? 'lecture' : 'notes');
        const type = isPhoto
          ? 'photo'
          : isYouTube
          ? 'video'
          : isLectureSub
          ? matData.type === 'pdf'
            ? 'pdf'
            : 'video'
          : ['notes', 'acp', 'module'].includes(sub || '')
          ? 'notes'
          : ['dpp', 'test', 'qna', 'sample_papers'].includes(sub || '')
          ? 'questions'
          : matData.type || 'notes';

        const autoThumb = !isPhoto
          ? getAutoLectureThumbnail(primaryMediaUrl) || getYouTubeThumbnail(primaryMediaUrl, 'hq')
          : undefined;
        const itemIso = new Date(baseTime + idx).toISOString();

        return sanitizeMaterialForFirestore({
          ...matData,
          subFolderId: sub,
          type,
          driveUrl: sanitizedDriveUrl || matData.driveUrl,
          pdfUrl: sanitizedPdfUrl || (!isPhoto ? sanitizedDriveUrl || matData.driveUrl : undefined),
          size: isYouTube && (!matData.size || matData.size === 'PDF') ? 'YouTube Video' : matData.size,
          thumbnailUrl: matData.thumbnailUrl || autoThumb || undefined,
          id: `mat_${baseTime}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
          createdAt: itemIso,
          updatedAt: itemIso
        });
      });

      for (const m of createdList) {
        autoSyncedIdsRef.current.add(m.id);
      }

      const nextCountRef = { total: materials.length + createdList.length };
      setMaterials((curr) => {
        const existingIdSet = new Set(createdList.map((m) => m.id));
        const next = [...createdList, ...curr.filter((m) => !existingIdSet.has(m.id))];
        nextCountRef.total = next.length;
        lastMaterialsSigRef.current = getMaterialsSignature(next);
        saveVault(next);
        try {
          if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
            const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
            bc.postMessage({ type: 'MATERIALS_SYNC', payload: next });
            bc.close();
          }
        } catch {}
        return next;
      });

      let syncedCloud = false;
      try {
        const CHUNK_SIZE = 150;
        for (let i = 0; i < createdList.length; i += CHUNK_SIZE) {
          const chunk = createdList.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.set(doc(db, 'studyMaterials', item.id), item, { merge: true });
            batch.set(doc(db, 'permanentCloudVault', item.id), item, { merge: true });
          }
          await batch.commit();
        }

        const lastItem = createdList[createdList.length - 1];
        const lightLastAdded = cleanObject({
          ...lastItem,
          thumbnailUrl:
            lastItem.thumbnailUrl && !lastItem.thumbnailUrl.startsWith('data:')
              ? lastItem.thumbnailUrl
              : undefined
        });
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          cleanObject({
            lastAdded: lightLastAdded,
            materialsCount: nextCountRef.total,
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        ).catch(() => {});

        setIsFirebaseConnected(true);
        syncedCloud = true;
      } catch (err) {
        console.warn('Bulk broadcast notice (stored locally):', err);
        for (const item of createdList) {
          autoSyncedIdsRef.current.delete(item.id);
        }
      }

      return { success: true, count: createdList.length, syncedCloud };
    },
    [materials.length]
  );

  // Update Material
  const updateStudyMaterial = useCallback(
    async (id: string, updates: Partial<StudyMaterial>) => {
      const updatedAt = new Date().toISOString();
      let fullUpdatedMat: StudyMaterial | null = null;

      const normalizedUpdates: Partial<StudyMaterial> = { ...updates };
      if (typeof updates.driveUrl === 'string' && updates.driveUrl.trim()) {
        const sanitizedDrive = sanitizeInputUrl(updates.driveUrl);
        normalizedUpdates.driveUrl = sanitizedDrive;
        if (updates.pdfUrl === undefined) {
          normalizedUpdates.pdfUrl = sanitizedDrive;
        }
        if (extractYouTubeId(sanitizedDrive)) {
          normalizedUpdates.type = 'video';
          if (!updates.size) {
            normalizedUpdates.size = 'YouTube Video';
          }
          if (!updates.thumbnailUrl) {
            normalizedUpdates.thumbnailUrl =
              getYouTubeThumbnail(sanitizedDrive, 'hq') || undefined;
          }
        }
      }

      setMaterials((curr) => {
        const next = curr.map((m) => {
          if (m.id === id) {
            fullUpdatedMat = sanitizeMaterialForFirestore({ ...m, ...normalizedUpdates, id, updatedAt });
            return fullUpdatedMat;
          }
          return m;
        });
        lastMaterialsSigRef.current = getMaterialsSignature(next);
        saveVault(next);
        try {
          if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
            const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
            bc.postMessage({ type: 'MATERIALS_SYNC', payload: next });
            bc.close();
          }
        } catch {}
        return next;
      });

      if (!fullUpdatedMat) {
        const fromVault = getStoredVault().find((m) => m.id === id);
        if (fromVault) {
          fullUpdatedMat = sanitizeMaterialForFirestore({ ...fromVault, ...normalizedUpdates, id, updatedAt });
        }
      }

      try {
        const payloadToWrite = fullUpdatedMat
          ? fullUpdatedMat
          : cleanObject({ ...updates, id, updatedAt });
        await setDoc(doc(db, 'studyMaterials', id), payloadToWrite, { merge: true });
        if (fullUpdatedMat) {
          await setDoc(doc(db, 'permanentCloudVault', id), fullUpdatedMat, { merge: true }).catch(() => {});
        }
        setIsFirebaseConnected(true);
        showToast('Material updated & synced across devices!', 'success');
      } catch (err) {
        console.warn('Update notice (stored locally):', err);
      }
    },
    [showToast]
  );

  // Delete Material (Developer Manual Deletion - Never Auto-Restored)
  const deleteStudyMaterial = useCallback(
    async (id: string) => {
      addManuallyDeletedId(id);
      addDeletedId(id);
      setMaterials((curr) => {
        const next = curr.filter((m) => m.id !== id);
        lastMaterialsSigRef.current = getMaterialsSignature(next);
        saveVault(next);
        try {
          if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
            const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
            bc.postMessage({ type: 'MATERIAL_DELETED', payload: id });
            bc.close();
          }
        } catch {}
        return next;
      });

      try {
        await Promise.all([
          deleteDoc(doc(db, 'studyMaterials', id)).catch(() => {}),
          deleteDoc(doc(db, 'permanentCloudVault', id)).catch(() => {}),
          setDoc(
            doc(db, 'manuallyDeletedMaterials', id),
            {
              id,
              manuallyDeletedAt: new Date().toISOString(),
              isManual: true,
              canNeverBeRestored: true
            },
            { merge: true }
          ).catch(() => {}),
          setDoc(
            doc(db, 'deletedMaterials', id),
            { id, deletedAt: new Date().toISOString(), isManual: true },
            { merge: true }
          ).catch(() => {})
        ]);
        showToast('Material permanently deleted across all devices', 'info');
        playSound('delete', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
      } catch (err) {
        console.warn('Delete notice (stored locally):', err);
      }
    },
    [showToast, soundEnabled, hapticsEnabled]
  );

  // Reorder Materials
  const reorderStudyMaterials = useCallback(
    async (reordered: StudyMaterial[]) => {
      if (!reordered || reordered.length === 0) return { success: true, count: 0 };
      const orderMap = new Map<string, number>();
      reordered.forEach((m, idx) => orderMap.set(m.id, idx));

      setMaterials((curr) => {
        const updated = curr.map((m) => (orderMap.has(m.id) ? { ...m, orderIndex: orderMap.get(m.id) } : m));
        updated.sort((a, b) => {
          const idxA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
          const idxB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
          if (idxA !== idxB) return idxA - idxB;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });
        lastMaterialsSigRef.current = getMaterialsSignature(updated);
        saveVault(updated);
        return updated;
      });

      try {
        const nowIso = new Date().toISOString();
        const batchUpdates = reordered.map((m, idx) => {
          const cleanMat = sanitizeMaterialForFirestore({ ...m, orderIndex: idx, updatedAt: nowIso });
          return Promise.all([
            setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }),
            setDoc(doc(db, 'permanentCloudVault', cleanMat.id), cleanMat, { merge: true }).catch(() => {})
          ]);
        });
        await Promise.all(batchUpdates);
        showToast('New lecture order saved & broadcasted live!', 'success');
        return { success: true, count: reordered.length };
      } catch (err) {
        console.warn('Reorder notice (saved locally):', err);
        return { success: true, count: reordered.length };
      }
    },
    [showToast]
  );

  // Push all local materials to cloud
  const pushAllLocalMaterialsToCloud = useCallback(async () => {
    try {
      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      const vault = getStoredVault().filter(
        (m) => m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id)
      );
      const combinedMap = new Map<string, StudyMaterial>();
      for (const m of vault) combinedMap.set(m.id, m);
      for (const m of materials) {
        if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id)) {
          combinedMap.set(m.id, m);
        }
      }
      const target = Array.from(combinedMap.values());
      if (target.length === 0) return { success: true, count: 0 };

      let count = 0;
      await Promise.all(
        target.map(async (mat) => {
          const cleanMat = sanitizeMaterialForFirestore(mat);
          await setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true });
          await setDoc(doc(db, 'permanentCloudVault', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
          autoSyncedIdsRef.current.add(cleanMat.id);
          count++;
        })
      );

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materialsCount: count,
          lastLiveSyncAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }),
        { merge: true }
      ).catch(() => {});

      setIsFirebaseConnected(true);
      return { success: true, count };
    } catch (err: any) {
      console.warn('Sync notice (operating offline):', err);
      return { success: false, count: 0, error: err?.message || 'Error uploading to cloud' };
    }
  }, [materials]);

  // Restore all data from Google Drive Backup
  const restoreAllDataFromGoogleDriveBackup = useCallback(async () => {
    try {
      try {
        localStorage.removeItem(DELETED_IDS_KEY);
      } catch {}
      const snap = await getDocs(collection(db, 'studyMaterials'));
      const list: StudyMaterial[] = [];
      snap.forEach((d) => list.push({ ...(d.data() as any), id: d.id }));

      let backupConfigList: StudyMaterial[] = [];
      try {
        const configSnap = await getDocs(collection(db, 'liveMaterialsConfig'));
        configSnap.forEach((d) => {
          const data = d.data();
          if (Array.isArray(data?.materials)) backupConfigList = [...backupConfigList, ...data.materials];
        });
      } catch {}

      const restored = mergeMaterials([...list, ...backupConfigList]);
      setMaterials(restored);
      saveVault(restored);

      for (const m of restored) {
        if (m && m.id) {
          const cleanMat = sanitizeMaterialForFirestore(m);
          await setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materialsCount: restored.length,
          lastGoogleDriveRestoreAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }),
        { merge: true }
      ).catch(() => {});

      return { success: true, count: restored.length };
    } catch (err: any) {
      console.warn('Google Drive restore notice (offline/empty):', err);
      return { success: false, count: 0, error: err?.message || 'Error restoring from cloud backup.' };
    }
  }, []);

  // Live Cloud Auto-Recovery: Restores all automatically deleted / erased data from real-time cloud database
  // while strictly ensuring that files manually deleted by the developer can NEVER be restored.
  const restoreAutoErasedData = useCallback(async () => {
    try {
      // 1. Collect all developer manual deletion IDs
      const manualDeletedSet = getManuallyDeletedIds();
      try {
        const manualSnap = await getDocs(collection(db, 'manuallyDeletedMaterials'));
        manualSnap.forEach((d) => manualDeletedSet.add(d.id));
      } catch {}

      // 2. Clear any accidental automatic deletion locks from standard deleted list
      const autoDeletedSet = getDeletedIds();
      let hadAutoDeleted = false;
      autoDeletedSet.forEach((id) => {
        if (!manualDeletedSet.has(id)) {
          autoDeletedSet.delete(id);
          hadAutoDeleted = true;
        }
      });
      if (hadAutoDeleted) {
        try {
          localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(autoDeletedSet)));
        } catch {}
      }

      // 3. Load all candidates from Permanent Cloud Vault in Firestore
      const masterCloudMap = new Map<string, StudyMaterial>();

      // A: Initial pre-seeded materials
      if (Array.isArray(INITIAL_MATERIALS)) {
        INITIAL_MATERIALS.forEach((m) => {
          if (m && m.id && !manualDeletedSet.has(m.id)) {
            masterCloudMap.set(m.id, m);
          }
        });
      }

      // B: Permanent Cloud Vault collection in Firestore
      try {
        const vaultSnap = await getDocs(collection(db, 'permanentCloudVault'));
        vaultSnap.forEach((d) => {
          const data = d.data() as StudyMaterial;
          if (data && data.id && !manualDeletedSet.has(data.id)) {
            masterCloudMap.set(data.id, { ...data, id: data.id });
          }
        });
      } catch {}

      // C: Live Materials Config document in Firestore
      try {
        const configSnap = await getDocs(collection(db, 'liveMaterialsConfig'));
        configSnap.forEach((d) => {
          const data = d.data();
          if (Array.isArray(data?.materials)) {
            data.materials.forEach((m: StudyMaterial) => {
              if (m && m.id && !manualDeletedSet.has(m.id)) {
                masterCloudMap.set(m.id, m);
              }
            });
          }
        });
      } catch {}

      // D: Active Study Materials collection in Firestore
      try {
        const studySnap = await getDocs(collection(db, 'studyMaterials'));
        studySnap.forEach((d) => {
          const data = d.data() as StudyMaterial;
          if (data && data.id && !manualDeletedSet.has(data.id)) {
            masterCloudMap.set(data.id, { ...data, id: data.id });
          }
        });
      } catch {}

      // 4. Compare with current in-memory materials to find what was auto-erased
      const activeIds = new Set(materials.map((m) => m.id));
      const toRestore: StudyMaterial[] = [];

      masterCloudMap.forEach((mat) => {
        if (!activeIds.has(mat.id) && !manualDeletedSet.has(mat.id)) {
          toRestore.push(mat);
        }
      });

      const skippedManualCount = manualDeletedSet.size;

      if (toRestore.length === 0) {
        showToast('All cloud data is already intact. 0 auto-erased files found.', 'info');
        return {
          success: true,
          restoredCount: 0,
          skippedManualCount,
          message: 'All cloud data is already live. 0 auto-erased files detected.'
        };
      }

      // 5. Restore missing materials live into Firestore studyMaterials and cloud vault
      for (const mat of toRestore) {
        const cleanMat = sanitizeMaterialForFirestore(mat);
        await Promise.all([
          setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {}),
          setDoc(doc(db, 'permanentCloudVault', cleanMat.id), cleanMat, { merge: true }).catch(() => {})
        ]);
      }

      // 6. Update local state and vault
      const nextMaterials = mergeMaterials([...materials, ...toRestore]);
      setMaterials(nextMaterials);
      saveVault(nextMaterials);

      // 7. Update Live Materials Config so all other devices receive the live real-time restore
      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materialsCount: nextMaterials.length,
          lastAutoCloudRestoredAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }),
        { merge: true }
      ).catch(() => {});

      showToast(`Restored ${toRestore.length} auto-erased materials live from Cloud!`, 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);

      return {
        success: true,
        restoredCount: toRestore.length,
        skippedManualCount,
        message: `Restored ${toRestore.length} auto-erased items live! (${skippedManualCount} manually deleted files kept permanently removed).`
      };
    } catch (err: any) {
      console.error('Cloud auto-restoration error:', err);
      showToast('Error connecting to cloud database', 'error');
      return {
        success: false,
        restoredCount: 0,
        skippedManualCount: 0,
        error: err?.message || 'Error auto-restoring from cloud database.'
      };
    }
  }, [materials, soundEnabled, hapticsEnabled, showToast]);

  // Export JSON backup
  const exportBackupJson = useCallback(() => {
    const backup = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
      materialsCount: materials.length,
      materials
    };
    return JSON.stringify(backup, null, 2);
  }, [materials]);

  // Import JSON backup
  const importBackupJson = useCallback(async (jsonString: string) => {
    try {
      const parsed = JSON.parse(jsonString);
      const list: StudyMaterial[] = Array.isArray(parsed) ? parsed : parsed?.materials || [];
      if (!Array.isArray(list) || list.length === 0) {
        return { success: false, count: 0, error: 'No valid materials found in the uploaded file.' };
      }

      setMaterials((curr) => {
        const merged = mergeMaterials(list, curr);
        saveVault(merged);
        return merged;
      });

      for (const m of list) {
        if (m && m.id) {
          const cleanMat = sanitizeMaterialForFirestore(m);
          await setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
          await setDoc(doc(db, 'permanentCloudVault', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        {
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          lastRestoreAt: new Date().toISOString(),
          restoredCount: list.length,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      ).catch(() => {});

      return { success: true, count: list.length };
    } catch (err: any) {
      return { success: false, count: 0, error: err?.message || 'Invalid JSON file.' };
    }
  }, []);

  // Reset entire materials library to full default subjects & subfolders catalog
  const resetToDefaultLibrary = useCallback(async () => {
    try {
      localStorage.removeItem(DELETED_IDS_KEY);
      localStorage.removeItem(MANUALLY_DELETED_KEY);
      const defaults = [...INITIAL_MATERIALS];
      setMaterials(defaults);
      saveVault(defaults);

      for (const m of defaults) {
        if (m && m.id) {
          const cleanMat = sanitizeMaterialForFirestore(m);
          await setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materialsCount: defaults.length,
          lastResetAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }),
        { merge: true }
      ).catch(() => {});

      showToast(`Restored all ${defaults.length} default study materials across all subjects!`, 'success');
      return { success: true, count: defaults.length };
    } catch (err: any) {
      console.warn('Error resetting library:', err);
      return { success: false, count: 0, error: err?.message };
    }
  }, [showToast]);

  // Restore Single Material
  const restoreStudyMaterial = useCallback(
    async (id: string) => {
      removeDeletedId(id);
      try {
        await deleteDoc(doc(db, 'deletedMaterials', id)).catch(() => {});
      } catch {}

      const snap = await getDocs(collection(db, 'studyMaterials')).catch(() => null);
      const list: StudyMaterial[] = [];
      if (snap) snap.forEach((d) => list.push({ ...(d.data() as any), id: d.id }));

      const restored = mergeMaterials(list, getStoredVault());
      setMaterials(restored);
      saveVault(restored);
      showToast('Material brought back!', 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    },
    [showToast, soundEnabled, hapticsEnabled]
  );

  // Restore ALL Deleted Materials & Cloud Sync Across Devices
  const restoreAllDeletedMaterials = useCallback(async () => {
    try {
      clearDeletedIds();
      try {
        const deletedSnap = await getDocs(collection(db, 'deletedMaterials'));
        const deletePromises: Promise<any>[] = [];
        deletedSnap.forEach((d) => {
          deletePromises.push(deleteDoc(doc(db, 'deletedMaterials', d.id)).catch(() => {}));
        });
        await Promise.all(deletePromises);
      } catch (err) {
        console.warn('Note deleting firestore deletedMaterials collection docs:', err);
      }

      const snap = await getDocs(collection(db, 'studyMaterials')).catch(() => null);
      const cloudList: StudyMaterial[] = [];
      if (snap) snap.forEach((d) => cloudList.push({ ...(d.data() as any), id: d.id }));

      let backupConfigList: StudyMaterial[] = [];
      try {
        const configSnap = await getDocs(collection(db, 'liveMaterialsConfig'));
        configSnap.forEach((d) => {
          const data = d.data();
          if (Array.isArray(data?.materials)) backupConfigList = [...backupConfigList, ...data.materials];
        });
      } catch {}

      let rawVault: StudyMaterial[] = [];
      try {
        const raw = localStorage.getItem(PERMANENT_VAULT_KEY) || localStorage.getItem(SYNCED_MATERIALS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) rawVault = parsed;
        }
      } catch {}

      const allCandidate = [...cloudList, ...backupConfigList, ...rawVault, ...INITIAL_MATERIALS];
      const map = new Map<string, StudyMaterial>();
      for (const m of allCandidate) {
        if (m && m.id) map.set(m.id, m);
      }
      const restored = Array.from(map.values());

      setMaterials(restored);
      saveVault(restored);

      for (const m of restored) {
        if (m && m.id) {
          const cleanMat = sanitizeMaterialForFirestore(m);
          await setDoc(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materialsCount: restored.length,
          lastRestoredAllAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }),
        { merge: true }
      ).catch(() => {});

      showToast(`Brought back ${restored.length} materials & synced across all devices!`, 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      return { success: true, count: restored.length };
    } catch (err: any) {
      console.warn('Restore error:', err);
      showToast('Error restoring deleted data', 'error');
      return { success: false, count: 0, error: err?.message || 'Error restoring deleted materials.' };
    }
  }, [showToast, soundEnabled, hapticsEnabled]);

  const materialsBySubject = useMemo(() => {
    if (materials.length === 0) {
      if (RAM_DIRECTORY_TREE_CACHE) return RAM_DIRECTORY_TREE_CACHE;
      try {
        const raw = sessionStorage.getItem(SESSION_DIR_TREE_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, StudyMaterial[]>;
          if (parsed && typeof parsed === 'object') {
            RAM_DIRECTORY_TREE_CACHE = parsed;
            return parsed;
          }
        }
      } catch {}
    }

    const index: Record<string, StudyMaterial[]> = {};
    for (const m of materials) {
      const key = normalizeContextSubjectId(m.subjectId);
      if (!index[key]) index[key] = [];
      index[key].push(m);
    }
    RAM_DIRECTORY_TREE_CACHE = index;
    try {
      const compactIndex: Record<string, StudyMaterial[]> = {};
      for (const [k, list] of Object.entries(index)) {
        compactIndex[k] = list.slice(0, 120).map((item) => ({
          ...item,
          thumbnailUrl:
            item.thumbnailUrl && item.thumbnailUrl.startsWith('data:') && item.thumbnailUrl.length > 8000
              ? undefined
              : item.thumbnailUrl
        }));
      }
      sessionStorage.setItem(SESSION_DIR_TREE_CACHE_KEY, JSON.stringify(compactIndex));
    } catch {}
    return index;
  }, [materials]);

  const updateStreamWorkerBaseUrl = useCallback(
    async (rawUrl: string) => {
      const updatedBy = authUser?.email || recognizedDeviceName || 'admin';
      const result = await saveWorkerBaseUrlToCloudAndLocal(rawUrl, updatedBy);
      if (result.ok) {
        setStreamWorkerBaseUrl(result.normalized);
      }
      return result;
    },
    [authUser?.email, recognizedDeviceName]
  );

  const setSaProKeyCodeRequired = useCallback(
    async (
      required: boolean
    ): Promise<{ ok: boolean; syncedCloud: boolean; error?: string }> => {
      if (!isAdmin) {
        return {
          ok: false,
          syncedCloud: false,
          error: 'Only verified admins can change the live SA-PRO keycode setting.'
        };
      }
      const updater = authUser?.displayName || authUser?.email || 'Admin';
      const result = await saveSaProKeyCodeRequirement(required, updater);
      if (result.ok) {
        setSaProKeyCodeConfig(result.config);
      }
      return {
        ok: result.ok,
        syncedCloud: result.syncedCloud,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const setPwKeyCodeRequired = useCallback(
    async (
      required: boolean
    ): Promise<{ ok: boolean; syncedCloud: boolean; error?: string }> => {
      if (!isAdmin) {
        return {
          ok: false,
          syncedCloud: false,
          error: 'Only verified admins can change the live PW keycode setting.'
        };
      }
      const updater = authUser?.displayName || authUser?.email || 'Admin';
      const result = await savePwKeyCodeRequirement(required, updater);
      if (result.ok) {
        setPwKeyCodeConfig(result.config);
      }
      return {
        ok: result.ok,
        syncedCloud: result.syncedCloud,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const setLightsOutEnabled = useCallback(
    async (
      enabled: boolean
    ): Promise<{ ok: boolean; syncedCloud: boolean; error?: string }> => {
      if (!isAdmin) {
        return {
          ok: false,
          syncedCloud: false,
          error: 'Only verified admins can toggle Lights Out mode.'
        };
      }
      const updater = authUser?.displayName || authUser?.email || 'Admin';
      const result = await saveLightsOutState(enabled, updater);
      if (result.ok) {
        setLightsOutConfig(result.config);
      }
      return {
        ok: result.ok,
        syncedCloud: result.syncedCloud,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const connectGoogleDriveAccount = useCallback(
    async (preferredEmail: string = DEFAULT_DRIVE_GMAIL): Promise<boolean> => {
      setIsDriveSigningIn(true);
      try {
        const res = await signInForGoogleDrive(preferredEmail);
        setDriveAccessToken(res.accessToken);
        setDriveConnectedEmail(res.user.email || preferredEmail);
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        showToast(
          `Cloud account connected (${res.user.email || preferredEmail})`,
          'success'
        );
        return true;
      } catch (err: any) {
        const code = err?.code || '';
        const msg =
          code === 'auth/popup-closed-by-user'
            ? 'Sign-in popup was closed before completing.'
            : code === 'auth/popup-blocked'
            ? 'Popup blocked by browser. Allow popups to complete sign-in.'
            : err?.message || 'Could not connect cloud account.';
        showToast(msg, 'error');
        return false;
      } finally {
        setIsDriveSigningIn(false);
      }
    },
    [hapticsEnabled, showToast, soundEnabled]
  );

  const disconnectGoogleDriveAccount = useCallback(async () => {
    try {
      await logoutGoogle();
      setDriveAccessToken(null);
      setDriveConnectedEmail(null);
      showToast('Cloud account disconnected', 'info');
    } catch {
      showToast('Could not disconnect cloud account cleanly', 'error');
    }
  }, [showToast]);

  // Real-time Firestore listener & live mutations for Custom Folders & Folder DP Overrides across all devices
  useEffect(() => {
    const ref = doc(db, 'liveMaterialsConfig', 'customFolders');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          folders?: CustomFolderRecord[];
          dpOverrides?: Record<string, string>;
        } | undefined;
        if (Array.isArray(data?.folders)) {
          setCustomFolders(data.folders);
          try {
            localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(data.folders));
          } catch {}
          setMaterials((curr) => {
            const remapped = mergeMaterials([], curr);
            const sig = getMaterialsSignature(remapped);
            if (sig === lastMaterialsSigRef.current) return curr;
            lastMaterialsSigRef.current = sig;
            saveVault(remapped);
            return remapped;
          });
        }
        if (data?.dpOverrides && typeof data.dpOverrides === 'object') {
          const sanitized = sanitizeFolderDpOverrides(data.dpOverrides);
          setFolderDpOverrides(sanitized);
          try {
            localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(sanitized));
          } catch {}
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  const createCustomFolderLive = useCallback(
    async (folderInput: Omit<CustomFolderRecord, 'id' | 'createdAt'>) => {
      if (folderInput.kind === 'subject' && isSeparateScienceBranch(folderInput.title)) {
        showToast(
          'Physics, Chemistry, Biology & combinations belong directly inside the Science folder.',
          'info'
        );
        return;
      }
      const slug = folderInput.title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 48);
      const id = `${folderInput.kind}_${slug || 'folder'}_${Date.now().toString(36).slice(-4)}`;
      const newRecord: CustomFolderRecord = cleanObject({
        ...folderInput,
        id,
        title: folderInput.title.trim(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      const nextFolders = [...customFolders, newRecord];
      setCustomFolders(nextFolders);
      try {
        localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
      } catch {}

      try {
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'customFolders'),
          cleanObject({
            folders: nextFolders,
            dpOverrides: folderDpOverrides,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
        showToast(`Folder "${newRecord.title}" created & live across all devices!`, 'success');
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
      } catch {
        showToast(`Folder "${newRecord.title}" saved locally.`, 'info');
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled, hapticsEnabled]
  );

  const updateFolderDpLive = useCallback(
    async (folderId: string, avatarUrl: string) => {
      const cleanId = folderId.trim();
      const cleanAvatar = avatarUrl.trim();
      if (!cleanId || !cleanAvatar) return;

      const nextOverrides = {
        ...folderDpOverrides,
        [cleanId]: cleanAvatar
      };
      const nextFolders = customFolders.map((cf) =>
        cf.id === cleanId ? { ...cf, avatarUrl: cleanAvatar, updatedAt: new Date().toISOString() } : cf
      );

      setFolderDpOverrides(nextOverrides);
      setCustomFolders(nextFolders);
      try {
        localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
        localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
      } catch {}

      try {
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'customFolders'),
          cleanObject({
            folders: nextFolders,
            dpOverrides: nextOverrides,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
        showToast('Folder DP updated & synced live across all devices!', 'success');
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
      } catch {
        showToast('Folder DP saved locally.', 'info');
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled, hapticsEnabled]
  );

  const deleteCustomFolderLive = useCallback(
    async (folderId: string) => {
      const nextFolders = customFolders.filter((cf) => cf.id !== folderId);
      const nextOverrides = { ...folderDpOverrides };
      delete nextOverrides[folderId];

      setCustomFolders(nextFolders);
      setFolderDpOverrides(nextOverrides);
      try {
        localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
        localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
      } catch {}

      try {
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'customFolders'),
          cleanObject({
            folders: nextFolders,
            dpOverrides: nextOverrides,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
        showToast('Custom folder removed across all devices.', 'info');
        playSound('delete', soundEnabled);
      } catch {
        showToast('Custom folder removed locally.', 'info');
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled]
  );

  const value = useMemo(
    () => ({
      subjects,
      subFolders,
      studyMaterials: materials,
      materialsBySubject,
      deletedMaterials: [],
      selectedSubjectId,
      setSelectedSubjectId,
      selectedSubFolderId,
      setSelectedSubFolderId,
      searchQuery,
      setSearchQuery,
      activePreviewMaterial,
      setActivePreviewMaterial,
      isAdmin,
      setIsAdmin,
      unlockAdminWithPin,
      logoutAdmin,
      soundEnabled,
      setSoundEnabled,
      hapticsEnabled,
      setHapticsEnabled,
      theme,
      setTheme,
      createStudyMaterial,
      bulkCreateStudyMaterials,
      updateStudyMaterial,
      deleteStudyMaterial,
      restoreStudyMaterial,
      restoreAllDeletedMaterials,
      reorderStudyMaterials,
      pushAllLocalMaterialsToCloud,
      restoreAllDataFromGoogleDriveBackup,
      restoreAutoErasedData,
      resetToDefaultLibrary,
      exportBackupJson,
      importBackupJson,
      masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
      toasts,
      showToast,
      removeToast,
      isFirebaseConnected,
      isCatalogSyncing,
      isFolderLoading,
      setIsFolderLoading,
      openFolderWithLoading,
      authUser,
      authReady,
      authLoading,
      authError,
      isSignInDeferred,
      uiMode,
      modeSwitchTransition,
      onboardingRequired,
      deviceDecisionLoading,
      recognizedDeviceName,
      uniqueDeviceKey,
      deviceKeyMismatch,
      signInWithGoogle,
      deferSignIn,
      openSignInGate,
      signOutUser,
      completeOnboardingChoice,
      switchUiMode,
      streamWorkerBaseUrl,
      updateStreamWorkerBaseUrl,
      saProKeyCodeRequired: saProKeyCodeConfig.requireSaProKeyCode,
      saProKeyCodeConfig,
      setSaProKeyCodeRequired,
      pwKeyCodeRequired: pwKeyCodeConfig.requirePwKeyCode,
      pwKeyCodeConfig,
      setPwKeyCodeRequired,
      lightsOutEnabled: lightsOutConfig.enabled,
      lightsOutConfig,
      setLightsOutEnabled,
      driveAccessToken,
      driveConnectedEmail,
      isDriveSigningIn,
      connectGoogleDriveAccount,
      disconnectGoogleDriveAccount,
      customFolders,
      folderDpOverrides,
      createCustomFolderLive,
      updateFolderDpLive,
      deleteCustomFolderLive
    }),
    [
      subjects,
      subFolders,
      materials,
      materialsBySubject,
      selectedSubjectId,
      selectedSubFolderId,
      searchQuery,
      activePreviewMaterial,
      isAdmin,
      unlockAdminWithPin,
      logoutAdmin,
      soundEnabled,
      setSoundEnabled,
      hapticsEnabled,
      setHapticsEnabled,
      theme,
      setTheme,
      createStudyMaterial,
      bulkCreateStudyMaterials,
      updateStudyMaterial,
      deleteStudyMaterial,
      restoreStudyMaterial,
      restoreAllDeletedMaterials,
      reorderStudyMaterials,
      pushAllLocalMaterialsToCloud,
      restoreAllDataFromGoogleDriveBackup,
      restoreAutoErasedData,
      resetToDefaultLibrary,
      exportBackupJson,
      importBackupJson,
      toasts,
      showToast,
      removeToast,
      isFirebaseConnected,
      isCatalogSyncing,
      isFolderLoading,
      setIsFolderLoading,
      openFolderWithLoading,
      authUser,
      authReady,
      authLoading,
      authError,
      isSignInDeferred,
      uiMode,
      modeSwitchTransition,
      onboardingRequired,
      deviceDecisionLoading,
      recognizedDeviceName,
      uniqueDeviceKey,
      deviceKeyMismatch,
      signInWithGoogle,
      deferSignIn,
      openSignInGate,
      signOutUser,
      completeOnboardingChoice,
      switchUiMode,
      streamWorkerBaseUrl,
      updateStreamWorkerBaseUrl,
      saProKeyCodeConfig,
      setSaProKeyCodeRequired,
      pwKeyCodeConfig,
      setPwKeyCodeRequired,
      lightsOutConfig,
      setLightsOutEnabled,
      driveAccessToken,
      driveConnectedEmail,
      isDriveSigningIn,
      connectGoogleDriveAccount,
      disconnectGoogleDriveAccount,
      customFolders,
      folderDpOverrides,
      createCustomFolderLive,
      updateFolderDpLive,
      deleteCustomFolderLive
    ]
  );

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
};

export const useStudy = () => {
  const context = useContext(StudyContext);
  if (!context) {
    throw new Error('useStudy must be used within a StudyProvider');
  }
  return context;
};
