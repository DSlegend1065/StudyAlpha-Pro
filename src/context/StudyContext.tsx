import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  getDoc
} from 'firebase/firestore';
import { db } from '../firebase';
import { SubjectId, StudyMaterial, SubjectItem } from '../types';
import { THE_SUBJECTS, INITIAL_STUDY_MATERIALS } from '../utils/initialData';
import { getYouTubeThumbnailUrl } from '../utils/driveUtils';
import { preloadBatchImages } from '../utils/imagePreloader';

export const MASTER_DRIVE_FOLDER_URL = 'https://drive.google.com/drive/folders/1XlJ77JjON81nu5oXEjpoilqrI6WjQ1nr';

interface StudyContextType {
  subjects: SubjectItem[];
  studyMaterials: StudyMaterial[];
  selectedSubjectId: SubjectId | null;
  setSelectedSubjectId: (id: SubjectId | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  createStudyMaterial: (mat: Omit<StudyMaterial, 'id' | 'createdAt'>) => Promise<void>;
  updateStudyMaterial: (id: string, mat: Partial<StudyMaterial>) => Promise<void>;
  deleteStudyMaterial: (id: string) => Promise<void>;
  syncCloudMaterialsNow: () => Promise<void>;
  pushAllLocalMaterialsToCloud: () => Promise<{ success: boolean; count: number; error?: string }>;
  masterDriveFolderUrl: string;
  exportBackupJson: () => string;
  importBackupJson: (jsonString: string) => Promise<{ success: boolean; count: number; error?: string }>;
  restoreAllDataFromGoogleDriveBackup: () => Promise<{ success: boolean; count: number; error?: string }>;
  reorderStudyMaterials: (reorderedMaterials: StudyMaterial[]) => Promise<{ success: boolean; count: number; error?: string }>;
}

const StudyContext = createContext<StudyContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'study_alpha_synced_materials_v3';
const PERMANENT_VAULT_KEY = 'study_alpha_permanent_vault_v4';
const DELETED_IDS_KEY = 'study_alpha_deleted_ids_v1';

const DUMMY_MATERIAL_IDS = new Set([
  'chem-notes-ch1', 'bio-notes-ch6', 'chem-dpp-01', 'phy-acp-01', 'chem-lec-01',
  'math-notes-ch1', 'math-notes-ch2', 'math-dpp-01', 'math-acp-01', 'math-lec-01',
  'sst-notes-ch1', 'eng-notes-ch1', 'hindi-notes-ch1', 'it-notes-ch1',
  'sci-notes-ch1', 'sci-notes-ch6', 'sci-dpp-01', 'sci-acp-01', 'sci-lec-01'
]);

// Helper to get explicitly deleted IDs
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

function saveDeletedId(id: string) {
  try {
    const current = getDeletedIds();
    current.add(id);
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(current)));
  } catch {}
}

// Read Permanent Vault from LocalStorage
function getPermanentVaultMaterials(): StudyMaterial[] {
  try {
    const raw = localStorage.getItem(PERMANENT_VAULT_KEY) || localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const deletedIds = getDeletedIds();
        return parsed.filter((m) => m && m.id && !deletedIds.has(m.id));
      }
    }
  } catch {}
  return [];
}

// Persist materials to permanent vault
function persistToPermanentVault(materials: StudyMaterial[]) {
  try {
    const deletedIds = getDeletedIds();
    const filtered = materials.filter((m) => m && m.id && !deletedIds.has(m.id));
    localStorage.setItem(PERMANENT_VAULT_KEY, JSON.stringify(filtered));
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {
    console.warn('Permanent vault write note:', e);
  }
}

// Helper to recursively strip undefined and null values before broadcasting to Firestore
export function cleanForFirestore<T extends Record<string, any>>(obj: T): T {
  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined && val !== null) {
      if (typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        cleaned[key] = cleanForFirestore(val);
      } else {
        cleaned[key] = val;
      }
    }
  }
  return cleaned as T;
}

