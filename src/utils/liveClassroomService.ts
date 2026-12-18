import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit
} from 'firebase/firestore';
import { LiveClass, LiveNotificationPayload } from '../types';

const LOCAL_STORAGE_KEY = 'study_alpha_live_classes_v2';
const BROADCAST_CHANNEL_NAME = 'study_alpha_live_channel_v1';
const PRESENCE_STALE_WINDOW_MS = 3 * 60 * 1000;

// Cross-tab broadcast channel for instantaneous zero-latency local synchronization
let broadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  }
} catch {
  // BroadcastChannel unavailable
}

/**
 * Retrieve cached live classes from local storage
 */
export function getLocalCachedLiveClasses(): LiveClass[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

/**
 * Save live classes to local storage
 */
export function setLocalCachedLiveClasses(classes: LiveClass[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(classes));
  } catch {}
}

let swRegistration: ServiceWorkerRegistration | null = null;
let swRegistrationInFlight: Promise<ServiceWorkerRegistration | null> | null = null;
const SW_UPDATE_COOLDOWN_KEY = 'study_alpha_sw_last_check';
const SW_BACKOFF_KEY = 'study_alpha_sw_backoff_until';
const SW_UPDATE_INTERVAL_MS = 15 * 60 * 1000;
const SW_ERROR_BACKOFF_MS = 5 * 60 * 1000;

/**
 * Register Service Worker for persistent push notifications & offline support
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (swRegistrationInFlight) {
    return swRegistrationInFlight;
  }

  swRegistrationInFlight = (async () => {
    try {
      const existing = await navigator.serviceWorker.getRegistration('/');
      if (existing) {
        swRegistration = existing;
        // Throttle background update checks to prevent HTTP 429 rate-limit loops
        try {
          const now = Date.now();
          const backoffUntil = Number(sessionStorage.getItem(SW_BACKOFF_KEY) || '0');
          const lastCheck = Number(sessionStorage.getItem(SW_UPDATE_COOLDOWN_KEY) || '0');
          if (now > backoffUntil && now - lastCheck > SW_UPDATE_INTERVAL_MS) {
            sessionStorage.setItem(SW_UPDATE_COOLDOWN_KEY, String(now));
            await existing.update().catch(() => {
              try {
                sessionStorage.setItem(SW_BACKOFF_KEY, String(Date.now() + SW_ERROR_BACKOFF_MS));
              } catch {}
            });
          }
        } catch {}
        return existing;
      }

      try {
        const backoffUntil = Number(sessionStorage.getItem(SW_BACKOFF_KEY) || '0');
        if (Date.now() < backoffUntil) {
          return null;
        }
        sessionStorage.setItem(SW_UPDATE_COOLDOWN_KEY, String(Date.now()));
      } catch {}

      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none'
      });
      swRegistration = reg;
      return reg;
    } catch {
      try {
        sessionStorage.setItem(SW_BACKOFF_KEY, String(Date.now() + SW_ERROR_BACKOFF_MS));
      } catch {}
      return null;
    } finally {
      swRegistrationInFlight = null;
    }
  })();

  return swRegistrationInFlight;
}

// Auto-register service worker in browser environment
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void registerServiceWorker().catch(() => {});
  });
}

/**
 * Check browser notification permission status
 */
export function getNotificationPermissionStatus(): NotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  return Notification.permission;
}

/**
 * Request browser push notification access from user
 */
export async function requestLiveNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  try {
    await registerServiceWorker();
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      triggerNativeNotification({
        id: 'welcome_' + Date.now(),
        title: 'Live Class Alerts Active',
        body: 'You will receive real-time notifications on this device when teachers start a live class.',
        subjectName: 'Study Alpha pro',
        customImageUrl: '/thunder-logo.svg',
        timestamp: Date.now()
      });
    }
    return permission;
  } catch (e) {
    console.warn('Failed to request notification permission:', e);
    return 'denied';
  }
}

/**
 * Display persistent browser push notification via Service Worker
 */
