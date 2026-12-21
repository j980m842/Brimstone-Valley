// Hero Compendium: every hero as its mini card, the way it looks in the
// draft. Tap one to see its full card. Heroes you have come first, lit up;
// the rest follow in unlock order, greyed, with what unlocks each.
import React, { useMemo, useState, useEffect } from 'react';
import { HEROES } from './heroes.js';
import { MiniTile } from './DraftBoard.jsx';
import { HeroCardOverlay } from './HeroCardOverlay.jsx';
import { createPortal } from 'react-dom';
import { unlockedHeroes, watchUnlocks } from './unlocks/heroUnlocksClient.js';
import { HERO_UNLOCKS, UNLOCK_BY_HERO } from '../shared/heroUnlocks.js';
import { COMPUTER_NAMES } from '../shared/dailyChallenges.js';

const lockNote = (name) => {
  const u = UNLOCK_BY_HERO[name];
  if (!u) return '';
  return u.rival != null ? `Beat ${COMPUTER_NAMES[u.rival]}` : `Level ${u.level}`;
};

const asTile = (hero) => ({
  hero: {
    ...hero,
    currentHealth: hero.health,
    currentEnergy: hero.energy,
    currentSpeed: hero.speed,
    currentArmor: hero.armor,
    currentSpellPower: hero.spellPower || 0,
  },
  id: `compendium-${hero.name}`,
  player: 'draft',
  index: 0,
  type: 'draft',
});

// Five cards across on a phone, more on wider screens, same size as the draft.
const cardScale = () => {
  const w = typeof window !== 'undefined' ? window.innerWidth : 800;
  return Math.max(0.6, Math.min(1.2, ((Math.min(w, 560) - 64) / 5) / 78));
};

export default function HeroCompendium({ onBack }) {
  const [have, setHave] = useState(() => unlockedHeroes());
  useEffect(() => watchUnlocks(() => setHave(unlockedHeroes())), []);
  const { mine, locked } = useMemo(() => {
    const all = HEROES.filter((h) => h && h.draftable !== false);
    const order = new Map(HERO_UNLOCKS.map((u, i) => [u.hero, i]));
    return {
      mine: all.filter((h) => have.has(h.name)).sort((a, b) => a.name.localeCompare(b.name)),
      locked: all.filter((h) => !have.has(h.name)).sort((a, b) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999)),
    };
  }, [have]);
  const [open, setOpen] = useState(null);
  const [scale, setScale] = useState(cardScale);
  useEffect(() => {
    const onResize = () => setScale(cardScale());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const screen = (
    <div className="bv-menu bv-compendium">
      <div className="bv-compendium-head">
        <button type="button" className="bv-menu-back bv-compendium-back" onClick={onBack}>‹ Back</button>
        <h1 className="bv-menu-heading bv-compendium-title">Hero Compendium</h1>
        <span className="bv-menu-back bv-compendium-back bv-compendium-spacer" aria-hidden="true">‹ Back</span>
      </div>
      <div className="bv-compendium-section">Your heroes · {mine.length}</div>
      <div className="bv-compendium-grid" style={{ '--ui-scale': scale.toFixed(3) }}>
        {mine.map((hero) => (
          <button type="button" key={hero.name} className="bv-compendium-card bv-compendium-card--mine" onClick={() => setOpen(hero)} aria-label={hero.name}>
            <MiniTile tile={asTile(hero)} />
          </button>
        ))}
      </div>
      {locked.length ? (
        <>
          <div className="bv-compendium-section bv-compendium-section--locked">Still to unlock · {locked.length}</div>
          <div className="bv-compendium-grid" style={{ '--ui-scale': scale.toFixed(3) }}>
            {locked.map((hero) => (
              <button type="button" key={hero.name} className="bv-compendium-card bv-compendium-card--locked" onClick={() => setOpen(hero)} aria-label={`${hero.name} (locked: ${lockNote(hero.name)})`}>
                <MiniTile tile={asTile(hero)} />
                <span className="bv-compendium-lock">🔒 {lockNote(hero.name)}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {open ? <HeroCardOverlay tile={{ hero: open }} onClose={() => setOpen(null)} /> : null}
    </div>
  );
  // Over the whole menu (and its Sign in button), not inside it.
  return typeof document !== 'undefined' ? createPortal(screen, document.body) : screen;
}
