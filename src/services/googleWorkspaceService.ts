import {
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  User,
  signOut
} from 'firebase/auth';
import { auth, defaultAuthDomain, sameOriginAuthProxyVerified } from '../firebase/config';
import { getStoredWorkerBaseUrl } from './streamingConfigService';
import { getFallbackApiOrigins, isStaticOnlyHostingOrigin } from '../utils/liveVoiceClient';

export const DEFAULT_DRIVE_GMAIL = 'naikkabita40@gmail.com';

// Primary Workspace Scopes configured via OAuth (Google Classroom, Drive & Education)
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
  prompt: 'select_account'
});

function isPopupDismissedError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = (err as { message?: string })?.message || '';
  return (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    msg.includes('auth/popup-closed-by-user') ||
    msg.includes('auth/cancelled-popup-request')
  );
}

// Dedicated Google Drive read-only provider for fast Drive video access sign-in
function createDriveAuthProvider(loginHint?: string): GoogleAuthProvider {
  const driveProvider = new GoogleAuthProvider();
  driveProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
  const params: Record<string, string> = {
    prompt: 'select_account'
  };
  const cleanHint = (loginHint || '').trim();
  if (cleanHint && cleanHint.includes('@')) {
    params.login_hint = cleanHint;
  }
  driveProvider.setCustomParameters(params);
  return driveProvider;
}

// In-Memory Token & Stream Ticket Cache (MANDATORY: Never store in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;
let cachedBackendStreamTicket: string | null = null;

type DriveTokenListener = (state: { token: string | null; user: User | null }) => void;
const driveTokenListeners = new Set<DriveTokenListener>();

function notifyDriveTokenListeners() {
  const snapshot = { token: cachedAccessToken, user: cachedUser || auth.currentUser };
  driveTokenListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignore subscriber errors
    }
  });
}

// Clear in-memory token automatically whenever Firebase Auth signs out
onAuthStateChanged(auth, (user) => {
  cachedUser = user;
  if (!user && !isSigningIn) {
    cachedAccessToken = null;
  }
  notifyDriveTokenListeners();
});

export const subscribeToDriveTokenState = (listener: DriveTokenListener): (() => void) => {
  driveTokenListeners.add(listener);
  listener({ token: cachedAccessToken, user: cachedUser || auth.currentUser });
  return () => {
    driveTokenListeners.delete(listener);
  };
};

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
    notifyDriveTokenListeners();
  });
};

/**
 * Sign in with Google Popup and obtain full Workspace OAuth Access Token
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      return null;
    }

    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    notifyDriveTokenListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    if (isPopupDismissedError(error)) {
      return null;
    }
    if (error?.code === 'auth/network-request-failed') {
      const authCfg = auth.config as { authDomain?: string };
      const currentDomain = authCfg.authDomain;
      const hostDomain = typeof window !== 'undefined' ? window.location.host : defaultAuthDomain;
      const alternateDomain =
        currentDomain === defaultAuthDomain && sameOriginAuthProxyVerified
          ? hostDomain
          : defaultAuthDomain;
      if (alternateDomain && alternateDomain !== currentDomain) {
        authCfg.authDomain = alternateDomain;
        try {
          const retryRes = await signInWithPopup(auth, provider);
          const cred = GoogleAuthProvider.credentialFromResult(retryRes);
          if (cred?.accessToken) {
            cachedAccessToken = cred.accessToken;
            cachedUser = retryRes.user;
            notifyDriveTokenListeners();
            return { user: retryRes.user, accessToken: cachedAccessToken };
          }
        } catch (retryErr) {
          if (isPopupDismissedError(retryErr)) {
            return null;
          }
        }
      }
    }
    return null;
  } finally {
    isSigningIn = false;
  }
};

/**
 * Sign in with Google specifically for Google Drive video streaming access,
 * pre-filling the user's provided Gmail via login_hint.
 */