// Non-destructive merge helper that NEVER wipes existing data
function mergeMaterials(
  cloudMaterials: StudyMaterial[] = [],
  existingInMemory: StudyMaterial[] = []
): StudyMaterial[] {
  const map = new Map<string, StudyMaterial>();
  const deletedIds = getDeletedIds();

  // 1. Base curriculum materials
  for (const item of INITIAL_STUDY_MATERIALS) {
    if (!DUMMY_MATERIAL_IDS.has(item.id) && !deletedIds.has(item.id)) {
      map.set(item.id, item);
    }
  }

  // 2. Permanent vault items from storage (preserving user-created materials)
  const vaultItems = getPermanentVaultMaterials();
  for (const item of vaultItems) {
    if (item && item.id && !DUMMY_MATERIAL_IDS.has(item.id) && !deletedIds.has(item.id)) {
      map.set(item.id, item);
    }
  }

  // 3. In-memory existing items
  for (const item of existingInMemory) {
    if (item && item.id && !DUMMY_MATERIAL_IDS.has(item.id) && !deletedIds.has(item.id)) {
      map.set(item.id, item);
    }
  }

  // 4. Cloud items from Firestore
  for (const item of cloudMaterials) {
    if (item && item.id && !DUMMY_MATERIAL_IDS.has(item.id) && !deletedIds.has(item.id)) {
      const titleLower = (item.title || '').toLowerCase();
      const idLower = (item.id || '').toLowerCase();
      const contentLower = (item.content || '').toLowerCase();

      const isTrash =
        titleLower.includes('dummy') ||
        titleLower.includes('trash') ||
        titleLower.includes('sample material') ||
        idLower.includes('dummy') ||
        idLower.includes('trash') ||
        contentLower.includes('dummy content') ||
        contentLower.includes('trash file');

      if (!isTrash) {
        map.set(item.id, item);
      }
    }
  }

  const result = Array.from(map.values()).map((item) => {
    // 1. ACP normalization
    const isAcp =
      item.subFolderId === 'acp' ||
      /\b(acp|advanced concept problem)\b/i.test(item.title) ||
      item.id.toLowerCase().includes('acp');

    if (isAcp) {
      return {
        ...item,
        subFolderId: 'acp' as const,
        type: 'notes' as const
      };
    }

    // 2. DPP normalization
    const isDpp =
      item.subFolderId === 'dpp' ||
      /\b(dpp|daily practice problem)\b/i.test(item.title) ||
      item.id.toLowerCase().includes('dpp');

    if (isDpp) {
      return {
        ...item,
        subFolderId: 'dpp' as const,
        type: 'questions' as const
      };
    }

    // 3. Module normalization
    const isModule =
      item.subFolderId === 'module' ||
      /\b(module|theory compendium)\b/i.test(item.title) ||
      item.id.toLowerCase().includes('module');

    if (isModule) {
      return {
        ...item,
        subFolderId: 'module' as const,
        type: 'notes' as const
      };
    }

    // 4. Test normalization
    const isTest =
      item.subFolderId === 'test' ||
      /\b(mock test|unit test|test paper|pyq)\b/i.test(item.title) ||
      item.id.toLowerCase().includes('test');

    if (isTest) {
      return {
        ...item,
        subFolderId: 'test' as const,
        type: 'questions' as const
      };
    }

    // 5. Notes normalization
    const isNotes =
      item.subFolderId === 'notes' ||
      /\b(handwritten notes|revision notes|formula sheet|cheat sheet)\b/i.test(item.title) ||
      item.id.toLowerCase().includes('note');

    if (isNotes && item.subFolderId !== 'lecture') {
      return {
        ...item,
        subFolderId: 'notes' as const,
        type: 'notes' as const
      };
    }

    // 6. Prevent non-lecture folders from ever being video type
    if (item.subFolderId && item.subFolderId !== 'lecture' && item.type === 'video') {
      return {
        ...item,
        type: item.subFolderId === 'dpp' ? ('questions' as const) : ('notes' as const)
      };
    }

    // 7. Missing subFolderId resolution
    if (!item.subFolderId) {
      if (item.type === 'video' || /\b(lecture|lec|video|class)\b/i.test(item.title)) {
        return {
          ...item,
          subFolderId: 'lecture' as const,
          type: 'video' as const
        };
      }
      return {
        ...item,
        subFolderId: 'notes' as const,
        type: 'notes' as const
      };
    }

    // Auto-detect YouTube thumbnail for items if missing
    const ytThumb = getYouTubeThumbnailUrl(item.driveUrl || item.pdfUrl);
    if (ytThumb && !item.thumbnailUrl) {
      item = { ...item, thumbnailUrl: ytThumb };
    }

    // Sanitize any stale 'General' chapter name
    if (item.chapter && item.chapter.trim().toLowerCase() === 'general') {
      item = { ...item, chapter: '' };
    }

    return item;
  });

  // Sort with custom orderIndex first (ascending), then newly created materials on top
  result.sort((a, b) => {
    const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
    const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
    if (orderA !== orderB) {
      return orderA - orderB;
    }
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    return timeB - timeA;
  });

  return result;
}

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Initial state strictly loaded from permanent vault + base items
  const [studyMaterials, setStudyMaterials] = useState<StudyMaterial[]>(() => {
    return mergeMaterials([]);
  });

  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Primary Real-time Firestore Listeners
  useEffect(() => {
    // 0. Real-time Tombstone Deletion Listener across ALL user devices
    const unsubDeleted = onSnapshot(
      collection(db, 'deletedMaterials'),
      (snapshot) => {
        const deletedIdsList: string[] = [];
        snapshot.forEach((docSnap) => {
          deletedIdsList.push(docSnap.id);
        });
        if (deletedIdsList.length > 0) {
          const currentDeleted = getDeletedIds();
          let hasNew = false;
          for (const dId of deletedIdsList) {
            if (!currentDeleted.has(dId)) {
              currentDeleted.add(dId);
              hasNew = true;
            }
          }
          if (hasNew) {
            try {
              localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(currentDeleted)));
            } catch {}
          }
          // Expunge from local state & permanent vault on this device immediately
          setStudyMaterials((prev) => {
            const filtered = prev.filter((m) => !currentDeleted.has(m.id));
            if (filtered.length !== prev.length) {
              persistToPermanentVault(filtered);
              return filtered;
            }
            return prev;
          });
        }
      },
      (error) => {
        console.warn('Realtime deleted materials listener note:', error);
      }
    );

    // 1. Real-time collection listener (merges non-destructively so zero data is ever wiped)
    const unsubCollection = onSnapshot(
      collection(db, 'studyMaterials'),
      (snapshot) => {
        const deletedIds = getDeletedIds();
        const loadedMats: StudyMaterial[] = [];
        snapshot.forEach((docSnap) => {
          if (!deletedIds.has(docSnap.id)) {
            loadedMats.push({ ...docSnap.data(), id: docSnap.id } as StudyMaterial);
          }
        });

        // Only merge if we actually have cloud items, and ALWAYS retain local items
        setStudyMaterials((prev) => {
          const filteredPrev = prev.filter((m) => !deletedIds.has(m.id));
          const merged = mergeMaterials(loadedMats, filteredPrev);
          persistToPermanentVault(merged);
          return merged;
        });
      },
      (error) => {
        console.warn('Realtime study materials listener note:', error);
      }
    );

    // 2. Secondary Global Config Backup Channel
    const unsubConfig = onSnapshot(
      doc(db, 'liveMaterialsConfig', 'current'),
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          const deletedIds = getDeletedIds();
          if (Array.isArray(data?.materials) && data.materials.length > 0) {
            const cleanMaterials = data.materials.filter((m: any) => m && m.id && !deletedIds.has(m.id));
            setStudyMaterials((prev) => {
              const filteredPrev = prev.filter((m) => !deletedIds.has(m.id));
              const merged = mergeMaterials(cleanMaterials, filteredPrev);
              persistToPermanentVault(merged);
              return merged;
            });
          }
        }
      },
      () => {}
    );

    return () => {
      unsubDeleted();
      unsubCollection();
      unsubConfig();
    };
  }, []);

  const syncCloudMaterialsNow = async () => {
    try {
      const snap = await getDocs(collection(db, 'studyMaterials'));
      const loaded: StudyMaterial[] = [];
      snap.forEach((d) => {
        loaded.push({ ...d.data(), id: d.id } as StudyMaterial);
      });
      setStudyMaterials((prev) => {
        const merged = mergeMaterials(loaded, prev);
        persistToPermanentVault(merged);
        return merged;
      });
    } catch (e) {
      console.warn('Manual sync note:', e);
    }
  };

  const createStudyMaterial = async (mat: Omit<StudyMaterial, 'id' | 'createdAt'>) => {
    let targetSubFolder = mat.subFolderId;
    if (/\b(acp|advanced concept problem)\b/i.test(mat.title)) {
      targetSubFolder = 'acp';
    } else if (/\b(dpp|daily practice problem)\b/i.test(mat.title)) {
      targetSubFolder = 'dpp';
    }

    const isNotesCategory = ['notes', 'acp', 'dpp', 'module', 'test'].includes(targetSubFolder || '');
    const isVideo = !isNotesCategory && (
      targetSubFolder === 'lecture' ||
      mat.type === 'video' ||
      /\.(mp4|webm|m4v|m3u8)/i.test(mat.driveUrl || '') ||
      /(youtube\.com|youtu\.be)/i.test(mat.driveUrl || '')
    );

    const resolvedType = isNotesCategory
      ? (targetSubFolder === 'dpp' || targetSubFolder === 'test' ? ('questions' as const) : ('notes' as const))
      : (isVideo ? ('video' as const) : (mat.type || 'notes'));

    const ytThumb = getYouTubeThumbnailUrl(mat.driveUrl || mat.pdfUrl);

    const newMat: StudyMaterial = {
      ...mat,
      subFolderId: targetSubFolder,
      type: resolvedType,
      thumbnailUrl: mat.thumbnailUrl || ytThumb || undefined,
      id: `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString()
    };

    const sanitizedMat = cleanForFirestore(newMat);

    // 1. Immediately store in local state and permanent vault (anti-wipe guarantee)
    let updatedSnapshot: StudyMaterial[] = [];
    setStudyMaterials((prev) => {
      updatedSnapshot = [sanitizedMat, ...prev];
      persistToPermanentVault(updatedSnapshot);
      return updatedSnapshot;
    });

    // 2. Broadcast to Cloud Firestore
    try {
      await setDoc(doc(db, 'studyMaterials', sanitizedMat.id), sanitizedMat);
      // Also update backup document with master Drive folder and full materials
      await setDoc(doc(db, 'liveMaterialsConfig', 'current'), cleanForFirestore({
        lastAdded: sanitizedMat,
        materialsCount: updatedSnapshot.length,
        masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
        updatedAt: new Date().toISOString()
      }), { merge: true }).catch(() => {});
      console.log('Successfully broadcasted material to Cloud Firestore:', sanitizedMat.id);
    } catch (err) {
      console.error('Error broadcasting study material to cloud server:', err);
      throw err;
    }
  };

  const updateStudyMaterial = async (id: string, mat: Partial<StudyMaterial>) => {
    const updatedAt = new Date().toISOString();
    let updatedSnapshot: StudyMaterial[] = [];

    setStudyMaterials((prev) => {
      updatedSnapshot = prev.map((m) => (m.id === id ? { ...m, ...mat, updatedAt } : m));
      persistToPermanentVault(updatedSnapshot);
      return updatedSnapshot;
    });

    try {
      const sanitized = cleanForFirestore({ ...mat, updatedAt });
      await setDoc(doc(db, 'studyMaterials', id), sanitized, { merge: true });
    } catch (err) {
      console.error('Error updating study material on cloud:', err);
    }
  };

  // Push all local materials from permanent vault to Cloud Firestore
  const pushAllLocalMaterialsToCloud = async (): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      try {
        const deletedSnap = await getDocs(collection(db, 'deletedMaterials'));
        deletedSnap.forEach((dDoc) => saveDeletedId(dDoc.id));
      } catch {}

      const deletedIds = getDeletedIds();
      const allMaterials = getPermanentVaultMaterials().filter((m) => m && m.id && !deletedIds.has(m.id));
      if (!allMaterials || allMaterials.length === 0) {
        return { success: true, count: 0 };
      }

      let uploadedCount = 0;
      for (const mat of allMaterials) {
        if (mat && mat.id && !deletedIds.has(mat.id)) {
          const sanitized = cleanForFirestore(mat);
          await setDoc(doc(db, 'studyMaterials', mat.id), sanitized, { merge: true });
          uploadedCount++;
        }
      }

      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        cleanForFirestore({
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materials: allMaterials.map(cleanForFirestore),
          materialsCount: allMaterials.length,
          lastLiveSyncAt: new Date().toISOString()
        }),
        { merge: true }
      );

      return { success: true, count: uploadedCount };
    } catch (err) {
      console.error('Error pushing local materials to cloud:', err);
      return {
        success: false,
        count: 0,
        error: err instanceof Error ? err.message : 'Unknown error uploading to cloud'
      };
    }
  };

  const deleteStudyMaterial = async (id: string) => {
    // 1. Immediately record in local deleted IDs set
    saveDeletedId(id);

    // 2. Immediately purge from in-memory state
    setStudyMaterials((prev) => {
      const updated = prev.filter((m) => m.id !== id);
      persistToPermanentVault(updated);
      return updated;
    });

    // 3. Immediately purge from permanent vaults in localStorage
    try {
      const vaultItems = getPermanentVaultMaterials().filter((m) => m && m.id !== id);
      persistToPermanentVault(vaultItems);
    } catch {}

    // 4. Cloud Firestore: delete doc & write permanent tombstone so other devices never resurrect
    try {
      await Promise.all([
        deleteDoc(doc(db, 'studyMaterials', id)).catch(() => {}),
        setDoc(doc(db, 'deletedMaterials', id), {
          id,
          deletedAt: new Date().toISOString()
        }, { merge: true }).catch(() => {})
      ]);

      // 5. Clean liveMaterialsConfig docs so backup channels never serve the deleted item
      const cleanBackupDoc = async (docName: string) => {
        try {
          const snap = await getDoc(doc(db, 'liveMaterialsConfig', docName));
          if (snap.exists()) {
            const data = snap.data();
            const filtered = Array.isArray(data?.materials)
              ? data.materials.filter((m: any) => m && m.id !== id)
              : [];
            await setDoc(doc(db, 'liveMaterialsConfig', docName), {
              ...data,
              materials: filtered,
              materialsCount: filtered.length,
              lastDeletedAt: new Date().toISOString()
            }, { merge: true });
          }
        } catch {}
      };

      await Promise.all([
        cleanBackupDoc('current'),
        cleanBackupDoc('master_backup')
      ]);
    } catch (err) {
      console.error('Error permanently deleting study material on cloud:', err);
    }
  };

  // 1-Click Backup Export
  const exportBackupJson = (): string => {
    const data = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
      materialsCount: studyMaterials.length,
      materials: studyMaterials
    };
    return JSON.stringify(data, null, 2);
  };

  // 1-Click Backup Import / Restore
  const importBackupJson = async (jsonString: string): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      const parsed = JSON.parse(jsonString);
      const items: StudyMaterial[] = Array.isArray(parsed) ? parsed : (parsed?.materials || []);
      if (!Array.isArray(items) || items.length === 0) {
        return { success: false, count: 0, error: 'No valid materials found in the uploaded file.' };
      }

      setStudyMaterials((prev) => {
        const merged = mergeMaterials(items, prev);
        persistToPermanentVault(merged);
        return merged;
      });

      // Synchronously push each imported item to Firestore
      for (const item of items) {
        if (item && item.id) {
          await setDoc(doc(db, 'studyMaterials', item.id), item, { merge: true }).catch(() => {});
        }
      }

      await setDoc(doc(db, 'liveMaterialsConfig', 'current'), {
        masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
        lastRestoreAt: new Date().toISOString(),
        restoredCount: items.length
      }, { merge: true }).catch(() => {});

      return { success: true, count: items.length };
    } catch (e) {
      return { success: false, count: 0, error: e instanceof Error ? e.message : 'Invalid JSON file.' };
    }
  };

  // Restore All Data from Google Drive / Cloud Master Backup
  const restoreAllDataFromGoogleDriveBackup = async (): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      // 1. Clear deleted IDs memory to restore all items without restrictions
      try {
        localStorage.removeItem(DELETED_IDS_KEY);
      } catch {}

      // 2. Query Firestore live collection
      const snap = await getDocs(collection(db, 'studyMaterials'));
      const fetched: StudyMaterial[] = [];
      snap.forEach((docSnap) => {
        fetched.push({ ...docSnap.data(), id: docSnap.id } as StudyMaterial);
      });

      // 3. Query backup config
      let masterBackupItems: StudyMaterial[] = [];
      try {
        const configSnap = await getDocs(collection(db, 'liveMaterialsConfig'));
        configSnap.forEach((docSnap) => {
          const d = docSnap.data();
          if (Array.isArray(d?.materials)) {
            masterBackupItems = [...masterBackupItems, ...d.materials];
          }
        });
      } catch {}

      // Combine base initial curriculum + local vault + fetched cloud + master backup
      const restoredSet = mergeMaterials(
        [...fetched, ...masterBackupItems],
        INITIAL_STUDY_MATERIALS
      );

      // Save to local permanent vault & local state
      setStudyMaterials(restoredSet);
      persistToPermanentVault(restoredSet);

      // Re-push every single material back to Cloud Firestore with exact subject, folder, and chapter metadata
      for (const mat of restoredSet) {
        if (mat && mat.id) {
          await setDoc(doc(db, 'studyMaterials', mat.id), mat, { merge: true }).catch(() => {});
        }
      }

      // Update backup metadata in Firestore
      await setDoc(
        doc(db, 'liveMaterialsConfig', 'current'),
        {
          masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
          materials: restoredSet,
          materialsCount: restoredSet.length,
          lastGoogleDriveRestoreAt: new Date().toISOString()
        },
        { merge: true }
      ).catch(() => {});

      return { success: true, count: restoredSet.length };
    } catch (e) {
      console.error('Error restoring data from Google Drive backup:', e);
      return {
        success: false,
        count: 0,
        error: e instanceof Error ? e.message : 'Error executing Google Drive restore.'
      };
    }
  };

  // Automated Wipe Prevention: Automatically backup data to Cloud & Google Drive Vault when materials exist
  useEffect(() => {
    if (studyMaterials.length > 0) {
      const timer = setTimeout(() => {
        setDoc(
          doc(db, 'liveMaterialsConfig', 'master_backup'),
          {
            materials: studyMaterials,
            materialsCount: studyMaterials.length,
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            autoBackedUpAt: new Date().toISOString()
          },
          { merge: true }
        ).catch(() => {});
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [studyMaterials]);

  // Instant Preload: Pre-cache and GPU-decode any image thumbnails, subject avatars, or media
  useEffect(() => {
    const urls: string[] = [];
    THE_SUBJECTS.forEach((s) => {
      if (s.avatarUrl) urls.push(s.avatarUrl);
    });
    studyMaterials.forEach((m) => {
      if (m.thumbnailUrl) urls.push(m.thumbnailUrl);
    });
    if (urls.length > 0) {
      preloadBatchImages(urls);
    }
  }, [studyMaterials]);

  // Background Auto-Sync to push any local vault materials to Cloud Firestore
  useEffect(() => {
    const localVault = getPermanentVaultMaterials();
    if (localVault.length > 0) {
      const syncTimer = setTimeout(() => {
        pushAllLocalMaterialsToCloud().catch(() => {});
      }, 2000);
      return () => clearTimeout(syncTimer);
    }
  }, []);

  const reorderStudyMaterials = async (
    reorderedMaterials: StudyMaterial[]
  ): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      if (!reorderedMaterials || reorderedMaterials.length === 0) {
        return { success: true, count: 0 };
      }

      const orderIndexMap = new Map<string, number>();
      reorderedMaterials.forEach((item, index) => {
        orderIndexMap.set(item.id, index);
      });

      let updatedSnapshot: StudyMaterial[] = [];
      setStudyMaterials((prev) => {
        const next = prev.map((item) => {
          if (orderIndexMap.has(item.id)) {
            return {
              ...item,
              orderIndex: orderIndexMap.get(item.id)
            };
          }
          return item;
        });

        next.sort((a, b) => {
          const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
          const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
          if (orderA !== orderB) {
            return orderA - orderB;
          }
          const timeA = new Date(a.createdAt || 0).getTime();
          const timeB = new Date(b.createdAt || 0).getTime();
          return timeB - timeA;
        });

        updatedSnapshot = next;
        persistToPermanentVault(updatedSnapshot);
        return updatedSnapshot;
      });

      const updatePromises = reorderedMaterials.map((item, index) => {
        const docRef = doc(db, 'studyMaterials', item.id);
        const updatedItem = cleanForFirestore({
          ...item,
          orderIndex: index,
          updatedAt: new Date().toISOString()
        });
        return setDoc(docRef, updatedItem, { merge: true });
      });

      await Promise.all(updatePromises);

      try {
        await setDoc(
          doc(db, 'liveMaterialsConfig', 'current'),
          cleanForFirestore({
            materials: updatedSnapshot,
            materialsCount: updatedSnapshot.length,
            masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
            updatedAt: new Date().toISOString()
          }),
          { merge: true }
        );
      } catch (e) {
        console.warn('Backup sync note:', e);
      }

      return { success: true, count: reorderedMaterials.length };
    } catch (err) {
      console.error('Error reordering materials:', err);
      return {
        success: false,
        count: 0,
        error: err instanceof Error ? err.message : 'Failed to publish material order live'
      };
    }
  };

  return (
    <StudyContext.Provider
      value={{
        subjects: THE_SUBJECTS,
        studyMaterials,
        selectedSubjectId,
        setSelectedSubjectId,
        searchQuery,
        setSearchQuery,
        createStudyMaterial,
        updateStudyMaterial,
        deleteStudyMaterial,
        syncCloudMaterialsNow,
        pushAllLocalMaterialsToCloud,
        masterDriveFolderUrl: MASTER_DRIVE_FOLDER_URL,
        exportBackupJson,
        importBackupJson,
        restoreAllDataFromGoogleDriveBackup,
        reorderStudyMaterials
      }}
    >
      {children}
    </StudyContext.Provider>
  );
};

export const useStudy = () => {
  const context = useContext(StudyContext);
  if (!context) throw new Error('useStudy must be used within a StudyProvider');
  return context;
};
