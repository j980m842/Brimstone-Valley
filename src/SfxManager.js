// SfxManager.js - Handles sound effect volume settings

const STORAGE_KEY = 'bsv_sfx_volume';
const MAX_PLAYBACK_GAIN = 2;
// A sound that took longer than this to download is skipped: its animation is over.
const MAX_LATE_MS = 1000;

class SfxManager {
  constructor() {
    this.volume = this.loadVolume();
    this.activePlaybacks = new Set();
    this.pendingPlaybacks = new Set();
    this.audioContext = null;
    this.buffers = new Map(); // src -> promise of the decoded sound (null if it can't be used)
    this.playing = new Set(); // { stop } for each sound now playing or waiting
    this.muted = false;
    this.listenForTaps();
  }

  // iPhones only let sound start from a tap. One tap anywhere unlocks the
  // shared audio context, and every later effect plays through it. It is
  // checked on each tap because calls and app switches lock it again.
  listenForTaps() {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const unlock = () => {
      if (!(this.volume > 0)) return;
      const ctx = this.getAudioContext();
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    };
    ['pointerup', 'touchend', 'click', 'keydown'].forEach((type) => window.addEventListener(type, unlock, { capture: true, passive: true }));
  }

  // Silent for now, whatever the volume says (10x speed). Stops what is playing.
  setMuted(on) {
    this.muted = !!on;
    if (!this.muted) return;
    [...this.playing].forEach((p) => p.stop());
    [...this.activePlaybacks].forEach((audio) => { try { audio.pause(); } catch {} });
    this.activePlaybacks.clear();
  }

  loadBuffer(src) {
    if (!this.buffers.has(src)) {
      const ctx = this.getAudioContext();
      const loading = !ctx || typeof fetch === 'undefined' ? Promise.resolve(null) : fetch(src)
        .then((r) => (r.ok ? r.arrayBuffer() : null)) // no such sound: stays silent
        .then((data) => (data ? ctx.decodeAudioData(data) : null))
        .catch(() => { this.buffers.delete(src); return null; }); // no connection: try again next time
      this.buffers.set(src, loading);
    }
    return this.buffers.get(src);
  }

  // Get sounds ready before they are needed, so they play on time.
  preload(srcs) {
    if (!(this.volume > 0) || this.muted) return;
    srcs.forEach((src) => { if (src) this.loadBuffer(src); });
  }

  // Sound is off until the player turns it on in Settings. Older builds
  // saved 0.5 on their own, so that is reset once.
  loadVolume() {
    try {
      if (localStorage.getItem('bsv_sfx_off_default_v1') !== '1') {
        localStorage.setItem('bsv_sfx_off_default_v1', '1');
        localStorage.setItem(STORAGE_KEY, '0');
        return 0;
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        const vol = parseFloat(saved);
        if (!isNaN(vol) && vol >= 0 && vol <= 1) {
          return vol;
        }
      }
    } catch {}
    return 0;
  }

  // Save volume preference
  saveVolume(volume) {
    try {
      localStorage.setItem(STORAGE_KEY, volume.toString());
    } catch {}
  }

  // Get current volume
  getVolume() {
    return this.volume;
  }

  // Set volume (0 to 1)
  setVolume(volume) {
    const vol = Math.max(0, Math.min(1, volume));
    this.volume = vol;
    this.saveVolume(vol);
  }

  clampPlaybackGain(volume, fallback = 1) {
    const parsed = Number(volume);
    if (!Number.isFinite(parsed)) return Math.max(0, Math.min(MAX_PLAYBACK_GAIN, fallback));
    return Math.max(0, Math.min(MAX_PLAYBACK_GAIN, parsed));
  }

  getAudioContext() {
    if (this.audioContext) return this.audioContext;
    if (typeof window === 'undefined') return null;

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return null;

    try {
      this.audioContext = new AudioContextCtor();
      return this.audioContext;
    } catch {
      return null;
    }
  }

  normalizeWindow(startTime, endTime) {
    const normalizedStart = Number.isFinite(Number(startTime)) ? Math.max(0, Number(startTime)) : 0;
    const normalizedEnd = Number.isFinite(Number(endTime)) ? Math.max(0, Number(endTime)) : null;

    return {
      startTime: normalizedStart,
      endTime: normalizedEnd != null && normalizedEnd > normalizedStart ? normalizedEnd : null
    };
  }

  playSound({ src, baseVolume = 1, startTime = 0, endTime = null, delayMs = 0 } = {}) {
    if (!src || typeof Audio === 'undefined') return null;
    // Off means silent everywhere (iPhones ignore audio.volume).
    if (!(this.getVolume() > 0) || this.muted) return null;
    const options = { src, baseVolume, startTime, endTime, delayMs };
    // The desktop app reads files straight from disk, which can't be fetched.
    const ctx = typeof window !== 'undefined' && window.location.protocol !== 'file:' ? this.getAudioContext() : null;
    return ctx ? this.playBuffer(ctx, options) : this.playElement(options);
  }

