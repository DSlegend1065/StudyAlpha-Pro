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
import { emitCrispBlurTransition } from './MotionBlurContext';
import { INITIAL_SUBJECTS, SUB_FOLDERS, MASTER_DRIVE_FOLDER_URL, INITIAL_MATERIALS } from '../data/initialData';
import {
  isSeparateScienceBranch,
  isSeparateLanguageCourseFolder,
  resolveConsolidatedScienceSubjectId,
  resolveMaterialLanguageCourseTrack
} from '../utils/scienceConsolidation';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import { verifyAdminPortalPassword } from '../services/adminPasswordService';
import {
  clearAdminBearerToken,
  subscribeServerSiteState,
  syncAdminSiteStateRequest
} from '../services/adminServerSync';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  getDocs,
  getDocsFromServer,
  query,
  orderBy,
  limit,
  startAfter,
  increment,
  writeBatch,
  type Query,
  type QuerySnapshot,
  type QueryDocumentSnapshot,
  type DocumentData
} from 'firebase/firestore';
import { isAllowedUserDriveMaterial } from '../utils/materialFilter';
import {
  deduplicateMaterialsList,
  findDuplicateClusters,
  findDuplicateMatch,
  getMaterialCanonicalKeys,
  toCompactDedupeRecord
} from '../utils/materialDedupe';
import { fetchApiWithFallback, isStaticOnlyHostingOrigin } from '../utils/liveVoiceClient';
import { deleteCloudFileFromFirestore, isFirestoreQuotaExceededError } from '../utils/cloudFileStorage';
import {
  clearQuotaExceededMark,
  markQuotaExceededForToday,
  wasQuotaExceededToday
} from '../utils/quotaResetTimer';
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
  removeOwnLiveSessionDoc,
  isPrimaryAdminAuthenticated,
  removeAndRestartAllDevices
} from '../services/authAndDeviceService';
import {
  getYouTubeThumbnail,
  getAutoLectureThumbnail,
  extractYouTubeId,
  sanitizeInputUrl,
  resolveMediaUrl,
  isProtonDriveUrl,
  isWebLinkResource,
  isDirectVideoFileUrl,
  isDirectImageFileUrl
} from '../utils/driveUtils';

const WRITTEN_LINK_SIZE_LABEL_RE =
  /^(?:web\s*link|shortened\s*link|online\s*mcq\s*link|mcq\s*link|external\s*link|embedded\s*media)$/i;
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getCachedMaterialsFromIndexedDB,
  saveMaterialsToIndexedDB
} from '../utils/indexedDbCache';
import { detectUserDeviceName, clearAllLocalKeyActivations } from '../utils/deviceKeyVerification';
import { upsertLiveDeviceHeartbeat } from '../services/liveDeviceService';
import {
  fetchDeviceProfileFromCloud,
  getCachedDeviceProfile,
  lockDeviceUiPermanently
} from '../services/deviceProfileService';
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
  UserEntryRestartConfig,
  getCachedUserEntryRestartConfig,
  subscribeToUserEntryRestartConfig,
  saveUserEntryRestartState,
  getEntryRestartAckTs,
  setEntryRestartAckTs
} from '../services/userEntryRestartConfigService';
import {
  getAccessTokenSync,
  subscribeToDriveTokenState,
  signInForGoogleDrive,
  logoutGoogle
} from '../services/googleWorkspaceService';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'theme';
  title?: string;
  durationMs?: number;
  createdAt?: number;
}

