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

const LOCAL_STORAGE_KEY = 'study_alpha_synced_materials_v2';

// Helper to merge materials without duplicates, preserving initial materials and developer additions
function mergeMaterials(cloudMaterials: StudyMaterial[]): StudyMaterial[] {
  const map = new Map<string, StudyMaterial>();

  // 1. Base default curriculum materials
  for (const item of INITIAL_STUDY_MATERIALS) {
    map.set(item.id, item);
  }

  // 2. Cloud materials created/updated by developer override or append
  for (const item of cloudMaterials) {
    if (item && item.id) {
      map.set(item.id, item);
    }
  }

  const result = Array.from(map.values());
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

  // One-time check on mount to seed or sync if cloud is completely empty
  useEffect(() => {
    const ensureCloudSync = async () => {
      try {
        const snap = await getDocs(collection(db, 'studyMaterials'));
        if (snap.empty) {
          // Cloud collection is fresh - sync initial materials to Firestore so all devices see them
          for (const item of INITIAL_STUDY_MATERIALS.slice(0, 8)) {
            await setDoc(doc(db, 'studyMaterials', item.id), item).catch(() => {});
          }
        }
      } catch (e) {
        console.warn('Initial cloud materials sync check note:', e);
      }
    };
    ensureCloudSync();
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
    // If it's a lecture or video link, ensure type is 'video' for native lecture player
    const isVideo = mat.subFolderId === 'lecture' ||
      mat.type === 'video' ||
      /\.(mp4|webm|m4v|m3u8)/i.test(mat.driveUrl || '') ||
      /(youtube\.com|youtu\.be|drive\.google\.com)/i.test(mat.driveUrl || '');

    const newMat: StudyMaterial = {
      ...mat,
      type: isVideo ? 'video' : mat.type,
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
      await updateDoc(doc(db, 'studyMaterials', id), { ...mat, updatedAt });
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