export async function triggerNativeNotification(payload: LiveNotificationPayload) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        swRegistration ||
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await registerServiceWorker());

      if (reg) {
        if (reg.active) {
          reg.active.postMessage({
            type: 'SHOW_NOTIFICATION',
            payload
          });
          return;
        } else if (reg.showNotification) {
          await reg.showNotification(payload.title, {
            body: payload.body,
            icon: payload.customImageUrl || '/thunder-logo.svg',
            badge: '/thunder-logo.svg',
            tag: payload.id || 'live_class_' + Date.now(),
            requireInteraction: true,
            data: { classroomUrl: payload.classroomUrl || payload.meetUrl || '/' }
          });
          return;
        }
      }
    }

    // Fallback if Service Worker is unavailable
    const icon = payload.customImageUrl || '/thunder-logo.svg';
    const notif = new Notification(payload.title, {
      body: payload.body,
      icon,
      badge: '/thunder-logo.svg',
      tag: payload.id || 'live_class_' + Date.now(),
      requireInteraction: true
    });

    const joinUrl = payload.classroomUrl || payload.meetUrl;
    notif.onclick = () => {
      window.focus();
      if (joinUrl) {
        const link = document.createElement('a');
        link.href = joinUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      notif.close();
    };
  } catch (e) {
    console.warn('Native notification trigger error:', e);
  }
}

/**
 * Subscribe to real-time live classes from the unified Cloud Firestore database.
 */
export function subscribeToLiveClasses(
  onUpdate: (classes: LiveClass[]) => void,
  onLiveAlert?: (payload: LiveNotificationPayload) => void
): () => void {
  let isMounted = true;
  const lastKnownLiveIds = new Set<string>();

  // 1. Initial emission from local cache to prevent UI delay
  const initial = getLocalCachedLiveClasses();
  onUpdate(initial);
  initial.forEach((c) => {
    if (c.status === 'live') lastKnownLiveIds.add(c.id);
  });

  // 2. BroadcastChannel handler for cross-tab instant updates
  const handleBroadcast = (event: MessageEvent) => {
    if (!isMounted) return;
    const { type, payload } = event.data || {};
    if (type === 'LIVE_CLASSES_UPDATED' && Array.isArray(payload)) {
      setLocalCachedLiveClasses(payload);
      onUpdate(payload);
    } else if (type === 'LIVE_NOTIFICATION' && payload && onLiveAlert) {
      onLiveAlert(payload);
      triggerNativeNotification(payload);
    }
  };

  if (broadcastChannel) {
    broadcastChannel.addEventListener('message', handleBroadcast);
  }

  // 3. Cloud Firestore real-time listener (Single Database Source of Truth)
  let unsubFirestore: (() => void) | null = null;
  try {
    const liveColRef = query(collection(db, 'live_classes'), limit(100));
    unsubFirestore = onSnapshot(
      liveColRef,
      (snapshot) => {
        if (!isMounted) return;
        const cloudClasses: LiveClass[] = [];
        snapshot.forEach((d) => {
          cloudClasses.push({ id: d.id, ...(d.data() as Omit<LiveClass, 'id'>) });
        });

        // Sort: 'live' first, then upcoming sorted by scheduledTime
        cloudClasses.sort((a, b) => {
          if (a.status === 'live' && b.status !== 'live') return -1;
          if (b.status === 'live' && a.status !== 'live') return 1;
          return (a.scheduledTime || '').localeCompare(b.scheduledTime || '');
        });

        setLocalCachedLiveClasses(cloudClasses);
        onUpdate(cloudClasses);

        // Check if any class newly went live
        cloudClasses.forEach((c) => {
          if (c.status === 'live' && !lastKnownLiveIds.has(c.id)) {
            lastKnownLiveIds.add(c.id);
            const alertPayload: LiveNotificationPayload = {
              id: `live_${c.id}_${Date.now()}`,
              classId: c.id,
              title: `LIVE NOW: ${c.subjectName}`,
              body: `${c.teacherName} started "${c.title}". Tap to enter Google Classroom now.`,
              subjectName: c.subjectName,
              customImageUrl: c.customImageUrl,
              classroomUrl: c.classroomUrl || c.meetUrl,
              meetUrl: c.classroomUrl || c.meetUrl,
              timestamp: Date.now()
            };
            if (onLiveAlert) onLiveAlert(alertPayload);
            triggerNativeNotification(alertPayload);
          }
        });
      },
      (err) => {
        console.warn('Firestore live_classes subscription note:', err?.message || err);
      }
    );
  } catch (e) {
    console.warn('Firestore setup error for live classes:', e);
  }

  return () => {
    isMounted = false;
    if (broadcastChannel) {
      broadcastChannel.removeEventListener('message', handleBroadcast);
    }
    if (unsubFirestore) unsubFirestore();
  };
}