interface StudyContextType {
  subjects: Subject[];
  subFolders: SubFolder[];
  studyMaterials: StudyMaterial[];
  hasMoreMaterials: boolean;
  isLoadingMoreMaterials: boolean;
  loadMoreMaterials: () => Promise<void>;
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
  ) => Promise<{ success: boolean; count: number; skippedDuplicates?: number; syncedCloud: boolean }>;
  updateStudyMaterial: (
    id: string,
    updates: Partial<StudyMaterial>
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteStudyMaterial: (
    id: string
  ) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  purgeTrashAndDummyMaterials: () => Promise<{
    removedCount: number;
    ok: boolean;
    syncedCloud: boolean;
    requiresAdminGoogleAuth?: boolean;
    error?: string;
  }>;
  cleanDuplicateMaterials: () => Promise<{
    removedCount: number;
    keptCount: number;
    ok: boolean;
    syncedCloud: boolean;
    error?: string;
  }>;
  restoreStudyMaterial: (id: string) => Promise<void>;
  restoreAllDeletedMaterials: () => Promise<{ success: boolean; count: number; error?: string }>;
  reorderStudyMaterials: (
    reordered: StudyMaterial[]
  ) => Promise<{ success: boolean; count: number; error?: string }>;
  pushAllLocalMaterialsToCloud: () => Promise<{ success: boolean; count: number; error?: string }>;
  restoreAllDataFromGoogleDriveBackup: () => Promise<{ success: boolean; count: number; error?: string }>;
  restoreAutoErasedData: () => Promise<{ success: boolean; restoredCount: number; skippedManualCount: number; message?: string; error?: string }>;
  resetToDefaultLibrary: () => Promise<{ success: boolean; count: number; error?: string }>;
  exportBackupJson: () => string;
  importBackupJson: (jsonString: string) => Promise<{ success: boolean; count: number; error?: string }>;
  masterDriveFolderUrl: string;
  toasts: ToastMessage[];
  showToast: (
    message: string,
    type?: 'info' | 'success' | 'error' | 'theme',
    options?: { title?: string; durationMs?: number }
  ) => void;
  removeToast: (id: string) => void;
  isFirebaseConnected: boolean;
  isQuotaExceeded: boolean;
  refreshCloudConnection: () => Promise<boolean>;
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
  modeSwitchRequiresContinue: boolean;
  triggerModeSwitchIntro: (
    mode: UiExperienceMode,
    durationMs?: number,
    requireContinue?: boolean
  ) => void;
  clearModeSwitchTransition: () => void;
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
  updateStreamWorkerBaseUrl: (url: string) => Promise<{ ok: boolean; normalized: string; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  saProKeyCodeRequired: boolean;
  saProKeyCodeConfig: SaProKeyCodeConfig;
  setSaProKeyCodeRequired: (required: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  pwKeyCodeRequired: boolean;
  pwKeyCodeConfig: PwKeyCodeConfig;
  setPwKeyCodeRequired: (required: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  lightsOutEnabled: boolean;
  lightsOutConfig: LightsOutConfig;
  setLightsOutEnabled: (enabled: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  userEntryRestartEnabled: boolean;
  userEntryRestartConfig: UserEntryRestartConfig;
  setUserEntryRestartEnabled: (enabled: boolean) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  restartAllUsersEntryNow: () => Promise<{
    ok: boolean;
    syncedCloud: boolean;
    requiresAdminGoogleAuth?: boolean;
    config?: UserEntryRestartConfig;
    error?: string;
  }>;
  driveAccessToken: string | null;
  driveConnectedEmail: string | null;
  isDriveSigningIn: boolean;
  connectGoogleDriveAccount: (preferredEmail?: string) => Promise<boolean>;
  disconnectGoogleDriveAccount: () => Promise<void>;
  customFolders: CustomFolderRecord[];
  folderDpOverrides: Record<string, string>;
  createCustomFolderLive: (
    folder: Omit<CustomFolderRecord, 'id' | 'createdAt'>
  ) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  updateFolderDpLive: (
    folderId: string,
    avatarUrl: string
  ) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
  resetFolderDpLive: (
    folderId: string
  ) => Promise<{ ok: boolean; syncedCloud: boolean; error?: string }>;
  deleteCustomFolderLive: (
    folderId: string
  ) => Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }>;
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
const DEFERRED_SIGNIN_KEY = 'sapro_signin_deferred_v9';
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

function isLegacyDeprecatedCustomFolder(cf: CustomFolderRecord | null | undefined): boolean {
  if (!cf || typeof cf !== 'object') return true;
  const idLow = (cf.id || '').trim().toLowerCase();
  if (
    idLow === 'exclusive' ||
    idLow.startsWith('exclusive_') ||
    idLow === 'corn' ||
    idLow === 'leaks'
  ) {
    return true;
  }
  if (isSeparateLanguageCourseFolder(cf.id) || isSeparateLanguageCourseFolder(cf.title)) {
    return true;
  }
  if (
    cf.kind === 'subject' &&
    (isSeparateScienceBranch(cf.id) || isSeparateScienceBranch(cf.title))
  ) {
    return true;
  }
  return false;
}

function getStoredRawCustomFolders(): CustomFolderRecord[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FOLDERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

function getStoredCustomFolders(): CustomFolderRecord[] {
  return getStoredRawCustomFolders().filter((cf) => !isLegacyDeprecatedCustomFolder(cf));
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

function invalidateDirectoryTreeCaches() {
  RAM_DIRECTORY_TREE_CACHE = null;
  try {
    sessionStorage.removeItem(SESSION_DIR_TREE_CACHE_KEY);
  } catch {}
}

function flushVaultToStorage() {
  const clean = pendingVaultMaterials;
  pendingVaultMaterials = null;
  if (vaultPersistTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(vaultPersistTimer);
  }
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

function saveVault(materials: StudyMaterial[], immediate: boolean = false) {
  try {
    const deleted = getDeletedIds();
    const manualDeleted = getManuallyDeletedIds();
    const clean = materials.filter(
      (m) => m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)
    );
    // Keep RAM caches 100% synchronous and purge stale folder trees immediately
    RAM_MATERIALS_CACHE = clean;
    invalidateDirectoryTreeCaches();
    pendingVaultMaterials = clean;
    if (immediate || typeof window === 'undefined') {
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
  const lowerSub = subFolderId.toLowerCase();
  if (lowerSub === 'test') return false;
  if (lowerSub === 'online_mcq' || lowerSub === 'qna') return true;
  const norm = normalizeContextSubjectId(subjectId);
  const allowed = SUBJECT_ALLOWED_SUBFOLDERS_MAP.get(norm);
  if (!allowed || allowed.size === 0) return true;
  return allowed.has(lowerSub);
}

function sanitizeMaterialForFirestore(
  mat: StudyMaterial,
  rawCustomFoldersHint?: CustomFolderRecord[]
): StudyMaterial {
  const safeId = String(mat.id || `mat_${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  const safeTitle = String(mat.title || 'Untitled Study Material').trim().slice(0, 295) || 'Untitled Study Material';
  const rawSubjectId = String(mat.subjectId || 'science').trim().slice(0, 95) || 'science';
  const customFoldersHint =
    rawCustomFoldersHint && rawCustomFoldersHint.length > 0
      ? rawCustomFoldersHint
      : getStoredRawCustomFolders();
  const safeSubjectId =
    resolveConsolidatedScienceSubjectId(rawSubjectId, customFoldersHint).slice(0, 95) || 'science';
  const resolvedTrack = resolveMaterialLanguageCourseTrack(
    {
      subjectId: rawSubjectId,
      categoryFolderId: mat.categoryFolderId,
      title: mat.title,
      chapter: mat.chapter,
      description: mat.description
    },
    customFoldersHint
  );
  const safeCategoryFolderId = resolvedTrack
    ? resolvedTrack
    : mat.categoryFolderId
    ? String(mat.categoryFolderId).trim().toLowerCase().slice(0, 60)
    : undefined;
  const rawSub = mat.subFolderId ? String(mat.subFolderId).trim().toLowerCase().slice(0, 95) : undefined;
  const rawType = String(mat.type || 'notes').toLowerCase();
  const primaryUrl = sanitizeInputUrl(mat.driveUrl || mat.pdfUrl || '').slice(0, 700000) || undefined;
  const rawUrlCheck = primaryUrl || '';
  const isPhoto =
    rawSub === 'photos' ||
    rawType === 'photo' ||
    rawUrlCheck.startsWith('data:image/') ||
    /[?&]type=photo/i.test(rawUrlCheck) ||
    isDirectImageFileUrl(rawUrlCheck);
  const isYouTube = Boolean(!isPhoto && primaryUrl && extractYouTubeId(primaryUrl));
  const resolvedMedia = primaryUrl ? resolveMediaUrl(primaryUrl) : null;
  const isProton = Boolean(primaryUrl && isProtonDriveUrl(primaryUrl));
  const isDirectVid = Boolean(!isPhoto && (isYouTube || isDirectVideoFileUrl(rawUrlCheck) || resolvedMedia?.type === 'hls' || resolvedMedia?.type === 'video'));
  const isWebLink = Boolean(
    !isPhoto &&
      !isDirectVid &&
      !isProton &&
      primaryUrl &&
      ((rawType === 'link' && rawSub === 'online_mcq') ||
        (rawType === 'link' && rawSub !== 'notes' && rawSub !== 'qna' && rawSub !== 'dpp' && rawSub !== 'acp' && rawSub !== 'module' && rawSub !== 'sample_papers' && rawSub !== 'lecture') ||
        isWebLinkResource(primaryUrl))
  );
  const isLectureSub =
    !isPhoto &&
    (rawSub === 'lecture' ||
      rawSub === 'corn' ||
      rawSub === 'leaks' ||
      normalizeContextSubjectId(safeSubjectId) === 'marathon');
  const sub = rawSub === 'test' ? 'qna' : rawSub;
  const safeType: any = isPhoto
    ? 'photo'
    : isYouTube || isDirectVid
    ? 'video'
    : isWebLink
    ? 'link'
    : VALID_MATERIAL_TYPES.has(rawType)
    ? rawType === 'test'
      ? 'questions'
      : rawType
    : isLectureSub
    ? 'video'
    : sub === 'online_mcq'
    ? 'link'
    : sub === 'qna'
    ? 'questions'
    : 'notes';

  const isPrimaryDataUri = Boolean(primaryUrl && primaryUrl.startsWith('data:'));
  const explicitPdfUrl = mat.pdfUrl ? sanitizeInputUrl(mat.pdfUrl).trim() : '';
  const rawPdfCandidate = (!isPhoto && !isWebLink ? explicitPdfUrl || primaryUrl || '' : explicitPdfUrl).trim();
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
  const cleanedSize = WRITTEN_LINK_SIZE_LABEL_RE.test(rawSize) ? '' : rawSize;
  const safeSize =
    isYouTube && (!cleanedSize || cleanedSize === 'PDF')
      ? 'YouTube Video'
      : isProton && (!cleanedSize || cleanedSize === 'PDF')
      ? isLectureSub
        ? 'Video'
        : 'PDF'
      : cleanedSize || undefined;

  return cleanObject({
    ...mat,
    id: safeId,
    title: safeTitle,
    subjectId: safeSubjectId,
    categoryFolderId: safeCategoryFolderId,
    subFolderId: sub || (isPhoto ? 'photos' : isYouTube ? 'lecture' : safeType === 'link' ? 'online_mcq' : 'notes'),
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

function mergeMaterials(
  firestoreList: StudyMaterial[] = [],
  localList: StudyMaterial[] = [],
  options?: {
    authoritativeServer?: boolean;
    rawCustomFolders?: CustomFolderRecord[];
    serverOverlays?: StudyMaterial[];
    serverDeletedIds?: Set<string>;
  }
): StudyMaterial[] {
  const map = new Map<string, StudyMaterial>();
  const deleted = getDeletedIds();
  const manualDeleted = getManuallyDeletedIds();
  if (options?.serverDeletedIds) {
    options.serverDeletedIds.forEach((id) => deleted.add(id));
  }

  // Only fall back to local vault cache before an authoritative Firestore server snapshot has arrived.
  // Once Firestore responds from server, deleted docs stay deleted across all devices without resurrecting.
  if (!options?.authoritativeServer) {
    const vault = getStoredVault();
    for (const m of vault) {
      if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
        map.set(m.id, m);
      }
    }
  }

  // Pending / in-flight local items
  for (const m of localList) {
    if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
      map.set(m.id, m);
    }
  }

  // Authoritative Firestore list takes precedence
  for (const m of firestoreList) {
    if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
      map.set(m.id, m);
    }
  }

  // Express server overlay materials (ensures Admin Code uploads/edits without Google Sign-In stay live across devices)
  if (Array.isArray(options?.serverOverlays)) {
    for (const ov of options.serverOverlays) {
      if (ov && ov.id && !deleted.has(ov.id) && !manualDeleted.has(ov.id) && isAllowedUserDriveMaterial(ov)) {
        const existing = map.get(ov.id);
        if (!existing) {
          map.set(ov.id, ov);
        } else {
          const ovMs = new Date(ov.updatedAt || ov.createdAt || 0).getTime();
          const exMs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
          if (ovMs >= exMs) {
            map.set(ov.id, ov);
          }
        }
      }
    }
  }

  const isRemovedExclusiveMaterial = (mat: StudyMaterial): boolean => {
    const subj = (mat.subjectId || '').trim().toLowerCase();
    const sub = (mat.subFolderId || '').trim().toLowerCase();
    return subj === 'exclusive' || subj.startsWith('exclusive_') || sub === 'corn' || sub === 'leaks';
  };

  const customFoldersHint =
    options?.rawCustomFolders && options.rawCustomFolders.length > 0
      ? options.rawCustomFolders
      : getStoredRawCustomFolders();
  const result = Array.from(map.values())
    .filter((mat) => !isRemovedExclusiveMaterial(mat))
    .map((mat) => {
    const resolvedTrack = resolveMaterialLanguageCourseTrack(mat, customFoldersHint);
    const consolidatedSubjectId = resolveConsolidatedScienceSubjectId(mat.subjectId, customFoldersHint);
    const cleanDriveUrl = mat.driveUrl ? sanitizeInputUrl(mat.driveUrl) : mat.driveUrl;
    const cleanPdfUrl = mat.pdfUrl ? sanitizeInputUrl(mat.pdfUrl) : mat.pdfUrl;
    const rawSub = (mat.subFolderId || '').trim().toLowerCase();
    const isPhoto = rawSub === 'photos' || mat.type === 'photo';
    const primaryCleanUrl = cleanDriveUrl || cleanPdfUrl || '';
    const isYouTube = Boolean(!isPhoto && extractYouTubeId(primaryCleanUrl));
    const resolvedMedia = primaryCleanUrl ? resolveMediaUrl(primaryCleanUrl) : null;
    const isProton = Boolean(primaryCleanUrl && isProtonDriveUrl(primaryCleanUrl));
    const isDirectVid = Boolean(
      !isPhoto &&
        (isYouTube ||
          isDirectVideoFileUrl(primaryCleanUrl) ||
          resolvedMedia?.type === 'hls' ||
          resolvedMedia?.type === 'video')
    );
    const isWebLink = Boolean(
      !isPhoto &&
        !isDirectVid &&
        !isProton &&
        primaryCleanUrl &&
        ((mat.type === 'link' && rawSub === 'online_mcq') ||
          (mat.type === 'link' && rawSub !== 'notes' && rawSub !== 'qna' && rawSub !== 'dpp' && rawSub !== 'acp' && rawSub !== 'module' && rawSub !== 'sample_papers' && rawSub !== 'lecture') ||
          isWebLinkResource(primaryCleanUrl))
    );
    const isLectureSub =
      !isPhoto &&
      (rawSub === 'lecture' ||
        ((consolidatedSubjectId || '').trim().toLowerCase() === 'marathon' &&
          !rawSub &&
          String(mat.type || '').toLowerCase() !== 'pdf' &&
          String(mat.type || '').toLowerCase() !== 'notes' &&
          String(mat.type || '').toLowerCase() !== 'link'));

    let sub = rawSub || undefined;
    if (sub === 'test') {
      sub = 'qna';
    }
    if (!isLectureSub && !isPhoto && !sub) {
      if (/\b(acp|advanced concept problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'acp')) sub = 'acp';
      else if (/\b(dpp|daily practice problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'dpp')) sub = 'dpp';
      else if (/\b(module|theory compendium)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'module')) sub = 'module';
    } else if (!isLectureSub && !isPhoto && sub === 'notes') {
      if (/\b(acp|advanced concept problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'acp')) sub = 'acp';
      else if (/\b(dpp|daily practice problem)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'dpp')) sub = 'dpp';
      else if (/\b(module|theory compendium)\b/i.test(mat.title || '') && isSubFolderAllowedForSubject(consolidatedSubjectId, 'module')) sub = 'module';
    }

    let finalType: any = mat.type;
    if (isPhoto || isDirectImageFileUrl(primaryCleanUrl)) finalType = 'photo';
    else if (isYouTube || isDirectVid) finalType = 'video';
    else if (isWebLink) finalType = 'link';
    else if (isLectureSub) finalType = mat.type === 'pdf' ? 'pdf' : 'video';
    else if (sub === 'online_mcq') finalType = mat.type === 'pdf' ? 'pdf' : mat.type === 'video' ? 'video' : 'link';
    else if (['notes', 'acp', 'module'].includes(sub || '')) finalType = 'notes';
    else if (['dpp', 'test', 'qna', 'sample_papers'].includes(sub || '')) finalType = 'questions';
    else finalType = finalType || 'notes';

    const autoThumb = !isPhoto
      ? getAutoLectureThumbnail(primaryCleanUrl) ||
        getYouTubeThumbnail(primaryCleanUrl, 'hq')
      : undefined;
    const rawMatSize = mat.size ? String(mat.size).trim() : '';
    const cleanedMatSize = WRITTEN_LINK_SIZE_LABEL_RE.test(rawMatSize) ? undefined : mat.size;
    const normalizedSize =
      isYouTube && (!cleanedMatSize || cleanedMatSize === 'PDF')
        ? 'YouTube Video'
        : isProton && (!cleanedMatSize || cleanedMatSize === 'PDF')
        ? isLectureSub
          ? 'Video'
          : 'PDF'
        : cleanedMatSize;
    return {
      ...mat,
      subjectId: consolidatedSubjectId,
      categoryFolderId: resolvedTrack || mat.categoryFolderId,
      driveUrl: cleanDriveUrl,
      pdfUrl: cleanPdfUrl,
      subFolderId: sub || (isPhoto ? 'photos' : isLectureSub || isYouTube ? 'lecture' : finalType === 'link' ? 'online_mcq' : 'notes'),
      type: finalType,
      size: normalizedSize,
      thumbnailUrl: mat.thumbnailUrl || autoThumb || undefined
    };
  });

  const dedupedResult = deduplicateMaterialsList(result);
  dedupedResult.sort((a, b) => {
    const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
    const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
    if (orderA !== orderB) return orderA - orderB;
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    return timeB - timeA;
  });

  return dedupedResult;
}

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const rawCustomFoldersSnapshotRef = useRef<CustomFolderRecord[] | null>(null);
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
          !isSeparateScienceBranch(cf.title) &&
          !isSeparateLanguageCourseFolder(cf.id) &&
          !isSeparateLanguageCourseFolder(cf.title)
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
        allowedSubFolders: ['lecture', 'notes', 'dpp', 'qna', 'online_mcq', 'acp', 'module', 'photos']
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
        const titleLow = (cf.title || '').trim().toLowerCase();
        return (
          cf.kind === 'sub_folder' &&
          !existingIds.has(idLow) &&
          idLow !== 'test' &&
          titleLow !== 'test' &&
          idLow !== 'corn' &&
          idLow !== 'leaks' &&
          !isSeparateLanguageCourseFolder(cf.id) &&
          !isSeparateLanguageCourseFolder(cf.title) &&
          !isSeparateScienceBranch(cf.id) &&
          !isSeparateScienceBranch(cf.title)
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
  const [hasMoreMaterials, setHasMoreMaterials] = useState<boolean>(false);
  const [isLoadingMoreMaterials, setIsLoadingMoreMaterials] = useState<boolean>(false);
  const lastMaterialCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const extraPagedMaterialsRef = useRef<StudyMaterial[]>([]);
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
  const [userEntryRestartConfig, setUserEntryRestartConfig] = useState<UserEntryRestartConfig>(() =>
    getCachedUserEntryRestartConfig()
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
  const isAdminRef = useRef<boolean>(false);
  isAdminRef.current = isAdmin;

  useEffect(() => {
    const unsub = subscribeToUserEntryRestartConfig((nextConfig) => {
      setUserEntryRestartConfig(nextConfig);

      if (!nextConfig.enabled || !nextConfig.triggeredAt) return;

      const ackTs = getEntryRestartAckTs();
      if (nextConfig.triggeredAt <= ackTs) return;

      // Never restart or fall back an open Admin Portal session
      if (isAdminRef.current || isPrimaryAdminAuthenticated()) {
        setEntryRestartAckTs(nextConfig.triggeredAt);
        return;
      }

      setEntryRestartAckTs(nextConfig.triggeredAt);
      clearLocalStateForFullDeviceRestart(nextConfig.triggeredAt);
      clearAllLocalKeyActivations();
      void signOutGoogleAccount().catch(() => {});
      setActivePreviewMaterial(null);
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setSearchQuery('');
      setUiModeState('varom');
      setThemeState('light');
      applyThemeToDomRef.current('light', 'varom');
      setIsSignInDeferred(false);
      setOnboardingRequired(true);
      showToastRef.current(
        'App entry restarted — please sign in and choose your interface.',
        'info'
      );
      playSound('pop', soundEnabledRef.current);
    });
    return () => unsub();
  }, []);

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
      emitCrispBlurTransition('hard');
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
  const [onboardingRequired, setOnboardingRequired] = useState<boolean>(() => {
    const cachedProfile = getCachedDeviceProfile();
    if (cachedProfile?.uiLocked && (cachedProfile.uiChoice === 'old' || cachedProfile.uiChoice === 'varom')) {
      return false;
    }
    return !getCachedLockedUiMode();
  });
  const [recognizedDeviceName, setRecognizedDeviceName] = useState<string>('Recognizing Device...');
  const [uniqueDeviceKey, setUniqueDeviceKey] = useState<string>(() => getOrCreateUniqueDeviceKey());
  const [deviceKeyMismatch, setDeviceKeyMismatch] = useState<DeviceKeyMismatchDetails | null>(null);
  const [uiMode, setUiModeState] = useState<UiExperienceMode>(() => {
    const cachedProfile = getCachedDeviceProfile();
    if (cachedProfile?.uiLocked && (cachedProfile.uiChoice === 'old' || cachedProfile.uiChoice === 'varom')) {
      return cachedProfile.uiChoice;
    }
    const cached = getCachedLockedUiMode();
    return cached === 'old' ? 'old' : 'varom';
  });
  const [modeSwitchTransition, setModeSwitchTransition] = useState<UiExperienceMode | null>(null);
  const [modeSwitchRequiresContinue, setModeSwitchRequiresContinue] = useState<boolean>(false);
  const modeSwitchTimerRef = useRef<number | null>(null);

  const [theme, setThemeState] = useState<'amoled' | 'dark' | 'light'>(() => {
    const cachedProfile = getCachedDeviceProfile();
    if (cachedProfile?.uiLocked && (cachedProfile.uiChoice === 'old' || cachedProfile.uiChoice === 'varom')) {
      return cachedProfile.uiChoice === 'old' ? 'dark' : 'light';
    }
    return getCachedLockedUiMode() === 'old' ? 'dark' : 'light';
  });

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
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const lastToastMetaRef = useRef<{ msg: string; type: string; at: number }>({
    msg: '',
    type: '',
    at: 0
  });

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const removeToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      type: 'info' | 'success' | 'error' | 'theme' = 'info',
      options?: { title?: string; durationMs?: number }
    ) => {
      const now = Date.now();
      if (
        lastToastMetaRef.current.msg === message &&
        lastToastMetaRef.current.type === type &&
        now - lastToastMetaRef.current.at < 750
      ) {
        return;
      }
      lastToastMetaRef.current = { msg: message, type, at: now };

      const durationMs = options?.durationMs ?? (type === 'error' ? 4600 : 3800);
      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      const defaultTitle =
        options?.title ||
        (type === 'success'
          ? 'Saved & Synced'
          : type === 'error'
          ? 'Action Failed'
          : type === 'theme'
          ? 'Appearance'
          : 'Notification');

      setToasts((prev) => [
        ...prev.slice(-3),
        { id, message, type, title: defaultTitle, durationMs, createdAt: now }
      ]);

      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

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

  const applyThemeToDom = useCallback((_nextTheme: 'amoled' | 'dark' | 'light', mode: UiExperienceMode = uiMode) => {
    try {
      const root = document.documentElement;
      const effectiveMode: UiExperienceMode = mode === 'old' ? 'old' : 'varom';
      const isOld = effectiveMode === 'old';
      root.setAttribute('data-ui-mode', effectiveMode);
      root.classList.remove(
        'varom-ui-active',
        'sudharshan-ui-active',
        'old-ui-active',
        'studyos-ui-active',
        'dark',
        'amoled'
      );
      if (isOld) {
        root.classList.add('old-ui-active', 'dark');
        root.style.colorScheme = 'dark';
      } else {
        root.classList.add('varom-ui-active');
        root.style.colorScheme = 'light';
      }
      root.removeAttribute('data-studyos-tone');
      root.removeAttribute('data-sos-wobble');
      root.removeAttribute('data-sos-jiggle');
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', isOld ? '#0B0F17' : '#F5F7FA');
    } catch {}
  }, [uiMode]);

  const setTheme = useCallback((nextTheme: 'amoled' | 'dark' | 'light') => {
    const resolvedTheme = uiMode === 'old' ? 'dark' : nextTheme === 'light' ? 'light' : 'light';
    setThemeState(resolvedTheme);
    try {
      localStorage.setItem(THEME_KEY, resolvedTheme);
    } catch {}
    applyThemeToDom(resolvedTheme, uiMode);
  }, [applyThemeToDom, uiMode]);

  useLayoutEffect(() => {
    const resolvedTheme = uiMode === 'old' ? 'dark' : 'light';
    applyThemeToDom(resolvedTheme, uiMode);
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

    const applyResolvedMode = (mode: UiExperienceMode) => {
      const resolvedMode: UiExperienceMode = mode === 'old' ? 'old' : 'varom';
      const resolvedTheme = resolvedMode === 'old' ? 'dark' : 'light';
      hasCompletedSessionIntroRef.current = true;
      setUiModeState(resolvedMode);
      setOnboardingRequired(false);
      setThemeState(resolvedTheme);
      applyThemeToDom(resolvedTheme, resolvedMode);
    };

    // Enforce permanent one-device-one-UI lock from Firestore even if localStorage was cleared
    fetchDeviceProfileFromCloud()
      .then((profile) => {
        if (!active) return;
        if (profile?.uiLocked && (profile.uiChoice === 'old' || profile.uiChoice === 'varom')) {
          saveActiveUiOverride(profile.uiChoice);
          applyResolvedMode(profile.uiChoice);
        }
      })
      .catch(() => {});

    const resolveFallbackWithoutUser = () => {
      const cachedProfile = getCachedDeviceProfile();
      const lockedProfileChoice =
        cachedProfile?.uiLocked && (cachedProfile.uiChoice === 'old' || cachedProfile.uiChoice === 'varom')
          ? cachedProfile.uiChoice
          : null;
      const cached = lockedProfileChoice || getCachedLockedUiMode();
      setIsSignInDeferred(true);
      if (cached) {
        saveActiveUiOverride(cached);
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

    const cached = getCachedLockedUiMode();
    const resolvedMode: UiExperienceMode = cached === 'old' ? 'old' : 'varom';
    const resolvedTheme = resolvedMode === 'old' ? 'dark' : 'light';
    setUiModeState(resolvedMode);
    setOnboardingRequired(!cached);
    setThemeState(resolvedTheme);
    applyThemeToDom(resolvedTheme, resolvedMode);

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

  const clearModeSwitchTransition = useCallback(() => {
    if (modeSwitchTimerRef.current) {
      window.clearTimeout(modeSwitchTimerRef.current);
      modeSwitchTimerRef.current = null;
    }
    setModeSwitchRequiresContinue(false);
    setModeSwitchTransition(null);
  }, []);

  const triggerModeSwitchIntro = useCallback(
    (mode: UiExperienceMode, durationMs = 1350, requireContinue = false) => {
      if (modeSwitchTimerRef.current) {
        window.clearTimeout(modeSwitchTimerRef.current);
        modeSwitchTimerRef.current = null;
      }
      setModeSwitchRequiresContinue(requireContinue);
      setModeSwitchTransition(mode);
      if (!requireContinue && durationMs > 0) {
        modeSwitchTimerRef.current = window.setTimeout(() => {
          setModeSwitchRequiresContinue(false);
          setModeSwitchTransition(null);
          modeSwitchTimerRef.current = null;
        }, durationMs);
      }
    },
    []
  );

  const completeOnboardingChoice = useCallback(
    async (choice: UiExperienceMode) => {
      const normalizedChoice: UiExperienceMode = choice === 'old' ? 'old' : 'varom';
      // Permanent one-device-one-UI lock stored in Firestore deviceProfiles/{deviceId}
      const cloudLockedMode = await lockDeviceUiPermanently(normalizedChoice);
      const res = authUser
        ? await lockPermanentUiDecision(authUser, cloudLockedMode)
        : lockLocalUiDecisionDeferred(cloudLockedMode, recognizedDeviceName);
      const finalMode: UiExperienceMode =
        cloudLockedMode === 'old' || cloudLockedMode === 'varom'
          ? cloudLockedMode
          : res?.uiMode === 'old'
          ? 'old'
          : normalizedChoice;
      const finalTheme = finalMode === 'old' ? 'dark' : 'light';
      saveActiveUiOverride(finalMode, authUser?.uid);
      hasCompletedSessionIntroRef.current = true;
      setUiModeState(finalMode);
      setOnboardingRequired(false);
      setThemeState(finalTheme);
      applyThemeToDom(finalTheme, finalMode);
      triggerModeSwitchIntro(finalMode, 0, true);
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      showToast(
        finalMode === 'old'
          ? 'Griffin OS locked permanently for this device'
          : 'Clean UI locked permanently for this device',
        'success'
      );
    },
    [authUser, recognizedDeviceName, applyThemeToDom, triggerModeSwitchIntro, soundEnabled, hapticsEnabled, showToast]
  );

  const switchUiMode = useCallback(
    (mode: UiExperienceMode) => {
      const cachedProfile = getCachedDeviceProfile();
      const lockedMode =
        cachedProfile?.uiLocked && (cachedProfile.uiChoice === 'old' || cachedProfile.uiChoice === 'varom')
          ? cachedProfile.uiChoice
          : getCachedLockedUiMode();
      if (lockedMode) {
        if (lockedMode !== mode) {
          showToast('UI selection is permanent for this device.', 'info');
        }
        return;
      }

      const normalizedMode: UiExperienceMode = mode === 'old' ? 'old' : 'varom';
      const nextTheme = normalizedMode === 'old' ? 'dark' : 'light';
      saveActiveUiOverride(normalizedMode, authUser?.uid);
      hasCompletedSessionIntroRef.current = true;
      setUiModeState(normalizedMode);
      setOnboardingRequired(false);
      setThemeState(nextTheme);
      applyThemeToDom(nextTheme, normalizedMode);
      triggerModeSwitchIntro(normalizedMode, 1450, false);
      void lockDeviceUiPermanently(normalizedMode).catch(() => {});
      if (authUser) {
        void lockPermanentUiDecision(authUser, normalizedMode).catch(() => {});
      } else {
        lockLocalUiDecisionDeferred(normalizedMode, recognizedDeviceName);
      }
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      showToast(
        normalizedMode === 'old'
          ? 'Griffin OS locked permanently for this device'
          : 'Clean UI locked permanently for this device',
        'success'
      );
    },
    [authUser, recognizedDeviceName, applyThemeToDom, triggerModeSwitchIntro, soundEnabled, hapticsEnabled, showToast]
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
  const [isQuotaExceeded, setIsQuotaExceeded] = useState<boolean>(() => wasQuotaExceededToday());
  // Start syncing indicator only if vault is initially empty; cleared as soon as server data arrives
  const [isCatalogSyncing, setIsCatalogSyncing] = useState<boolean>(() => {
    const initial = getStoredVault();
    return initial.length === 0;
  });
  const autoSyncedIdsRef = useRef<Set<string>>(new Set());
  const inFlightUploadIdsRef = useRef<Set<string>>(new Set());
  const inFlightMaterialKeysRef = useRef<Set<string>>(new Set());
  const inFlightDeleteIdsRef = useRef<Set<string>>(new Set());
  const autoPurgedIdsRef = useRef<Set<string>>(new Set());
  const lastMaterialsSigRef = useRef<string>('');
  const lastServerIndexSigRef = useRef<string>('');
  const serverOverlayMaterialsRef = useRef<StudyMaterial[]>([]);
  const serverDeletedIdsRef = useRef<Set<string>>(new Set());

  const applyThemeToDomRef = useRef(applyThemeToDom);
  applyThemeToDomRef.current = applyThemeToDom;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const authUserUidRef = useRef<string | undefined>(authUser?.uid);
  authUserUidRef.current = authUser?.uid;
  const quotaExceededToastShownRef = useRef(false);

  // Mount-once stable Firestore listener for Admin global restart command + boot cleanup
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;

    if (!didBootPurgeRef.current) {
      didBootPurgeRef.current = true;
      if (DID_EPOCH_RESET_ON_BOOT) {
        void clearFolderDpIndexedDbCache().catch(() => {});
      }
      void purgeLegacyAndPreEpochDevicesOnBoot();
    }

    const unsubGlobalRestart = subscribeToGlobalDeviceRestart((triggeredAt, triggeredBy) => {
      if (!active) return;
      if (isAdminRef.current || isPrimaryAdminAuthenticated()) {
        setEntryRestartAckTs(triggeredAt);
        try {
          localStorage.setItem('sapro_last_global_restart_ts_v5', String(triggeredAt));
        } catch {}
        return;
      }
      setEntryRestartAckTs(triggeredAt);
      void removeOwnLiveSessionDoc(authUserUidRef.current);
      clearLocalStateForFullDeviceRestart(triggeredAt);
      clearAllLocalKeyActivations();
      void signOutGoogleAccount().catch(() => {});
      setActivePreviewMaterial(null);
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setSearchQuery('');
      setUiModeState('varom');
      setThemeState('light');
      applyThemeToDomRef.current('light', 'varom');
      setIsSignInDeferred(false);
      setOnboardingRequired(true);
      showToastRef.current(
        `App entry restarted${triggeredBy ? ` (${triggeredBy})` : ''} — start fresh.`,
        'info'
      );
    });

    return () => {
      active = false;
      unsubGlobalRestart();
    };
  }, []);

  // Verified per-user listener for Admin-triggered "Reset to Start" on this user's own session doc
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!authUser?.uid || !authUser?.emailVerified) return;
    let active = true;

    const unsubRemoteReset = subscribeToOwnLiveSessionReset(
      authUser.uid,
      (resetRequestedAt, resetBy) => {
        if (!active) return;
        if (isAdminRef.current || isPrimaryAdminAuthenticated()) {
          return;
        }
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
      }
    );

    return () => {
      active = false;
      unsubRemoteReset();
    };
  }, [authUser?.uid, authUser?.emailVerified]);

  // Live session heartbeat publisher (requires verified Firebase Auth; deduplicated writes)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!authUser?.uid || !authUser?.emailVerified) return;
    let active = true;

    const pushHeartbeat = (isOnline: boolean) => {
      if (!active) return;
      upsertLiveSessionHeartbeat({
        uid: authUser.uid,
        email: authUser.email || null,
        displayName: authUser.displayName || null,
        deviceName: recognizedDeviceName || 'Smart Device',
        uiMode: onboardingRequired ? 'pending' : uiMode,
        isActive: isOnline
      }).catch(() => {});
    };

    pushHeartbeat(true);
    const heartbeatTimer = window.setInterval(() => {
      pushHeartbeat(document.visibilityState !== 'hidden');
    }, 120000);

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
    authUser?.emailVerified,
    authUser?.email,
    authUser?.displayName,
    recognizedDeviceName,
    uiMode,
    onboardingRequired
  ]);

  // Real-time live device presence publisher for ALL visiting devices (no email/PII stored)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;

    const pushDeviceHeartbeat = (isOnline: boolean, force = false) => {
      if (!active) return;
      upsertLiveDeviceHeartbeat({
        uiMode: onboardingRequired ? 'pending' : uiMode,
        isActive: isOnline,
        force
      }).catch(() => {});
    };

    pushDeviceHeartbeat(document.visibilityState !== 'hidden', true);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        pushDeviceHeartbeat(true);
      }
    }, 60_000);

    const handleVisibility = () => {
      pushDeviceHeartbeat(document.visibilityState !== 'hidden', true);
    };
    const handlePageHide = () => {
      pushDeviceHeartbeat(false, true);
    };
    const handleProfileUpdated = () => {
      pushDeviceHeartbeat(document.visibilityState !== 'hidden', true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('sapro-device-profile-updated', handleProfileUpdated);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('sapro-device-profile-updated', handleProfileUpdated);
    };
  }, [uiMode, onboardingRequired]);

  // Real-time Single-Database Firestore Sync (studyMaterials is the authoritative catalog source)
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
              const merged = mergeMaterials(payload, curr, { authoritativeServer: true });
              const sig = getMaterialsSignature(merged);
              if (sig === lastMaterialsSigRef.current) return curr;
              lastMaterialsSigRef.current = sig;
              saveVault(merged, true);
              return merged;
            });
          } else if (type === 'MATERIAL_DELETED' && typeof payload === 'string') {
            inFlightDeleteIdsRef.current.add(payload);
            addManuallyDeletedId(payload);
            addDeletedId(payload);
            setActivePreviewMaterial((curr) => (curr?.id === payload ? null : curr));
            setMaterials((curr) => {
              const filtered = curr.filter((m) => m.id !== payload);
              lastMaterialsSigRef.current = getMaterialsSignature(filtered);
              saveVault(filtered, true);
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
        const origRaw = change.doc.data()?.originalId;
        const origId = typeof origRaw === 'string' && origRaw.trim() ? origRaw.trim() : '';
        const targetIds = origId && origId !== docId ? [docId, origId] : [docId];

        if (change.type === 'removed') {
          for (const tid of targetIds) {
            if (isManualCollection && manualDeleted.has(tid)) {
              manualDeleted.delete(tid);
              changed = true;
            }
            if (!manualDeleted.has(tid) && localDeleted.has(tid)) {
              localDeleted.delete(tid);
              changed = true;
            }
          }
        } else {
          for (const tid of targetIds) {
            if (!localDeleted.has(tid)) {
              localDeleted.add(tid);
              changed = true;
            }
            if (isManualCollection && !manualDeleted.has(tid)) {
              manualDeleted.add(tid);
              changed = true;
            }
          }
        }
      });

      if (changed) {
        try {
          localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(localDeleted)));
          localStorage.setItem(MANUALLY_DELETED_KEY, JSON.stringify(Array.from(manualDeleted)));
        } catch {}
        extraPagedMaterialsRef.current = extraPagedMaterialsRef.current.filter(
          (m) => !localDeleted.has(m.id) && !manualDeleted.has(m.id)
        );
        invalidateDirectoryTreeCaches();
        setMaterials((curr) => {
          const filtered = curr.filter((m) => !localDeleted.has(m.id) && !manualDeleted.has(m.id));
          lastMaterialsSigRef.current = getMaterialsSignature(filtered);
          saveVault(filtered, true);
          return filtered;
        });
      }
    };

    const MATERIALS_PAGE_SIZE = 250;

    const unsubManualDeleted = onSnapshot(
      query(
        collection(db, 'manuallyDeletedMaterials'),
        orderBy('manuallyDeletedAt', 'desc'),
        limit(50)
      ),
      (snap) => syncDeletedSnapshot(snap, true),
      () => {}
    );

    const syncSafetyTimer = window.setTimeout(() => {
      if (active) setIsCatalogSyncing(false);
    }, 700);

    const handleCollectionSnapshot = (snap: any) => {
      if (!active) return;
      const isFromCache = Boolean(snap.metadata?.fromCache);
      setIsFirebaseConnected(true);
      setIsCatalogSyncing(false);
      if (!isFromCache) {
        quotaExceededToastShownRef.current = false;
        clearQuotaExceededMark();
        setIsQuotaExceeded(false);
      }

      if (snap.docs && snap.docs.length > 0) {
        if (extraPagedMaterialsRef.current.length === 0) {
          lastMaterialCursorRef.current = snap.docs[snap.docs.length - 1];
        }
        setHasMoreMaterials(snap.docs.length >= MATERIALS_PAGE_SIZE);
      } else {
        setHasMoreMaterials(false);
      }

      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      serverDeletedIdsRef.current.forEach((id) => deleted.add(id));
      const incoming: StudyMaterial[] = [];

      snap.forEach((d: any) => {
        const rawData = { ...(d.data() as any), id: d.id } as StudyMaterial;
        if (!isAllowedUserDriveMaterial(rawData)) {
          return;
        }
        if (manualDeleted.has(d.id) || inFlightDeleteIdsRef.current.has(d.id)) {
          return;
        }
        if (!deleted.has(d.id)) {
          incoming.push(rawData);
        }
      });

      if (isFromCache && incoming.length === 0) {
        return;
      }

      const incomingIds = new Set(incoming.map((m) => m.id));
      const extraRemaining = extraPagedMaterialsRef.current.filter(
        (m) =>
          m &&
          m.id &&
          !incomingIds.has(m.id) &&
          !deleted.has(m.id) &&
          !manualDeleted.has(m.id) &&
          !inFlightDeleteIdsRef.current.has(m.id) &&
          isAllowedUserDriveMaterial(m)
      );

      setMaterials((curr) => {
        const inFlightLocal = curr.filter(
          (m) =>
            m &&
            m.id &&
            inFlightUploadIdsRef.current.has(m.id) &&
            !deleted.has(m.id) &&
            !manualDeleted.has(m.id) &&
            !inFlightDeleteIdsRef.current.has(m.id)
        );
        const merged = mergeMaterials([...incoming, ...extraRemaining], inFlightLocal, {
          authoritativeServer: !isFromCache,
          serverOverlays: serverOverlayMaterialsRef.current,
          serverDeletedIds: serverDeletedIdsRef.current
        });
        const sig = getMaterialsSignature(merged);
        if (!isFromCache && sig !== lastServerIndexSigRef.current && !isStaticOnlyHostingOrigin()) {
          lastServerIndexSigRef.current = sig;
          const compactForServer = merged.slice(0, 1500).map((m) => toCompactDedupeRecord(m));
          void fetchApiWithFallback('/api/materials/sync-index', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: compactForServer, replace: extraRemaining.length === 0 })
          }).catch(() => {});
        }
        if (sig === lastMaterialsSigRef.current) return curr;
        lastMaterialsSigRef.current = sig;
        saveVault(merged, true);
        return merged;
      });
    };

    const unsubMaterials = onSnapshot(
      query(
        collection(db, 'studyMaterials'),
        orderBy('createdAt', 'desc'),
        limit(MATERIALS_PAGE_SIZE)
      ),
      (snap) => {
        handleCollectionSnapshot(snap);
      },
      (err) => {
        setIsCatalogSyncing(false);
        if (isFirestoreQuotaExceededError(err)) {
          markQuotaExceededForToday();
          setIsQuotaExceeded(true);
          setIsFirebaseConnected(false);
          if (!quotaExceededToastShownRef.current) {
            quotaExceededToastShownRef.current = true;
            showToastRef.current(
              'Cloud database daily read quota exceeded. Sync will resume after midnight Pacific.',
              'error'
            );
          }
          return;
        }
        if ((err as any)?.code === 'unavailable' || (err as any)?.code === 'failed-precondition') {
          setIsFirebaseConnected(false);
          return;
        }
        console.warn('Real-time studyMaterials listener status:', err?.message || err);
      }
    );

    // Strip deprecated legacy shadow fields from liveMaterialsConfig/current during Admin sessions
    const liveConfigDocRef = doc(db, 'liveMaterialsConfig', 'current');
    const unsubLiveConfig = onSnapshot(
      liveConfigDocRef,
      (docSnap) => {
        if (!active || !docSnap.exists() || docSnap.metadata?.fromCache) return;
        if (!isAdminRef.current && !auth.currentUser?.emailVerified) return;
        const data = docSnap.data();
        if (data?.lastAdded !== undefined || data?.materials !== undefined) {
          updateDoc(liveConfigDocRef, {
            lastAdded: deleteField(),
            materials: deleteField()
          }).catch(() => {});
        }
      },
      () => {}
    );

    const handleStorageEvent = (e: StorageEvent) => {
      if (!active) return;
      if (e.key === DELETED_IDS_KEY || e.key === MANUALLY_DELETED_KEY) {
        const deleted = getDeletedIds();
        const manualDeleted = getManuallyDeletedIds();
        setMaterials((curr) => {
          const filtered = curr.filter((m) => !deleted.has(m.id) && !manualDeleted.has(m.id));
          lastMaterialsSigRef.current = getMaterialsSignature(filtered);
          saveVault(filtered, true);
          return filtered;
        });
      }
    };

    if (typeof window !== 'undefined') {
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
        window.removeEventListener('storage', handleStorageEvent);
      }
      unsubManualDeleted();
      unsubMaterials();
      unsubLiveConfig();
    };
  }, []);

  const loadMoreMaterials = useCallback(async () => {
    if (isLoadingMoreMaterials || !hasMoreMaterials || !lastMaterialCursorRef.current) {
      return;
    }
    setIsLoadingMoreMaterials(true);
    try {
      const PAGE_SIZE = 250;
      const snap = await getDocs(
        query(
          collection(db, 'studyMaterials'),
          orderBy('createdAt', 'desc'),
          startAfter(lastMaterialCursorRef.current),
          limit(PAGE_SIZE)
        )
      );
      if (snap.empty) {
        setHasMoreMaterials(false);
        return;
      }

      lastMaterialCursorRef.current = snap.docs[snap.docs.length - 1];
      setHasMoreMaterials(snap.docs.length >= PAGE_SIZE);

      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      const pageItems: StudyMaterial[] = [];
      snap.forEach((d) => {
        const item = { ...(d.data() as any), id: d.id } as StudyMaterial;
        if (
          !deleted.has(d.id) &&
          !manualDeleted.has(d.id) &&
          isAllowedUserDriveMaterial(item)
        ) {
          pageItems.push(item);
        }
      });

      if (pageItems.length > 0) {
        const seenExtra = new Set(extraPagedMaterialsRef.current.map((m) => m.id));
        for (const item of pageItems) {
          if (!seenExtra.has(item.id)) {
            extraPagedMaterialsRef.current.push(item);
          }
        }
        setMaterials((curr) => {
          const merged = mergeMaterials([...curr, ...pageItems], [], {
            authoritativeServer: true
          });
          lastMaterialsSigRef.current = getMaterialsSignature(merged);
          saveVault(merged, true);
          return merged;
        });
      }
    } catch (err) {
      console.warn('loadMoreMaterials error:', err);
    } finally {
      setIsLoadingMoreMaterials(false);
    }
  }, [hasMoreMaterials, isLoadingMoreMaterials]);

  // Admin Portal password verification (supports custom cloud-synced developer password or default codes)
  const unlockAdminWithPin = useCallback(async (pin: string) => {
    const res = await verifyAdminPortalPassword(pin);
    if (res.success) {
      clearLegacyAdminDeviceClaim();
      setIsAdmin(true);
      return { success: true };
    }
    return { success: false, message: res.message || 'Invalid verification code. Access denied.' };
  }, []);

  const logoutAdmin = useCallback(() => {
    clearLegacyAdminDeviceClaim();
    clearAdminBearerToken();
    setIsAdmin(false);
    showToast('Logged out of Admin Portal', 'info');
  }, [showToast]);

  // Create Material (Single authoritative studyMaterials collection + strict client/server dedupe)
  const createStudyMaterial = useCallback(
    async (
      matData: Omit<StudyMaterial, 'id' | 'createdAt'>,
      options?: { silent?: boolean }
    ) => {
      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to publish lessons.';
        if (!options?.silent) showToast(msg, 'error');
        throw new Error(msg);
      }

      const cleanSub = (matData.subFolderId || '').trim().toLowerCase();
      const sanitizedDriveUrl = matData.driveUrl ? sanitizeInputUrl(matData.driveUrl) : undefined;
      const sanitizedPdfUrl = matData.pdfUrl ? sanitizeInputUrl(matData.pdfUrl) : undefined;
      const primaryMediaUrl = sanitizedDriveUrl || sanitizedPdfUrl || '';
      const isPhoto =
        cleanSub === 'photos' ||
        matData.type === 'photo' ||
        isDirectImageFileUrl(primaryMediaUrl);
      const isYouTube = Boolean(!isPhoto && extractYouTubeId(primaryMediaUrl));
      const resolvedPrimary = primaryMediaUrl ? resolveMediaUrl(primaryMediaUrl) : null;
      const isProton = Boolean(primaryMediaUrl && isProtonDriveUrl(primaryMediaUrl));
      const isDirectVid = Boolean(
        !isPhoto &&
          (isYouTube ||
            isDirectVideoFileUrl(primaryMediaUrl) ||
            resolvedPrimary?.type === 'hls' ||
            resolvedPrimary?.type === 'video')
      );
      const isWebLink = Boolean(
        !isPhoto &&
          !isDirectVid &&
          !isProton &&
          primaryMediaUrl &&
          (matData.type === 'link' || isWebLinkResource(primaryMediaUrl))
      );
      const isLectureSub =
        !isPhoto &&
        (cleanSub === 'lecture' ||
          cleanSub === 'corn' ||
          cleanSub === 'leaks' ||
          (matData.subjectId || '').trim().toLowerCase() === 'marathon');

      let sub = cleanSub || matData.subFolderId;
      if (sub === 'test') {
        sub = 'qna';
      }
      if (!isLectureSub && !isPhoto && (!sub || sub === 'notes')) {
        if (/\b(acp|advanced concept problem)\b/i.test(matData.title) && isSubFolderAllowedForSubject(matData.subjectId, 'acp')) sub = 'acp';
        else if (/\b(dpp|daily practice problem)\b/i.test(matData.title) && isSubFolderAllowedForSubject(matData.subjectId, 'dpp')) sub = 'dpp';
      }

      const type = isPhoto
        ? 'photo'
        : isYouTube || isDirectVid
        ? 'video'
        : isWebLink
        ? 'link'
        : isLectureSub
        ? matData.type === 'pdf'
          ? 'pdf'
          : 'video'
        : sub === 'online_mcq'
        ? matData.type === 'pdf'
          ? 'pdf'
          : 'link'
        : ['notes', 'acp', 'module'].includes(sub || '')
        ? 'notes'
        : ['dpp', 'test', 'qna', 'sample_papers'].includes(sub || '')
        ? 'questions'
        : matData.type || 'notes';

      const autoThumb = !isPhoto
        ? getAutoLectureThumbnail(primaryMediaUrl) || getYouTubeThumbnail(primaryMediaUrl, 'hq')
        : undefined;
      const nowIso = new Date().toISOString();
      const rawInputSize = matData.size ? String(matData.size).trim() : '';
      const cleanedInputSize = WRITTEN_LINK_SIZE_LABEL_RE.test(rawInputSize) ? undefined : matData.size;
      const normalizedSize =
        isYouTube && (!cleanedInputSize || cleanedInputSize === 'PDF')
          ? 'YouTube Video'
          : isProton && (!cleanedInputSize || cleanedInputSize === 'PDF')
          ? isLectureSub
            ? 'Video'
            : 'PDF'
          : cleanedInputSize;
      const newMat: StudyMaterial = sanitizeMaterialForFirestore(
        {
          ...matData,
          subFolderId: sub,
          type,
          driveUrl: sanitizedDriveUrl || matData.driveUrl,
          pdfUrl:
            sanitizedPdfUrl ||
            (!isPhoto && !isWebLink ? sanitizedDriveUrl || matData.driveUrl : undefined),
          size: normalizedSize,
          thumbnailUrl: matData.thumbnailUrl || autoThumb || undefined,
          id: `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          createdAt: nowIso,
          updatedAt: nowIso
        },
        rawCustomFoldersSnapshotRef.current ?? customFolders
      );

      if (!isAllowedUserDriveMaterial(newMat)) {
        const errMsg = 'Blocked invalid or placeholder link. Only genuine study links/files can be published.';
        if (!options?.silent) showToast(errMsg, 'error');
        throw new Error(errMsg);
      }

      const canonicalKeys = getMaterialCanonicalKeys(newMat);
      const acquiredLocks: string[] = [];
      if (canonicalKeys.bucketMediaKey) {
        if (inFlightMaterialKeysRef.current.has(canonicalKeys.bucketMediaKey)) {
          const msg = `Duplicate blocked: "${newMat.title}" is already being uploaded.`;
          if (!options?.silent) showToast(msg, 'error');
          throw new Error(msg);
        }
        acquiredLocks.push(canonicalKeys.bucketMediaKey);
      }
      if (canonicalKeys.bucketTitleKey) {
        if (inFlightMaterialKeysRef.current.has(canonicalKeys.bucketTitleKey)) {
          const msg = `Duplicate blocked: "${newMat.title}" is already being uploaded.`;
          if (!options?.silent) showToast(msg, 'error');
          throw new Error(msg);
        }
        acquiredLocks.push(canonicalKeys.bucketTitleKey);
      }
      for (const lockKey of acquiredLocks) {
        inFlightMaterialKeysRef.current.add(lockKey);
      }

      let serverReservationId: string | undefined;
      inFlightUploadIdsRef.current.add(newMat.id);
      autoSyncedIdsRef.current.add(newMat.id);

      try {
        // 1. Check active live-synced catalog (in-memory + real-time onSnapshot, zero redundant getDocs(400) reads)
        const localDup = findDuplicateMatch(newMat, materials);
        if (localDup.isDuplicate) {
          const msg = localDup.reason || `Duplicate blocked: "${newMat.title}" already exists.`;
          if (!options?.silent) showToast(msg, 'error');
          throw new Error(msg);
        }

        // 3. Server-side validation & atomic concurrent lock reservation
        if (!isStaticOnlyHostingOrigin()) {
          const compactExisting = materials.slice(0, 1200).map((m) => toCompactDedupeRecord(m));
          try {
            const resp = await fetchApiWithFallback(
              '/api/materials/validate',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  candidate: toCompactDedupeRecord(newMat),
                  existingItems: compactExisting,
                  reserve: true
                })
              },
              { perOriginTimeoutMs: 5000 }
            );
            const ct = (resp.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('application/json')) {
              const payload = (await resp.json().catch(() => ({}))) as {
                ok?: boolean;
                duplicate?: boolean;
                reason?: string;
                reservationId?: string;
              };
              if (resp.status === 409 || payload.duplicate || resp.status === 400) {
                const msg = payload.reason || `Server duplicate check blocked "${newMat.title}".`;
                if (!options?.silent) showToast(msg, 'error');
                throw new Error(msg);
              }
              if (resp.ok && payload.reservationId) {
                serverReservationId = payload.reservationId;
              }
            }
          } catch (srvErr: any) {
            if (srvErr instanceof Error && /Duplicate|blocked|already exists|Invalid/i.test(srvErr.message)) {
              throw srvErr;
            }
            // Proceed using Firestore + local validation if static preview origin lacks backend
          }
        }

        await setDoc(doc(db, 'studyMaterials', newMat.id), newMat, { merge: true });
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          cleanObject({
            materialsCount: increment(1),
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            updatedAt: nowIso
          }),
          { merge: true }
        ).catch(() => {});

        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'upsert',
          item: newMat
        }).catch(() => {});

        if (!isStaticOnlyHostingOrigin()) {
          void fetchApiWithFallback('/api/materials/commit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              reservationId: serverReservationId,
              item: toCompactDedupeRecord(newMat)
            })
          }).catch(() => {});
        }

        serverOverlayMaterialsRef.current = [
          newMat,
          ...serverOverlayMaterialsRef.current.filter((m) => m.id !== newMat.id)
        ];

        setMaterials((curr) => {
          const next = deduplicateMaterialsList([newMat, ...curr.filter((m) => m.id !== newMat.id)]);
          lastMaterialsSigRef.current = getMaterialsSignature(next);
          saveVault(next, true);
          try {
            if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
              const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
              bc.postMessage({ type: 'MATERIALS_SYNC', payload: next });
              bc.close();
            }
          } catch {}
          return next;
        });

        setIsFirebaseConnected(true);
        if (!options?.silent) {
          showToast(`"${newMat.title}" is now live on all devices.`, 'success');
          playSound('success', soundEnabled);
          triggerHaptic('success', hapticsEnabled);
        }
      } catch (err: any) {
        autoSyncedIdsRef.current.delete(newMat.id);
        if (serverReservationId && !isStaticOnlyHostingOrigin()) {
          void fetchApiWithFallback('/api/materials/commit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reservationId: serverReservationId })
          }).catch(() => {});
        }
        if (isFirestoreQuotaExceededError(err)) {
          markQuotaExceededForToday();
          setIsQuotaExceeded(true);
          setIsFirebaseConnected(false);
        }
        const isAlreadyNotified =
          err instanceof Error && /Duplicate|already exists|Blocked invalid/i.test(err.message);
        const msg = isFirestoreQuotaExceededError(err)
          ? 'Cloud database daily quota exceeded. Please try again after midnight Pacific.'
          : err?.message || 'Upload failed. Check internet connection and try again.';
        if (!isAlreadyNotified) {
          console.error('createStudyMaterial error:', err);
          if (!options?.silent) {
            showToast(msg, 'error');
          }
        }
        throw new Error(msg);
      } finally {
        inFlightUploadIdsRef.current.delete(newMat.id);
        for (const lockKey of acquiredLocks) {
          inFlightMaterialKeysRef.current.delete(lockKey);
        }
      }
    },
    [customFolders, materials, showToast, soundEnabled, hapticsEnabled]
  );

  const refreshCloudConnection = useCallback(async (): Promise<boolean> => {
    try {
      await getDocsFromServer(query(collection(db, 'studyMaterials'), limit(1)));
      quotaExceededToastShownRef.current = false;
      clearQuotaExceededMark();
      setIsQuotaExceeded(false);
      setIsFirebaseConnected(true);
      showToastRef.current('Cloud database connected! Refreshing live catalog...', 'success');
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          window.location.reload();
        }, 450);
      }
      return true;
    } catch (err: any) {
      if (isFirestoreQuotaExceededError(err)) {
        markQuotaExceededForToday();
        setIsQuotaExceeded(true);
        setIsFirebaseConnected(false);
        showToastRef.current(
          'Daily cloud quota is still waiting for midnight Pacific reset.',
          'info'
        );
        return false;
      }
      showToastRef.current(
        err?.message || 'Unable to reach cloud database right now.',
        'error'
      );
      return false;
    }
  }, []);

  // Bulk Create Materials (atomic batch insert + client/server duplicate validation)
  const bulkCreateStudyMaterials = useCallback(
    async (items: Array<Omit<StudyMaterial, 'id' | 'createdAt'>>) => {
      if (!isPrimaryAdminAuthenticated()) {
        showToast('Admin Portal access required to import materials.', 'error');
        return { success: false, count: 0, skippedDuplicates: 0, syncedCloud: false };
      }

      if (!Array.isArray(items) || items.length === 0) {
        return { success: false, count: 0, skippedDuplicates: 0, syncedCloud: false };
      }

      const rawHint = rawCustomFoldersSnapshotRef.current ?? customFolders;
      const baseTime = Date.now();
      const normalizedList: StudyMaterial[] = items
        .map((matData, idx) => {
          const cleanSub = (matData.subFolderId || '').trim().toLowerCase();
          const sanitizedDriveUrl = matData.driveUrl ? sanitizeInputUrl(matData.driveUrl) : undefined;
          const sanitizedPdfUrl = matData.pdfUrl ? sanitizeInputUrl(matData.pdfUrl) : undefined;
          const primaryMediaUrl = sanitizedDriveUrl || sanitizedPdfUrl || '';
          const isPhoto =
            cleanSub === 'photos' ||
            matData.type === 'photo' ||
            isDirectImageFileUrl(primaryMediaUrl);
          const isYouTube = Boolean(!isPhoto && extractYouTubeId(primaryMediaUrl));
          const resolvedPrimary = primaryMediaUrl ? resolveMediaUrl(primaryMediaUrl) : null;
          const isProton = Boolean(primaryMediaUrl && isProtonDriveUrl(primaryMediaUrl));
          const isDirectVid = Boolean(
            !isPhoto &&
              (isYouTube ||
                isDirectVideoFileUrl(primaryMediaUrl) ||
                resolvedPrimary?.type === 'hls' ||
                resolvedPrimary?.type === 'video')
          );
          const isWebLink = Boolean(
            !isPhoto &&
              !isDirectVid &&
              !isProton &&
              primaryMediaUrl &&
              (matData.type === 'link' || isWebLinkResource(primaryMediaUrl))
          );
          const isLectureSub =
            !isPhoto &&
            (cleanSub === 'lecture' ||
              cleanSub === 'corn' ||
              cleanSub === 'leaks' ||
              (matData.subjectId || '').trim().toLowerCase() === 'marathon');

          const rawCleanSub =
            cleanSub ||
            matData.subFolderId ||
            (isPhoto ? 'photos' : isYouTube ? 'lecture' : isWebLink ? 'online_mcq' : 'notes');
          const sub = rawCleanSub === 'test' ? 'qna' : rawCleanSub;
          const type = isPhoto
            ? 'photo'
            : isYouTube || isDirectVid
            ? 'video'
            : isWebLink
            ? 'link'
            : isLectureSub
            ? matData.type === 'pdf'
              ? 'pdf'
              : 'video'
            : sub === 'online_mcq'
            ? matData.type === 'pdf'
              ? 'pdf'
              : 'link'
            : ['notes', 'acp', 'module'].includes(sub || '')
            ? 'notes'
            : ['dpp', 'test', 'qna', 'sample_papers'].includes(sub || '')
            ? 'questions'
            : matData.type || 'notes';

          const autoThumb = !isPhoto
            ? getAutoLectureThumbnail(primaryMediaUrl) || getYouTubeThumbnail(primaryMediaUrl, 'hq')
            : undefined;
          const itemIso = new Date(baseTime + idx).toISOString();
          const rawInputSize = matData.size ? String(matData.size).trim() : '';
          const cleanedInputSize = WRITTEN_LINK_SIZE_LABEL_RE.test(rawInputSize) ? undefined : matData.size;
          const normalizedSize =
            isYouTube && (!cleanedInputSize || cleanedInputSize === 'PDF')
              ? 'YouTube Video'
              : isProton && (!cleanedInputSize || cleanedInputSize === 'PDF')
              ? isLectureSub
                ? 'Video'
                : 'PDF'
              : cleanedInputSize;

          return sanitizeMaterialForFirestore(
            {
              ...matData,
              subFolderId: sub,
              type,
              driveUrl: sanitizedDriveUrl || matData.driveUrl,
              pdfUrl:
                sanitizedPdfUrl ||
                (!isPhoto && !isWebLink ? sanitizedDriveUrl || matData.driveUrl : undefined),
              size: normalizedSize,
              thumbnailUrl: matData.thumbnailUrl || autoThumb || undefined,
              id: `mat_${baseTime}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
              createdAt: itemIso,
              updatedAt: itemIso
            },
            rawHint
          );
        })
        .filter((mat) => isAllowedUserDriveMaterial(mat));

      if (normalizedList.length === 0) {
        showToast('No valid real materials to import (dummy/placeholder links were blocked).', 'error');
        return { success: false, count: 0, skippedDuplicates: 0, syncedCloud: false };
      }

      // Filter intra-batch duplicates and items already present in the live-synced catalog (zero redundant 400-doc reads)
      const existingCatalog: StudyMaterial[] = [...materials];

      let createdList: StudyMaterial[] = [];
      let skippedDuplicates = 0;

      for (const candidate of normalizedList) {
        const dup = findDuplicateMatch(candidate, existingCatalog);
        if (dup.isDuplicate) {
          skippedDuplicates += 1;
          continue;
        }
        existingCatalog.push(candidate);
        createdList.push(candidate);
      }

      let serverReservationIds: string[] = [];
      if (createdList.length > 0 && !isStaticOnlyHostingOrigin()) {
        try {
          const compactExisting = existingCatalog
            .filter((item) => !createdList.some((c) => c.id === item.id))
            .slice(0, 1200)
            .map((m) => toCompactDedupeRecord(m));

          const resp = await fetchApiWithFallback(
            '/api/materials/validate-batch',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                candidates: createdList.map((m) => toCompactDedupeRecord(m)),
                existingItems: compactExisting,
                reserve: true
              })
            },
            { perOriginTimeoutMs: 7000 }
          );

          if (resp.ok) {
            const payload = (await resp.json().catch(() => ({}))) as {
              ok?: boolean;
              validItems?: Array<{ __batchIndex?: number }>;
              duplicateCount?: number;
              reservationIds?: string[];
            };
            if (Array.isArray(payload.validItems)) {
              const validIndices = new Set(
                payload.validItems
                  .map((v) => v.__batchIndex)
                  .filter((idx): idx is number => typeof idx === 'number')
              );
              const beforeLen = createdList.length;
              createdList = createdList.filter((_, idx) => validIndices.has(idx));
              skippedDuplicates += Math.max(0, beforeLen - createdList.length);
            }
            if (Array.isArray(payload.reservationIds)) {
              serverReservationIds = payload.reservationIds;
            }
          }
        } catch {
          // Proceed with client/Firestore dedupe if backend unavailable on static host
        }
      }

      if (createdList.length === 0) {
        showToast(
          skippedDuplicates > 0
            ? `All ${skippedDuplicates} item(s) were skipped because they already exist.`
            : 'No unique materials left to import.',
          'info'
        );
        return { success: false, count: 0, skippedDuplicates, syncedCloud: false };
      }

      for (const m of createdList) {
        inFlightUploadIdsRef.current.add(m.id);
        autoSyncedIdsRef.current.add(m.id);
      }

      let syncedCount = 0;
      try {
        const nowIso = new Date().toISOString();
        const CHUNK_SIZE = 150;
        for (let i = 0; i < createdList.length; i += CHUNK_SIZE) {
          const chunk = createdList.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.set(doc(db, 'studyMaterials', item.id), item, { merge: true });
          }
          await batch.commit();
          syncedCount += chunk.length;
        }

        await setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          cleanObject({
            materialsCount: increment(syncedCount),
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            updatedAt: nowIso
          }),
          { merge: true }
        ).catch(() => {});

        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'bulk-upsert',
          items: createdList
        }).catch(() => {});

        if (!isStaticOnlyHostingOrigin()) {
          void fetchApiWithFallback('/api/materials/commit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              reservationIds: serverReservationIds,
              items: createdList.map((m) => toCompactDedupeRecord(m))
            })
          }).catch(() => {});
        }

        const existingOverlayIds = new Set(createdList.map((m) => m.id));
        serverOverlayMaterialsRef.current = [
          ...createdList,
          ...serverOverlayMaterialsRef.current.filter((m) => !existingOverlayIds.has(m.id))
        ];

        setMaterials((curr) => {
          const existingIdSet = new Set(createdList.map((m) => m.id));
          const next = deduplicateMaterialsList([
            ...createdList,
            ...curr.filter((m) => !existingIdSet.has(m.id))
          ]);
          lastMaterialsSigRef.current = getMaterialsSignature(next);
          saveVault(next, true);
          try {
            if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
              const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
              bc.postMessage({ type: 'MATERIALS_SYNC', payload: next });
              bc.close();
            }
          } catch {}
          return next;
        });

        setIsFirebaseConnected(true);
        if (skippedDuplicates > 0) {
          showToast(
            `Imported ${syncedCount} unique item${syncedCount === 1 ? '' : 's'} (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} blocked).`,
            'success'
          );
        }
        return { success: true, count: syncedCount, skippedDuplicates, syncedCloud: true };
      } catch (err: any) {
        console.error('Bulk import error:', err);
        for (const item of createdList) {
          autoSyncedIdsRef.current.delete(item.id);
        }
        if (serverReservationIds.length > 0 && !isStaticOnlyHostingOrigin()) {
          void fetchApiWithFallback('/api/materials/commit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reservationIds: serverReservationIds })
          }).catch(() => {});
        }
        showToast(err?.message || 'Bulk import failed. Please try again.', 'error');
        return { success: false, count: syncedCount, skippedDuplicates, syncedCloud: false };
      } finally {
        for (const item of createdList) {
          inFlightUploadIdsRef.current.delete(item.id);
        }
      }
    },
    [customFolders, materials, showToast]
  );

  // Update Material
  const updateStudyMaterial = useCallback(
    async (id: string, updates: Partial<StudyMaterial>): Promise<{ ok: boolean; error?: string }> => {
      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to update lessons.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }

      const updatedAt = new Date().toISOString();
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

      const existingMat =
        materials.find((m) => m.id === id) || getStoredVault().find((m) => m.id === id) || null;
      const rawHint = rawCustomFoldersSnapshotRef.current ?? customFolders;
      const fullUpdatedMat = existingMat
        ? sanitizeMaterialForFirestore({ ...existingMat, ...normalizedUpdates, id, updatedAt }, rawHint)
        : null;

      inFlightUploadIdsRef.current.add(id);

      try {
        const payloadToWrite = fullUpdatedMat
          ? fullUpdatedMat
          : cleanObject({ ...normalizedUpdates, id, updatedAt });

        await setDoc(doc(db, 'studyMaterials', id), payloadToWrite, { merge: true });

        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'upsert',
          item: payloadToWrite
        }).catch(() => {});

        if (fullUpdatedMat) {
          serverOverlayMaterialsRef.current = [
            fullUpdatedMat,
            ...serverOverlayMaterialsRef.current.filter((m) => m.id !== id)
          ];
          setMaterials((curr) => {
            const next = curr.map((m) => (m.id === id ? fullUpdatedMat : m));
            lastMaterialsSigRef.current = getMaterialsSignature(next);
            saveVault(next, true);
            try {
              if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
                const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
                bc.postMessage({ type: 'MATERIALS_SYNC', payload: next });
                bc.close();
              }
            } catch {}
            return next;
          });
        }

        setIsFirebaseConnected(true);
        showToast('Material updated & synced across devices.', 'success');
        return { ok: true };
      } catch (err: any) {
        console.error('updateStudyMaterial error:', err);
        const msg = err?.message || 'Failed to sync material update to server.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      } finally {
        inFlightUploadIdsRef.current.delete(id);
      }
    },
    [customFolders, materials, showToast]
  );

  // Real Permanent Material Deletion across Firestore, cloudFiles chunks, caches, and all connected devices
  const deleteStudyMaterial = useCallback(
    async (
      id: string
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
      if (!id) return { ok: false, syncedCloud: false, error: 'Missing material ID.' };

      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to delete materials.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, requiresAdminGoogleAuth: true, error: msg };
      }

      const targetMat =
        materials.find((m) => m.id === id) || getStoredVault().find((m) => m.id === id) || null;
      const safeTombstoneId =
        id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'deleted_item';

      inFlightDeleteIdsRef.current.add(id);
      inFlightUploadIdsRef.current.delete(id);
      autoSyncedIdsRef.current.delete(id);

      try {
        const nowIso = new Date().toISOString();
        const criticalBatch = writeBatch(db);
        criticalBatch.delete(doc(db, 'studyMaterials', id));
        criticalBatch.set(
          doc(db, 'manuallyDeletedMaterials', safeTombstoneId),
          {
            id: safeTombstoneId,
            originalId: id.slice(0, 256),
            manuallyDeletedAt: nowIso,
            isManual: true,
            canNeverBeRestored: true
          },
          { merge: true }
        );
        await criticalBatch.commit();

        void deleteDoc(doc(db, 'permanentCloudVault', id)).catch(() => {});
        void setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          {
            materialsCount: increment(-1),
            lastAdded: deleteField(),
            materials: deleteField(),
            updatedAt: nowIso
          },
          { merge: true }
        ).catch(() => {});

        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'delete-many',
          id,
          ids: safeTombstoneId !== id ? [id, safeTombstoneId] : [id]
        }).catch(() => {});

        if (!isStaticOnlyHostingOrigin()) {
          void fetchApiWithFallback(`/api/materials/index/${encodeURIComponent(id)}`, {
            method: 'DELETE'
          }).catch(() => {});
        }

        if (targetMat?.driveUrl) {
          void deleteCloudFileFromFirestore(targetMat.driveUrl).catch(() => {});
        }
        if (targetMat?.pdfUrl && targetMat.pdfUrl !== targetMat.driveUrl) {
          void deleteCloudFileFromFirestore(targetMat.pdfUrl).catch(() => {});
        }

        serverDeletedIdsRef.current.add(id);
        serverOverlayMaterialsRef.current = serverOverlayMaterialsRef.current.filter((m) => m.id !== id);

        addManuallyDeletedId(id);
        addDeletedId(id);
        if (safeTombstoneId !== id) {
          serverDeletedIdsRef.current.add(safeTombstoneId);
          addManuallyDeletedId(safeTombstoneId);
          addDeletedId(safeTombstoneId);
        }
        extraPagedMaterialsRef.current = extraPagedMaterialsRef.current.filter((m) => m.id !== id);
        invalidateDirectoryTreeCaches();
        setActivePreviewMaterial((curr) => (curr?.id === id ? null : curr));

        setMaterials((curr) => {
          const next = curr.filter((m) => m.id !== id);
          lastMaterialsSigRef.current = getMaterialsSignature(next);
          saveVault(next, true);
          try {
            if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
              const bc = new BroadcastChannel('study_alpha_materials_channel_v1');
              bc.postMessage({ type: 'MATERIAL_DELETED', payload: id });
              bc.close();
            }
          } catch {}
          return next;
        });

        setIsFirebaseConnected(true);
        showToast('Permanently deleted across all devices.', 'success');
        playSound('delete', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        return { ok: true, syncedCloud: true };
      } catch (err: any) {
        console.error('Permanent delete error:', err);
        const msg = err?.message || 'Deletion failed. Check internet connection.';
        showToast(msg, 'error');
        return {
          ok: false,
          syncedCloud: false,
          error: msg
        };
      } finally {
        inFlightDeleteIdsRef.current.delete(id);
      }
    },
    [materials, showToast, soundEnabled, hapticsEnabled]
  );

  // Purge all existing dummy, Rickroll, or broken-link items from Firestore using paginated scans & batched deletes
  const purgeTrashAndDummyMaterials = useCallback(async (): Promise<{
    removedCount: number;
    ok: boolean;
    syncedCloud: boolean;
    requiresAdminGoogleAuth?: boolean;
    error?: string;
  }> => {
    if (!isPrimaryAdminAuthenticated()) {
      const msg = 'Admin Portal access required to purge invalid items.';
      showToast(msg, 'error');
      return { removedCount: 0, ok: false, syncedCloud: false, requiresAdminGoogleAuth: true, error: msg };
    }

    let removedCount = 0;
    const trashIds: string[] = [];
    const cloudUrlsToDelete: string[] = [];
    try {
      let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
      while (true) {
        const q: Query<DocumentData> = lastDoc
          ? query(collection(db, 'studyMaterials'), startAfter(lastDoc), limit(400))
          : query(collection(db, 'studyMaterials'), limit(400));
        const snap: QuerySnapshot<DocumentData> = await getDocs(q);
        if (snap.empty) break;

        snap.forEach((docSnap) => {
          const data = { ...(docSnap.data() as any), id: docSnap.id } as StudyMaterial;
          if (!isAllowedUserDriveMaterial(data)) {
            trashIds.push(docSnap.id);
            if (data.driveUrl) cloudUrlsToDelete.push(data.driveUrl);
            if (data.pdfUrl && data.pdfUrl !== data.driveUrl) cloudUrlsToDelete.push(data.pdfUrl);
          }
        });

        if (snap.docs.length < 400) break;
        lastDoc = snap.docs[snap.docs.length - 1];
      }

      const nowIso = new Date().toISOString();
      const localTrashIds = materials
        .filter((m) => !isAllowedUserDriveMaterial(m))
        .map((m) => m.id);
      const trashIdSet = new Set([...trashIds, ...localTrashIds]);
      const allTrashIds = Array.from(trashIdSet);

      if (trashIds.length > 0) {
        for (let i = 0; i < trashIds.length; i += 130) {
          const chunk = trashIds.slice(i, i + 130);
          const batch = writeBatch(db);
          for (const trashId of chunk) {
            inFlightDeleteIdsRef.current.add(trashId);
            const safeTombstoneId =
              trashId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'deleted_item';
            batch.delete(doc(db, 'studyMaterials', trashId));
            batch.set(
              doc(db, 'manuallyDeletedMaterials', safeTombstoneId),
              {
                id: safeTombstoneId,
                originalId: trashId.slice(0, 256),
                manuallyDeletedAt: nowIso,
                isManual: true,
                canNeverBeRestored: true
              },
              { merge: true }
            );
          }
          await batch.commit();

          for (const trashId of chunk) {
            void deleteDoc(doc(db, 'permanentCloudVault', trashId)).catch(() => {});
          }
        }

        void setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          {
            lastAdded: deleteField(),
            materials: deleteField(),
            materialsCount: increment(-trashIds.length),
            updatedAt: nowIso
          },
          { merge: true }
        ).catch(() => {});
      }

      if (allTrashIds.length > 0) {
        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'delete-many',
          ids: allTrashIds
        }).catch(() => {});
        for (const tid of allTrashIds) {
          serverDeletedIdsRef.current.add(tid);
        }
        serverOverlayMaterialsRef.current = serverOverlayMaterialsRef.current.filter(
          (m) => !trashIdSet.has(m.id) && isAllowedUserDriveMaterial(m)
        );
      }

      for (const tid of allTrashIds) {
        addManuallyDeletedId(tid);
        addDeletedId(tid);
        autoSyncedIdsRef.current.delete(tid);
        inFlightUploadIdsRef.current.delete(tid);
      }

      for (const cUrl of cloudUrlsToDelete) {
        void deleteCloudFileFromFirestore(cUrl).catch(() => {});
      }

      removedCount = trashIdSet.size;
      extraPagedMaterialsRef.current = extraPagedMaterialsRef.current.filter(
        (m) => !trashIdSet.has(m.id) && isAllowedUserDriveMaterial(m)
      );
      invalidateDirectoryTreeCaches();
      setMaterials((curr) => {
        const filtered = curr.filter(
          (m) => !trashIdSet.has(m.id) && isAllowedUserDriveMaterial(m)
        );
        lastMaterialsSigRef.current = getMaterialsSignature(filtered);
        saveVault(filtered, true);
        return filtered;
      });

      if (removedCount > 0) {
        showToast(
          `Cleaned ${removedCount} dummy or invalid item${removedCount === 1 ? '' : 's'} from database.`,
          'success'
        );
        playSound('delete', soundEnabled);
      } else {
        showToast('Database is already 100% clean — no fake or trash links found.', 'success');
      }
      return { removedCount, ok: true, syncedCloud: true };
    } catch (err: any) {
      console.error('Trash purge error:', err);
      const msg = err?.message || 'Could not complete database cleanup.';
      showToast(msg, 'error');
      return {
        removedCount,
        ok: false,
        syncedCloud: false,
        error: msg
      };
    } finally {
      for (const trashId of trashIds) {
        inFlightDeleteIdsRef.current.delete(trashId);
      }
    }
  }, [materials, showToast, soundEnabled]);

  // Scan Firestore & local catalog for duplicate lectures/notes and permanently delete redundant copies
  const cleanDuplicateMaterials = useCallback(async (): Promise<{
    removedCount: number;
    keptCount: number;
    ok: boolean;
    syncedCloud: boolean;
    error?: string;
  }> => {
    const cloudList: StudyMaterial[] = [];
    const dupIds: string[] = [];
    try {
      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      serverDeletedIdsRef.current.forEach((id) => deleted.add(id));

      try {
        let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
        while (true) {
          const q: Query<DocumentData> = lastDoc
            ? query(collection(db, 'studyMaterials'), startAfter(lastDoc), limit(400))
            : query(collection(db, 'studyMaterials'), limit(400));
          const snap: QuerySnapshot<DocumentData> = await getDocs(q);
          if (snap.empty) break;
          snap.forEach((d) => {
            const item = { ...(d.data() as any), id: d.id } as StudyMaterial;
            if (
              !deleted.has(d.id) &&
              !manualDeleted.has(d.id) &&
              isAllowedUserDriveMaterial(item)
            ) {
              cloudList.push(item);
            }
          });
          if (snap.docs.length < 400) break;
          lastDoc = snap.docs[snap.docs.length - 1];
        }
      } catch {}

      const mergedSource = mergeMaterials(cloudList, materials, {
        authoritativeServer: false,
        serverOverlays: serverOverlayMaterialsRef.current,
        serverDeletedIds: serverDeletedIdsRef.current
      });
      const { keep, duplicatesToDelete } = findDuplicateClusters(mergedSource);
      duplicatesToDelete.forEach((d) => {
        if (d.id) dupIds.push(d.id);
      });

      const nowIso = new Date().toISOString();
      if (dupIds.length > 0) {
        for (let i = 0; i < dupIds.length; i += 130) {
          const chunk = dupIds.slice(i, i + 130);
          const batch = writeBatch(db);
          for (const dupId of chunk) {
            inFlightDeleteIdsRef.current.add(dupId);
            const safeTombstoneId =
              dupId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'deleted_item';
            batch.delete(doc(db, 'studyMaterials', dupId));
            batch.set(
              doc(db, 'manuallyDeletedMaterials', safeTombstoneId),
              {
                id: safeTombstoneId,
                originalId: dupId.slice(0, 256),
                manuallyDeletedAt: nowIso,
                isManual: true,
                canNeverBeRestored: true
              },
              { merge: true }
            );
          }
          await batch.commit();
        }

        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'delete-many',
          ids: dupIds
        }).catch(() => {});
        for (const dupId of dupIds) {
          serverDeletedIdsRef.current.add(dupId);
          addManuallyDeletedId(dupId);
          addDeletedId(dupId);
        }
        const dupIdSetTemp = new Set(dupIds);
        serverOverlayMaterialsRef.current = serverOverlayMaterialsRef.current.filter(
          (m) => !dupIdSetTemp.has(m.id)
        );
      }

      const dupSet = new Set(dupIds);
      extraPagedMaterialsRef.current = extraPagedMaterialsRef.current.filter((m) => !dupSet.has(m.id));
      invalidateDirectoryTreeCaches();

      const cleanedState = deduplicateMaterialsList(keep.filter((m) => !dupSet.has(m.id)));
      setMaterials(cleanedState);
      lastMaterialsSigRef.current = getMaterialsSignature(cleanedState);
      saveVault(cleanedState, true);

      if (!isStaticOnlyHostingOrigin()) {
        void fetchApiWithFallback('/api/materials/sync-index', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            replace: true,
            items: cleanedState.slice(0, 1500).map((m) => toCompactDedupeRecord(m))
          })
        }).catch(() => {});
      }

      if (dupIds.length > 0) {
        showToast(
          `Removed ${dupIds.length} duplicate lecture/note${dupIds.length === 1 ? '' : 's'} cleanly.`,
          'success'
        );
        playSound('delete', soundEnabled);
      } else {
        showToast('No duplicate lectures or notes found — library is already clean!', 'success');
      }
      return {
        removedCount: dupIds.length,
        keptCount: cleanedState.length,
        ok: true,
        syncedCloud: true
      };
    } catch (err: any) {
      const msg = err?.message || 'Could not clean duplicate materials.';
      showToast(msg, 'error');
      return { removedCount: 0, keptCount: materials.length, ok: false, syncedCloud: false, error: msg };
    } finally {
      for (const dupId of dupIds) {
        inFlightDeleteIdsRef.current.delete(dupId);
      }
    }
  }, [materials, showToast, soundEnabled]);

  // Reorder Materials
  const reorderStudyMaterials = useCallback(
    async (
      reordered: StudyMaterial[]
    ): Promise<{ success: boolean; count: number; error?: string }> => {
      if (!reordered || reordered.length === 0) return { success: true, count: 0 };

      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to save lesson order.';
        showToast(msg, 'error');
        return { success: false, count: 0, error: msg };
      }

      const orderMap = new Map<string, number>();
      reordered.forEach((m, idx) => orderMap.set(m.id, idx));
      const rawHint = rawCustomFoldersSnapshotRef.current ?? customFolders;

      try {
        const nowIso = new Date().toISOString();
        const sanitizedList = reordered.map((m, idx) =>
          sanitizeMaterialForFirestore(
            {
              ...m,
              orderIndex: idx,
              updatedAt: nowIso
            },
            rawHint
          )
        );

        const CHUNK_SIZE = 150;
        for (let i = 0; i < sanitizedList.length; i += CHUNK_SIZE) {
          const chunk = sanitizedList.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const cleanMat of chunk) {
            batch.set(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true });
          }
          await batch.commit();
        }

        void syncAdminSiteStateRequest('/api/site-state/materials', {
          action: 'bulk-upsert',
          items: sanitizedList
        }).catch(() => {});

        const sanitizedMap = new Map(sanitizedList.map((m) => [m.id, m]));
        serverOverlayMaterialsRef.current = [
          ...sanitizedList,
          ...serverOverlayMaterialsRef.current.filter((m) => !sanitizedMap.has(m.id))
        ];

        setMaterials((curr) => {
          const updated = curr.map((m) => (orderMap.has(m.id) ? { ...m, orderIndex: orderMap.get(m.id) } : m));
          updated.sort((a, b) => {
            const idxA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
            const idxB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
            if (idxA !== idxB) return idxA - idxB;
            return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
          });
          lastMaterialsSigRef.current = getMaterialsSignature(updated);
          saveVault(updated, true);
          return updated;
        });

        showToast('New lecture order saved & broadcasted live.', 'success');
        return { success: true, count: reordered.length };
      } catch (err: any) {
        console.error('Reorder error:', err);
        const msg = err?.message || 'Could not sync new lesson order to server.';
        showToast(msg, 'error');
        return { success: false, count: 0, error: msg };
      }
    },
    [customFolders, showToast]
  );

  // Push all active local materials to cloud/server
  const pushAllLocalMaterialsToCloud = useCallback(async () => {
    try {
      const deleted = getDeletedIds();
      const manualDeleted = getManuallyDeletedIds();
      serverDeletedIdsRef.current.forEach((id) => deleted.add(id));
      const combinedMap = new Map<string, StudyMaterial>();
      for (const m of materials) {
        if (m && m.id && !deleted.has(m.id) && !manualDeleted.has(m.id) && isAllowedUserDriveMaterial(m)) {
          combinedMap.set(m.id, m);
        }
      }
      const target = Array.from(combinedMap.values()).map((m) => sanitizeMaterialForFirestore(m));
      if (target.length === 0) return { success: true, count: 0 };

      let count = 0;
      const CHUNK_SIZE = 150;
      for (let i = 0; i < target.length; i += CHUNK_SIZE) {
        const chunk = target.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const cleanMat of chunk) {
          batch.set(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true });
          autoSyncedIdsRef.current.add(cleanMat.id);
          count++;
        }
        await batch.commit();
      }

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

      void syncAdminSiteStateRequest('/api/site-state/materials', {
        action: 'bulk-upsert',
        items: target
      }).catch(() => {});

      setIsFirebaseConnected(true);
      return { success: true, count };
    } catch (err: any) {
      console.warn('Sync notice:', err);
      return { success: false, count: 0, error: err?.message || 'Error syncing materials' };
    }
  }, [materials]);

  const fetchAllPaginatedCollectionDocs = async (collectionName: string) => {
    const docs: QueryDocumentSnapshot<DocumentData>[] = [];
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    while (true) {
      const q: Query<DocumentData> = lastDoc
        ? query(collection(db, collectionName), startAfter(lastDoc), limit(400))
        : query(collection(db, collectionName), limit(400));
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      if (snap.empty) break;
      docs.push(...snap.docs);
      if (snap.docs.length < 400) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }
    return docs;
  };

  // Reload active materials from Firestore using paginated reads (respects manual deletions & dummy filtering)
  const restoreAllDataFromGoogleDriveBackup = useCallback(async () => {
    try {
      const manualDeleted = getManuallyDeletedIds();
      try {
        const manualDocs = await fetchAllPaginatedCollectionDocs('manuallyDeletedMaterials');
        manualDocs.forEach((d) => {
          manualDeleted.add(d.id);
          const orig = (d.data() as any)?.originalId;
          if (typeof orig === 'string' && orig.trim()) manualDeleted.add(orig.trim());
        });
      } catch {}

      const studyDocs = await fetchAllPaginatedCollectionDocs('studyMaterials');
      const list: StudyMaterial[] = [];
      studyDocs.forEach((d) => {
        const item = { ...(d.data() as any), id: d.id } as StudyMaterial;
        if (!manualDeleted.has(d.id) && isAllowedUserDriveMaterial(item)) {
          list.push(item);
        }
      });

      invalidateDirectoryTreeCaches();
      const restored = mergeMaterials(list, [], { authoritativeServer: true });
      setMaterials(restored);
      saveVault(restored, true);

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
      console.warn('Cloud reload notice:', err);
      return { success: false, count: 0, error: err?.message || 'Error reloading from cloud database.' };
    }
  }, []);

  // Cloud Recovery: Restores any cloud studyMaterials accidentally hidden locally while keeping manual deletions dead
  const restoreAutoErasedData = useCallback(async () => {
    try {
      const manualDeletedSet = getManuallyDeletedIds();
      try {
        const manualDocs = await fetchAllPaginatedCollectionDocs('manuallyDeletedMaterials');
        manualDocs.forEach((d) => {
          manualDeletedSet.add(d.id);
          const orig = (d.data() as any)?.originalId;
          if (typeof orig === 'string' && orig.trim()) manualDeletedSet.add(orig.trim());
        });
      } catch {}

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

      const masterCloudMap = new Map<string, StudyMaterial>();
      const studyDocs = await fetchAllPaginatedCollectionDocs('studyMaterials');
      studyDocs.forEach((d) => {
        const data = { ...(d.data() as any), id: d.id } as StudyMaterial;
        if (!manualDeletedSet.has(data.id) && isAllowedUserDriveMaterial(data)) {
          masterCloudMap.set(data.id, data);
        }
      });

      const activeIds = new Set(materials.map((m) => m.id));
      const toRestore: StudyMaterial[] = [];
      masterCloudMap.forEach((mat) => {
        if (!activeIds.has(mat.id) && !manualDeletedSet.has(mat.id)) {
          toRestore.push(mat);
        }
      });

      const skippedManualCount = manualDeletedSet.size;
      if (toRestore.length === 0) {
        showToast('All cloud data is intact. Deleted items remain permanently deleted.', 'info');
        return {
          success: true,
          restoredCount: 0,
          skippedManualCount,
          message: 'All cloud data is intact.'
        };
      }

      const nextMaterials = mergeMaterials([...materials, ...toRestore], [], {
        authoritativeServer: true
      });
      setMaterials(nextMaterials);
      saveVault(nextMaterials, true);

      showToast(`Recovered ${toRestore.length} missing cloud items.`, 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);

      return {
        success: true,
        restoredCount: toRestore.length,
        skippedManualCount,
        message: `Recovered ${toRestore.length} items (${skippedManualCount} manually deleted items stayed removed).`
      };
    } catch (err: any) {
      console.error('Cloud auto-restoration error:', err);
      showToast('Error connecting to cloud database', 'error');
      return {
        success: false,
        restoredCount: 0,
        skippedManualCount: 0,
        error: err?.message || 'Error recovering from cloud database.'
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
      const rawList: StudyMaterial[] = Array.isArray(parsed) ? parsed : parsed?.materials || [];
      const list = rawList.filter((m) => isAllowedUserDriveMaterial(m));
      if (!Array.isArray(list) || list.length === 0) {
        return { success: false, count: 0, error: 'No valid materials found in the uploaded file.' };
      }

      const cleanList = list.map((m) => {
        removeDeletedId(m.id);
        return sanitizeMaterialForFirestore(m);
      });

      const CHUNK_SIZE = 150;
      for (let i = 0; i < cleanList.length; i += CHUNK_SIZE) {
        const chunk = cleanList.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const cleanMat of chunk) {
          if (cleanMat && cleanMat.id) {
            batch.set(doc(db, 'studyMaterials', cleanMat.id), cleanMat, { merge: true });
          }
        }
        await batch.commit();
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        {
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          lastRestoreAt: new Date().toISOString(),
          restoredCount: cleanList.length,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      ).catch(() => {});

      void syncAdminSiteStateRequest('/api/site-state/materials', {
        action: 'bulk-upsert',
        items: cleanList
      }).catch(() => {});

      const importedIds = new Set(cleanList.map((m) => m.id));
      serverOverlayMaterialsRef.current = [
        ...cleanList,
        ...serverOverlayMaterialsRef.current.filter((m) => !importedIds.has(m.id))
      ];

      setMaterials((curr) => {
        const merged = mergeMaterials(cleanList, curr, {
          authoritativeServer: true,
          serverOverlays: serverOverlayMaterialsRef.current,
          serverDeletedIds: serverDeletedIdsRef.current
        });
        saveVault(merged, true);
        return merged;
      });

      return { success: true, count: cleanList.length };
    } catch (err: any) {
      return { success: false, count: 0, error: err?.message || 'Invalid JSON file.' };
    }
  }, []);

  // Reset materials library (clean slate — does not inject fake samples)
  const resetToDefaultLibrary = useCallback(async () => {
    try {
      const defaults = INITIAL_MATERIALS.filter((m) => isAllowedUserDriveMaterial(m));
      setMaterials((curr) => {
        const next = defaults.length > 0 ? defaults : curr;
        saveVault(next, true);
        return next;
      });
      showToast('Folder structure verified cleanly.', 'success');
      return { success: true, count: defaults.length };
    } catch (err: any) {
      console.warn('Error resetting library:', err);
      return { success: false, count: 0, error: err?.message };
    }
  }, [showToast]);

  // Restore Single Material
  const restoreStudyMaterial = useCallback(
    async (id: string) => {
      const safeTombstoneId =
        id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'deleted_item';
      removeDeletedId(id);
      if (safeTombstoneId !== id) removeDeletedId(safeTombstoneId);
      inFlightDeleteIdsRef.current.delete(id);
      try {
        const manualSet = getManuallyDeletedIds();
        manualSet.delete(id);
        manualSet.delete(safeTombstoneId);
        localStorage.setItem(MANUALLY_DELETED_KEY, JSON.stringify(Array.from(manualSet)));
      } catch {}
      try {
        await deleteDoc(doc(db, 'manuallyDeletedMaterials', id)).catch(() => {});
        if (safeTombstoneId !== id) {
          await deleteDoc(doc(db, 'manuallyDeletedMaterials', safeTombstoneId)).catch(() => {});
        }
      } catch {}

      invalidateDirectoryTreeCaches();
      const snapDocs = await fetchAllPaginatedCollectionDocs('studyMaterials').catch(() => []);
      const list: StudyMaterial[] = [];
      snapDocs.forEach((d) => list.push({ ...(d.data() as any), id: d.id }));

      const restored = mergeMaterials(list, [], { authoritativeServer: true });
      setMaterials(restored);
      saveVault(restored, true);
      showToast('Material brought back.', 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    },
    [showToast, soundEnabled, hapticsEnabled]
  );

  // Sync Cloud Materials (keeps manual deletions permanently deleted!)
  const restoreAllDeletedMaterials = useCallback(async () => {
    try {
      clearDeletedIds();
      const manualDeletedSet = getManuallyDeletedIds();
      try {
        const manualDocs = await fetchAllPaginatedCollectionDocs('manuallyDeletedMaterials');
        manualDocs.forEach((d) => {
          manualDeletedSet.add(d.id);
          const orig = (d.data() as any)?.originalId;
          if (typeof orig === 'string' && orig.trim()) manualDeletedSet.add(orig.trim());
        });
      } catch {}

      invalidateDirectoryTreeCaches();
      const snapDocs = await fetchAllPaginatedCollectionDocs('studyMaterials').catch(() => []);
      const cloudList: StudyMaterial[] = [];
      snapDocs.forEach((d) => {
        const item = { ...(d.data() as any), id: d.id } as StudyMaterial;
        if (!manualDeletedSet.has(d.id) && isAllowedUserDriveMaterial(item)) {
          cloudList.push(item);
        }
      });

      const restored = mergeMaterials(cloudList, [], { authoritativeServer: true });
      setMaterials(restored);
      saveVault(restored, true);

      showToast(`Synced ${restored.length} active materials from cloud.`, 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      return { success: true, count: restored.length };
    } catch (err: any) {
      console.warn('Restore error:', err);
      showToast('Error syncing materials from cloud', 'error');
      return { success: false, count: 0, error: err?.message || 'Error syncing materials.' };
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
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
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
        requiresAdminGoogleAuth: result.requiresAdminGoogleAuth,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const setPwKeyCodeRequired = useCallback(
    async (
      required: boolean
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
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
        requiresAdminGoogleAuth: result.requiresAdminGoogleAuth,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const setLightsOutEnabled = useCallback(
    async (
      enabled: boolean
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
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
        requiresAdminGoogleAuth: result.requiresAdminGoogleAuth,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const setUserEntryRestartEnabled = useCallback(
    async (
      enabled: boolean
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
      if (!isAdmin) {
        return {
          ok: false,
          syncedCloud: false,
          error: 'Only verified admins can toggle User Entry Restart.'
        };
      }
      const updater = authUser?.displayName || authUser?.email || 'Admin';
      const result = await saveUserEntryRestartState(enabled, updater);
      if (result.ok && result.syncedCloud) {
        setUserEntryRestartConfig(result.config);
        if (enabled) {
          await removeAndRestartAllDevices(updater).catch(() => {});
        }
      }
      return {
        ok: result.ok,
        syncedCloud: result.syncedCloud,
        requiresAdminGoogleAuth: result.requiresAdminGoogleAuth,
        error: result.error
      };
    },
    [isAdmin, authUser?.displayName, authUser?.email]
  );

  const restartAllUsersEntryNow = useCallback(async (): Promise<{
    ok: boolean;
    syncedCloud: boolean;
    requiresAdminGoogleAuth?: boolean;
    config?: UserEntryRestartConfig;
    error?: string;
  }> => {
    if (!isAdmin) {
      return {
        ok: false,
        syncedCloud: false,
        error: 'Only verified admins can restart all users entry.'
      };
    }
    const updater = authUser?.displayName || authUser?.email || 'Admin';
    const result = await saveUserEntryRestartState(true, updater);
    if (result.ok && result.syncedCloud) {
      setUserEntryRestartConfig(result.config);
      await removeAndRestartAllDevices(updater).catch(() => {});
    }
    return {
      ok: result.ok,
      syncedCloud: result.syncedCloud,
      requiresAdminGoogleAuth: result.requiresAdminGoogleAuth,
      config: result.config,
      error: result.error
    };
  }, [isAdmin, authUser?.displayName, authUser?.email]);

  const connectGoogleDriveAccount = useCallback(
    async (preferredEmail: string = ''): Promise<boolean> => {
      setIsDriveSigningIn(true);
      try {
        const res = await signInForGoogleDrive(preferredEmail);
        setDriveAccessToken(res.accessToken);
        setDriveConnectedEmail(res.user.email || preferredEmail || 'Connected Account');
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
  const didCleanLegacyLangFoldersRef = useRef(false);
  const [rawFolderSyncTrigger, setRawFolderSyncTrigger] = useState(0);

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
          rawCustomFoldersSnapshotRef.current = data.folders;
          if (data.folders.some((cf) => isLegacyDeprecatedCustomFolder(cf))) {
            didCleanLegacyLangFoldersRef.current = false;
            setRawFolderSyncTrigger((n) => n + 1);
          }
          const visibleFolders = data.folders.filter((cf) => !isLegacyDeprecatedCustomFolder(cf));
          setCustomFolders(visibleFolders);
          try {
            localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(visibleFolders));
          } catch {}
          setMaterials((curr) => {
            const remapped = mergeMaterials([], curr, { rawCustomFolders: data.folders });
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

  // Real-time Express Server + SSE sync for Admin Code changes across all browsers/devices (zero Google Sign-In required)
  useEffect(() => {
    const unsub = subscribeServerSiteState((serverState) => {
      if (serverState.lightsOutConfig) {
        const srvLo = serverState.lightsOutConfig;
        setLightsOutConfig((prev) => {
          if (srvLo.updatedAtMs > 0 && srvLo.updatedAtMs >= (prev.updatedAtMs || 0)) {
            const next: LightsOutConfig = {
              enabled: Boolean(srvLo.enabled),
              updatedAt: srvLo.updatedAt || prev.updatedAt,
              updatedBy: srvLo.updatedBy || prev.updatedBy,
              updatedAtMs: srvLo.updatedAtMs
            };
            try {
              localStorage.setItem('sapro_lights_out_config_v1', JSON.stringify(next));
            } catch {}
            return next;
          }
          return prev;
        });
      }

      if (serverState.streamWorkerConfig && serverState.streamWorkerConfig.updatedAtMs > 0) {
        const nextUrl = serverState.streamWorkerConfig.workerBaseUrl || '';
        setStreamWorkerBaseUrl(nextUrl);
      }

      if (serverState.saProKeyCodeConfig && serverState.saProKeyCodeConfig.updatedAtMs > 0) {
        const cfg = serverState.saProKeyCodeConfig;
        setSaProKeyCodeConfig((prev) =>
          cfg.updatedAtMs >= (prev.updatedAtMs || 0) ? cfg : prev
        );
      }

      if (serverState.pwKeyCodeConfig && serverState.pwKeyCodeConfig.updatedAtMs > 0) {
        const cfg = serverState.pwKeyCodeConfig;
        setPwKeyCodeConfig((prev) =>
          cfg.updatedAtMs >= (prev.updatedAtMs || 0) ? cfg : prev
        );
      }

      if (
        serverState.userEntryRestartConfig &&
        serverState.userEntryRestartConfig.updatedAtMs > 0
      ) {
        const cfg = serverState.userEntryRestartConfig;
        setUserEntryRestartConfig((prev) =>
          cfg.updatedAtMs >= (prev.updatedAtMs || 0) ? cfg : prev
        );
      }

      if (
        serverState.customFoldersUpdatedAtMs &&
        serverState.customFoldersUpdatedAtMs > 0 &&
        Array.isArray(serverState.customFolders)
      ) {
        const visibleFolders = serverState.customFolders.filter(
          (cf) => !isLegacyDeprecatedCustomFolder(cf)
        );
        rawCustomFoldersSnapshotRef.current = visibleFolders;
        setCustomFolders(visibleFolders);
        try {
          localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(visibleFolders));
        } catch {}

        if (serverState.folderDpOverrides && typeof serverState.folderDpOverrides === 'object') {
          const sanitized = sanitizeFolderDpOverrides(serverState.folderDpOverrides);
          setFolderDpOverrides(sanitized);
          try {
            localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(sanitized));
          } catch {}
        }
      }

      let catalogChanged = false;
      if (Array.isArray(serverState.deletedIds)) {
        const nextDeleted = new Set<string>(serverState.deletedIds);
        serverState.deletedIds.forEach((id) => {
          if (!serverDeletedIdsRef.current.has(id)) {
            catalogChanged = true;
          }
          addManuallyDeletedId(id);
          addDeletedId(id);
        });
        serverDeletedIdsRef.current = nextDeleted;
      }

      if (Array.isArray(serverState.overlayMaterials)) {
        const prevSig = getMaterialsSignature(serverOverlayMaterialsRef.current);
        const validOverlays = serverState.overlayMaterials.filter((m) =>
          isAllowedUserDriveMaterial(m)
        );
        serverOverlayMaterialsRef.current = validOverlays;
        const nextSig = getMaterialsSignature(validOverlays);
        if (nextSig !== prevSig) {
          catalogChanged = true;
        }
      }

      if (catalogChanged) {
        invalidateDirectoryTreeCaches();
        setMaterials((curr) => {
          const merged = mergeMaterials(curr, [], {
            authoritativeServer: false,
            serverOverlays: serverOverlayMaterialsRef.current,
            serverDeletedIds: serverDeletedIdsRef.current
          });
          const sig = getMaterialsSignature(merged);
          if (sig === lastMaterialsSigRef.current) return curr;
          lastMaterialsSigRef.current = sig;
          saveVault(merged, true);
          return merged;
        });
      }
    });

    return () => unsub();
  }, []);

  // Auto-clean deprecated standalone language course custom folders (e.g. "Hindi Course A")
  // once Admin is unlocked, migrating any linked materials to consolidated Hindi/English tracks.
  useEffect(() => {
    if (didCleanLegacyLangFoldersRef.current) return;
    if (!isAdmin && !authUser?.emailVerified) return;

    const sourceList = rawCustomFoldersSnapshotRef.current ?? customFolders;
    const legacyFolders = sourceList.filter((cf) => isLegacyDeprecatedCustomFolder(cf));
    if (legacyFolders.length === 0) return;

    didCleanLegacyLangFoldersRef.current = true;
    const legacyIds = new Set(legacyFolders.map((cf) => (cf.id || '').trim().toLowerCase()));
    const remainingFolders = sourceList.filter((cf) => !isLegacyDeprecatedCustomFolder(cf));
    const nextOverrides = { ...folderDpOverrides };
    for (const lf of legacyFolders) {
      delete nextOverrides[lf.id];
    }

    setCustomFolders(remainingFolders);
    setFolderDpOverrides(nextOverrides);
    try {
      localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(remainingFolders));
      localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
    } catch {}

    void (async () => {
      try {
        const nowIso = new Date().toISOString();
        const cloudDocs = await fetchAllPaginatedCollectionDocs('studyMaterials').catch(() => []);
        const affectedMap = new Map<string, StudyMaterial>();

        for (const docSnap of cloudDocs) {
          const data = { ...(docSnap.data() as any), id: docSnap.id } as StudyMaterial;
          const subjLow = (data.subjectId || '').trim().toLowerCase();
          if (legacyIds.has(subjLow) || isSeparateLanguageCourseFolder(subjLow)) {
            affectedMap.set(data.id, data);
          }
        }
        for (const m of materials) {
          const subjLow = (m.subjectId || '').trim().toLowerCase();
          if (legacyIds.has(subjLow) || isSeparateLanguageCourseFolder(subjLow)) {
            affectedMap.set(m.id, m);
          }
        }

        const affected = Array.from(affectedMap.values());
        if (affected.length > 0) {
          for (let i = 0; i < affected.length; i += 150) {
            const chunk = affected.slice(i, i + 150);
            const batch = writeBatch(db);
            for (const mat of chunk) {
              const migrated = sanitizeMaterialForFirestore(
                {
                  ...mat,
                  updatedAt: nowIso
                },
                sourceList
              );
              batch.set(doc(db, 'studyMaterials', migrated.id), migrated, { merge: true });
            }
            await batch.commit();
          }
        }

        await setDoc(
          doc(db, 'liveMaterialsConfig', 'customFolders'),
          cleanObject({
            folders: remainingFolders,
            dpOverrides: nextOverrides,
            updatedAt: nowIso
          }),
          { merge: true }
        );
        rawCustomFoldersSnapshotRef.current = remainingFolders;
      } catch {
        didCleanLegacyLangFoldersRef.current = false;
      }
    })();
  }, [authUser, isAdmin, customFolders, folderDpOverrides, materials, rawFolderSyncTrigger]);

  const createCustomFolderLive = useCallback(
    async (
      folderInput: Omit<CustomFolderRecord, 'id' | 'createdAt'>
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
      if (folderInput.kind === 'subject' && isSeparateScienceBranch(folderInput.title)) {
        const msg = 'Physics, Chemistry, Biology & combinations belong directly inside the Science folder.';
        showToast(msg, 'info');
        return { ok: false, syncedCloud: false, error: msg };
      }
      if (isSeparateLanguageCourseFolder(folderInput.title)) {
        const msg = 'Hindi A / B and English A / B are already organized inside the Hindi and English folders.';
        showToast(msg, 'info');
        return { ok: false, syncedCloud: false, error: msg };
      }
      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to create folders.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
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

        void syncAdminSiteStateRequest('/api/site-state/folders', {
          folders: nextFolders,
          dpOverrides: folderDpOverrides
        }).catch(() => {});

        rawCustomFoldersSnapshotRef.current = nextFolders;
        setCustomFolders(nextFolders);
        try {
          localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
        } catch {}
        showToast(`Folder "${newRecord.title}" created & live across all devices!`, 'success');
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        return { ok: true, syncedCloud: true };
      } catch (err: any) {
        const msg = err?.message || `Could not save folder "${newRecord.title}" right now.`;
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled, hapticsEnabled]
  );

  const updateFolderDpLive = useCallback(
    async (
      folderId: string,
      avatarUrl: string
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
      const cleanId = folderId.trim();
      const cleanAvatar = avatarUrl.trim();
      if (!cleanId || !cleanAvatar) return { ok: false, syncedCloud: false, error: 'Missing folder or photo.' };

      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to update folder DPs.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }

      const nextOverrides = {
        ...folderDpOverrides,
        [cleanId]: cleanAvatar
      };
      const nextFolders = customFolders.map((cf) =>
        cf.id === cleanId ? { ...cf, avatarUrl: cleanAvatar, updatedAt: new Date().toISOString() } : cf
      );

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

        void syncAdminSiteStateRequest('/api/site-state/folders', {
          folders: nextFolders,
          dpOverrides: nextOverrides
        }).catch(() => {});

        rawCustomFoldersSnapshotRef.current = nextFolders;
        setFolderDpOverrides(nextOverrides);
        setCustomFolders(nextFolders);
        try {
          localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
          localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
        } catch {}
        showToast('Folder DP updated & synced live across all devices!', 'success');
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        return { ok: true, syncedCloud: true };
      } catch (err: any) {
        const msg = err?.message || 'Could not update folder DP right now.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled, hapticsEnabled]
  );

  const resetFolderDpLive = useCallback(
    async (folderId: string): Promise<{ ok: boolean; syncedCloud: boolean; error?: string }> => {
      const cleanId = folderId.trim();
      if (!cleanId) return { ok: false, syncedCloud: false, error: 'Missing folder.' };

      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to reset folder DPs.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }

      const nextOverrides = { ...folderDpOverrides };
      delete nextOverrides[cleanId];
      const nextFolders = customFolders.map((cf) => {
        if (cf.id !== cleanId) return cf;
        const { avatarUrl: _removed, ...rest } = cf;
        return { ...rest, updatedAt: new Date().toISOString() };
      });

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

        void syncAdminSiteStateRequest('/api/site-state/folders', {
          folders: nextFolders,
          dpOverrides: nextOverrides
        }).catch(() => {});

        rawCustomFoldersSnapshotRef.current = nextFolders;
        setFolderDpOverrides(nextOverrides);
        setCustomFolders(nextFolders);
        try {
          localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
          localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
        } catch {}
        showToast('Folder DP reset to default across all devices.', 'success');
        playSound('success', soundEnabled);
        return { ok: true, syncedCloud: true };
      } catch (err: any) {
        const msg = err?.message || 'Could not reset folder DP right now.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled]
  );

  const deleteCustomFolderLive = useCallback(
    async (
      folderId: string
    ): Promise<{ ok: boolean; syncedCloud: boolean; requiresAdminGoogleAuth?: boolean; error?: string }> => {
      if (!isPrimaryAdminAuthenticated()) {
        const msg = 'Admin Portal access required to remove folders.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }

      const nextFolders = customFolders.filter((cf) => cf.id !== folderId);
      const nextOverrides = { ...folderDpOverrides };
      delete nextOverrides[folderId];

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

        void syncAdminSiteStateRequest('/api/site-state/folders', {
          folders: nextFolders,
          dpOverrides: nextOverrides
        }).catch(() => {});

        rawCustomFoldersSnapshotRef.current = nextFolders;
        setCustomFolders(nextFolders);
        setFolderDpOverrides(nextOverrides);
        try {
          localStorage.setItem(CUSTOM_FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
          localStorage.setItem(FOLDER_DP_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
        } catch {}
        showToast('Custom folder removed across all devices.', 'success');
        playSound('delete', soundEnabled);
        return { ok: true, syncedCloud: true };
      } catch (err: any) {
        const msg = err?.message || 'Could not delete folder right now.';
        showToast(msg, 'error');
        return { ok: false, syncedCloud: false, error: msg };
      }
    },
    [customFolders, folderDpOverrides, showToast, soundEnabled]
  );

  const value = useMemo(
    () => ({
      subjects,
      subFolders,
      studyMaterials: materials,
      hasMoreMaterials,
      isLoadingMoreMaterials,
      loadMoreMaterials,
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
      purgeTrashAndDummyMaterials,
      cleanDuplicateMaterials,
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
      isQuotaExceeded,
      refreshCloudConnection,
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
      modeSwitchRequiresContinue,
      triggerModeSwitchIntro,
      clearModeSwitchTransition,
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
      saProKeyCodeRequired: false,
      saProKeyCodeConfig,
      setSaProKeyCodeRequired,
      pwKeyCodeRequired: false,
      pwKeyCodeConfig,
      setPwKeyCodeRequired,
      lightsOutEnabled: lightsOutConfig.enabled,
      lightsOutConfig,
      setLightsOutEnabled,
      userEntryRestartEnabled: userEntryRestartConfig.enabled,
      userEntryRestartConfig,
      setUserEntryRestartEnabled,
      restartAllUsersEntryNow,
      driveAccessToken,
      driveConnectedEmail,
      isDriveSigningIn,
      connectGoogleDriveAccount,
      disconnectGoogleDriveAccount,
      customFolders,
      folderDpOverrides,
      createCustomFolderLive,
      updateFolderDpLive,
      resetFolderDpLive,
      deleteCustomFolderLive
    }),
    [
      subjects,
      subFolders,
      materials,
      hasMoreMaterials,
      isLoadingMoreMaterials,
      loadMoreMaterials,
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
      purgeTrashAndDummyMaterials,
      cleanDuplicateMaterials,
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
      isQuotaExceeded,
      refreshCloudConnection,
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
      modeSwitchRequiresContinue,
      triggerModeSwitchIntro,
      clearModeSwitchTransition,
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
      userEntryRestartConfig,
      setUserEntryRestartEnabled,
      restartAllUsersEntryNow,
      driveAccessToken,
      driveConnectedEmail,
      isDriveSigningIn,
      connectGoogleDriveAccount,
      disconnectGoogleDriveAccount,
      customFolders,
      folderDpOverrides,
      createCustomFolderLive,
      updateFolderDpLive,
      resetFolderDpLive,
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
