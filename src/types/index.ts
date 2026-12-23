export type MaterialType = 'notes' | 'video' | 'questions' | 'pdf' | 'photo' | 'link';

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
  id: string; // 'acp' | 'module' | 'notes' | 'dpp' | 'test' | 'online_mcq' | 'lecture' | 'qna' | 'sample_papers'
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
}

export interface StudyMaterial {
  id: string;
  title: string;
  code?: string;
  subjectId: string;
  subFolderId?: string; // 'acp' | 'module' | 'notes' | 'dpp' | 'test' | 'online_mcq' | 'lecture' | 'qna' | 'sample_papers' | 'photos'
  categoryFolderId?: 'corn' | 'leaks' | string;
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

export interface LiveClass {
  id: string;
  title: string;
  subjectId: string;
  subjectName: string;
  teacherName: string;
  teacherAvatar?: string;
  customImageUrl?: string;
  classroomUrl: string;
  classroomId?: string;
  meetUrl?: string; // backwards compatibility
  status: 'live' | 'upcoming' | 'ended';
  scheduledTime: string;
  description?: string;
  createdAt: string;
}

export interface LiveNotificationPayload {
  id: string;
  classId?: string;
  title: string;
  body: string;
  subjectName: string;
  customImageUrl?: string;
  classroomUrl?: string;
  meetUrl?: string;
  timestamp: number;
}

export type CustomFolderKind = 'batch' | 'sub_batch' | 'subject' | 'sub_folder';

export interface CustomFolderRecord {
  id: string;
  title: string;
  kind: CustomFolderKind;
  parentId?: string; // For sub_batch -> root batch id; for subject -> batch id ('aarambh', 'next_toppers', etc.); for sub_folder -> subject id or 'all'
  avatarUrl?: string;
  code?: string;
  description?: string;
  orderIndex?: number;
  createdAt: string;
  updatedAt?: string;
}

