import React, { createContext, useContext, useState, useEffect } from 'react';
import { StudyMaterial, Subject, SubFolder } from '../types';
import { INITIAL_SUBJECTS, SUB_FOLDERS, DEFAULT_MATERIALS } from '../data/initialData';
import { db } from '../firebase/config';
import { collection, onSnapshot, setDoc, doc, deleteDoc, writeBatch } from 'firebase/firestore';

interface StudyContextType {
  subjects: Subject[];
  subFolders: SubFolder[];
  materials: StudyMaterial[];
  selectedSubjectId: string;
  setSelectedSubjectId: (id: string) => void;
  selectedSubFolderId: 'acp' | 'module' | 'formula' | 'pyq' | 'lectures';
  setSelectedSubFolderId: (id: 'acp' | 'module' | 'formula' | 'pyq' | 'lectures') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activePreviewMaterial: StudyMaterial | null;
  setActivePreviewMaterial: (material: StudyMaterial | null) => void;
  isAdminOpen: boolean;
  setIsAdminOpen: (open: boolean) => void;
  addStudyMaterial: (material: Omit<StudyMaterial, 'id' | 'createdAt'>) => Promise<void>;
  deleteStudyMaterial: (id: string) => Promise<void>;
  reorderStudyMaterials: (materials: StudyMaterial[]) => Promise<void>;
  resetToDefaults: () => Promise<void>;
  isLiveSyncing: boolean;
}

const StudyContext = createContext<StudyContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'studypulse_materials_v2';

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [subjects] = useState<Subject[]>(INITIAL_SUBJECTS);
  const [subFolders] = useState<SubFolder[]>(SUB_FOLDERS);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('physics');
  const [selectedSubFolderId, setSelectedSubFolderId] = useState<'acp' | 'module' | 'formula' | 'pyq' | 'lectures'>('acp');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activePreviewMaterial, setActivePreviewMaterial] = useState<StudyMaterial | null>(null);
  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(false);
  const [isLiveSyncing, setIsLiveSyncing] = useState<boolean>(true);

  const [materials, setMaterials] = useState<StudyMaterial[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_MATERIALS;
  });

  // Real-time Firestore sync
  useEffect(() => {
    try {
      const colRef = collection(db, 'study_materials');
      const unsubscribe = onSnapshot(
        colRef,
        (snapshot) => {
          setIsLiveSyncing(true);
          if (!snapshot.empty) {
            const fetched: StudyMaterial[] = [];
            snapshot.forEach((doc) => {
              const data = doc.data();
              fetched.push({
                id: doc.id,
                title: data.title || 'Untitled',
                gdriveUrl: data.gdriveUrl || '',
                type: data.type || 'pdf',
                subjectId: data.subjectId || 'physics',
                subFolderId: data.subFolderId || 'acp',
                orderIndex: typeof data.orderIndex === 'number' ? data.orderIndex : 99,
                createdAt: data.createdAt || new Date().toISOString(),
                size: data.size || 'PDF Document',
                description: data.description || ''
              });
            });

            // Sort by orderIndex first, then createdAt
            fetched.sort((a, b) => {
              if (a.orderIndex !== b.orderIndex) {
                return a.orderIndex - b.orderIndex;
              }
              return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            });

            setMaterials(fetched);
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(fetched));
            } catch {
              // ignore
            }
          } else {
            // Seed Firestore with defaults if empty
            DEFAULT_MATERIALS.forEach(async (mat) => {
              try {
                await setDoc(doc(db, 'study_materials', mat.id), mat);
              } catch {
                // ignore
              }
            });
          }
          setIsLiveSyncing(false);
        },
        (error) => {
          console.warn("Firestore live sync offline, using local storage cache:", error);
          setIsLiveSyncing(false);
        }
      );

      return () => unsubscribe();
    } catch {
      setIsLiveSyncing(false);
    }
  }, []);

  const addStudyMaterial = async (materialData: Omit<StudyMaterial, 'id' | 'createdAt'>) => {
    const newId = `mat-${Date.now()}`;
    const newMaterial: StudyMaterial = {
      ...materialData,
      id: newId,
      createdAt: new Date().toISOString()
    };

    const updated = [newMaterial, ...materials];
    setMaterials(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }

    try {
      await setDoc(doc(db, 'study_materials', newId), newMaterial);
    } catch (e) {
      console.warn("Error adding material to cloud:", e);
    }
  };

  const deleteStudyMaterial = async (id: string) => {
    const updated = materials.filter(m => m.id !== id);
    setMaterials(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }

    try {
      await deleteDoc(doc(db, 'study_materials', id));
    } catch (e) {
      console.warn("Error deleting material from cloud:", e);
    }
  };

  const reorderStudyMaterials = async (reordered: StudyMaterial[]) => {
    // Re-assign orderIndex 1..N sequentially
    const updated = reordered.map((mat, idx) => ({
      ...mat,
      orderIndex: idx + 1
    }));

    setMaterials(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }

    try {
      const batch = writeBatch(db);
      updated.forEach((mat) => {
        const ref = doc(db, 'study_materials', mat.id);
        batch.set(ref, mat, { merge: true });
      });
      await batch.commit();
    } catch (e) {
      console.warn("Error publishing reorder to cloud:", e);
    }
  };

  const resetToDefaults = async () => {
    setMaterials(DEFAULT_MATERIALS);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_MATERIALS));
    } catch {
      // ignore
    }
    try {
      const batch = writeBatch(db);
      DEFAULT_MATERIALS.forEach((mat) => {
        const ref = doc(db, 'study_materials', mat.id);
        batch.set(ref, mat);
      });
      await batch.commit();
    } catch {
      // ignore
    }
  };

  return (
    <StudyContext.Provider
      value={{
        subjects,
        subFolders,
        materials,
        selectedSubjectId,
        setSelectedSubjectId,
        selectedSubFolderId,
        setSelectedSubFolderId,
        searchQuery,
        setSearchQuery,
        activePreviewMaterial,
        setActivePreviewMaterial,
        isAdminOpen,
        setIsAdminOpen,
        addStudyMaterial,
        deleteStudyMaterial,
        reorderStudyMaterials,
        resetToDefaults,
        isLiveSyncing
      }}
    >
      {children}
    </StudyContext.Provider>
  );
};

export const useStudy = () => {
  const context = useContext(StudyContext);
  if (!context) throw new Error('useStudy must be used within StudyProvider');
  return context;
};
