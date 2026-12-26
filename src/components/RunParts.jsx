// Shared pages and pieces for the two run modes (Tower and Relic Hunt), built
// from the same parts as the rest of the game: the main-menu frames, the mini
// hero cards from the draft, and a team board laid out like the battle's.
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MiniTile } from '../DraftBoard.jsx';
import { HeroCardOverlay, useLongPress } from '../HeroCardOverlay.jsx';
import { AUGMENTS } from '../tower/augments.js';
import { usePhonePortrait, portraitTileOrder } from '../phoneLayout.js';
import ExitButton from './ExitButton.jsx';

const ShowCard = createContext(() => {});
const CARD_PX = 78; // MiniTile's width at --ui-scale 1

function useScreen() {
  const read = () => (typeof window === 'undefined' ? { w: 1000, h: 800 } : { w: window.innerWidth, h: window.innerHeight });
  const [screen, setScreen] = useState(read);
  useEffect(() => {
    const on = () => setScreen(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // A phone held sideways shows two panels side by side (RunSplit).
  const sideways = screen.w > screen.h && screen.h <= 500;
  return { ...screen, w: sideways ? screen.w / 2 : screen.w, sideways };
}

export function augmentText(entry) {
  const def = AUGMENTS[entry?.augmentId];
  const value = entry?.rolledValue;
  return {
    name: def?.name || entry?.augmentId || 'Augment',
    tier: def?.tier || 'common',
    description: def?.description ? def.description.replace('{value}', value != null ? value : '') : '',
  };
}

const asTile = (hero, augments) => ({
  hero: {
    ...hero,
    currentHealth: hero.health,
    currentEnergy: hero.energy,
    currentSpeed: hero.speed,
    currentArmor: hero.armor,
    currentSpellPower: hero.spellPower || 0,
    ...(augments && augments.length ? { _towerAugments: augments.map(augmentText) } : {}),
  },
});

// mode: 'tower' | 'hunt'. `center` is for short pages (results, loading).
export function RunScreen({ mode, title, lead, onExit = null, exitLabel = 'Back', center = false, children }) {
  const [card, setCard] = useState(null);
  return (
    <ShowCard.Provider value={setCard}>
      <div className={`bv-menu run-screen run-screen--${mode}${center ? ' run-screen--center' : ''}`}>
        {onExit ? <ExitButton onClick={onExit} label={exitLabel} /> : null}
        {title ? <h1 className="bv-menu-heading run-title">{title}</h1> : null}
        {lead ? <div className="run-lead">{lead}</div> : null}
        {children}
      </div>
      {card ? <HeroCardOverlay tile={card} onClose={() => setCard(null)} /> : null}
    </ShowCard.Provider>
  );
}

export function RunPanel({ title, children, className = '' }) {
  return (
    <section className={`ach-panel run-panel ${className}`}>
      {title ? <h2 className="run-panel-title">{title}</h2> : null}
      {children}
    </section>
  );
}

// Two panels: one above the other, or side by side on a phone held sideways.
export function RunSplit({ children }) {
  return <div className="run-split">{children}</div>;
}

// The page's buttons, kept at the bottom of the screen however long the page is.
export function RunActions({ children }) {
  return <div className="run-actions">{children}</div>;
}

export function RunButton({ quiet = false, className = '', ...rest }) {
  return <button type="button" className={`bv-menu-btn run-btn${quiet ? ' bv-menu-btn--iron' : ''} ${className}`} {...rest} />;
}

export function RunStats({ stats }) {
  return (
    <div className="run-stats">
      {stats.map(([value, label]) => <div key={label}><b>{value}</b><span>{label}</span></div>)}
    </div>
  );
}

// Drawn over the whole page, wherever in it the question was asked.
export function RunConfirm({ title, text, yes, no = 'Cancel', onYes, onNo }) {
  return createPortal(
    <div className="ach-overlay run-confirm" role="dialog" aria-label={title} onClick={(e) => { e.stopPropagation(); onNo(); }}>
      <div className="ach-card" onClick={(e) => e.stopPropagation()}>
        <h2 className="run-panel-title">{title}</h2>
        <p className="run-text">{text}</p>
        <div className="ach-card-actions">
          <button type="button" className="bv-menu-btn bv-menu-btn--iron ach-card-btn" onClick={onNo}>{no}</button>
          <button type="button" className="bv-menu-btn bv-menu-btn--ember ach-card-btn" onClick={onYes}>{yes}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Keyboard and tap handling for the things below that can also be dragged
// (a real <button> can't be dragged in every browser).
const tapProps = (onClick) => (onClick ? {
  role: 'button',
  tabIndex: 0,
  onClick,
  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(e); } },
} : {});

export function HeroRow({ children }) {
  const { w } = useScreen();
  const px = Math.max(56, Math.min(92, (Math.min(w, 620) - 92) / 5));
  return <div className="run-heroes" style={{ '--card-px': `${px}px`, '--ui-scale': (px / CARD_PX).toFixed(3) }}>{children}</div>;
}

// One hero as its mini card. Hold it to read the full card; with nothing else
// to do on a tap, a tap opens the card too.
export function HeroPick({ hero, augments = null, picked = false, dim = false, tag = null, onClick = null, dnd = null }) {
  const show = useContext(ShowCard);
  const phone = usePhonePortrait();
  const open = () => show(asTile(hero, augments));
  const hold = useLongPress(open);
  if (!hero) return null;
  return (
    <div className={`run-hero${picked ? ' run-hero--picked' : ''}${dim ? ' run-hero--dim' : ''}`}>
      <div className="run-hero-card" aria-label={hero.name} aria-pressed={onClick ? picked : undefined} {...hold} {...tapProps(onClick || open)} {...(dnd || {})} draggable={!!(dnd && dnd.draggable && !phone)}>
        <MiniTile tile={asTile(hero, augments)} />
      </div>
      {tag ? <div className="run-hero-tag">{tag}</div> : null}
    </div>
  );
}

function Slot({ cell }) {
  const { hero = null, augments = null, lit = false, picked = false, onClick, dnd = null } = cell;
  const show = useContext(ShowCard);
  const phone = usePhonePortrait();
  const hold = useLongPress(() => { if (hero) show(asTile(hero, augments)); });
  return (
    <div
      className={`run-slot${hero ? ' run-slot--full' : ''}${lit ? ' run-slot--lit' : ''}${picked ? ' run-slot--picked' : ''}`}
      aria-label={hero ? hero.name : 'Empty tile'}
      {...hold}
      {...tapProps(onClick)}
      {...(dnd || {})}
      draggable={!!(dnd && dnd.draggable && !phone)}
    >
      {hero ? <MiniTile tile={asTile(hero, augments)} /> : null}
    </div>
  );
}

// The team as it stands in battle: on a wide screen facing right with the
// reserve behind, on a phone facing up with the reserve at the side.
// `cells` holds the nine board tiles in board order, `reserve` the two behind.
export function PartyBoard({ cells, reserve }) {
  const phone = usePhonePortrait();
  const { w, h, sideways } = useScreen();
  const px = Math.max(sideways ? 40 : 48, Math.min(phone ? 84 : 92, (Math.min(w, 560) - 92) / 4, sideways ? (h - 206) / 3 : (phone ? (h - 455) / 3 : Infinity)));
  const order = useMemo(() => (phone ? portraitTileOrder(false) : [0, 1, 2, 3, 4, 5, 6, 7, 8]), [phone]);
  const rows = phone ? ['Front', 'Middle', 'Back'] : ['Back', 'Middle', 'Front'];
  return (
    <div className={`run-board${phone ? ' run-board--phone' : ''}`} style={{ '--slot': `${px}px`, '--ui-scale': (px / CARD_PX).toFixed(3) }}>
      <div className="run-board-main">
        <div className="run-board-rows">{rows.map((r) => <span key={r}>{r}</span>)}</div>
        <div className="run-board-grid">{order.map((i) => <Slot key={i} cell={cells[i] || {}} />)}</div>
      </div>
      <div className="run-board-reserve">
        <div className="run-board-label">Reserve</div>
        {[0, 1].map((i) => <Slot key={i} cell={reserve[i] || {}} />)}
      </div>
    </div>
  );
}

// An augment or relic to choose. Leave `tier` out for relics.
export function BoonCard({ name, tier = null, text, picked, onClick }) {
  return (
    <button type="button" className={`run-boon${tier ? ` run-tier--${tier}` : ''}${picked ? ' run-boon--picked' : ''}`} aria-pressed={picked} onClick={onClick}>
      <span className="run-boon-name">{name}</span>
      {tier ? <span className="run-boon-tier">{tier}</span> : null}
      <span className="run-boon-text">{text}</span>
    </button>
  );
}

// What a hero already carries, one line each.
export function AugmentList({ augments, onRemove = null, empty = null }) {
  const [asking, setAsking] = useState(null);
  if (!augments || !augments.length) return empty ? <div className="run-note">{empty}</div> : null;
  return (
    <div className="run-augs">
      {augments.map((entry, i) => {
        const a = augmentText(entry);
        return (
          <div key={i} className={`run-aug run-tier--${a.tier}`}>
            <span><b>{a.name}</b> {a.description}</span>
            {onRemove ? <button type="button" className="run-aug-x" aria-label={`Remove ${a.name}`} title="Remove augment" onClick={(e) => { e.stopPropagation(); setAsking(i); }}>✕</button> : null}
          </div>
        );
      })}
      {asking != null && augments[asking] ? (
        <RunConfirm
          title="Remove Augment?"
          text={`${augmentText(augments[asking]).name} will be gone for good.`}
          yes="Remove"
          onYes={() => { const i = asking; setAsking(null); onRemove(i); }}
          onNo={() => setAsking(null)}
        />
      ) : null}
    </div>
  );
}

export const HOLD_HINT = 'Hold any hero to read their card.';