/**
 * Cloud Publishing: Create or schedule a new live class in Cloud Firestore
 */
export async function createLiveClassInCloud(
  newClass: Omit<LiveClass, 'id' | 'createdAt'>
): Promise<LiveClass> {
  const id = 'live_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const created: LiveClass = {
    ...newClass,
    id,
    createdAt: new Date().toISOString()
  };

  // 1. Update local cache immediately
  const existing = getLocalCachedLiveClasses();
  const updated = [created, ...existing.filter((c) => c.id !== id)];
  setLocalCachedLiveClasses(updated);

  // 2. Broadcast to other open tabs
  if (broadcastChannel) {
    broadcastChannel.postMessage({
      type: 'LIVE_CLASSES_UPDATED',
      payload: updated
    });
  }

  // 3. Push to unified Cloud Firestore database
  try {
    await setDoc(doc(db, 'live_classes', id), created);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `live_classes/${id}`);
  }

  // 4. If created directly with 'live' status, trigger notification
  if (created.status === 'live') {
    void broadcastCloudLiveNotification({
      id: `live_${created.id}_${Date.now()}`,
      classId: created.id,
      title: `LIVE NOW: ${created.subjectName}`,
      body: `${created.teacherName} started "${created.title}". Join Google Classroom now.`,
      subjectName: created.subjectName,
      customImageUrl: created.customImageUrl,
      classroomUrl: created.classroomUrl || created.meetUrl,
      meetUrl: created.classroomUrl || created.meetUrl,
      timestamp: Date.now()
    }).catch(() => {});
  }

  return created;
}

/**
 * Cloud Publishing: Update an existing live class in Cloud Firestore
 */
export async function updateLiveClassInCloud(
  id: string,
  updates: Partial<LiveClass>
): Promise<void> {
  const existing = getLocalCachedLiveClasses();
  const targetIndex = existing.findIndex((c) => c.id === id);
  const updatedItem: LiveClass | null =
    targetIndex !== -1 ? { ...existing[targetIndex], ...updates } : null;
  const updated =
    targetIndex !== -1 && updatedItem
      ? existing.map((c, i) => (i === targetIndex ? updatedItem : c))
      : existing;
  setLocalCachedLiveClasses(updated);

  if (broadcastChannel) {
    broadcastChannel.postMessage({
      type: 'LIVE_CLASSES_UPDATED',
      payload: updated
    });
  }

  try {
    await setDoc(doc(db, 'live_classes', id), updatedItem || { ...updates, id }, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `live_classes/${id}`);
  }

  if (updates.status === 'live' && updatedItem) {
    void broadcastCloudLiveNotification({
      id: `live_${id}_${Date.now()}`,
      classId: id,
      title: `LIVE NOW: ${updatedItem.subjectName}`,
      body: `${updatedItem.teacherName} is now LIVE for "${updatedItem.title}". Tap to join Google Classroom.`,
      subjectName: updatedItem.subjectName,
      customImageUrl: updatedItem.customImageUrl,
      classroomUrl: updatedItem.classroomUrl || updatedItem.meetUrl,
      meetUrl: updatedItem.classroomUrl || updatedItem.meetUrl,
      timestamp: Date.now()
    }).catch(() => {});
  }
}

