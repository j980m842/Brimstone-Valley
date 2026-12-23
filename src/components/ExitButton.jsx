import React from 'react';

// The way out, always at the top right: stays put while the page scrolls.
// Pages: put it first inside the page. Pop-ups that scroll inside their own
// box: `sheet`, first inside that box. `label` says where it goes.
export default function ExitButton({ onClick, label = 'Back', sheet = false, disabled = false }) {
  const button = (
    <button type="button" className={`bv-exit${sheet ? ' bv-exit--sheet' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
    </button>
  );
  return sheet ? <div className="bv-exit-dock">{button}</div> : button;
}
