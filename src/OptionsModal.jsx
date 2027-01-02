import React, { useState, useEffect } from 'react';
import { fullBrainReady } from './ai/fullBrain.js';
import musicManager from './MusicManager';
import sfxManager from './SfxManager';
import { getShowTrial, setShowTrial } from './experience.js';
import { applyUnlockKey, setSkeletonKeyOpen, skeletonKeyOpen, hasSkeletonKey, isSignedIn, loadAchievements, ACHIEVEMENTS_EVENT } from './achievements/achievementsClient.js';
import { openLegal } from './legal/openLegal.js';
import { TRIAL_NAME } from './trial/trialScript.js';
import { getPlayMode, getPlaySpeed, setPlayMode as savePlayMode, setPlaySpeed as savePlaySpeed, MIN_PLAY_SPEED, MAX_PLAY_SPEED, getLogDetail, setLogDetail, getSpellTraces, setSpellTraces } from './playbackSettings.js';
import BugReportModal from './bugReport/BugReportModal.jsx';
import ExitButton from './components/ExitButton.jsx';

// UI Scale options
const UI_SCALE_OPTIONS = [
  { value: '100', label: '100%', class: 'ui-scale-100' },
  { value: '125', label: '125%', class: 'ui-scale-125' },
  { value: '150', label: '150%', class: 'ui-scale-150' },
  { value: '175', label: '175%', class: 'ui-scale-175' },
  { value: '200', label: '200%', class: 'ui-scale-200' },
];

// Get saved UI scale or detect best default
function getInitialScale() {
  const saved = localStorage.getItem('uiScale');
  if (saved) return saved;
  
  // Auto-detect based on screen width
  const width = window.screen.width;
  if (width >= 3840) return '175';
  if (width >= 3000) return '150';
  if (width >= 2560) return '125';
  return '100';
}

// Apply scale class to document
function applyScale(scale) {
  const html = document.documentElement;
  // Remove all scale classes
  UI_SCALE_OPTIONS.forEach(opt => html.classList.remove(opt.class));
  // Add the selected one
  const option = UI_SCALE_OPTIONS.find(o => o.value === scale);
  if (option) {
    html.classList.add(option.class);
  }
  localStorage.setItem('uiScale', scale);
}

// Initialize scale on module load
if (typeof window !== 'undefined') {
  const initialScale = getInitialScale();
  applyScale(initialScale);
}

export function GearIcon({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="-1 -1 26 26" aria-hidden="true">
      <defs>
        <linearGradient id="bv-gear-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset="0.55" stopColor="#e39a32" />
          <stop offset="1" stopColor="#9a5a1c" />
        </linearGradient>
      </defs>
      <g fill="url(#bv-gear-fill)" stroke="#3b2208" strokeWidth="1.1" strokeLinejoin="round">
        <path d="M9.86 4.29L9.86 1.01A11.2 11.2 0 0 1 14.14 1.01L14.14 4.29A8.0 8.0 0 0 1 15.94 5.04L15.94 5.04L18.26 2.71A11.2 11.2 0 0 1 21.29 5.74L18.96 8.06A8.0 8.0 0 0 1 19.71 9.86L19.71 9.86L22.99 9.86A11.2 11.2 0 0 1 22.99 14.14L19.71 14.14A8.0 8.0 0 0 1 18.96 15.94L18.96 15.94L21.29 18.26A11.2 11.2 0 0 1 18.26 21.29L15.94 18.96A8.0 8.0 0 0 1 14.14 19.71L14.14 19.71L14.14 22.99A11.2 11.2 0 0 1 9.86 22.99L9.86 19.71A8.0 8.0 0 0 1 8.06 18.96L8.06 18.96L5.74 21.29A11.2 11.2 0 0 1 2.71 18.26L5.04 15.94A8.0 8.0 0 0 1 4.29 14.14L4.29 14.14L1.01 14.14A11.2 11.2 0 0 1 1.01 9.86L4.29 9.86A8.0 8.0 0 0 1 5.04 8.06L5.04 8.06L2.71 5.74A11.2 11.2 0 0 1 5.74 2.71L8.06 5.04A8.0 8.0 0 0 1 9.86 4.29Z" />
        <circle cx="12" cy="12" r="3.3" fill="#3b2208" stroke="#c98a3a" strokeWidth="0.7" />
      </g>
    </svg>
  );
}

