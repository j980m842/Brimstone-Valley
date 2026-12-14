// Hero Compendium: every hero as its mini card, the way it looks in the
// draft. Tap one to see its full card.
import React, { useMemo, useState, useEffect } from 'react';
import { HEROES } from './heroes.js';
import { MiniTile } from './DraftBoard.jsx';
import { HeroCardOverlay } from './HeroCardOverlay.jsx';
import { createPortal } from 'react-dom';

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
  const heroes = useMemo(
    () => HEROES.filter((h) => h && h.draftable !== false).sort((a, b) => a.name.localeCompare(b.name)),
    []
  );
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
      <div className="bv-compendium-grid" style={{ '--ui-scale': scale.toFixed(3) }}>
        {heroes.map((hero) => (
          <button type="button" key={hero.name} className="bv-compendium-card" onClick={() => setOpen(hero)} aria-label={hero.name}>
            <MiniTile tile={asTile(hero)} />
          </button>
        ))}
      </div>
      {open ? <HeroCardOverlay tile={{ hero: open }} onClose={() => setOpen(null)} /> : null}
    </div>
  );
  // Over the whole menu (and its Sign in button), not inside it.
  return typeof document !== 'undefined' ? createPortal(screen, document.body) : screen;
}
