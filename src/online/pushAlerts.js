// Turn alerts: push notifications that reach the phone when the game is closed.
// Android/desktop browsers support them directly. iPhone only allows them
// for a site added to the Home Screen and opened from there.
import { getPushKey, savePushSubscription } from './asyncApi.js';

export const alertSupport = () => {
  if (typeof window === 'undefined') return { supported: false };
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  return {
    ios,
    standalone,
    supported,
    permission: supported ? Notification.permission : 'unsupported',
    // iPhone in a normal Safari tab: needs Add to Home Screen first.
    needsHomeScreen: ios && !standalone
  };
};

const keyToBytes = (base64) => {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const registerServiceWorker = async () => {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('./sw.js');
  } catch (e) {
    console.warn('[Alerts] Service worker registration failed', e);
    return null;
  }
};

// Asks permission (must run from a tap) and registers this device with the server.
export const enableTurnAlerts = async () => {
  const support = alertSupport();
  if (!support.supported) throw new Error('This browser can’t show alerts');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Alerts were not allowed. You can allow them in your browser settings.');
  await syncSubscription(true);
};

// Re-sends the subscription when alerts are already allowed (cheap; keeps the
// server's copy fresh if the browser rotated it).
export const syncSubscription = async (create = false) => {
  const support = alertSupport();
  if (!support.supported || Notification.permission !== 'granted') return false;
  const reg = (await registerServiceWorker()) && (await navigator.serviceWorker.ready);
  if (!reg) return false;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) {
    const key = await getPushKey();
    if (!key) throw new Error('The game server has no alert key yet');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) });
  }
  if (!sub) return false;
  await savePushSubscription(sub.toJSON());
  return true;
};
