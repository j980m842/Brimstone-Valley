import React from 'react';
import ExitButton from '../components/ExitButton.jsx';
import { challengeSeconds, clockText } from '../../shared/challenge.js';

// Before a game against a rival you haven't conquered: timed, or as usual.
export default function ChallengePick({ foe, onPick, onBack }) {
  return (
    <div className="bv-menu foe-screen">
      <ExitButton onClick={onBack} />
      <h1 className="bv-menu-heading">{foe.name}</h1>
      <div className="foe-list">
        <button type="button" className="bv-menu-btn bv-menu-btn--ember foe-btn" onClick={() => onPick(true)}>
          <span className="bv-menu-btn-stack foe-text">
            <span className="foe-name">Challenge Rival</span>
            <span className="bv-menu-btn-note">{clockText(challengeSeconds(foe.level))} for each pick, ban and move. Win to conquer {foe.name}.</span>
          </span>
        </button>
        <button type="button" className="bv-menu-btn bv-menu-btn--iron foe-btn" onClick={() => onPick(false)}>
          <span className="bv-menu-btn-stack foe-text">
            <span className="foe-name">Normal Duel</span>
            <span className="bv-menu-btn-note">No timer. Winning won’t conquer {foe.name}.</span>
          </span>
        </button>
      </div>
      <button className="bv-menu-back" onClick={onBack}>← Back</button>
    </div>
  );
}
