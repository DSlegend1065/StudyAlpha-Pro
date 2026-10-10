export type MaterialType = 'pdf' | 'video' | 'notes';

export interface StudyMaterial {
  id: string;
  title: string;
  gdriveUrl: string;
  type: MaterialType;
  subjectId: string;
  subFolderId: 'acp' | 'module' | 'formula' | 'pyq' | 'lectures';
  orderIndex: number;
  createdAt: string;
  size?: string;
  description?: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  icon: string;
  color: string;
  description: string;
}

export interface SubFolder {
  id: 'acp' | 'module' | 'formula' | 'pyq' | 'lectures';
  name: string;
  description: string;
  icon: string;
}
