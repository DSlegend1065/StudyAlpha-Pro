import {
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  User,
  signOut
} from 'firebase/auth';
import { auth } from '../firebase/config';

// Primary Workspace Scopes configured via OAuth (Google Classroom & Education)
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.courses',
  'https://www.googleapis.com/auth/classroom.coursework.me',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.announcements',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
  'https://www.googleapis.com/auth/classroom.rosters.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/presentations.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly'
];

// Configure GoogleAuthProvider with Workspace scopes
const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => {
  provider.addScope(scope);
});
provider.setCustomParameters({
  prompt: 'consent'
});

// In-Memory Token Cache (MANDATORY: Never store access token in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

/**
 * Initialize Google Auth state listener
 */
export const initWorkspaceAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    cachedUser = user;
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

/**
 * Sign in with Google Popup and obtain OAuth Access Token
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google OAuth access token');
    }

    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    console.error('Google Sign-in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

/**
 * Share an in-memory Google OAuth access token obtained from Firebase Auth sign-in
 */
export const setInMemoryAccessToken = (token: string | null, user?: User | null) => {
  if (token) {
    cachedAccessToken = token;
  }
  if (user) {
    cachedUser = user;
  }
};

/**
 * Lightweight 1-tap Google Drive Readonly unlock for students streaming restricted/over-quota Drive lectures
 */
export const unlockDriveAccessWithGoogle = async (): Promise<string | null> => {
  try {
    isSigningIn = true;
    const driveProvider = new GoogleAuthProvider();
    driveProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
    driveProvider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
      cachedUser = result.user;
      return credential.accessToken;
    }
    return null;
  } finally {
    isSigningIn = false;
  }
};

/**
 * Get cached in-memory access token
 */
export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

/**
 * Get current authenticated Google User
 */
export const getGoogleUser = (): User | null => {
  return cachedUser || auth.currentUser;
};

/**
 * Sign out of Google
 */
export const logoutGoogle = async () => {
  try {
    await signOut(auth);
  } finally {
    cachedAccessToken = null;
    cachedUser = null;
  }
};

// ============================================================================
// 1. GOOGLE CLASSROOM API (Live Class & Coursework Integration)
// ============================================================================

export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  descriptionHeading?: string;
  room?: string;
  alternateLink?: string;
  enrollmentCode?: string;
  courseState?: string;
  teacherGroupEmail?: string;
}

export interface ClassroomCourseWork {
  id: string;
  title: string;
  description?: string;
  alternateLink?: string;
  state?: string;
  dueDate?: {
    year: number;
    month: number;
    day: number;
  };
  dueTime?: {
    hours: number;
    minutes: number;
  };
  maxPoints?: number;
}

export interface ClassroomAnnouncement {
  id: string;
  text: string;
  alternateLink?: string;
  creationTime?: string;
}

/**
 * List enrolled Google Classroom courses (Teacher / Student)
 */
export async function listGoogleClassroomCourses(): Promise<ClassroomCourse[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required for Google Classroom');

  const res = await fetch('https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE', {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch Classroom courses (${res.status})`);
  }

  const data = await res.json();
  return data.courses || [];
}

/**
 * Get a specific Google Classroom course by ID
 */
export async function getGoogleClassroomCourse(courseId: string): Promise<ClassroomCourse> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required');

  const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch course details (${res.status})`);
  }

  return await res.json();
}

/**
 * Create a new Google Classroom course (for Teachers via Admin Portal)
 */
export async function createGoogleClassroomCourse(
  name: string,
  section?: string,
  descriptionHeading?: string
): Promise<ClassroomCourse> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required to create Google Classroom course');

  const res = await fetch('https://classroom.googleapis.com/v1/courses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name,
      section: section || 'Class 10th Live Batch',
      descriptionHeading: descriptionHeading || 'Study Alpha pro Live Stream Classroom',
      ownerId: 'me',
      courseState: 'ACTIVE'
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to create Classroom course (${res.status})`);
  }

  return await res.json();
}

/**
 * List assignments/coursework for a Classroom course
 */
export async function listGoogleCourseWork(courseId: string): Promise<ClassroomCourseWork[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required');

  const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/courseWork`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch Coursework (${res.status})`);
  }

  const data = await res.json();
  return data.courseWork || [];
}

/**
 * List announcements for a Classroom course
 */
export async function listGoogleClassroomAnnouncements(courseId: string): Promise<ClassroomAnnouncement[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required');

  const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/announcements`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch Announcements (${res.status})`);
  }

  const data = await res.json();
  return data.announcements || [];
}

/**
 * Create an announcement in Google Classroom (e.g. Broadcast Live Session)
 */
export async function createGoogleClassroomAnnouncement(
  courseId: string,
  text: string
): Promise<ClassroomAnnouncement> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required to post Classroom announcement');

  const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/announcements`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text,
      state: 'PUBLISHED'
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to post announcement (${res.status})`);
  }

  return await res.json();
}

// ============================================================================
// 4. GOOGLE TASKS API
// ============================================================================

export interface TaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  completed?: string;
}

/**
 * List task lists
 */
export async function listGoogleTaskLists(): Promise<TaskList[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required for Google Tasks');

  const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch Task lists (${res.status})`);
  }

  const data = await res.json();
  return data.items || [];
}

/**
 * List tasks in a task list
 */
export async function listGoogleTasks(taskListId = '@default'): Promise<GoogleTaskItem[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required');

  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks?showCompleted=true&showHidden=true`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch Tasks (${res.status})`);
  }

  const data = await res.json();
  return data.items || [];
}

/**
 * Create a new task in Google Tasks
 */
export async function createGoogleTask(
  taskListId = '@default',
  title: string,
  notes?: string,
  due?: string
): Promise<GoogleTaskItem> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required');

  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      title,
      notes,
      due
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to create Task (${res.status})`);
  }

  return await res.json();
}

/**
 * Toggle task completion status
 */
export async function toggleGoogleTaskStatus(
  taskListId = '@default',
  taskId: string,
  completed: boolean
): Promise<GoogleTaskItem> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required');

  const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${taskListId}/tasks/${taskId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      status: completed ? 'completed' : 'needsAction'
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to update Task (${res.status})`);
  }

  return await res.json();
}

// ============================================================================
// 5. GOOGLE SLIDES & DRIVE PRESENTATIONS API
// ============================================================================

export interface GoogleSlideFile {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  webViewLink?: string;
  modifiedTime?: string;
}

/**
 * Search and list Google Slides presentation decks from Google Drive
 */
export async function listGoogleSlidePresentations(): Promise<GoogleSlideFile[]> {
  const token = await getAccessToken();
  if (!token) throw new Error('Google Sign-In required for Google Slides');

  const q = encodeURIComponent("mimeType = 'application/vnd.google-apps.presentation' and trashed = false");
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,thumbnailLink,webViewLink,modifiedTime)&pageSize=30`,
    {
      headers: { Authorization: `Bearer ${token}` }
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch Slides (${res.status})`);
  }

  const data = await res.json();
  return data.files || [];
}
