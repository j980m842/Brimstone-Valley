import React, { useEffect, useState } from 'react';
import { dailyStatus, DAILY_EVENT } from './dailyClient.js';
import { ACHIEVEMENTS_EVENT, isSignedIn, loadAchievements, flushPending } from '../achievements/achievementsClient.js';
import { getMarketTeam } from '../maps/mapSettings.js';
import { COMPUTER_NAMES } from '../../shared/dailyChallenges.js';
import ExitButton from '../components/ExitButton.jsx';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8];

// How to set up a game for a challenge: { mapId, hero, levels, note }.
export function setupFor(challenge) {
  const p = (challenge && challenge.params) || {};
  switch (challenge && challenge.kind) {
    case 'heroWin': return { hero: p.hero, note: `${p.hero} is in today's draft pool.` };
    case 'cpuLevel':
    case 'cpuFlawless': return { levels: LEVELS.filter((l) => l >= p.level), note: `Any rival of level ${p.level} or higher counts.` };
    case 'cpuScore': return { levels: [p.level], note: `Beat ${COMPUTER_NAMES[p.level]} (level ${p.level}) with a score of ${p.score} or more.` };
    case 'mapWin':
    case 'mapFlawless': return { mapId: p.map };
    case 'budget': return { mapId: 'market' };
    default: return {};
  }
}

const fmtDay = (key) => {
  try { return new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); } catch (e) { return key; }
};

export default function DailyScreen({ onPlay, onMaps, onBack, onAccount }) {
  const [status, setStatus] = useState(() => dailyStatus());
  useEffect(() => {
    const refresh = () => setStatus(dailyStatus());
    window.addEventListener(DAILY_EVENT, refresh);
    window.addEventListener(ACHIEVEMENTS_EVENT, refresh);
    if (isSignedIn()) flushPending().catch(() => {}).finally(() => loadAchievements().then(refresh).catch(() => {}));
    return () => { window.removeEventListener(DAILY_EVENT, refresh); window.removeEventListener(ACHIEVEMENTS_EVENT, refresh); };
  }, []);

  const { challenge, done, streak, best, total, guest } = status;
  const setup = setupFor(challenge);
  const needsMarketTeam = setup.mapId === 'market' && !getMarketTeam();

  return (
    <div className="bv-menu daily-screen">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Daily Challenge</h1>
      <div className="bv-menu-subheading">{fmtDay(challenge.day)}</div>

      <div className={`bv-menu-panel daily-card${done ? ' daily-card--done' : ''}`}>
        <div className="daily-card-text">{challenge.text}</div>
        <div className="daily-card-state">{done ? 'Done for today ✓ Come back tomorrow for a new one.' : 'Not finished yet. Vs rivals, duels and online matches all count.'}</div>
        <div className="daily-card-stats">
          <div><b>🔥 {streak}</b><span>{streak === 1 ? 'day in a row' : 'days in a row'}</span></div>
          <div><b>{best}</b><span>longest streak</span></div>
          <div><b>{total}</b><span>finished</span></div>
        </div>
        {guest ? (
          <div className="daily-card-guest">
            Your streak is saved on this device only.
            {onAccount ? <button type="button" className="lb-link" onClick={onAccount}>Make an account to keep it everywhere and earn the streak achievements</button> : null}
          </div>
        ) : null}
      </div>

      {/* Once today's challenge is done there is nothing left to play here. */}
      {done ? null : needsMarketTeam ? (
        <>
          <div className="duel-note">Today's challenge is on the Mercenary Market. Hire a team first.</div>
          <button className="bv-menu-btn bv-menu-btn--tide" onClick={onMaps}>Hire a Market Team</button>
        </>
      ) : (
        <button className="bv-menu-btn bv-menu-btn--ember" onClick={() => onPlay(setup)}>
          <span className="bv-menu-btn-stack">
            <span>Play vs Rivals</span>
            {setup.mapId ? <span className="bv-menu-btn-note">Sets up the right map for you</span> : null}
          </span>
        </button>
      )}

      <button onClick={onBack} className="bv-menu-back">← Back to Main Menu</button>
    </div>
  );
}
