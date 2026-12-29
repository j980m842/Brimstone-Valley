import React, { useEffect, useState } from 'react';
import { TRIAL_NAME } from './trial/trialScript.js';
import { COMPUTERS } from './ai/computers.js';
import { isSignedIn, loadAchievements, ACHIEVEMENTS_EVENT } from './achievements/achievementsClient.js';
import { beatenLevels, highestOpenLevel, LADDER_EVENT } from './ai/rivalLadder.js';
import ExitButton from './components/ExitButton.jsx';

// The eight computers, weakest first. `highlight` (from the daily challenge)
// marks the levels that count for today's challenge.
export default function DifficultySelect({ onSelectDifficulty, onBack, trial = false, onDuelFriend = null, highlight = null }) {
  // The guided first game offers only the gentler computers.
  const list = trial ? COMPUTERS.filter((c) => c.level <= 4) : COMPUTERS;
  // New players unlock the rivals in order (see ai/rivalLadder.js).
  const [, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    window.addEventListener(ACHIEVEMENTS_EVENT, again);
    window.addEventListener(LADDER_EVENT, again);
    if (isSignedIn()) loadAchievements().catch(() => {});
    return () => { window.removeEventListener(ACHIEVEMENTS_EVENT, again); window.removeEventListener(LADDER_EVENT, again); };
  }, []);
  const won = beatenLevels();
  const beaten = (level) => won.has(level);
  const openTo = highestOpenLevel();
  const nameOf = (level) => (COMPUTERS.find((x) => x.level === level) || {}).name || 'the rival before';

  return (
    <div className="bv-menu foe-screen">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      {/* Trial by Fire also offers a friend, so it keeps the broader heading. */}
      <h1 className="bv-menu-heading">{trial && onDuelFriend ? 'Choose Your Foe' : 'Challenge a Rival'}</h1>
      {trial ? <div className="bv-menu-subheading">{TRIAL_NAME}</div> : null}
      {highlight ? <div className="bv-menu-subheading foe-daily-note">{highlight.note}</div> : null}

      {trial && onDuelFriend ? (
        <>
          <div className="foe-choice-lead">Pick one: duel a friend, or play one of the rivals.</div>
          <div className="foe-section foe-section--friend">
            <div className="duel-group-title foe-section-title">A Friend</div>
            <button className="bv-menu-btn bv-menu-btn--crimson foe-friend-btn" onClick={onDuelFriend}>
              <span className="bv-menu-btn-stack">
                <span>Duel a Friend</span>
                <span className="bv-menu-btn-note">Send a link; you both get the guided game</span>
              </span>
            </button>
          </div>
          <div className="foe-or" aria-hidden="true"><span>or</span></div>
        </>
      ) : null}

      {trial ? <div className="duel-group-title foe-section-title foe-section-title--rivals">Rivals</div> : null}
      <div className="foe-list">
        {list.map((c) => {
          const counts = highlight && highlight.levels ? highlight.levels.includes(c.level) : false;
          const locked = c.level > openTo;
          return (
            <button
              key={c.id}
              className={`bv-menu-btn foe-btn foe-btn--lv${c.level}${counts && !locked ? ' foe-btn--daily' : ''}${locked ? ' foe-btn--locked' : ''}`}
              onClick={() => (locked ? null : onSelectDifficulty(c.id))}
              aria-disabled={locked || undefined}
            >
              <span className="foe-level">{locked ? '🔒' : c.level}</span>
              <span className="bv-menu-btn-stack foe-text">
                <span className="foe-name">{c.name}{beaten(c.level) ? <span className="foe-beaten" title="You've conquered this rival"> ✓</span> : null}</span>
                <span className="foe-title">{c.title}</span>
                <span className="bv-menu-btn-note">{locked ? `Conquer ${nameOf(c.level - 1)} to unlock` : c.blurb}</span>
              </span>
            </button>
          );
        })}
      </div>

      <button onClick={onBack} className="bv-menu-back">
        ← Back to Main Menu
      </button>
    </div>
  );
}
