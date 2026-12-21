import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HEROES } from '../heroes.js';
import getAssetPath from '../utils/assetPath';
import { getSpellById } from '../spells.js';
import { HeroCardOverlay } from '../HeroCardOverlay.jsx';
import { pendingUnlocks, markHeroesSeen, unlockReason, watchUnlocks, notifyUnlocksChanged } from './heroUnlocksClient.js';

// The screen for a newly unlocked hero. The player has to open the hero's
// full card (all three spells) before they can carry on.
// Shown a moment after unlocks appear, so a game's Victory card is seen first.
const SHOW_AFTER_MS = 2200;

const heroByName = (name) => HEROES.find((h) => h && h.name === name) || null;
const spellName = (s) => { const d = s && s.id ? getSpellById(s.id) : null; return (d && d.name) || (s && s.name) || ''; };

export default function HeroUnlockCelebration() {
  const [queue, setQueue] = useState([]);
  const [current, setCurrent] = useState(null);
  const [stage, setStage] = useState('reveal'); // reveal | card | read
  const timerRef = useRef(null);

  const check = useCallback(() => {
    let list = [];
    try { list = pendingUnlocks(); } catch (e) { list = []; }
    setQueue(list);
  }, []);

  useEffect(() => {
    check();
    return watchUnlocks(check);
  }, [check]);

  useEffect(() => {
    if (current || !queue.length || timerRef.current) return undefined;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const next = queue[0];
      if (heroByName(next)) { setCurrent(next); setStage('reveal'); }
      else { markHeroesSeen([next]); check(); }
    }, SHOW_AFTER_MS);
    return () => { clearTimeout(timerRef.current); timerRef.current = null; };
  }, [queue, current, check]);

  const finish = () => {
    if (!current) return;
    markHeroesSeen([current]);
    setCurrent(null);
    notifyUnlocksChanged();
  };

  if (!current) return null;
  const hero = heroByName(current);
  if (!hero) return null;
  const more = Math.max(0, queue.filter((n) => n !== current).length);
  const spells = ['front', 'middle', 'back'].map((k) => hero.spells && hero.spells[k]).filter(Boolean);

  const content = (
    <div className="hu-overlay" role="dialog" aria-label={`New hero unlocked: ${hero.name}`}>
      <div className="hu-rays" aria-hidden="true" />
      <div className="hu-body">
        <div className="hu-kicker">New hero unlocked</div>
        <div className="hu-portrait">
          {hero.image ? <img src={getAssetPath(hero.image)} alt="" draggable={false} /> : null}
        </div>
        <div className="hu-name">{hero.name}</div>
        <div className="hu-reason">{unlockReason(hero.name)}</div>
        <div className="hu-spells">
          {spells.map((s, i) => <span key={i} className="hu-spell">{spellName(s)}</span>)}
        </div>
        {stage === 'read' ? (
          <>
            <div className="hu-note">{hero.name} can now be drafted.</div>
            <button type="button" className="bv-menu-btn hu-btn" onClick={finish}>
              {more ? `Continue (${more} more)` : 'Continue'}
            </button>
            <button type="button" className="lb-link hu-again" onClick={() => setStage('card')}>See the card again</button>
          </>
        ) : (
          <>
            <div className="hu-note">Read all three spells to learn how {hero.name} fights.</div>
            <button type="button" className="bv-menu-btn hu-btn hu-btn--pulse" onClick={() => setStage('card')}>See the full card</button>
          </>
        )}
      </div>
      {stage === 'card' ? <HeroCardOverlay tile={{ hero }} onClose={() => setStage('read')} /> : null}
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
