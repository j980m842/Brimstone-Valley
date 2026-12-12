import React from 'react';
import { STAT_COLORS } from './HeroCardOverlay.jsx';

// The one stat layout for every hero card picture in the game. The positions
// mean something in play and must not be rearranged:
//   across the top, left to right: health, armor, speed, energy
//   down the left side, top to bottom: front, middle, back spell casts
// Place inside a position:relative box that holds the hero picture.
export default function HeroStatOverlay({ hero, size = 13 }) {
  if (!hero) return null;
  const pick = (cur, base) => (cur != null ? cur : base);
  const stats = [
    [pick(hero.currentHealth, hero.health), STAT_COLORS.health],
    [pick(hero.currentArmor, hero.armor), STAT_COLORS.armor],
    [pick(hero.currentSpeed, hero.speed), STAT_COLORS.speed],
    [pick(hero.currentEnergy, hero.energy), STAT_COLORS.energy],
  ];
  const spells = ['front', 'middle', 'back'].map(slot => [hero.spells?.[slot]?.casts || 0, STAT_COLORS[slot]]);
  const text = {
    fontSize: size,
    fontWeight: 800,
    lineHeight: 1,
    textShadow: '0 1px 0 rgba(0,0,0,0.95), 0 3px 6px rgba(0,0,0,0.65)',
  };
  return (
    <>
      <div style={{ position: 'absolute', top: 3, left: 4, right: 4, display: 'flex', justifyContent: 'space-between', zIndex: 2, pointerEvents: 'none', ...text }}>
        {stats.map(([v, c], i) => <span key={i} style={{ color: c }}>{v ?? 0}</span>)}
      </div>
      <div style={{ position: 'absolute', top: size + 8, bottom: 6, left: 4, display: 'flex', flexDirection: 'column', justifyContent: 'space-around', alignItems: 'flex-start', zIndex: 2, pointerEvents: 'none', ...text }}>
        {spells.map(([v, c], i) => <span key={i} style={{ color: c }}>{v}</span>)}
      </div>
    </>
  );
}
