import { db, rtdb } from '../firebase/config';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs
} from 'firebase/firestore';
import { ref, set as rtdbSet, onValue, remove as rtdbRemove } from 'firebase/database';
import { LiveClass, LiveNotificationPayload } from '../types';

const LOCAL_STORAGE_KEY = 'study_alpha_live_classes_v2';
const NOTIFICATION_HISTORY_KEY = 'study_alpha_live_notifications_history';
const BROADCAST_CHANNEL_NAME = 'study_alpha_live_channel_v1';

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
        title: '🔔 Live Class Alerts Active!',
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
 * Subscribe to real-time live classes from Cloud Firestore and Realtime Database
 */
export function subscribeToLiveClasses(
  onUpdate: (classes: LiveClass[]) => void,
  onLiveAlert?: (payload: LiveNotificationPayload) => void
): () => void {
  let isMounted = true;
  let lastKnownLiveIds = new Set<string>();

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

  // 3. Cloud Firestore Realtime listener
  let unsubFirestore: (() => void) | null = null;
  let didFetchServer = false;
  try {
    const liveColRef = collection(db, 'live_classes');
    unsubFirestore = onSnapshot(
      liveColRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!isMounted) return;
        if (snapshot.metadata.fromCache && snapshot.empty && !didFetchServer) {
          didFetchServer = true;
          getDocs(liveColRef).catch(() => {});
        }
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
              title: `🔴 LIVE NOW: ${c.subjectName}`,
              body: `${c.teacherName} started "${c.title}". Tap to enter Google Classroom now!`,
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
        console.warn('Firestore live_classes subscription note (falling back to cache/RTDB):', err.message);
      }
    );
  } catch (e) {
    console.warn('Firestore setup error for live classes:', e);
  }

  // 4. Cloud Realtime Database backup listener
  let unsubRTDB: (() => void) | null = null;
  if (rtdb) {
    try {
      const rtdbRef = ref(rtdb, 'live_classes');
      unsubRTDB = onValue(
        rtdbRef,
        (snapshot) => {
          if (!isMounted) return;
          const val = snapshot.val();
          if (val && typeof val === 'object') {
            const list: LiveClass[] = Object.keys(val).map((k) => ({
              id: k,
              ...val[k]
            }));
            list.sort((a, b) => {
              if (a.status === 'live' && b.status !== 'live') return -1;
              if (b.status === 'live' && a.status !== 'live') return 1;
              return (a.scheduledTime || '').localeCompare(b.scheduledTime || '');
            });
            setLocalCachedLiveClasses(list);
            onUpdate(list);
          }
        },
        (error) => {
          console.warn('RTDB live_classes listener note:', error.message);
        }
      );
    } catch {}
  }

  return () => {
    isMounted = false;
    if (broadcastChannel) {
      broadcastChannel.removeEventListener('message', handleBroadcast);
    }
    if (unsubFirestore) unsubFirestore();
    if (unsubRTDB) unsubRTDB();
  };
}

/**
 * Cloud Publishing: Create or schedule a new live class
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

  // 3. Push to Firestore
  try {
    await setDoc(doc(db, 'live_classes', id), created);
  } catch (e) {
    console.warn('Firestore createLiveClass note:', e);
  }

  // 4. Push to RTDB
  if (rtdb) {
    try {
      await rtdbSet(ref(rtdb, `live_classes/${id}`), created);
    } catch (e) {
      console.warn('RTDB createLiveClass note:', e);
    }
  }

  // 5. If created directly with 'live' status, trigger notification
  if (created.status === 'live') {
    broadcastCloudLiveNotification({
      id: `live_${created.id}_${Date.now()}`,
      classId: created.id,
      title: `🔴 LIVE NOW: ${created.subjectName}`,
      body: `${created.teacherName} started "${created.title}". Join Google Classroom now!`,
      subjectName: created.subjectName,
      customImageUrl: created.customImageUrl,
      classroomUrl: created.classroomUrl || created.meetUrl,
      meetUrl: created.classroomUrl || created.meetUrl,
      timestamp: Date.now()
    });
  }

  return created;
}

/**
 * Cloud Publishing: Update an existing live class (e.g. going live or ending)
 */
