export type MaterialType = 'notes' | 'video' | 'questions' | 'pdf' | 'photo';

export interface Subject {
  id: string;
  title: string;
  code: string;
  description: string;
  gradient: string;
  accentHex: string;
  badgeBg: string;
  badgeText: string;
  iconName: string;
  dpGradient: string;
  symbol: string;
  avatarUrl?: string;
  allowedSubFolders: string[];
}

export interface SubFolder {
  id: string; // 'acp' | 'module' | 'notes' | 'dpp' | 'test' | 'lecture' | 'qna' | 'sample_papers'
  title: string;
  code: string;
  description: string;
  gradient: string;
  accentHex: string;
  badgeBg: string;
  badgeText: string;
  iconName: string;
  dpGradient: string;
  symbol: string;
}

export interface StudyMaterial {
  id: string;
  title: string;
  code?: string;
  subjectId: string;
  subFolderId?: string; // 'acp' | 'module' | 'notes' | 'dpp' | 'test' | 'lecture' | 'qna' | 'sample_papers'
  type?: MaterialType;
  driveUrl?: string;
  pdfUrl?: string;
  chapter?: string;
  size?: string;
  description?: string;
  thumbnailUrl?: string;
  orderIndex?: number;
  createdAt?: string;
  updatedAt?: string;
  content?: string;
}
