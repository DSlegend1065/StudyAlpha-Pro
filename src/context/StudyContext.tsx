import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { StudyMaterial, Subject, SubFolder } from '../types';
import { INITIAL_SUBJECTS, SUB_FOLDERS, MASTER_DRIVE_FOLDER_URL, INITIAL_MATERIALS } from '../data/initialData';
import { db } from '../firebase/config';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs,
  getDoc
} from 'firebase/firestore';
import { getYouTubeThumbnail } from '../utils/driveUtils';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'theme';
}

interface StudyContextType {
  subjects: Subject[];
  subFolders: SubFolder[];
  studyMaterials: StudyMaterial[];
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
  reorderStudyMaterials: (reordered: StudyMaterial[]) => Promise<{ success: boolean; count: number }>;
  pushAllLocalMaterialsToCloud: () => Promise<{ success: boolean; count: number; error?: string }>;
  restoreAllDataFromGoogleDriveBackup: () => Promise<{ success: boolean; count: number; error?: string }>;
  exportBackupJson: () => string;
  importBackupJson: (jsonString: string) => Promise<{ success: boolean; count: number; error?: string }>;
  masterDriveFolderUrl: string;
  toasts: ToastMessage[];
  showToast: (message: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  removeToast: (id: string) => void;
}

const StudyContext = createContext<StudyContextType | undefined>(undefined);

const SYNCED_MATERIALS_KEY = 'study_alpha_synced_materials_v3';
const PERMANENT_VAULT_KEY = 'study_alpha_permanent_vault_v4';
const DELETED_IDS_KEY = 'study_alpha_deleted_ids_v1';
const SOUND_KEY = 'study_alpha_sound_enabled';
const HAPTICS_KEY = 'study_alpha_haptics_enabled';
const THEME_KEY = 'study_alpha_theme';
const ADMIN_PIN_KEY = 'study_alpha_admin_pin_unlocked';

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

function getStoredVault(): StudyMaterial[] {
  try {
    const raw = localStorage.getItem(PERMANENT_VAULT_KEY) || localStorage.getItem(SYNCED_MATERIALS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const deleted = getDeletedIds();
        return arr.filter((m: StudyMaterial) => {
          if (!m || !m.id || deleted.has(m.id) || m.id.startsWith('mat_')) return false;
          const title = (m.title || '').toLowerCase();
          if (title.includes('kinematics') || title.includes('chemical bonding') || title.includes('mps foundation') || title.includes('cell structure')) return false;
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

  const isDummy = (m: StudyMaterial) => {
    if (!m || !m.id) return true;
    if (m.id.startsWith('mat_')) return true;
    const titleLower = (m.title || '').toLowerCase();
    if (titleLower.includes('trash') || titleLower.includes('dummy')) return true;
    if (titleLower.includes('physics full syllabus revision marathon')) return true;
    if (titleLower.includes('chemistry complete organic')) return true;
    if (titleLower.includes('mps foundation class')) return true;
    if (titleLower.includes('mps ultimate topper')) return true;
    if (titleLower.includes('kinematics & 1d motion')) return true;
    if (titleLower.includes('kinematics formulas')) return true;
    if (titleLower.includes('chemical bonding & hybridization')) return true;
    if (titleLower.includes('limits, continuity & derivatives')) return true;
    if (titleLower.includes('cell structure and organelles')) return true;
    return false;
  };

  // Load initial pre-seeded materials
  if (Array.isArray(INITIAL_MATERIALS)) {
    for (const m of INITIAL_MATERIALS) {
      if (m && m.id && !deleted.has(m.id) && !isDummy(m)) map.set(m.id, m);
    }
  }

  // Load vault
  const vault = getStoredVault();
  for (const m of vault) {
    if (m && m.id && !deleted.has(m.id) && !isDummy(m)) map.set(m.id, m);
  }

  // Local list
  for (const m of localList) {
    if (m && m.id && !deleted.has(m.id) && !isDummy(m)) map.set(m.id, m);
  }

  // Firestore list takes precedence
  for (const m of firestoreList) {
    if (m && m.id && !deleted.has(m.id) && !isDummy(m)) {
      map.set(m.id, m);
    }
  }

  const result = Array.from(map.values()).map((mat) => {
    let sub = mat.subFolderId;
    if (/\b(acp|advanced concept problem)\b/i.test(mat.title || '')) sub = 'acp';
    else if (/\b(dpp|daily practice problem)\b/i.test(mat.title || '')) sub = 'dpp';
    else if (/\b(module|theory compendium)\b/i.test(mat.title || '')) sub = 'module';
    else if (/\b(mock test|unit test|test paper|pyq)\b/i.test(mat.title || '')) sub = 'test';

    const isVideo = sub === 'lecture' || mat.type === 'video' || /\.(mp4|webm|m4v|m3u8)/i.test(mat.driveUrl || '') || /(youtube\.com|youtu\.be)/i.test(mat.driveUrl || '');
    let finalType: any = mat.type;
    if (['notes', 'acp', 'module'].includes(sub || '')) finalType = 'notes';
    else if (['dpp', 'test'].includes(sub || '')) finalType = 'questions';
    else if (isVideo) finalType = 'video';
    else finalType = 'notes';

    const ytThumb = getYouTubeThumbnail(mat.driveUrl || mat.pdfUrl);
    return {
      ...mat,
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
      return sessionStorage.getItem(ADMIN_PIN_KEY) === 'true';
    } catch {
      return false;
    }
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

  const [theme, setThemeState] = useState<'amoled' | 'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return (saved as any) || 'amoled';
    } catch {
      return 'amoled';
    }
  });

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

  const setTheme = useCallback((t: 'amoled' | 'dark' | 'light') => {
    setThemeState(t);
    try {
      localStorage.setItem(THEME_KEY, t);
      const root = document.documentElement;
      if (t === 'light') {
        root.classList.remove('dark', 'amoled');
      } else if (t === 'amoled') {
        root.classList.add('dark', 'amoled');
      } else {
        root.classList.add('dark');
        root.classList.remove('amoled');
      }
    } catch {}
  }, []);

  // Sync theme to root on mount
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark', 'amoled');
    } else {
      root.classList.add('dark');
      if (theme === 'amoled') root.classList.add('amoled');
    }
  }, [theme]);

  // Real-time Firestore sync with offline resilience
  useEffect(() => {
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
        // Benign offline or transient unavailable state - seamlessly operate in offline mode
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
        // Benign offline or transient unavailable state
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
  }, []);

  // Admin PIN verification
  const unlockAdminWithPin = useCallback(async (pin: string) => {
    const cleanPin = pin.trim();
    if (cleanPin === '8249953796' || cleanPin === '691469' || cleanPin === 'ADMIN-SUPER-ACCESS-8249953796') {
      setIsAdmin(true);
      try {
        sessionStorage.setItem(ADMIN_PIN_KEY, 'true');
      } catch {}
      return { success: true };
    }
    return { success: false, message: 'Invalid Admin passcode! Access Denied.' };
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

  // Delete Material
  const deleteStudyMaterial = useCallback(
    async (id: string) => {
      addDeletedId(id);
      setMaterials((curr) => {
        const next = curr.filter((m) => m.id !== id);
        saveVault(next);
        return next;
      });

      try {
        await Promise.all([
          deleteDoc(doc(db, 'studyMaterials', id)).catch(() => {}),
          setDoc(doc(db, 'deletedMaterials', id), { id, deletedAt: new Date().toISOString() }, { merge: true }).catch(() => {})
        ]);
        showToast('Material deleted successfully', 'info');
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

  const value = useMemo(
    () => ({
      subjects,
      subFolders,
      studyMaterials: materials,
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
      reorderStudyMaterials,
      pushAllLocalMaterialsToCloud,
      restoreAllDataFromGoogleDriveBackup,
      exportBackupJson,
      importBackupJson,
      masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
      toasts,
      showToast,
      removeToast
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
      reorderStudyMaterials,
      pushAllLocalMaterialsToCloud,
      restoreAllDataFromGoogleDriveBackup,
      exportBackupJson,
      importBackupJson,
      toasts,
      showToast,
      removeToast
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
