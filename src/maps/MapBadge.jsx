import React from 'react';
import { getMap, omensForRound } from '../../shared/maps.js';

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

// The map's name, shown during the draft and the battle.
export default function MapBadge({ mapId, round = null, inline = false }) {
  if (!mapId) return null;
  const map = getMap(mapId);
  return (
    <div className={`map-badge map-badge--${map.id}${inline ? ' map-badge--inline' : ''}`} title={map.about}>
      <span className="map-badge-name">{map.name}</span>
      {map.id === 'omens' && round && !inline ? <span className="map-badge-sub">Omens of round {round}</span> : null}
    </div>
  );
}
