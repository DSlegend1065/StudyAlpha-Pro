/**
 * Native Browser Notification Utility - Study Alpha Pro
 * 
 * Safely handles browser native notifications (Chrome, Edge, Safari, Firefox, Android)
 * with graceful fallback to silent or in-app toasts when notifications are disallowed.
 */

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }

  try {
    if (Notification.permission === 'default') {
      return await Notification.requestPermission();
    }
    return Notification.permission;
  } catch (err) {
    console.warn('Failed to request notification permission:', err);
    return 'denied';
  }
}

export function showNativeNotification(
  title: string,
  options?: {
    body?: string;
    icon?: string;
    badge?: string;
    tag?: string;
    data?: any;
    requireInteraction?: boolean;
    silent?: boolean;
  }
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    const notification = new Notification(title, {
      icon: options?.icon || '/pwa-192x192.png',
      badge: options?.badge || '/icon.svg',
      body: options?.body || '',
      tag: options?.tag,
      silent: options?.silent ?? false,
      ...options
    });

    notification.onclick = () => {
      window.focus();
      notification.close();
    };

    // Auto close after 6 seconds if not interactive
    if (!options?.requireInteraction) {
      setTimeout(() => {
        try {
          notification.close();
        } catch {}
      }, 6000);
    }

    return true;
  } catch (err) {
    console.warn('Native notification trigger error:', err);
    return false;
  }
}
