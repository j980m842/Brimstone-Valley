// Where the online game server lives. The web build gets it from
// VITE_SERVER_URL; the desktop app uses the default; local dev uses port 3002.
const DEFAULT_ONLINE_SERVER_URL = 'https://brimstonevalley.fly.dev';
const isElectron = typeof window !== 'undefined' && window.electronAPI?.isElectron;

const resolveServerUrl = () => {
  const fromEnv = (import.meta.env.VITE_SERVER_URL || '').trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  if (isElectron) return DEFAULT_ONLINE_SERVER_URL;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    if (!isLocalHost) {
      return window.location.origin;
    }
  }
  return 'http://localhost:3002';
};

export const SERVER_URL = resolveServerUrl();
