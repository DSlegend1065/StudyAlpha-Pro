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
import { StudyMaterial, Subject, SubFolder } from '../types';
import { INITIAL_SUBJECTS, SUB_FOLDERS, MASTER_DRIVE_FOLDER_URL, INITIAL_MATERIALS } from '../data/initialData';
import { db } from '../firebase/config';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs
} from 'firebase/firestore';
import {
  UiExperienceMode,
  getCachedLockedUiMode,
  getCachedLockedUiModeForUid,
  getOrCreateRecognizedDeviceId,
  runFreshEpochResetIfNeeded,
  waitForInitialAuthState,
  subscribeToAuthState,
  signInWithGoogleAccount,
  signOutGoogleAccount,
  resolveDeviceAndUserUiDecision,
  lockPermanentUiDecision,
  lockLocalUiDecisionDeferred
} from '../services/authAndDeviceService';
import { getYouTubeThumbnail } from '../utils/driveUtils';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getCachedMaterialsFromIndexedDB,
  saveMaterialsToIndexedDB
} from '../utils/indexedDbCache';
import { detectUserDeviceName } from '../utils/deviceKeyVerification';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'theme';
}

interface StudyContextType {
  subjects: Subject[];
  subFolders: SubFolder[];
  studyMaterials: StudyMaterial[];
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
  createStudyMaterial: (mat: Omit<StudyMaterial, 'id' | 'createdAt'>) => Promise<void>;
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
  isFolderLoading: boolean;
  setIsFolderLoading: (val: boolean) => void;
  openFolderWithLoading: (onLoadAction: () => void) => void;
  authUser: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  isSignInDeferred: boolean;
  uiMode: UiExperienceMode;
  onboardingRequired: boolean;
  deviceDecisionLoading: boolean;
  recognizedDeviceName: string;
  signInWithGoogle: () => Promise<void>;
  deferSignIn: () => void;
  openSignInGate: () => void;
  signOutUser: () => Promise<void>;
  completeOnboardingChoice: (choice: UiExperienceMode) => Promise<void>;
}

const StudyContext = createContext<StudyContextType | undefined>(undefined);

const SYNCED_MATERIALS_KEY = 'study_alpha_synced_materials_v3';
const PERMANENT_VAULT_KEY = 'study_alpha_permanent_vault_v4';
const DELETED_IDS_KEY = 'study_alpha_deleted_ids_v1';
const MANUALLY_DELETED_KEY = 'study_alpha_manually_deleted_ids_v1';
const SOUND_KEY = 'study_alpha_sound_enabled';
const HAPTICS_KEY = 'study_alpha_haptics_enabled';
const THEME_KEY = 'study_alpha_theme';
const ADMIN_PIN_KEY = 'study_alpha_admin_pin_unlocked';
const DEFERRED_SIGNIN_KEY = 'sapro_signin_deferred_v2';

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

function getStoredVault(): StudyMaterial[] {
  try {
    const raw = localStorage.getItem(PERMANENT_VAULT_KEY) || localStorage.getItem(SYNCED_MATERIALS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const deleted = getDeletedIds();
        // Permanently filter out any legacy dummy/mock/extra sample IDs
        return arr.filter((m: StudyMaterial) => {
          if (!m || !m.id || deleted.has(m.id)) return false;
          const id = m.id.toLowerCase();
          const title = (m.title || '').toLowerCase();
          if (
            id.includes('dummy') ||
            id.includes('mock_mat') ||
            id.startsWith('sample_') ||
            id.startsWith('extra_') ||
            title.includes('dummy') ||
            title.includes('sample mock lecture') ||
            title.includes('test sample')
          ) {
            return false;
          }
          return true;
        });
      }
    }
  } catch {}
  return [];
}

