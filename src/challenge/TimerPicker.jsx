import React, { useState } from 'react';
import { TIMER_CHOICES, clockText } from '../../shared/challenge.js';

// Before a duel is sent: a timer for every pick, ban and move, or none.
export default function TimerPicker({ busy, onSend, onCancel }) {
  const [timer, setTimer] = useState(0);
  return (
    <div className="bv-menu-panel duel-panel tp-panel">
      <div className="duel-label">Move timer</div>
      <div className="tp-grid" role="radiogroup" aria-label="Move timer">
        {[0, ...TIMER_CHOICES].map((s) => (
          <button key={s} type="button" role="radio" aria-checked={timer === s} className={`tp-choice${s ? '' : ' tp-choice--none'}${timer === s ? ' is-on' : ''}`} onClick={() => setTimer(s)}>
            {s ? clockText(s) : 'No timer'}
          </button>
        ))}
      </div>
      <div className="duel-note">
        {timer ? `${clockText(timer)} for each pick, ban and move, in real time. You both play until it’s over. Running out burns one of your heroes.` : 'Take your turns whenever you like.'}
      </div>
      <button type="button" className="bv-menu-btn bv-menu-btn--crimson duel-wide" disabled={busy} onClick={() => onSend(timer)}>{busy ? 'Preparing…' : 'Send Duel'}</button>
      <button type="button" className="bv-menu-back duel-decline" onClick={onCancel}>Cancel</button>
    </div>
  );
}
