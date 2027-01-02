import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getMap, omensForRound, OMENS_PATTERN, MARKET_BUDGET, MARKET_TEAM_SIZE, MIN_PRICE, MAX_PRICE, goldText } from '../../shared/maps.js';
import ExitButton from '../components/ExitButton.jsx';

// The curse mark: a plain purple dagger (the blessing is a gold star).
export const CurseDagger = () => (
  <svg className="omen-dagger" viewBox="0 0 24 24" aria-hidden="true"><path transform="rotate(40 12 12)" d="M12 26 9.9 20.5V7h4.2v13.5zM5.4 4.6h13.2v2.2H5.4zM10.9 0h2.2v4.6h-2.2zM12-3.2a1.9 1.9 0 0 1 0 3.8a1.9 1.9 0 0 1 0-3.8z" /></svg>
);

// Shrine of Omens tile classes: this round's Blessing / Curse glow, next
// round's are lightly shaded.
export function omenClass(side, index, round) {
  const now = omensForRound(round)[side];
  const next = omensForRound(round + 1)[side];
  if (!now || !next) return '';
  const cls = [];
  if (now.blessing === index) cls.push('omen-blessing');
  else if (now.curse === index) cls.push('omen-curse');
  if (next.blessing === index) cls.push('omen-next-blessing');
  else if (next.curse === index) cls.push('omen-next-curse');
  return cls.join(' ');
}

// The 15-round Omens pattern (tile numbers). `round` highlights that round.
export function OmensPattern({ round = null }) {
  const at = round ? ((round - 1) % OMENS_PATTERN.length) : -1;
  return (
    <div className="maps-omens">
      {OMENS_PATTERN.map(([b, c], i) => (
        <div key={i} className={`maps-omens-round${i === at ? ' maps-omens-round--now' : ''}`}>
          <span className="maps-omens-num">{i + 1}</span>
          <span className="maps-omens-b" title="Blessing tile">✦{b}</span>
          <span className="maps-omens-c" title="Curse tile"><CurseDagger />{c}</span>
        </div>
      ))}
    </div>
  );
}

// Extra rules for each map, shown when you tap its name in a game.
const DETAILS = {
  grand: [
    'Draft 7 heroes each: 5 on the board and 2 in reserve.',
    'Before every pick, the other player bans a hero.',
    'Defeat every enemy hero to win.',
  ],
  omens: [
    '✦ Blessing: +2 Spell Power for the round.',
    '† Curse: −2 Spell Power and −2 Armor for the round (Armor can’t go below 0).',
    'Glowing tiles are this round’s. Lightly shaded tiles are next round’s, so you can move onto (or off) them.',
    'These are map effects: they take the hero’s first effect slot, count toward the 4-effect limit, and spells can’t remove them.',
    'Tile numbers count 1–3 in your front row, 4–6 in the middle and 7–9 in the back. The pattern repeats after round 15.',
  ],
  skirmish: [
    'Draft 4 heroes each, with bans as usual.',
    'There are no reserve tiles, so there are no heroes waiting to come in.',
    'Defeat every enemy hero to win.',
  ],
  queen: [
    'Each side starts with a Queen on the center tile, with Armor Up (+2 Armor).',
    'Draft 4 more heroes each, with bans as usual. No reserves.',
    'The first side to kill the other Queen wins, even if other heroes are still standing.',
  ],
  market: [
    `Each player hires a team of ${MARKET_TEAM_SIZE} in the Maps menu with ${goldText(MARKET_BUDGET)} gold. Heroes cost ${goldText(MIN_PRICE)}–${goldText(MAX_PRICE)} gold, based on how strong they are.`,
    'There is no draft and no bans: you take turns placing your own heroes in the usual draft order.',
    'Both sides can have the same hero.',
    'Defeat every enemy hero to win.',
  ],
};

function MapRules({ map, round, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const now = map.id === 'omens' && round ? OMENS_PATTERN[(round - 1) % OMENS_PATTERN.length] : null;
  const next = map.id === 'omens' && round ? OMENS_PATTERN[round % OMENS_PATTERN.length] : null;
  return createPortal(
    <div className="ach-overlay" onClick={onClose} role="dialog" aria-label={`${map.name} rules`}>
      <div className="ach-card map-rules" onClick={(e) => e.stopPropagation()}>
        <ExitButton sheet onClick={onClose} label="Close" />
        <div className="map-rules-name">{map.name}</div>
        <div className="map-rules-short">{map.short}</div>
        <ul className="map-rules-list">
          {(DETAILS[map.id] || [map.about]).map((line, i) => (
            <li key={i}>{line[0] === '✦' ? <><span className="maps-omens-b">✦</span>{line.slice(1)}</> : line[0] === '†' ? <><span className="maps-omens-c"><CurseDagger /></span>{line.slice(1)}</> : line}</li>
          ))}
        </ul>
        {now ? (
          <div className="map-rules-now">
            Round {round}: <span className="maps-omens-b">✦ tile {now[0]}</span> · <span className="maps-omens-c"><CurseDagger /> tile {now[1]}</span>
            <span className="map-rules-next"> — next round: <span className="maps-omens-b">✦ {next[0]}</span> · <span className="maps-omens-c"><CurseDagger /> {next[1]}</span></span>
          </div>
        ) : null}
        {map.id === 'omens' ? <OmensPattern round={round} /> : null}
        <button type="button" className="bv-menu-btn bv-menu-btn--bronze maps-btn" onClick={onClose}>Got it</button>
      </div>
    </div>,
    document.body
  );
}

// The map's name, shown during the draft and the battle. Tap it for the rules.
export default function MapBadge({ mapId, round = null, inline = false }) {
  const [open, setOpen] = useState(false);
  if (!mapId) return null;
  const map = getMap(mapId);
  return (
    <>
      <button
        type="button"
        className={`map-badge map-badge--${map.id}${inline ? ' map-badge--inline' : ''}`}
        title="Tap for this map's rules"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
      >
        <span className="map-badge-name">{map.name} <span className="map-badge-info">ⓘ</span></span>
        {map.id === 'omens' && round && !inline ? <span className="map-badge-sub">Omens of round {round}</span> : null}
      </button>
      {open ? <MapRules map={map} round={round} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

// The same name plate for battles that aren't on a map: a Tower level or a
// stop on a Relic Hunt expedition.
export function ModeBadge({ name, sub = null, inline = false }) {
  return (
    <div className={`map-badge map-badge--mode${inline ? ' map-badge--inline' : ''}`}>
      <span className="map-badge-name">{name}{inline && sub ? ` · ${sub}` : ''}</span>
      {sub && !inline ? <span className="map-badge-sub">{sub}</span> : null}
    </div>
  );
}
