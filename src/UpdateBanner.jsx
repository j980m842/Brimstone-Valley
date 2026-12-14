import React, { useState } from 'react';
import { useVersionStatus } from './versionCheck.js';

// A small bar at the top when a newer version of the game is out.
export default function UpdateBanner() {
  const status = useVersionStatus();
  const [hidden, setHidden] = useState(false);
  if (status === 'current' || (hidden && status !== 'required')) return null;
  const required = status === 'required';
  return (
    <div className={`bv-update${required ? ' bv-update--required' : ''}`} role="status">
      <span className="bv-update-text">
        {required
          ? 'This copy of the game is out of date. Reload to keep playing online.'
          : 'A new version of Brimstone Valley is ready.'}
      </span>
      <button className="bv-update-btn" onClick={() => window.location.reload()}>Reload</button>
      {!required ? <button className="bv-update-later" onClick={() => setHidden(true)} aria-label="Later">Later</button> : null}
    </div>
  );
}