export const signInForGoogleDrive = async (
  loginHint: string = DEFAULT_DRIVE_GMAIL
): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const driveProvider = createDriveAuthProvider(loginHint);
    const result = await signInWithPopup(auth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Sign-In completed, but Drive access token was not granted.');
    }

    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    notifyDriveTokenListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    if (isPopupDismissedError(err)) {
      throw new Error('Google Sign-In popup was closed before finishing.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

/**
 * Share an in-memory Google OAuth access token obtained from Firebase Auth sign-in
 */
export const setInMemoryAccessToken = (token: string | null, user?: User | null) => {
  cachedAccessToken = token || null;
  if (user !== undefined) {
    cachedUser = user;
  }
  notifyDriveTokenListeners();
};

/**
 * Get cached in-memory access token
 */
export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

/**
 * Synchronous read of cached in-memory access token
 */
export const getAccessTokenSync = (): string | null => {
  return cachedAccessToken;
};

/**
 * Get current authenticated Google User
 */
export const getGoogleUser = (): User | null => {
  return cachedUser || auth.currentUser;
};

/**
 * Sign out of Google and clear in-memory access token
 */
export const logoutGoogle = async () => {
  const ticketToRevoke = cachedBackendStreamTicket;
  cachedBackendStreamTicket = null;
  if (ticketToRevoke) {
    void fetch(`/api/drive/stream-session?ticket=${encodeURIComponent(ticketToRevoke)}`, {
      method: 'DELETE'
    }).catch(() => {});
  }
  try {
    await signOut(auth);
  } finally {
    cachedAccessToken = null;
    cachedUser = null;
    notifyDriveTokenListeners();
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
      descriptionHeading: descriptionHeading || 'Study Alpha pro Classroom',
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

// ============================================================================
// 6. GOOGLE DRIVE VIDEO ACCESS & AUTHENTICATED STREAMING API
// ============================================================================

export interface GoogleDriveVideoFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  webContentLink?: string;
  modifiedTime?: string;
}

const MAX_IN_MEMORY_DRIVE_VIDEO_BYTES = 350 * 1024 * 1024; // 350 MB safe browser RAM ceiling

export function formatDriveFileSize(sizeBytes?: string | number): string {
  const num = typeof sizeBytes === 'number' ? sizeBytes : Number(sizeBytes || 0);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num >= 1024 * 1024 * 1024) return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  if (num >= 1024) return `${Math.round(num / 1024)} KB`;
  return `${num} B`;
}

/**
 * Fetches real Google Drive metadata for a file using the in-memory OAuth access token.
 */
export async function fetchGoogleDriveFileMeta(
  fileId: string,
  resourceKey?: string
): Promise<GoogleDriveVideoFile> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Sign in required to access private cloud files.');
  }

  const cleanId = (fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(cleanId)) {
    throw new Error('Invalid cloud file ID.');
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`
  };
  if (resourceKey && /^[a-zA-Z0-9_-]{1,80}$/.test(resourceKey.trim())) {
    headers['X-Goog-Drive-Resource-Keys'] = `${cleanId}/${resourceKey.trim()}`;
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      cleanId
    )}?fields=id,name,mimeType,size,thumbnailLink,webViewLink,webContentLink,modifiedTime&supportsAllDrives=true`,
    { headers }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401) {
      throw new Error('Cloud session expired. Please sign in again.');
    }
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        err.error?.message ||
          'This file is not accessible with the current account.'
      );
    }
    throw new Error(err.error?.message || `Cloud metadata error (${res.status})`);
  }

  return (await res.json()) as GoogleDriveVideoFile;
}

/**
 * Streams a Google Drive video directly using the signed-in user's in-memory OAuth token
 * into a local Blob URL for native HTML5 <video> playback with live progress updates.
 */