  playBuffer(ctx, { src, baseVolume, startTime, endTime, delayMs }) {
    const clip = this.normalizeWindow(startTime, endTime);
    const delay = Number.isFinite(Number(delayMs)) ? Math.max(0, Number(delayMs)) : 0;
    const askedAt = Date.now();
    let source = null;
    let stopped = false;
    const playback = {
      stop: () => {
        stopped = true;
        this.playing.delete(playback);
        if (source) { try { source.stop(); } catch {} }
      },
    };
    this.playing.add(playback);
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    this.loadBuffer(src).then((buffer) => {
      if (stopped) return;
      const late = Date.now() - askedAt - delay;
      // Still locked: skip it, or every waiting sound would play at once later.
      if (!buffer || ctx.state !== 'running' || late > MAX_LATE_MS || clip.startTime >= buffer.duration) {
        this.playing.delete(playback);
        return;
      }
      source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = this.clampPlaybackGain(baseVolume, 1) * this.getVolume();
      source.connect(gain);
      gain.connect(ctx.destination);
      source.onended = () => { this.playing.delete(playback); gain.disconnect(); };
      const length = (clip.endTime == null ? buffer.duration : Math.min(clip.endTime, buffer.duration)) - clip.startTime;
      source.start(ctx.currentTime + Math.max(0, -late) / 1000, clip.startTime, length);
    });
    return playback;
  }

  playElement({ src, baseVolume, startTime, endTime, delayMs }) {
    const audio = new Audio(src);
    const playbackGain = this.clampPlaybackGain(baseVolume, 1) * this.getVolume();
    const audioContext = this.getAudioContext();
    let sourceNode = null;
    let gainNode = null;
    const { startTime: clipStart, endTime: clipEnd } = this.normalizeWindow(startTime, endTime);
    const playbackDelayMs = Number.isFinite(Number(delayMs)) ? Math.max(0, Number(delayMs)) : 0;
    let stopTimer = null;
    let delayTimer = null;

    const cleanup = () => {
      if (stopTimer) {
        clearTimeout(stopTimer);
        stopTimer = null;
      }
      if (delayTimer) {
        clearTimeout(delayTimer);
        delayTimer = null;
      }
      if (sourceNode) {
        try {
          sourceNode.disconnect();
        } catch {}
        sourceNode = null;
      }
      if (gainNode) {
        try {
          gainNode.disconnect();
        } catch {}
        gainNode = null;
      }
      this.pendingPlaybacks.delete(audio);
      this.activePlaybacks.delete(audio);
    };

    const scheduleStop = () => {
      if (clipEnd == null) return;
      const playbackEnd = Number.isFinite(audio.duration) ? Math.min(clipEnd, audio.duration) : clipEnd;
      if (!(playbackEnd > audio.currentTime)) return;

      stopTimer = setTimeout(() => {
        try {
          audio.pause();
          audio.currentTime = playbackEnd;
        } catch {}
        cleanup();
      }, Math.max(0, (playbackEnd - audio.currentTime) * 1000));
    };

    const beginPlayback = () => {
      try {
        if (clipStart > 0) {
          const durationCap = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.001) : clipStart;
          audio.currentTime = Math.min(clipStart, durationCap);
        }
      } catch {}

      if (audioContext) {
        try {
          if (audioContext.state === 'suspended') {
            audioContext.resume().catch(() => {});
          }
          sourceNode = audioContext.createMediaElementSource(audio);
          gainNode = audioContext.createGain();
          gainNode.gain.value = playbackGain;
          sourceNode.connect(gainNode);
          gainNode.connect(audioContext.destination);
          audio.volume = 1;
        } catch {
          sourceNode = null;
          gainNode = null;
          audio.volume = Math.max(0, Math.min(1, playbackGain));
        }
      } else {
        audio.volume = Math.max(0, Math.min(1, playbackGain));
      }

      this.pendingPlaybacks.delete(audio);
      this.activePlaybacks.add(audio);
      scheduleStop();
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => cleanup());
      }
    };

    const startPlayback = () => {
      if (playbackDelayMs > 0) {
        this.pendingPlaybacks.add(audio);
        delayTimer = setTimeout(() => {
          delayTimer = null;
          beginPlayback();
        }, playbackDelayMs);
        return;
      }

      beginPlayback();
    };

    audio.preload = 'auto';
    audio.addEventListener('ended', cleanup, { once: true });
    audio.addEventListener('error', cleanup, { once: true });

    if (clipStart > 0 || clipEnd != null) {
      if (audio.readyState >= 1) {
        startPlayback();
      } else {
        audio.addEventListener('loadedmetadata', startPlayback, { once: true });
        audio.load();
      }
    } else {
      startPlayback();
    }

    return audio;
  }
}

const sfxManager = new SfxManager();

export default sfxManager;