export async function updateLiveClassInCloud(
  id: string,
  updates: Partial<LiveClass>
): Promise<void> {
  // 1. Update local cache
  const existing = getLocalCachedLiveClasses();
  const targetIndex = existing.findIndex((c) => c.id === id);
  const updatedItem: LiveClass | null =
    targetIndex !== -1 ? { ...existing[targetIndex], ...updates } : null;
  const updated = targetIndex !== -1 && updatedItem
    ? existing.map((c, i) => (i === targetIndex ? updatedItem : c))
    : existing;
  setLocalCachedLiveClasses(updated);

  // 2. Broadcast to other tabs
  if (broadcastChannel) {
    broadcastChannel.postMessage({
      type: 'LIVE_CLASSES_UPDATED',
      payload: updated
    });
  }

  // 3. Update Firestore
  try {
    await setDoc(doc(db, 'live_classes', id), updatedItem || { ...updates, id }, { merge: true });
  } catch (e) {
    console.warn('Firestore updateLiveClass note:', e);
  }

  // 4. Update RTDB
  if (rtdb) {
    try {
      await rtdbSet(ref(rtdb, `live_classes/${id}`), updatedItem || updates);
    } catch (e) {
      console.warn('RTDB updateLiveClass note:', e);
    }
  }

  // 5. If transitioned to 'live', broadcast instant notification across all devices
  if (updates.status === 'live' && updatedItem) {
    broadcastCloudLiveNotification({
      id: `live_${id}_${Date.now()}`,
      classId: id,
      title: `🔴 LIVE NOW: ${updatedItem.subjectName}`,
      body: `${updatedItem.teacherName} is now LIVE for "${updatedItem.title}". Click to join Google Classroom!`,
      subjectName: updatedItem.subjectName,
      customImageUrl: updatedItem.customImageUrl,
      classroomUrl: updatedItem.classroomUrl || updatedItem.meetUrl,
      meetUrl: updatedItem.classroomUrl || updatedItem.meetUrl,
      timestamp: Date.now()
    });
  }
}

/**
 * Cloud Publishing: Delete a live class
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
  } catch (e) {
    console.warn('Firestore deleteLiveClass note:', e);
  }

  if (rtdb) {
    try {
      await rtdbRemove(ref(rtdb, `live_classes/${id}`));
    } catch (e) {
      console.warn('RTDB deleteLiveClass note:', e);
    }
  }
}

/**
 * Broadcast an instant live class notification to all devices
 */
export async function broadcastCloudLiveNotification(payload: LiveNotificationPayload): Promise<void> {
  // Trigger local native notification
  triggerNativeNotification(payload);

  // Cross-tab broadcast
  if (broadcastChannel) {
    broadcastChannel.postMessage({
      type: 'LIVE_NOTIFICATION',
      payload
    });
  }

  // Push notification record to Firestore for devices that connect later
  try {
    await setDoc(doc(db, 'live_notifications', payload.id), payload);
  } catch (e) {
    console.warn('Firestore notification record note:', e);
  }

  if (rtdb) {
    try {
      await rtdbSet(ref(rtdb, `live_notifications_latest`), payload);
    } catch (e) {
      console.warn('RTDB notification record note:', e);
    }
  }
}


/**
 * Subscribe to real-time live viewers count from Firebase RTDB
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
    activeDeviceId = storedId;
  } catch {
    activeDeviceId = 'dev_' + Date.now();
  }

  // Register device in RTDB presence
  if (rtdb && activeDeviceId) {
    try {
      const presenceRef = ref(rtdb, `live_presence/${activeDeviceId}`);
      rtdbSet(presenceRef, {
        online: true,
        lastActive: Date.now()
      }).catch(() => {});
    } catch {}
  }

  // Realtime Database listener for total active viewers
  let unsubRTDB: (() => void) | null = null;
  if (rtdb) {
    try {
      const presenceColRef = ref(rtdb, 'live_presence');
      unsubRTDB = onValue(
        presenceColRef,
        (snapshot) => {
          if (!isMounted) return;
          const val = snapshot.val();
          if (val && typeof val === 'object') {
            const count = Object.keys(val).length;
            onCountUpdate(Math.max(1, count));
          } else {
            onCountUpdate(1);
          }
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
    if (unsubRTDB) unsubRTDB();
    if (rtdb && activeDeviceId) {
      try {
        rtdbRemove(ref(rtdb, `live_presence/${activeDeviceId}`)).catch(() => {});
      } catch {}
    }
  };
}