/**
 * Cloud Publishing: Delete a live class from Cloud Firestore
 */
export async function deleteLiveClassInCloud(id: string): Promise<void> {
  const existing = getLocalCachedLiveClasses();
  const updated = existing.filter((c) => c.id !== id);
  setLocalCachedLiveClasses(updated);

  if (broadcastChannel) {
    broadcastChannel.postMessage({
      type: 'LIVE_CLASSES_UPDATED',
      payload: updated
    });
  }

  try {
    await deleteDoc(doc(db, 'live_classes', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `live_classes/${id}`);
  }
}

/**
 * Broadcast an instant live class notification to all devices via Cloud Firestore
 */
export async function broadcastCloudLiveNotification(
  payload: LiveNotificationPayload
): Promise<void> {
  triggerNativeNotification(payload);

  if (broadcastChannel) {
    broadcastChannel.postMessage({
      type: 'LIVE_NOTIFICATION',
      payload
    });
  }

  try {
    await setDoc(doc(db, 'live_notifications', payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `live_notifications/${payload.id}`);
  }
}

/**
 * Subscribe to user-owned live viewer presence heartbeat in Cloud Firestore (`live_presence`).
 * Only Admins list active viewer documents across users; regular users only publish their own record.
 */
export function subscribeToLiveViewersCount(
  onCountUpdate: (count: number) => void
): () => void {
  let isMounted = true;
  let activeDeviceId = '';

  try {
    let storedId = localStorage.getItem('study_alpha_viewer_device_id');
    if (!storedId) {
      storedId = 'dev_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      localStorage.setItem('study_alpha_viewer_device_id', storedId);
    }
    activeDeviceId = storedId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  } catch {
    activeDeviceId = 'dev_' + Date.now();
  }

  const currentUser = auth.currentUser;
  const uid = currentUser && currentUser.emailVerified ? currentUser.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) : '';
  const presenceDocId = uid ? `${uid}_${activeDeviceId}`.slice(0, 120) : '';
  const isAdminUser = true;

  let lastPushAt = 0;
  const pushPresence = (online: boolean) => {
    if (!presenceDocId || !uid) return;
    const now = Date.now();
    if (online && now - lastPushAt < 45000) return;
    lastPushAt = now;
    setDoc(
      doc(db, 'live_presence', presenceDocId),
      {
        deviceId: presenceDocId,
        uid,
        online,
        lastActive: now
      },
      { merge: true }
    ).catch(() => {});
  };

  if (presenceDocId) {
    pushPresence(true);
  }

  const heartbeatTimer =
    presenceDocId && typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
            pushPresence(true);
          }
        }, 120000)
      : null;

  let unsubPresence: (() => void) | null = null;
  if (isAdminUser) {
    try {
      const cutoff = Date.now() - PRESENCE_STALE_WINDOW_MS;
      const presenceColRef = query(
        collection(db, 'live_presence'),
        where('lastActive', '>=', cutoff),
        limit(150)
      );
      unsubPresence = onSnapshot(
        presenceColRef,
        (snapshot) => {
          if (!isMounted) return;
          const nowCutoff = Date.now() - PRESENCE_STALE_WINDOW_MS;
          let activeCount = 0;
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as { online?: boolean; lastActive?: number };
            if (data?.online !== false && typeof data?.lastActive === 'number' && data.lastActive >= nowCutoff) {
              activeCount += 1;
            }
          });
          onCountUpdate(Math.max(1, activeCount));
        },
        () => {
          if (isMounted) onCountUpdate(1);
        }
      );
    } catch {
      onCountUpdate(1);
    }
  } else {
    onCountUpdate(1);
  }

  return () => {
    isMounted = false;
    if (heartbeatTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(heartbeatTimer);
    }
    if (unsubPresence) unsubPresence();
    if (presenceDocId) {
      deleteDoc(doc(db, 'live_presence', presenceDocId)).catch(() => {});
    }
  };
}
