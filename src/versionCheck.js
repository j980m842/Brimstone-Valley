// Notices when this copy of the game is out of date:
//  - 'update':   a newer build is on this site (version.json changed). Reload
//                when convenient.
//  - 'required': the duel server has moved on (protocol is newer than this
//                copy's). Online play may break until the game reloads.
import { useEffect, useState } from 'react';
import { SERVER_URL } from './utils/serverUrl.js';
import { PROTOCOL_VERSION } from '../shared/protocol.js';

/* global __APP_BUILD__ */
export const APP_BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev';
const CHECK_EVERY_MS = 10 * 60 * 1000;

const getJson = async (url) => {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

export async function checkVersion() {
  let status = 'current';
  if (!import.meta.env.DEV) {
    try {
      const v = await getJson(`./version.json?t=${Date.now()}`);
      if (v && v.build && v.build !== APP_BUILD) status = 'update';
    } catch (e) { /* no version file (desktop app, or offline): skip */ }
  }
  try {
    const s = await getJson(`${SERVER_URL}/version`);
    if (s && Number(s.protocol) > PROTOCOL_VERSION) status = 'required';
  } catch (e) { /* server unreachable or older: nothing to say */ }
  return status;
}

export function useVersionStatus() {
  const [status, setStatus] = useState('current');
  useEffect(() => {
    let live = true;
    const run = () => checkVersion().then((s) => { if (live) setStatus((prev) => (prev === 'required' ? prev : s)); });
    run();
    const t = setInterval(run, CHECK_EVERY_MS);
    const onVis = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return status;
}
