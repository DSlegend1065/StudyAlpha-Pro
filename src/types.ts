export type ThemeMode = 'dark' | 'amoled' | 'light';

export type SubjectId = 'math' | 'physics' | 'chemistry' | 'biology' | 'english' | 'hindi' | 'sst' | 'it' | 'marathon' | 'mms' | 'mps_works';

export type SubFolderId = 'acp' | 'module' | 'notes' | 'dpp' | 'test' | 'lecture' | 'qna' | 'sample_papers';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  rollNo?: string;
  studentClass?: string;
  photoURL?: string;
  licenseKey?: string;
  keyType?: '69hrs' | '28days' | 'vip' | 'admin';
  tier: 'free' | 'normal' | 'vip' | 'admin';
  activatedAt?: string;
  expiresAt?: string; // ISO String
  isOnboarded?: boolean;
  theme: ThemeMode;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  updatedAt?: string;
}

export interface SubFolderItem {
  id: SubFolderId;
  title: string;
  name?: string;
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

export interface SubjectItem {
  id: SubjectId;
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
  allowedSubFolders: SubFolderId[];
  avatarUrl?: string;
  isProtected?: boolean;
}

export interface StudyMaterial {
  id: string;
  subjectId: SubjectId;
  subFolderId?: SubFolderId;
  title: string;
  chapter: string;
  type: 'notes' | 'flashcards' | 'questions' | 'formula' | 'video';
  content: string;
  pdfUrl?: string;
  driveUrl?: string;
  duration?: string;
  faculty?: string;
  lectureNumber?: number | string;
  thumbnailUrl?: string;
  pdfNotesUrl?: string;
  dppUrl?: string;
  uploadDate?: string;
  viewsCount?: string;
  isVipOnly?: boolean;
  orderIndex?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivationKey {
  key: string;
  tier: 'normal' | 'vip';
  validityDays: number; // 28 for normal, 365 for VIP
  status: 'active' | 'redeemed' | 'revoked';
  createdAt: string;
  redeemedBy?: string;
  redeemedAt?: string;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string; select_by?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            itp_support?: boolean;
            use_fedcm_for_prompt?: boolean;
            context?: string;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: 'standard' | 'icon';
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              logo_alignment?: 'left' | 'center';
              width?: number | string;
              locale?: string;
            }
          ) => void;
          prompt: (momentListener?: (notification: {
            isNotDisplayed: () => boolean;
            isSkippedMoment: () => boolean;
            isDismissedMoment: () => boolean;
            getNotDisplayedReason: () => string;
            getSkippedReason: () => string;
            getDismissedReason: () => string;
          }) => void) => void;
          cancel: () => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