function saveVault(materials: StudyMaterial[]) {
  try {
    const deleted = getDeletedIds();
    const clean = materials.filter((m) => m && m.id && !deleted.has(m.id));
    localStorage.setItem(PERMANENT_VAULT_KEY, JSON.stringify(clean));
    localStorage.setItem(SYNCED_MATERIALS_KEY, JSON.stringify(clean));
    // Asynchronously update IndexedDB cache layer
    saveMaterialsToIndexedDB(clean).catch(() => {});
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

function mergeMaterials(firestoreList: StudyMaterial[] = [], localList: StudyMaterial[] = []): StudyMaterial[] {
  const map = new Map<string, StudyMaterial>();
  const deleted = getDeletedIds();

  // Load initial pre-seeded materials
  if (Array.isArray(INITIAL_MATERIALS)) {
    for (const m of INITIAL_MATERIALS) {
      if (m && m.id && !deleted.has(m.id)) map.set(m.id, m);
    }
  }

  // Load vault
  const vault = getStoredVault();
  for (const m of vault) {
    if (m && m.id && !deleted.has(m.id)) map.set(m.id, m);
  }

  // Local list
  for (const m of localList) {
    if (m && m.id && !deleted.has(m.id)) map.set(m.id, m);
  }

  // Firestore list takes precedence
  for (const m of firestoreList) {
    if (m && m.id && !deleted.has(m.id)) {
      const titleLower = (m.title || '').toLowerCase();
      if (!titleLower.includes('trash') && !titleLower.includes('dummy content')) {
        map.set(m.id, m);
      }
    }
  }

  const result = Array.from(map.values()).map((mat) => {
    let sub = mat.subFolderId;
    if (/\b(acp|advanced concept problem)\b/i.test(mat.title || '')) sub = 'acp';
    else if (/\b(dpp|daily practice problem)\b/i.test(mat.title || '')) sub = 'dpp';
    else if (/\b(module|theory compendium)\b/i.test(mat.title || '')) sub = 'module';
    else if (/\b(mock test|unit test|test paper|pyq)\b/i.test(mat.title || '')) sub = 'test';

    // Sanitize old Google Drive folder URLs on notes / documents
    let cleanDriveUrl = mat.driveUrl;
    let cleanPdfUrl = mat.pdfUrl;
    const isFolderUrl = (url?: string) => url && url.includes('/drive/folders/1XlJ77JjON81nu5oXEjpoilqrI6WjQ1nr');
    if (isFolderUrl(cleanDriveUrl) && sub !== 'master_folder') {
      cleanDriveUrl = 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/preview';
    }
    if (isFolderUrl(cleanPdfUrl)) {
      cleanPdfUrl = 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/preview';
    }

    const isPhoto = sub === 'photos' || mat.type === 'photo';
    const isVideo = !isPhoto && (sub === 'lecture' || mat.type === 'video' || /\.(mp4|webm|m4v|m3u8)/i.test(cleanDriveUrl || '') || /(youtube\.com|youtu\.be)/i.test(cleanDriveUrl || ''));
    let finalType: any = mat.type;
    if (isPhoto) finalType = 'photo';
    else if (['notes', 'acp', 'module'].includes(sub || '')) finalType = 'notes';
    else if (['dpp', 'test'].includes(sub || '')) finalType = 'questions';
    else if (isVideo) finalType = 'video';
    else finalType = mat.type || 'notes';

    const ytThumb = getYouTubeThumbnail(cleanDriveUrl || cleanPdfUrl);
    return {
      ...mat,
      driveUrl: cleanDriveUrl,
      pdfUrl: cleanPdfUrl,
      subFolderId: sub || (isVideo ? 'lecture' : 'notes'),
      type: finalType,
      thumbnailUrl: mat.thumbnailUrl || ytThumb || undefined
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
  const [subjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [subFolders] = useState<SubFolder[]>(SUB_FOLDERS);
  const [materials, setMaterials] = useState<StudyMaterial[]>(() => mergeMaterials([]));
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedSubFolderId, setSelectedSubFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activePreviewMaterial, setActivePreviewMaterial] = useState<StudyMaterial | null>(null);

  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    try {
      sessionStorage.removeItem(ADMIN_PIN_KEY);
    } catch {}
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
  const [isSignInDeferred, setIsSignInDeferred] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEFERRED_SIGNIN_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [deviceDecisionLoading, setDeviceDecisionLoading] = useState<boolean>(false);
  const [onboardingRequired, setOnboardingRequired] = useState<boolean>(() => {
    try {
      const deferred = localStorage.getItem(DEFERRED_SIGNIN_KEY) === 'true';
      const cached = getCachedLockedUiMode();
      return deferred && !cached;
    } catch {
      return false;
    }
  });
  const [recognizedDeviceName, setRecognizedDeviceName] = useState<string>('Recognizing Device...');
  const [uiMode, setUiModeState] = useState<UiExperienceMode>(() => getCachedLockedUiMode() || 'varom');

  const [theme, setThemeState] = useState<'amoled' | 'dark' | 'light'>(() => {
    const locked = getCachedLockedUiMode();
    if (locked === 'old') return 'dark';
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'amoled' || saved === 'light') {
        return saved;
      }
    } catch {}
    return 'light';
  });

  const pendingEpochSignOutRef = useRef<boolean>(DID_EPOCH_RESET_ON_BOOT);
  const authSeqRef = useRef<number>(0);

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

  const applyThemeToDom = useCallback((nextTheme: 'amoled' | 'dark' | 'light', mode: UiExperienceMode = uiMode) => {
    try {
      const root = document.documentElement;
      root.setAttribute('data-ui-mode', mode);
      const effectiveTheme = mode === 'old' ? 'dark' : nextTheme;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (effectiveTheme === 'light') {
        root.classList.remove('dark', 'amoled');
        root.style.colorScheme = 'light';
        if (metaTheme) metaTheme.setAttribute('content', '#F6F7FA');
      } else {
        root.classList.add('dark');
        root.classList.toggle('amoled', effectiveTheme === 'amoled');
        root.style.colorScheme = 'dark';
        if (metaTheme) metaTheme.setAttribute('content', mode === 'old' ? '#050811' : '#0D1017');
      }
    } catch {}
  }, [uiMode]);

  const setTheme = useCallback((t: 'amoled' | 'dark' | 'light') => {
    if (uiMode === 'old') {
      setThemeState('dark');
      applyThemeToDom('dark', 'old');
      return;
    }
    setThemeState(t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {}
    applyThemeToDom(t, uiMode);
  }, [applyThemeToDom, uiMode]);

  useLayoutEffect(() => {
    applyThemeToDom(theme, uiMode);
  }, [theme, uiMode, applyThemeToDom]);

  // Real Firebase Auth Listener + Atomic Initial Boot & Device Resolution (Zero premature Varom fallback)
  useEffect(() => {
    let active = true;
    let initialAuthSettled = false;
    let resolvingInFlight = false;

    getOrCreateRecognizedDeviceId();
    detectUserDeviceName().then((name) => {
      if (active && name) setRecognizedDeviceName(name);
    }).catch(() => {});

    const applyResolvedMode = (mode: UiExperienceMode) => {
      setUiModeState(mode);
      setOnboardingRequired(false);
      if (mode === 'old') {
        setThemeState('dark');
        applyThemeToDom('dark', 'old');
      } else {
        applyThemeToDom(theme, 'varom');
      }
    };

    const resolveFallbackWithoutUser = () => {
      const cached = getCachedLockedUiMode();
      let deferred = false;
      try {
        deferred = localStorage.getItem(DEFERRED_SIGNIN_KEY) === 'true';
      } catch {}
      setIsSignInDeferred(deferred);
      if (cached) {
        applyResolvedMode(cached);
      } else if (deferred) {
        setOnboardingRequired(true);
      } else {
        setOnboardingRequired(false);
      }
      setDeviceDecisionLoading(false);
      setAuthReady(true);
    };

    // Wait for Firebase Auth persistence hydration; only apply a generous last-resort fallback after 4.5s
    const authSafetyTimeout = window.setTimeout(() => {
      if (!active || initialAuthSettled || resolvingInFlight) return;
      initialAuthSettled = true;
      resolveFallbackWithoutUser();
    }, 4500);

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
        resolveFallbackWithoutUser();
        return;
      }

      // Authenticated user: clear any previous deferred prompt state
      try {
        localStorage.removeItem(DEFERRED_SIGNIN_KEY);
      } catch {}
      setIsSignInDeferred(false);

      // Fast path only if THIS exact UID already locked a UI choice locally on this device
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
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4500))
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
        if (res.status === 'locked') {
          applyResolvedMode(res.uiMode);
        } else {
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
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogleAccount();
      try {
        localStorage.removeItem(DEFERRED_SIGNIN_KEY);
      } catch {}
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
    if (cached) {
      setUiModeState(cached);
      setOnboardingRequired(false);
      if (cached === 'old') {
        setThemeState('dark');
        applyThemeToDom('dark', 'old');
      } else {
        applyThemeToDom(theme, 'varom');
      }
    } else {
      setOnboardingRequired(true);
    }

    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    showToast('Entered Study Alpha pro — you can sign in anytime', 'info');
  }, [applyThemeToDom, theme, soundEnabled, hapticsEnabled, showToast]);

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
      } catch {}
      setIsSignInDeferred(false);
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
      setUiModeState(res.uiMode);
      setOnboardingRequired(false);
      if (res.uiMode === 'old') {
        setThemeState('dark');
        applyThemeToDom('dark', 'old');
      } else {
        applyThemeToDom(theme, 'varom');
      }
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      showToast(
        res.uiMode === 'old' ? 'Old UI (dark) locked for this device' : 'Varom UI (beta) locked for this device',
        'success'
      );
    },
    [authUser, recognizedDeviceName, applyThemeToDom, theme, soundEnabled, hapticsEnabled, showToast]
  );

  // Instant content availability: Load high-performance IndexedDB cache on initial load
  useEffect(() => {
    let active = true;
    getCachedMaterialsFromIndexedDB()
      .then((cached) => {
        if (!active || !Array.isArray(cached) || cached.length === 0) return;
        const deleted = getDeletedIds();
        const valid = cached.filter((m) => m && m.id && !deleted.has(m.id));
        if (valid.length > 0) {
          setMaterials((curr) => {
            // Merge cached materials with current state
            return mergeMaterials([], [...curr, ...valid]);
          });
        }
      })
      .catch((e) => console.debug('IndexedDB initial hydration note:', e));

    return () => {
      active = false;
    };
  }, []);

  // Real-time Firestore sync (only attached once authenticated)
  useEffect(() => {
    if (!authReady || !authUser) return;
    let active = true;

    const deletedColRef = collection(db, 'deletedMaterials');
    const unsubDeleted = onSnapshot(
      deletedColRef,
      (snap) => {
        if (!active) return;
        const deletedIds: string[] = [];
        snap.forEach((d) => deletedIds.push(d.id));
        if (deletedIds.length > 0) {
          const localDeleted = getDeletedIds();
          let changed = false;
          deletedIds.forEach((id) => {
            if (!localDeleted.has(id)) {
              localDeleted.add(id);
              changed = true;
            }
          });
          if (changed) {
            try {
              localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(localDeleted)));
            } catch {}
            setMaterials((curr) => {
              const filtered = curr.filter((m) => !localDeleted.has(m.id));
              saveVault(filtered);
              return filtered;
            });
          }
        }
      },
      (err) => {
        if ((err as any)?.code === 'unavailable' || (err as any)?.code === 'failed-precondition') {
          return;
        }
        console.warn('Deleted materials listener status:', err?.message || err);
      }
    );

    const materialsColRef = collection(db, 'studyMaterials');
    const unsubMaterials = onSnapshot(
      materialsColRef,
      (snap) => {
        if (!active) return;
        const deleted = getDeletedIds();
        const incoming: StudyMaterial[] = [];
        snap.forEach((d) => {
          if (!deleted.has(d.id)) {
            incoming.push({ ...(d.data() as any), id: d.id });
          }
        });
        setMaterials((curr) => {
          const merged = mergeMaterials(incoming, curr);
          saveVault(merged);
          return merged;
        });
      },
      (err) => {
        if ((err as any)?.code === 'unavailable' || (err as any)?.code === 'failed-precondition') {
          return;
        }
        console.warn('Real-time study materials listener status:', err?.message || err);
      }
    );

    const liveConfigDocRef = doc(db, 'liveMaterialsConfig', 'current');
    const unsubLiveConfig = onSnapshot(
      liveConfigDocRef,
      (docSnap) => {
        if (!active) return;
        if (docSnap.exists()) {
          const data = docSnap.data();
          const deleted = getDeletedIds();
          if (Array.isArray(data?.materials) && data.materials.length > 0) {
            const incoming = data.materials.filter((m: any) => m && m.id && !deleted.has(m.id));
            setMaterials((curr) => {
              const merged = mergeMaterials(incoming, curr);
              saveVault(merged);
              return merged;
            });
          }
        }
      },
      () => {}
    );

    return () => {
      active = false;
      unsubDeleted();
      unsubMaterials();
      unsubLiveConfig();
    };
  }, [authReady, authUser]);

  // Admin PIN verification
  const unlockAdminWithPin = useCallback(async (pin: string) => {
    const cleanPin = pin.trim().toUpperCase();
    if (
      cleanPin === 'ADMIN1065' ||
      cleanPin === 'DSLEGEND1065' ||
      cleanPin === '8249953796' ||
      cleanPin === '691469' ||
      cleanPin === 'ADMIN-SUPER-ACCESS-8249953796'
    ) {
      setIsAdmin(true);
      return { success: true };
    }
    return { success: false, message: 'Invalid verification code. Access denied.' };
  }, []);

  const logoutAdmin = useCallback(() => {
    setIsAdmin(false);
    try {
      sessionStorage.removeItem(ADMIN_PIN_KEY);
    } catch {}
    showToast('Admin logged out', 'info');
  }, [showToast]);

  // Create Material
  const createStudyMaterial = useCallback(
    async (matData: Omit<StudyMaterial, 'id' | 'createdAt'>) => {
      let sub = matData.subFolderId;
      if (/\b(acp|advanced concept problem)\b/i.test(matData.title)) sub = 'acp';
      else if (/\b(dpp|daily practice problem)\b/i.test(matData.title)) sub = 'dpp';

      const isVideo = sub === 'lecture' || matData.type === 'video' || /\.(mp4|webm|m4v|m3u8)/i.test(matData.driveUrl || '') || /(youtube\.com|youtu\.be)/i.test(matData.driveUrl || '');
      const type = ['notes', 'acp', 'module'].includes(sub || '') ? 'notes' : ['dpp', 'test'].includes(sub || '') ? 'questions' : isVideo ? 'video' : matData.type || 'notes';

      const ytThumb = getYouTubeThumbnail(matData.driveUrl || matData.pdfUrl);
      const newMat: StudyMaterial = cleanObject({
        ...matData,
        subFolderId: sub,
        type,
        thumbnailUrl: matData.thumbnailUrl || ytThumb || undefined,
        id: `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        createdAt: new Date().toISOString()
      });

      setMaterials((curr) => {
        const next = [newMat, ...curr];
        saveVault(next);
        return next;
      });

      try {
        await setDoc(doc(db, 'studyMaterials', newMat.id), newMat);
        await setDoc(doc(db, 'permanentCloudVault', newMat.id), cleanObject(newMat), { merge: true }).catch(() => {});
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          cleanObject({
            lastAdded: newMat,
            materialsCount: materials.length + 1,
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
        showToast(`Material "${newMat.title}" broadcasted live!`, 'success');
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      } catch (err) {
        console.warn('Broadcasting notice (stored locally):', err);
        showToast('Saved locally in vault; Cloud sync will resume online.', 'info');
      }
    },
    [materials.length, showToast, soundEnabled, hapticsEnabled]
  );

  // Update Material
  const updateStudyMaterial = useCallback(
    async (id: string, updates: Partial<StudyMaterial>) => {
      const updatedAt = new Date().toISOString();
      setMaterials((curr) => {
        const next = curr.map((m) => (m.id === id ? { ...m, ...updates, updatedAt } : m));
        saveVault(next);
        return next;
      });

      try {
        await setDoc(doc(db, 'studyMaterials', id), cleanObject({ ...updates, updatedAt }), { merge: true });
        showToast('Material updated successfully', 'success');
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
        saveVault(next);
        return next;
      });

      try {
        await Promise.all([
          deleteDoc(doc(db, 'studyMaterials', id)).catch(() => {}),
          deleteDoc(doc(db, 'permanentCloudVault', id)).catch(() => {}),
          setDoc(doc(db, 'manuallyDeletedMaterials', id), {
            id,
            manuallyDeletedAt: new Date().toISOString(),
            isManual: true,
            canNeverBeRestored: true
          }, { merge: true }).catch(() => {}),
          setDoc(doc(db, 'deletedMaterials', id), { id, deletedAt: new Date().toISOString(), isManual: true }, { merge: true }).catch(() => {})
        ]);
        showToast('Material permanently deleted by developer (will never be auto-restored)', 'info');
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
        saveVault(updated);
        return updated;
      });

      try {
        const batchUpdates = reordered.map((m, idx) =>
          setDoc(doc(db, 'studyMaterials', m.id), cleanObject({ ...m, orderIndex: idx, updatedAt: new Date().toISOString() }), { merge: true })
        );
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
      const vault = getStoredVault().filter((m) => m && m.id && !deleted.has(m.id));
      const target = vault.length > 0 ? vault : materials;
      if (target.length === 0) return { success: true, count: 0 };

      let count = 0;
      for (const mat of target) {
        if (mat && mat.id && !deleted.has(mat.id)) {
          await setDoc(doc(db, 'studyMaterials', mat.id), cleanObject(mat), { merge: true });
          count++;
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materials: target.map(cleanObject),
          materialsCount: target.length,
          lastLiveSyncAt: new Date().toISOString()
        }),
        { merge: true }
      );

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
          await setDoc(doc(db, 'studyMaterials', m.id), cleanObject(m), { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materials: restored.map(cleanObject),
          materialsCount: restored.length,
          lastGoogleDriveRestoreAt: new Date().toISOString()
        }),
        { merge: true }
      ).catch(() => {});

      return { success: true, count: restored.length };
    } catch (err: any) {
      console.warn('Google Drive restore notice (offline/empty):', err);
      return { success: false, count: 0, error: err?.message || 'Error restoring from Google Drive backup.' };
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
        await Promise.all([
          setDoc(doc(db, 'studyMaterials', mat.id), cleanObject(mat), { merge: true }).catch(() => {}),
          setDoc(doc(db, 'permanentCloudVault', mat.id), cleanObject(mat), { merge: true }).catch(() => {})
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
          materials: nextMaterials.map(cleanObject),
          materialsCount: nextMaterials.length,
          lastAutoCloudRestoredAt: new Date().toISOString()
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
          await setDoc(doc(db, 'studyMaterials', m.id), cleanObject(m), { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        {
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          lastRestoreAt: new Date().toISOString(),
          restoredCount: list.length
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
          await setDoc(doc(db, 'studyMaterials', m.id), cleanObject(m), { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materials: defaults.map(cleanObject),
          materialsCount: defaults.length,
          lastResetAt: new Date().toISOString()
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

  const [isFirebaseConnected, setIsFirebaseConnected] = useState<boolean>(true);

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
          await setDoc(doc(db, 'studyMaterials', m.id), cleanObject(m), { merge: true }).catch(() => {});
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanObject({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materials: restored.map(cleanObject),
          materialsCount: restored.length,
          lastRestoredAllAt: new Date().toISOString()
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

  const value = useMemo(
    () => ({
      subjects,
      subFolders,
      studyMaterials: materials,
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
      isFolderLoading,
      setIsFolderLoading,
      openFolderWithLoading,
      authUser,
      authReady,
      authLoading,
      authError,
      isSignInDeferred,
      uiMode,
      onboardingRequired,
      deviceDecisionLoading,
      recognizedDeviceName,
      signInWithGoogle,
      deferSignIn,
      openSignInGate,
      signOutUser,
      completeOnboardingChoice
    }),
    [
      subjects,
      subFolders,
      materials,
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
      isFolderLoading,
      setIsFolderLoading,
      openFolderWithLoading,
      authUser,
      authReady,
      authLoading,
      authError,
      isSignInDeferred,
      uiMode,
      onboardingRequired,
      deviceDecisionLoading,
      recognizedDeviceName,
      signInWithGoogle,
      deferSignIn,
      openSignInGate,
      signOutUser,
      completeOnboardingChoice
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