export async function fetchGoogleDriveVideoBlobUrl(
  fileId: string,
  options?: {
    resourceKey?: string;
    knownSizeBytes?: number;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<{ objectUrl: string; mimeType: string; bytesLoaded: number }> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Sign in required for direct cloud streaming.');
  }

  const cleanId = (fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(cleanId)) {
    throw new Error('Invalid cloud file ID.');
  }

  if (
    options?.knownSizeBytes &&
    options.knownSizeBytes > MAX_IN_MEMORY_DRIVE_VIDEO_BYTES
  ) {
    throw new Error(
      `This video is ${formatDriveFileSize(
        options.knownSizeBytes
      )}, which is too large for in-browser RAM buffering. Stream it via OnlinePlayer Cloud, Cloudflare Worker, or VLC instead.`
    );
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`
  };
  if (options?.resourceKey && /^[a-zA-Z0-9_-]{1,80}$/.test(options.resourceKey.trim())) {
    headers['X-Goog-Drive-Resource-Keys'] = `${cleanId}/${options.resourceKey.trim()}`;
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      cleanId
    )}?alt=media&supportsAllDrives=true`,
    {
      headers,
      signal: options?.signal
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401) {
      throw new Error('Cloud session expired. Please sign in again.');
    }
    throw new Error(err.error?.message || `Cloud stream failed (${res.status})`);
  }

  const contentType = res.headers.get('content-type') || 'video/mp4';
  const totalBytes = Number(res.headers.get('content-length') || options?.knownSizeBytes || 0);

  if (totalBytes > MAX_IN_MEMORY_DRIVE_VIDEO_BYTES) {
    try {
      await res.body?.cancel();
    } catch {}
    throw new Error(
      `This video is ${formatDriveFileSize(
        totalBytes
      )}, which exceeds in-browser RAM buffering. Stream it via OnlinePlayer Cloud, Cloudflare Worker, or VLC instead.`
    );
  }

  if (!res.body) {
    const blob = await res.blob();
    options?.onProgress?.(100);
    return {
      objectUrl: URL.createObjectURL(blob),
      mimeType: contentType,
      bytesLoaded: blob.size
    };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      loaded += value.byteLength;
      if (loaded > MAX_IN_MEMORY_DRIVE_VIDEO_BYTES) {
        try {
          await reader.cancel();
        } catch {}
        throw new Error(
          'Video exceeds 350 MB in-memory browser limit. Use OnlinePlayer Cloud, Cloudflare Worker, or VLC for instant streaming.'
        );
      }
      chunks.push(value);
      if (totalBytes > 0) {
        options?.onProgress?.(Math.min(99, Math.round((loaded / totalBytes) * 100)));
      }
    }
  }

  const blob = new Blob(chunks as BlobPart[], { type: contentType.startsWith('video/') ? contentType : 'video/mp4' });
  options?.onProgress?.(100);
  return {
    objectUrl: URL.createObjectURL(blob),
    mimeType: blob.type,
    bytesLoaded: loaded
  };
}

/**
 * Lists videos accessible in the signed-in user's Google Drive account.
 */