// inGame: opened from the battle menu. Hides settings that only matter on
// the main menu, adds Main menu when onMainMenu is given (mainMenuNote says
// what becomes of the game; mainMenuAsk, when leaving costs something, is asked
// first) and Forfeit when onForfeit is given.
export default function OptionsModal({ onClose, inGame = false, onForfeit = null, forfeitLabel = 'Forfeit match', forfeitMap = null, onMainMenu = null, mainMenuNote = null, mainMenuAsk = null }) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  // The brain that plays a forfeited game out loads while the player confirms.
  useEffect(() => { if (confirmForfeit && forfeitMap) fullBrainReady(forfeitMap).catch(() => {}); }, [confirmForfeit, forfeitMap]);
  const [musicType, setMusicType] = useState(musicManager.getMusicType());
  const [volume, setVolume] = useState(musicManager.getVolume());
  const [sfxVolume, setSfxVolume] = useState(sfxManager.getVolume());
  const [uiScale, setUiScale] = useState(getInitialScale());
  const [showCombatLog, setShowCombatLog] = useState(() => {
    const saved = localStorage.getItem('showBattleCombatLog');
    return saved == null ? true : saved === 'true';
  });
  const [playMode, setPlayModeState] = useState(getPlayMode());
  const [playSpeed, setPlaySpeedState] = useState(getPlaySpeed());
  const [logDetail, setLogDetailState] = useState(getLogDetail());
  const [spellTraces, setSpellTracesState] = useState(getSpellTraces());
  const [showBugReport, setShowBugReport] = useState(false);
  const [showTrial, setShowTrialState] = useState(getShowTrial());
  // The skeleton key: everything open while unlocked (achievementsClient.js).
  const [keyOpen, setKeyOpen] = useState(skeletonKeyOpen());
  const [askKey, setAskKey] = useState(false);
  const [keyText, setKeyText] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState('');
  useEffect(() => {
    const again = () => setKeyOpen(skeletonKeyOpen());
    window.addEventListener(ACHIEVEMENTS_EVENT, again);
    if (isSignedIn()) loadAchievements().catch(() => {});
    return () => window.removeEventListener(ACHIEVEMENTS_EVENT, again);
  }, []);
  const changeKey = async (change) => {
    if (keyBusy) return;
    setKeyBusy(true);
    setKeyError('');
    try {
      await change();
      setAskKey(false);
      setKeyText('');
    } catch (err) {
      setKeyError((err && err.message) || 'That did not work.');
    } finally {
      setKeyBusy(false);
    }
  };
  const chooseKey = (open) => {
    setKeyError('');
    if (open === keyOpen) { setAskKey(false); return; }
    if (!isSignedIn()) setKeyError('Sign in to an account to use the skeleton key.');
    else if (open && !hasSkeletonKey()) setAskKey(true);
    else changeKey(() => setSkeletonKeyOpen(open));
  };
  const submitKey = (e) => {
    e.preventDefault();
    if (keyText.trim()) changeKey(() => applyUnlockKey(keyText.trim()));
  };

  // Update music manager when settings change
  const handleMusicTypeChange = (type) => {
    setMusicType(type);
    musicManager.setMusicType(type);
  };

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    musicManager.setVolume(newVolume);
  };

  const handleSfxVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setSfxVolume(newVolume);
    sfxManager.setVolume(newVolume);
  };

  const handleScaleChange = (scale) => {
    setUiScale(scale);
    applyScale(scale);
  };

  const handleCombatLogToggle = () => {
    setShowCombatLog(prev => {
      const next = !prev;
      localStorage.setItem('showBattleCombatLog', String(next));
      return next;
    });
  };

  const modalOverlayStyle = {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  };

  const modalStyle = {
    background: 'linear-gradient(180deg, #2a1e14 0%, #150f0a 100%)',
    borderRadius: '10px',
    padding: 'clamp(16px, 5vw, 30px)',
    boxSizing: 'border-box',
    width: 'min(500px, calc(100vw - 20px))',
    maxHeight: 'calc(100dvh - 20px)',
    overflowY: 'auto',
    boxShadow: '0 10px 40px rgba(0, 0, 0, 0.5)',
    border: '2px solid rgba(200, 164, 90, 0.45)',
  };

  const titleStyle = {
    fontSize: '2rem',
    fontWeight: '700',
    fontFamily: "'Cinzel', 'Trajan Pro', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif",
    letterSpacing: '0.08em',
    color: '#f0d898',
    marginBottom: '25px',
    textAlign: 'center',
    textShadow: '0 2px 4px rgba(0,0,0,0.3)',
  };

  const sectionStyle = {
    marginBottom: '25px',
  };

  const labelStyle = {
    fontSize: '1.1rem',
    fontWeight: '600',
    color: '#ead9b8',
    marginBottom: '12px',
    display: 'block',
  };

  const toggleContainerStyle = {
    display: 'flex',
    gap: '10px',
  };

  const toggleButtonStyle = (isActive) => ({
    flex: 1,
    padding: '12px 20px',
    fontSize: '1rem',
    fontWeight: '600',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    background: isActive
      ? 'linear-gradient(180deg, #9a4a22 0%, #5e2410 100%)'
      : 'rgba(255, 255, 255, 0.1)',
    color: isActive ? '#fbe9c4' : '#b8a88e',
    boxShadow: isActive ? '0 4px 15px rgba(217, 140, 60, 0.35)' : 'none',
  });

  const sliderContainerStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '15px',
  };

  const getSliderStyle = (value) => ({
    flex: 1,
    height: '8px',
    WebkitAppearance: 'none',
    appearance: 'none',
    background: `linear-gradient(to right, #c8a45a 0%, #c8a45a ${value * 100}%, rgba(255,255,255,0.2) ${value * 100}%, rgba(255,255,255,0.2) 100%)`,
    borderRadius: '4px',
    outline: 'none',
    cursor: 'pointer',
  });

  const volumeValueStyle = {
    fontSize: '1rem',
    fontWeight: '600',
    color: '#fff',
    minWidth: '45px',
    textAlign: 'right',
  };

  const closeButtonStyle = {
    width: '100%',
    padding: '14px',
    fontSize: '1.1rem',
    fontWeight: '700',
    border: 'none',
    borderRadius: '10px',
    cursor: 'pointer',
    background: 'linear-gradient(180deg, #9a4a22 0%, #5e2410 100%)',
    color: '#fff',
    marginTop: '10px',
    transition: 'all 0.2s ease',
    boxShadow: '0 4px 15px rgba(200, 164, 90, 0.45)',
  };

  const speakerIconStyle = {
    fontSize: '1.2rem',
  };

  return (
    <div style={modalOverlayStyle} onClick={onClose}>
      <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
        <ExitButton sheet onClick={onClose} label="Close" />
        <h2 style={titleStyle}>Settings</h2>

        {inGame && onMainMenu ? (
          <div style={sectionStyle}>
            <label style={labelStyle}>🏠 Leave the game</label>
            {confirmLeave ? (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ color: '#f3c8a8', fontSize: '0.9rem', flexBasis: '100%', marginBottom: '4px' }}>{mainMenuAsk}</span>
                <button style={toggleButtonStyle(true)} onClick={onMainMenu}>Yes, leave</button>
                <button style={toggleButtonStyle(false)} onClick={() => setConfirmLeave(false)}>Keep playing</button>
              </div>
            ) : (
              <>
                <button style={{ ...toggleButtonStyle(true), width: '100%' }} onClick={() => (mainMenuAsk ? setConfirmLeave(true) : onMainMenu())}>Main menu</button>
                {mainMenuNote && !mainMenuAsk ? <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>{mainMenuNote}</div> : null}
              </>
            )}
          </div>
        ) : null}

        {/* The skeleton key: locked for everyone; testers who have entered the key can unlock it. */}
        <div style={inGame ? { display: 'none' } : sectionStyle}>
          <label style={labelStyle}>🗝️ Skeleton key</label>
          <div style={toggleContainerStyle}>
            {[{ value: false, label: '🔒 Locked' }, { value: true, label: '🔓 Unlocked' }].map((o) => (
              <button key={o.label} type="button" aria-pressed={keyOpen === o.value} disabled={keyBusy} style={toggleButtonStyle(keyOpen === o.value)} onClick={() => chooseKey(o.value)}>
                {o.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '6px', fontSize: '0.8rem', color: '#888' }}>
            {keyOpen
              ? 'For testing. Every hero, map, rival and mode is open. Games against rivals you haven’t reached don’t count.'
              : 'For testing. Heroes, maps and rivals unlock as you level up and beat rivals.'}
          </div>
          {askKey ? (
            <form className="opt-key-form" onSubmit={submitKey}>
              <input className="opt-key-input" type="password" autoComplete="off" autoFocus placeholder="Key" value={keyText} onChange={(e) => setKeyText(e.target.value)} />
              <button type="submit" className="opt-key-go" disabled={!keyText.trim() || keyBusy}>{keyBusy ? '…' : 'Unlock'}</button>
            </form>
          ) : null}
          {keyError ? <div className="opt-key-msg" style={{ marginTop: '6px' }}>{keyError}</div> : null}
        </div>

        {/* Trial by Fire leaves the Play menu once played; this brings it back. */}
        <div style={inGame ? { display: 'none' } : sectionStyle}>
          <label style={labelStyle}>🔥 Trial by Fire on the Play menu</label>
          <div style={toggleContainerStyle}>
            {[{ value: false, label: 'Hidden' }, { value: true, label: 'Shown' }].map((o) => (
              <button key={o.label} style={toggleButtonStyle(showTrial === o.value)} onClick={() => { setShowTrialState(o.value); setShowTrial(o.value); }}>
                {o.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '6px', fontSize: '0.8rem', color: '#888' }}>
            The guided first game. It's always on the menu until you've played it once.
          </div>
        </div>

        {/* Music Type Toggle */}
        <div style={sectionStyle}>
          <label style={labelStyle}>🎵 Music Style</label>
          <div style={toggleContainerStyle}>
            <button
              style={toggleButtonStyle(musicType === 'modern')}
              onClick={() => handleMusicTypeChange('modern')}
              onMouseEnter={(e) => {
                if (musicType !== 'modern') {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                }
              }}
              onMouseLeave={(e) => {
                if (musicType !== 'modern') {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                }
              }}
            >
              🎸 Modern
            </button>
            <button
              style={toggleButtonStyle(musicType === 'retro')}
              onClick={() => handleMusicTypeChange('retro')}
              onMouseEnter={(e) => {
                if (musicType !== 'retro') {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                }
              }}
              onMouseLeave={(e) => {
                if (musicType !== 'retro') {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                }
              }}
            >
              🕹️ Retro (8-bit)
            </button>
          </div>
        </div>

        {/* Volume Slider */}
        <div style={sectionStyle}>
          <label style={labelStyle}>🔊 Music Volume</label>
          <div style={sliderContainerStyle}>
            <span style={speakerIconStyle}>{volume === 0 ? '🔇' : volume < 0.5 ? '🔉' : '🔊'}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={handleVolumeChange}
              style={getSliderStyle(volume)}
            />
            <span style={volumeValueStyle}>{Math.round(volume * 100)}%</span>
          </div>
        </div>

        {/* Sound Effects Slider */}
        <div style={sectionStyle}>
          <label style={labelStyle}>💥 Sound Effects Volume</label>
          <div style={sliderContainerStyle}>
            <span style={speakerIconStyle}>{sfxVolume === 0 ? '🔇' : sfxVolume < 0.5 ? '🔉' : '🔊'}</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={sfxVolume}
              onChange={handleSfxVolumeChange}
              style={getSliderStyle(sfxVolume)}
            />
            <span style={volumeValueStyle}>{Math.round(sfxVolume * 100)}%</span>
          </div>
        </div>

        {/* UI Scale */}
        <div style={inGame ? { display: 'none' } : sectionStyle}>
          <label style={labelStyle}>🖥️ UI Scale</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {UI_SCALE_OPTIONS.map(option => (
              <button
                key={option.value}
                style={{
                  padding: '10px 16px',
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  background: uiScale === option.value
                    ? 'linear-gradient(180deg, #9a4a22 0%, #5e2410 100%)'
                    : 'rgba(255, 255, 255, 0.1)',
                  color: uiScale === option.value ? '#fff' : '#aaa',
                  boxShadow: uiScale === option.value ? '0 4px 15px rgba(217, 140, 60, 0.35)' : 'none',
                  minWidth: '60px',
                }}
                onClick={() => handleScaleChange(option.value)}
                onMouseEnter={(e) => {
                  if (uiScale !== option.value) {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (uiScale !== option.value) {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                  }
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>
            Increase scale for high-resolution (4K) displays
          </div>
        </div>

        {/* Battle playback */}
        <div style={sectionStyle}>
          <label style={labelStyle}>⚔️ Battle Playback</label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              { value: 'full', label: 'Full Manual' },
              { value: 'smart', label: 'Smart Manual' },
              { value: 'auto', label: 'Auto' },
            ].map(option => (
              <button
                key={option.value}
                style={toggleButtonStyle(playMode === option.value)}
                onClick={() => { setPlayModeState(option.value); savePlayMode(option.value); }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>
            {playMode === 'full' && 'Swipe left (or tap the prompt) to advance every event, including round-start effects and energy.'}
            {playMode === 'smart' && 'Round-start effects and energy play by themselves; then swipe left (or tap the prompt) for each action.'}
            {playMode === 'auto' && 'The round plays straight through.'}
            {' '}Live online matches always play automatically.
          </div>
          <div style={{ ...sliderContainerStyle, marginTop: '14px' }}>
            <span style={speakerIconStyle}>⏱</span>
            <input
              type="range"
              min={MIN_PLAY_SPEED}
              max={MAX_PLAY_SPEED}
              step="0.25"
              value={playSpeed}
              onChange={(e) => { const v = parseFloat(e.target.value); setPlaySpeedState(v); savePlaySpeed(v); }}
              style={getSliderStyle((playSpeed - MIN_PLAY_SPEED) / (MAX_PLAY_SPEED - MIN_PLAY_SPEED))}
            />
            <span style={volumeValueStyle}>{playSpeed}x</span>
          </div>
          <div style={{ marginTop: '4px', fontSize: '0.8rem', color: '#888' }}>Play speed, 0.25x to 5x.</div>
        </div>

        {/* The green and red lines that follow each spell on the board */}
        <div style={sectionStyle}>
          <label style={labelStyle}>✨ Spell animation traces</label>
          <div style={toggleContainerStyle}>
            {[{ value: true, label: 'On' }, { value: false, label: 'Off' }].map((o) => (
              <button key={o.label} type="button" aria-pressed={spellTraces === o.value} style={toggleButtonStyle(spellTraces === o.value)} onClick={() => { setSpellTracesState(o.value); setSpellTraces(o.value); }}>
                {o.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>
            Green and red lines on the board showing who each spell hit.
          </div>
        </div>

        {/* Battle Combat Log */}
        <div style={sectionStyle}>
          <label style={labelStyle}>📜 Battle Combat Log</label>
          <button
            style={toggleButtonStyle(showCombatLog)}
            onClick={handleCombatLogToggle}
          >
            {showCombatLog ? 'Enabled' : 'Disabled'}
          </button>
          <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>
            Show or hide the status-impact combat log under the hero readout.
          </div>
          <div style={{ ...toggleContainerStyle, marginTop: '12px' }}>
            {[{ value: 'simple', label: 'Simple' }, { value: 'robust', label: 'Robust' }].map((o) => (
              <button key={o.value} style={toggleButtonStyle(logDetail === o.value)} onClick={() => { setLogDetailState(o.value); setLogDetail(o.value); }}>
                {o.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>
            {logDetail === 'simple'
              ? 'One short line for each thing that happens.'
              : 'Also shows why: the damage math, how each target and tie was decided, and when priority changes. Switch here and replay a round to see it again in detail.'}
          </div>
        </div>

        {/* Report a bug */}
        <div style={sectionStyle}>
          <label style={labelStyle}>🐞 Report a Bug</label>
          <button style={toggleButtonStyle(false)} onClick={() => setShowBugReport(true)}>
            {inGame ? 'Report a bug in this game' : 'Report a bug'}
          </button>
          <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#888' }}>
            {inGame ? 'Sends what you write plus everything about this game, so we can see exactly what happened.' : 'Tell us what went wrong.'}
          </div>
        </div>

        {inGame && onForfeit ? (
          <div style={sectionStyle}>
            <label style={labelStyle}>🏳️ Forfeit</label>
            {confirmForfeit ? (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ color: '#f3c8a8', fontSize: '0.9rem', flexBasis: '100%', marginBottom: '4px' }}>Give up this match? Your opponent wins.</span>
                <button className="bv-forfeit-btn" onClick={() => { setConfirmForfeit(false); onForfeit(); }}>Yes, forfeit</button>
                <button style={toggleButtonStyle(false)} onClick={() => setConfirmForfeit(false)}>Keep playing</button>
              </div>
            ) : (
              <button className="bv-forfeit-btn" onClick={() => setConfirmForfeit(true)}>{forfeitLabel}</button>
            )}
          </div>
        ) : null}

        {/* Close Button */}
        <button
          style={closeButtonStyle}
          onClick={onClose}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'scale(1.02)';
            e.currentTarget.style.boxShadow = '0 6px 20px rgba(217, 140, 60, 0.45)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'scale(1)';
            e.currentTarget.style.boxShadow = '0 4px 15px rgba(200, 164, 90, 0.45)';
          }}
        >
          Close
        </button>
        {!inGame ? (
          <div className="opt-legal">
            <button type="button" onClick={() => openLegal('privacy')}>Privacy Policy</button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => openLegal('terms')}>Terms of Use</button>
          </div>
        ) : null}
      </div>


      {showBugReport ? <BugReportModal onClose={() => setShowBugReport(false)} /> : null}

      {/* Custom styles for range input thumb */}
      <style>{`
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: linear-gradient(180deg, #9a4a22 0%, #5e2410 100%);
          cursor: pointer;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
          border: 2px solid #fff;
        }
        input[type="range"]::-moz-range-thumb {
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: linear-gradient(180deg, #9a4a22 0%, #5e2410 100%);
          cursor: pointer;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
          border: 2px solid #fff;
        }
      `}</style>
    </div>
  );
}
