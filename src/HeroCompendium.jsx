// Hero Compendium: every hero as its mini card, the way it looks in the
// draft. Tap one to see its full card. Heroes you have come first, lit up;
// the rest follow, greyed under a lock (their card says what unlocks them):
// heroes with a quest for the player first (a ! that opens the quest), then in
// unlock order.
import React, { useMemo, useState, useEffect } from 'react';
import { HEROES } from './heroes.js';
import { MiniTile, OpenLockIcon } from './DraftBoard.jsx';
import { HeroCardOverlay } from './HeroCardOverlay.jsx';
import { createPortal } from 'react-dom';
import { unlockedHeroes, questHeroes, watchUnlocks } from './unlocks/heroUnlocksClient.js';
import { HERO_UNLOCKS, UNLOCK_BY_HERO } from '../shared/heroUnlocks.js';
import { COMPUTER_NAMES } from '../shared/dailyChallenges.js';
import { heroGold } from '../shared/gold.js';
import { AccountBadge, BuyButton } from './gold/Gold.jsx';
import ExitButton from './components/ExitButton.jsx';
import HeroQuestsScreen from './unlocks/HeroQuestsScreen.jsx';
import { QuestOffer, QuestPlay } from './unlocks/HeroQuest.jsx';

const lockNote = (name) => {
  const u = UNLOCK_BY_HERO[name];
  if (!u) return '';
  return u.rival != null ? `Conquer ${COMPUTER_NAMES[u.rival]} to unlock` : `Reach level ${u.level} to unlock`;
};

const LockIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M4.6 7.6V5a3.4 3.4 0 0 1 6.8 0v2.6" fill="none" stroke="#fff1c4" strokeWidth="1.9" strokeLinecap="round" />
    <rect x="2.6" y="7.2" width="10.8" height="7.8" rx="1.7" fill="#ffd36b" />
    <circle cx="8" cy="11.1" r="1.4" fill="#4a3208" />
  </svg>
);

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

export default function HeroCompendium({ onBack, onPlayQuest, onMaps }) {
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
  // Heroes asking for something first.
  const quests = questHeroes().map((n) => locked.find((h) => h.name === n)).filter(Boolean);
  const waiting = locked.filter((h) => !quests.includes(h));
  const [asking, setAsking] = useState(null); // the hero whose quest is open
  const [showQuests, setShowQuests] = useState(false);
  const [open, setOpen] = useState(null);
  const [scale, setScale] = useState(cardScale);
  useEffect(() => {
    const onResize = () => setScale(cardScale());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const screen = (
    <div className="bv-menu bv-compendium">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      <div className="bv-compendium-head">
        <h1 className="bv-menu-heading bv-compendium-title">Hero Compendium</h1>
      </div>
      <AccountBadge />
      {quests.length ? (
        <button type="button" className="bv-menu-btn bv-menu-btn--ember bv-compendium-quests" onClick={() => setShowQuests(true)}>
          Active Quests
          <span className="bv-menu-badge" aria-label={`${quests.length} active`}>{quests.length}</span>
        </button>
      ) : null}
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
          <div className="bv-compendium-note"><span className="db-borrowed"><OpenLockIcon /></span> In a draft, this lock marks a hero you haven’t unlocked yet. You can still play them that game.</div>
          <div className="bv-compendium-grid" style={{ '--ui-scale': scale.toFixed(3) }}>
            {quests.map((hero) => (
              <button type="button" key={hero.name} className="bv-compendium-card bv-compendium-card--quest" onClick={() => setAsking(hero)} aria-label={`${hero.name} has a quest for you`}>
                <MiniTile tile={asTile(hero)} />
                <span className="bv-compendium-quest" aria-hidden="true">!</span>
              </button>
            ))}
            {waiting.map((hero) => (
              <button type="button" key={hero.name} className="bv-compendium-card bv-compendium-card--locked" onClick={() => setOpen(hero)} aria-label={`${hero.name} (locked: ${lockNote(hero.name)})`}>
                <MiniTile tile={asTile(hero)} />
                <span className="bv-compendium-lock"><LockIcon /></span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {asking ? (
        <QuestOffer hero={asking} note="All in one game." onClose={() => setAsking(null)}>
          <QuestPlay name={asking.name} onPlay={onPlayQuest} onMaps={onMaps} className="hu-btn" />
          <BuyButton what={{ hero: asking.name }} name={asking.name} price={heroGold(asking.name)} onBought={() => setAsking(null)} className="hu-btn" />
        </QuestOffer>
      ) : null}
      {showQuests ? <HeroQuestsScreen onPlay={onPlayQuest} onMaps={onMaps} onBack={() => setShowQuests(false)} /> : null}
      {open ? <HeroCardOverlay tile={{ hero: open }} note={have.has(open.name) ? null : lockNote(open.name)} noteIcon={<LockIcon />} action={have.has(open.name) ? null : <BuyButton what={{ hero: open.name }} name={open.name} price={heroGold(open.name)} onBought={() => setOpen(null)} />} onClose={() => setOpen(null)} /> : null}
    </div>
  );
  // Over the whole menu (and its Sign in button), not inside it.
  return typeof document !== 'undefined' ? createPortal(screen, document.body) : screen;
}