export async function listGoogleDriveVideos(searchTerm?: string): Promise<GoogleDriveVideoFile[]> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Sign in required to view cloud videos.');
  }

  const sanitizedSearch = (searchTerm || '').replace(/['\\]/g, '').trim().slice(0, 80);
  const queryParts = ["mimeType contains 'video/'", 'trashed = false'];
  if (sanitizedSearch) {
    queryParts.push(`name contains '${sanitizedSearch}'`);
  }

  const params = new URLSearchParams({
    q: queryParts.join(' and '),
    fields: 'files(id,name,mimeType,size,thumbnailLink,webViewLink,webContentLink,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true'
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401) {
      throw new Error('Cloud session expired. Please sign in again.');
    }
    throw new Error(err.error?.message || `Failed to list cloud videos (${res.status})`);
  }

  const data = await res.json();
  return (data.files || []) as GoogleDriveVideoFile[];
}

export interface BackendDriveResolveResult {
  ok: boolean;
  fileId: string;
  resourceKey?: string;
  authenticated: boolean;
  supportsTranscode?: boolean;
  accountEmail?: string;
  ticket?: string;
  file?: {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
    thumbnailLink?: string;
    width?: number;
    height?: number;
    durationMillis?: string;
  } | null;
  containerFormat?: 'mpegts' | 'mp4' | 'webm' | 'unknown';
  sizeBytes?: number;
  durationSec?: number;
  firstPtsSec?: number;
  warning?: string;
  streamUrl: string;
  absoluteStreamUrl: string;
  onlinePlayerCloudUrl: string;
  onlinePlayerAutoloadUrl: string;
}

export interface TsSeekPointResult {
  ok: boolean;
  startByte: number;
  actualStartSec: number;
  durationSec: number;
}

export async function resolveTsSeekPoint(
  fileId: string,
  targetSec: number,
  options?: {
    resourceKey?: string;
    ticket?: string;
    workerBaseUrl?: string;
    signal?: AbortSignal;
  }
): Promise<TsSeekPointResult | null> {
  const cleanId = (fileId || '').trim();
  if (!cleanId || options?.signal?.aborted) return null;
  const params = new URLSearchParams({
    id: cleanId,
    targetSec: String(Math.max(0, targetSec))
  });
  if (options?.resourceKey) params.set('rk', options.resourceKey);
  if (options?.ticket) params.set('ticket', options.ticket);

  const shouldTrySameOriginTs =
    !isStaticOnlyHostingOrigin() && Date.now() >= sameOriginDriveResolveUnavailableUntil;

  if (shouldTrySameOriginTs) {
    try {
      const resp = await fetch(`/api/drive/ts-seek?${params.toString()}`, {
        signal: options?.signal
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && ct.includes('application/json')) {
        const data = (await resp.json()) as TsSeekPointResult;
        if (data?.ok) return data;
      } else if (resp.status === 404 || resp.status === 405 || ct.includes('text/html')) {
        markSameOriginDriveBackendUnavailable();
      }
    } catch {
      if (options?.signal?.aborted) return null;
      // Fall through to configured Worker / fallback API endpoint if available
    }
  }

  if (options?.signal?.aborted) return null;

  const workerBase = (options?.workerBaseUrl || getStoredWorkerBaseUrl() || '').replace(/\/+$/, '');
  const remoteBases: string[] = [];
  if (workerBase) remoteBases.push(workerBase);
  if (cachedWorkingDriveApiOrigin && !remoteBases.includes(cachedWorkingDriveApiOrigin)) {
    remoteBases.push(cachedWorkingDriveApiOrigin);
  }
  for (const origin of getFallbackApiOrigins()) {
    if (!remoteBases.includes(origin)) remoteBases.push(origin);
  }

  for (const remoteBase of remoteBases) {
    if (options?.signal?.aborted) return null;
    try {
      const remoteParams = new URLSearchParams({
        id: cleanId,
        targetSec: String(Math.max(0, targetSec))
      });
      if (options?.resourceKey) remoteParams.set('rk', options.resourceKey);
      const token = await getAccessToken();
      if (options?.signal?.aborted) return null;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`${remoteBase}/api/drive/ts-seek?${remoteParams.toString()}`, {
        mode: 'cors',
        headers,
        signal: options?.signal
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && ct.includes('application/json')) {
        const data = (await resp.json()) as TsSeekPointResult;
        if (data?.ok) return data;
      }
    } catch {
      if (options?.signal?.aborted) return null;
    }
  }

  return null;
}

export async function fetchTsSeekResultMeta(
  seekId: string,
  signal?: AbortSignal
): Promise<TsSeekPointResult | null> {
  const cleanId = (seekId || '').trim();
  if (!cleanId || signal?.aborted) return null;
  const baseOrigin =
    cachedWorkingDriveApiOrigin ||
    (isStaticOnlyHostingOrigin() || Date.now() < sameOriginDriveResolveUnavailableUntil
      ? getFallbackApiOrigins()[0] || ''
      : '');
  const metaUrl = `${baseOrigin}/api/drive/ts-seek-meta?seekId=${encodeURIComponent(cleanId)}`;
  try {
    const resp = await fetch(metaUrl, {
      mode: baseOrigin ? 'cors' : undefined,
      signal
    });
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) return null;
    const data = (await resp.json()) as TsSeekPointResult;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

const DRIVE_RESOLVE_CACHE_TTL_MS = 18 * 60 * 1000;
const MAX_DRIVE_RESOLVE_CACHE = 80;
const DRIVE_RESOLVE_STORAGE_PREFIX = 'sapro_drv_res_v2_';

const DRIVE_RESOLVE_CACHE = new Map<
  string,
  { result: BackendDriveResolveResult; expiresAt: number }
>();
const INFLIGHT_DRIVE_RESOLVE = new Map<string, Promise<BackendDriveResolveResult | null>>();

function buildDriveResolveCacheKey(rawUrl: string, workerBaseUrl?: string): string {
  const clean = (rawUrl || '').trim();
  const worker = (workerBaseUrl || getStoredWorkerBaseUrl() || '').replace(/\/+$/, '');
  const authTag = cachedBackendStreamTicket ? 'auth' : 'pub';
  return `${clean}|${worker}|${authTag}`;
}

function readPersistedDriveResolve(cacheKey: string): BackendDriveResolveResult | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(`${DRIVE_RESOLVE_STORAGE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { result?: BackendDriveResolveResult; expiresAt?: number };
    if (!parsed?.result || !parsed.expiresAt || parsed.expiresAt <= Date.now()) {
      sessionStorage.removeItem(`${DRIVE_RESOLVE_STORAGE_PREFIX}${cacheKey}`);
      return null;
    }
    DRIVE_RESOLVE_CACHE.set(cacheKey, { result: parsed.result, expiresAt: parsed.expiresAt });
    return parsed.result;
  } catch {
    return null;
  }
}

function storeDriveResolveCache(cacheKey: string, result: BackendDriveResolveResult): void {
  const expiresAt = Date.now() + DRIVE_RESOLVE_CACHE_TTL_MS;
  if (DRIVE_RESOLVE_CACHE.has(cacheKey)) {
    DRIVE_RESOLVE_CACHE.delete(cacheKey);
  }
  while (DRIVE_RESOLVE_CACHE.size >= MAX_DRIVE_RESOLVE_CACHE) {
    const oldest = DRIVE_RESOLVE_CACHE.keys().next().value;
    if (!oldest) break;
    DRIVE_RESOLVE_CACHE.delete(oldest);
  }
  DRIVE_RESOLVE_CACHE.set(cacheKey, { result, expiresAt });
  // Persist non-authenticated public resolutions in sessionStorage for instant reload hits
  if (!result.authenticated) {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          `${DRIVE_RESOLVE_STORAGE_PREFIX}${cacheKey}`,
          JSON.stringify({ result, expiresAt })
        );
      }
    } catch {
      // Ignore quota errors cleanly
    }
  }
}

/**
 * Synchronous 0ms cache hit for previously resolved or hover-prefetched Drive videos.
 */
export function getCachedDriveResolveSync(
  rawUrl: string,
  options?: { workerBaseUrl?: string }
): BackendDriveResolveResult | null {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) return null;
  const cacheKey = buildDriveResolveCacheKey(cleanUrl, options?.workerBaseUrl);
  const mem = DRIVE_RESOLVE_CACHE.get(cacheKey);
  if (mem) {
    if (mem.expiresAt > Date.now()) {
      DRIVE_RESOLVE_CACHE.delete(cacheKey);
      DRIVE_RESOLVE_CACHE.set(cacheKey, mem);
      return mem.result;
    }
    DRIVE_RESOLVE_CACHE.delete(cacheKey);
  }
  return readPersistedDriveResolve(cacheKey);
}

/**
 * Background fire-and-forget pre-warmer triggered on card hover/touch or folder entry.
 * Warms both client metadata cache AND server-side CDN URL + 256 KB head-chunk RAM cache.
 */
export function prefetchDriveVideoResolve(
  rawUrl: string,
  options?: { workerBaseUrl?: string }
): void {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl || !/(?:drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com)/i.test(cleanUrl)) {
    return;
  }
  if (/\/folders\//i.test(cleanUrl)) return;
  if (getCachedDriveResolveSync(cleanUrl, options)) return;
  void resolveDriveVideoViaBackend(cleanUrl, options).catch(() => {});
}

let sameOriginDriveResolveUnavailableUntil = 0;
let sameOriginDriveResolveConfirmedAvailable = false;
let cachedWorkingDriveApiOrigin: string | null = null;

function isLikelyStaticClientHost(): boolean {
  if (typeof window === 'undefined') return false;
  if (isStaticOnlyHostingOrigin()) return true;
  const host = (window.location.hostname || '').toLowerCase();
  return host.endsWith('.netlify.app');
}

export function markSameOriginDriveBackendUnavailable(durationMs = 5 * 60 * 1000): void {
  sameOriginDriveResolveConfirmedAvailable = false;
  sameOriginDriveResolveUnavailableUntil = Date.now() + durationMs;
}

export function isSameOriginDriveBackendLikelyAvailable(): boolean {
  if (sameOriginDriveResolveConfirmedAvailable) return true;
  if (Date.now() < sameOriginDriveResolveUnavailableUntil) return false;
  return !isLikelyStaticClientHost();
}

/**
 * Backend API pipeline:
 * 1. Sends clicked link (any Drive format) + optional in-memory Google Drive OAuth Bearer token
 * 2. Backend (or configured Cloudflare Worker / CORS fallback API) extracts fileId/resourceKey and verifies video
 * 3. Returns ready HTTP 206 byte-range streamUrl + OnlinePlayer embed URLs (with 0ms cache & inflight deduplication)
 */
export async function resolveDriveVideoViaBackend(
  rawUrl: string,
  options?: { workerBaseUrl?: string; forceRefresh?: boolean }
): Promise<BackendDriveResolveResult | null> {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) return null;

  const cacheKey = buildDriveResolveCacheKey(cleanUrl, options?.workerBaseUrl);
  if (!options?.forceRefresh) {
    const syncHit = getCachedDriveResolveSync(cleanUrl, options);
    if (syncHit) return syncHit;
    const inflight = INFLIGHT_DRIVE_RESOLVE.get(cacheKey);
    if (inflight) return inflight;
  }

  const task = (async (): Promise<BackendDriveResolveResult | null> => {
    const token = await getAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const workerBase = (options?.workerBaseUrl || getStoredWorkerBaseUrl() || '').replace(/\/+$/, '');
    const skipSameOriginForStatic = Boolean(
      (isStaticOnlyHostingOrigin() || (workerBase && isLikelyStaticClientHost())) &&
        !sameOriginDriveResolveConfirmedAvailable
    );
    const shouldTrySameOrigin =
      !skipSameOriginForStatic && Date.now() >= sameOriginDriveResolveUnavailableUntil;
    if (shouldTrySameOrigin) {
      const sameOriginCtrl = new AbortController();
      const sameOriginTimer =
        typeof window !== 'undefined'
          ? window.setTimeout(() => sameOriginCtrl.abort(), 4500)
          : null;
      try {
        const resp = await fetch('/api/drive/resolve', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            url: cleanUrl,
            ticket: cachedBackendStreamTicket || undefined
          }),
          signal: sameOriginCtrl.signal
        });
        if (sameOriginTimer !== null) window.clearTimeout(sameOriginTimer);

        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          sameOriginDriveResolveConfirmedAvailable = true;
          const data = (await resp.json()) as BackendDriveResolveResult;
          if (resp.ok && data?.ok && data.streamUrl) {
            if (data.ticket && data.authenticated) {
              cachedBackendStreamTicket = data.ticket;
            }
            const finalKey = buildDriveResolveCacheKey(cleanUrl, options?.workerBaseUrl);
            storeDriveResolveCache(cacheKey, data);
            if (finalKey !== cacheKey) {
              storeDriveResolveCache(finalKey, data);
            }
            return data;
          }
        } else if (resp.status === 404 || resp.status === 405 || ct.includes('text/html')) {
          // Static host (e.g. Wasmer) without Node Express backend -> skip same-origin for 5 minutes
          markSameOriginDriveBackendUnavailable();
        }
      } catch {
        if (sameOriginTimer !== null) window.clearTimeout(sameOriginTimer);
        // Fall through cleanly to configured Cloudflare Worker / fallback API resolver
      }
    }

    const remoteOrigins: Array<{ base: string; isWorker: boolean }> = [];
    const seenOrigins = new Set<string>();
    const addRemoteOrigin = (rawOrigin: string, isWorker: boolean) => {
      const normalized = rawOrigin.trim().replace(/\/+$/, '');
      if (!normalized) return;
      const lower = normalized.toLowerCase();
      if (seenOrigins.has(lower)) return;
      seenOrigins.add(lower);
      remoteOrigins.push({ base: normalized, isWorker });
    };

    if (workerBase) addRemoteOrigin(workerBase, true);
    if (cachedWorkingDriveApiOrigin) addRemoteOrigin(cachedWorkingDriveApiOrigin, false);
    for (const fallbackOrigin of getFallbackApiOrigins()) {
      addRemoteOrigin(fallbackOrigin, false);
    }

    for (const { base, isWorker } of remoteOrigins) {
      const remoteCtrl = new AbortController();
      const remoteTimer =
        typeof window !== 'undefined'
          ? window.setTimeout(() => remoteCtrl.abort(), 5500)
          : null;
      try {
        const resp = await fetch(`${base}/api/drive/resolve`, {
          method: 'POST',
          mode: 'cors',
          headers,
          body: JSON.stringify({ url: cleanUrl }),
          signal: remoteCtrl.signal
        });
        if (remoteTimer !== null) window.clearTimeout(remoteTimer);
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) continue;
        const data = (await resp.json()) as BackendDriveResolveResult;
        if (!resp.ok || !data?.ok) continue;
        const resolvedStream =
          data.streamUrl && data.streamUrl.startsWith('/')
            ? `${base}${data.streamUrl}`
            : data.absoluteStreamUrl || data.streamUrl;
        if (!resolvedStream) continue;
        if (!isWorker) {
          cachedWorkingDriveApiOrigin = base;
        }
        const normalized: BackendDriveResolveResult = {
          ...data,
          supportsTranscode: isWorker ? false : Boolean(data.supportsTranscode),
          streamUrl: resolvedStream,
          absoluteStreamUrl: data.absoluteStreamUrl || resolvedStream
        };
        storeDriveResolveCache(cacheKey, normalized);
        return normalized;
      } catch {
        if (remoteTimer !== null) window.clearTimeout(remoteTimer);
      }
    }

    return null;
  })().finally(() => {
    INFLIGHT_DRIVE_RESOLVE.delete(cacheKey);
  });

  INFLIGHT_DRIVE_RESOLVE.set(cacheKey, task);
  return task;
}

export function getCachedBackendDriveStreamTicketSync(): string {
  return cachedBackendStreamTicket || '';
}

let inflightTicketPromise: Promise<string | null> | null = null;

/**
 * Mints or reuses a short-lived opaque backend stream ticket for authenticated Drive PDF/video streaming.
 */
export async function ensureBackendDriveStreamTicket(): Promise<string | null> {
  if (cachedBackendStreamTicket) {
    return cachedBackendStreamTicket;
  }
  if (inflightTicketPromise) {
    return inflightTicketPromise;
  }

  inflightTicketPromise = (async () => {
    try {
      const token = await getAccessToken();
      if (!token) return null;
      const resp = await fetch('/api/drive/stream-session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as { ok?: boolean; ticket?: string };
      if (data?.ok && data.ticket) {
        cachedBackendStreamTicket = data.ticket;
        return data.ticket;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightTicketPromise = null;
    }
  })();

  return inflightTicketPromise;
}

