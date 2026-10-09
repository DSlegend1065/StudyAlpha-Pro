import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs
} from 'firebase/firestore';
import { db } from '../firebase';
import { SubjectId, StudyMaterial, SubjectItem } from '../types';
import { THE_SUBJECTS, INITIAL_STUDY_MATERIALS } from '../utils/initialData';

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
}

const StudyContext = createContext<StudyContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'study_alpha_synced_materials_v3';

const DUMMY_MATERIAL_IDS = new Set([
  'chem-notes-ch1', 'bio-notes-ch6', 'chem-dpp-01', 'phy-acp-01', 'chem-lec-01',
  'math-notes-ch1', 'math-notes-ch2', 'math-dpp-01', 'math-acp-01', 'math-lec-01',
  'sst-notes-ch1', 'eng-notes-ch1', 'hindi-notes-ch1', 'it-notes-ch1',
  'sci-notes-ch1', 'sci-notes-ch6', 'sci-dpp-01', 'sci-acp-01', 'sci-lec-01'
]);

// Helper to merge materials without duplicates, preserving initial materials and developer additions
function mergeMaterials(cloudMaterials: StudyMaterial[]): StudyMaterial[] {
  const map = new Map<string, StudyMaterial>();

  // 1. Base default curriculum materials (strictly excluding dummy items)
  for (const item of INITIAL_STUDY_MATERIALS) {
    if (!DUMMY_MATERIAL_IDS.has(item.id)) {
      map.set(item.id, item);
    }
  }

  // 2. Cloud materials created/updated by developer override or append
  for (const item of cloudMaterials) {
    if (item && item.id && !DUMMY_MATERIAL_IDS.has(item.id)) {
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
    // 1. Strictly normalize ACP materials: If title, id, or subFolderId indicates ACP, assign to 'acp'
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

    // 2. Strictly normalize DPP materials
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

    // 3. Strictly normalize Module materials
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

    // 4. Strictly normalize Test materials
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

    // 5. Strictly normalize Notes materials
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

    // 7. If subFolderId is missing, resolve appropriately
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

    return item;
  });
  // Sort with newly created materials on top
  result.sort((a, b) => {
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    return timeB - timeA;
  });

  return result;
}

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Initial state with local cache if present
  const [studyMaterials, setStudyMaterials] = useState<StudyMaterial[]>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as StudyMaterial[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return mergeMaterials(parsed);
        }
      }
    } catch (e) {
      console.warn('Error reading cached materials:', e);
    }
    return INITIAL_STUDY_MATERIALS;
  });

  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Primary Real-time Firestore Listener for Live Developer Updates
  useEffect(() => {
    // 1. Real-time collection listener (instantly triggers on new developer uploads)
    const unsubCollection = onSnapshot(
      collection(db, 'studyMaterials'),
      (snapshot) => {
        const loadedMats: StudyMaterial[] = [];
        snapshot.forEach((docSnap) => {
          loadedMats.push({ ...docSnap.data(), id: docSnap.id } as StudyMaterial);
        });

        const merged = mergeMaterials(loadedMats);
        setStudyMaterials(merged);
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        } catch {}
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
          if (Array.isArray(data?.materials) && data.materials.length > 0) {
            setStudyMaterials((prev) => {
              const merged = mergeMaterials([...prev, ...data.materials]);
              try {
                localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }
        }
      },
      () => {}
    );

    return () => {
      unsubCollection();
      unsubConfig();
    };
  }, []);

  // One-time check on mount to ensure clean cloud state: purge any dummy/trash materials
  useEffect(() => {
    const purgeDummyCloudMaterials = async () => {
      try {
        const dummyIds = Array.from(DUMMY_MATERIAL_IDS);
        for (const id of dummyIds) {
          await deleteDoc(doc(db, 'studyMaterials', id)).catch(() => {});
        }
      } catch (e) {
        console.warn('Dummy cleanup note:', e);
      }
    };
    purgeDummyCloudMaterials();
  }, []);

  const syncCloudMaterialsNow = async () => {
    try {
      const snap = await getDocs(collection(db, 'studyMaterials'));
      const loaded: StudyMaterial[] = [];
      snap.forEach((d) => {
        loaded.push({ ...d.data(), id: d.id } as StudyMaterial);
      });
      const merged = mergeMaterials(loaded);
      setStudyMaterials(merged);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
    } catch (e) {
      console.warn('Manual sync note:', e);
    }
  };

  const createStudyMaterial = async (mat: Omit<StudyMaterial, 'id' | 'createdAt'>) => {
    // Auto-detect ACP, DPP, Module, Test, or Lecture from title and folder
    let targetSubFolder = mat.subFolderId;
    if (/\b(acp|advanced concept problem)\b/i.test(mat.title)) {
      targetSubFolder = 'acp';
    } else if (/\b(dpp|daily practice problem)\b/i.test(mat.title)) {
      targetSubFolder = 'dpp';
    }

    // Strict separation: only items in lecture folder or explicit video links are 'video'.
    // Notes, ACP, DPP, Module, Test must NEVER be formatted as video lectures.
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

    const newMat: StudyMaterial = {
      ...mat,
      subFolderId: targetSubFolder,
      type: resolvedType,
      id: `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString()
    };

    // 1. Update local state immediately for instant feedback
    setStudyMaterials((prev) => {
      const updated = [newMat, ...prev];
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    // 2. Broadcast to Cloud Firestore so all other devices receive it live instantly
    try {
      await setDoc(doc(db, 'studyMaterials', newMat.id), newMat);
      // Also update backup document
      await setDoc(doc(db, 'liveMaterialsConfig', 'current'), {
        lastAdded: newMat,
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(() => {});
    } catch (err) {
      console.error('Error broadcasting study material to cloud server:', err);
    }
  };

  const updateStudyMaterial = async (id: string, mat: Partial<StudyMaterial>) => {
    const updatedAt = new Date().toISOString();
    setStudyMaterials((prev) => {
      const updated = prev.map((m) => (m.id === id ? { ...m, ...mat, updatedAt } : m));
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      await setDoc(doc(db, 'studyMaterials', id), { ...mat, updatedAt }, { merge: true });
    } catch (err) {
      console.error('Error updating study material on cloud:', err);
    }
  };

  const deleteStudyMaterial = async (id: string) => {
    setStudyMaterials((prev) => {
      const updated = prev.filter((m) => m.id !== id);
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      await deleteDoc(doc(db, 'studyMaterials', id));
    } catch (err) {
      console.error('Error deleting study material on cloud:', err);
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
        syncCloudMaterialsNow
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
