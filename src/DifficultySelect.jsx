import React from 'react';
import { TRIAL_NAME } from './trial/trialScript.js';

export default function DifficultySelect({ onSelectDifficulty, onBack, trial = false, onDuelFriend = null }) {
  // Shown names vs the computer's internal levels: Easy = 'super-easy',
  // Medium = 'easy', Hard = 'medium'. A stronger computer later gets a new
  // name above Hard (e.g. Extra Hard); the ids stay so saved games still load.
  const difficulties = [
    { id: 'super-easy', name: 'Easy', variant: 'jade', note: 'A gentle first skirmish' },
    { id: 'easy', name: 'Medium', variant: 'tide', note: 'A fair contest' },
    { id: 'medium', name: 'Hard', variant: 'ember', note: 'They fight back' },
  ];


  return (
    <div
      className="bv-menu"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        gap: '20px',
        padding: '20px',
        zIndex: 1000,
      }}
    >
      <h1 className="bv-menu-heading">Choose Your Foe</h1>
      {trial ? <div className="bv-menu-subheading">{TRIAL_NAME}</div> : null}

      {trial && onDuelFriend ? (
        <button className="bv-menu-btn bv-menu-btn--crimson" onClick={onDuelFriend}>
          <span className="bv-menu-btn-stack">
            <span>Duel a Friend</span>
            <span className="bv-menu-btn-note">Send a link; you both get the guided game</span>
          </span>
        </button>
      ) : null}

      {difficulties.map((diff) => (
        <button
          key={diff.id}
          className={`bv-menu-btn bv-menu-btn--${diff.variant}`}
          disabled={diff.disabled}
          onClick={() => !diff.disabled && onSelectDifficulty(diff.id)}
        >
          <span className="bv-menu-btn-stack">
            <span>{diff.name}</span>
            <span className="bv-menu-btn-note">{diff.note}</span>
          </span>
        </button>
      ))}

      <button
        onClick={onBack}
        className="bv-menu-back"
      >
        ← Back to Main Menu
      </button>
    </div>
  );
}
