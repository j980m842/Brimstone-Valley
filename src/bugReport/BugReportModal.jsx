import React, { useState } from 'react';
import { sendBugReport, hasGameContext } from './bugReport.js';
import { openLegal } from '../legal/openLegal.js';
import ExitButton from '../components/ExitButton.jsx';

// "Report a bug": a description, optionally how to reach the player, and
// (in a game) everything about the game on screen.
export default function BugReportModal({ onClose }) {
  const inGame = hasGameContext();
  const [description, setDescription] = useState('');
  const [contact, setContact] = useState('');
  const [includeGame, setIncludeGame] = useState(true);
  const [state, setState] = useState('edit'); // edit | sending | sent | failed
  const [error, setError] = useState('');

  const send = async () => {
    if (!description.trim()) { setError('Please say what happened.'); return; }
    setState('sending');
    setError('');
    try {
      await sendBugReport({ description, contact, includeGame: inGame && includeGame });
      setState('sent');
    } catch (e) {
      setError(e && e.message ? e.message : 'Could not send. Check your connection and try again.');
      setState('failed');
    }
  };

  return (
    <div className="bv-bug-overlay" onClick={onClose}>
      <div className="bv-bug-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Report a bug">
        <ExitButton sheet onClick={onClose} label="Close" disabled={state === 'sending'} />
        <h2 className="bv-bug-title">Report a Bug</h2>
        {state === 'sent' ? (
          <>
            <p className="bv-bug-text">Thanks! Your report was sent. We read every one.</p>
            <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--ember bv-bug-btn" onClick={onClose}>Close</button>
          </>
        ) : (
          <>
            <label className="bv-bug-label" htmlFor="bv-bug-desc">What happened?</label>
            <textarea
              id="bv-bug-desc"
              className="bv-bug-input bv-bug-area"
              value={description}
              maxLength={4000}
              placeholder={inGame ? 'e.g. Cleave hit the Paladin for 3 but it has 4 Armor' : 'What went wrong, and what were you doing?'}
              onChange={(e) => setDescription(e.target.value)}
              autoFocus
            />
            {inGame ? (
              <label className="bv-bug-check">
                <input type="checkbox" checked={includeGame} onChange={(e) => setIncludeGame(e.target.checked)} />
                <span>Include this game (boards, heroes, the last round step by step, and the combat log)</span>
              </label>
            ) : null}
            <label className="bv-bug-label" htmlFor="bv-bug-contact">How can we reach you? <span className="bv-bug-optional">(optional)</span></label>
            <input
              id="bv-bug-contact"
              className="bv-bug-input"
              value={contact}
              maxLength={200}
              placeholder="Email or Discord name, if you'd like a reply"
              onChange={(e) => setContact(e.target.value)}
            />
            <p className="bv-bug-fine">
              Also sent: your player name, game version, and device type.{' '}
              <button type="button" className="bv-bug-link" onClick={() => openLegal('privacy')}>Privacy Policy</button>
            </p>
            {error ? <p className="bv-bug-error">{error}</p> : null}
            <div className="bv-bug-row">
              <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--iron bv-bug-btn" onClick={onClose} disabled={state === 'sending'}>Cancel</button>
              <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--ember bv-bug-btn" onClick={send} disabled={state === 'sending'}>
                {state === 'sending' ? 'Sending…' : 'Send report'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
