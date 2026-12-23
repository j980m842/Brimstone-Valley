import React from 'react';
import { MAPS } from '../../shared/maps.js';
import { getMarketTeam, getEnabledMaps } from './mapSettings.js';
import { unlockedMaps, mapUnlockNote } from '../unlocks/heroUnlocksClient.js';
import ExitButton from '../components/ExitButton.jsx';

// Choosing the map for a game against the computer. "Random" picks from the
// maps turned on in the Maps menu; any map can also be chosen directly.
const LOOK = { grand: 'iron', omens: 'arcane', skirmish: 'jade', queen: 'gold', market: 'bronze' };

export default function MapPick({ foeName, onPick, onOpenMaps, onBack }) {
  const team = getMarketTeam();
  const enabled = getEnabledMaps();
  const have = unlockedMaps();
  const randomNote = enabled.length && enabled.length < MAPS.length
    ? `From your ${enabled.length} map${enabled.length === 1 ? '' : 's'} turned on in Maps`
    : 'Any map';
  return (
    <div className="bv-menu foe-screen map-pick">
      <ExitButton onClick={onBack} />
      <h1 className="bv-menu-heading">Choose the Battlefield</h1>
      {foeName ? <div className="bv-menu-subheading">vs {foeName}</div> : null}
      <div className="foe-list">
        <button type="button" className="bv-menu-btn bv-menu-btn--crimson foe-btn map-pick-btn" onClick={() => onPick(null)}>
          <span className="bv-menu-btn-stack foe-text">
            <span className="foe-name">Random</span>
            <span className="bv-menu-btn-note">{randomNote}</span>
          </span>
        </button>
        {MAPS.map((m) => {
          const locked = !have.has(m.id);
          const needsTeam = !locked && m.id === 'market' && !team;
          return (
            <button
              key={m.id}
              type="button"
              aria-disabled={locked}
              className={`bv-menu-btn bv-menu-btn--${LOOK[m.id] || 'iron'} foe-btn map-pick-btn${needsTeam ? ' map-pick-btn--locked' : ''}${locked ? ' foe-btn--locked' : ''}`}
              onClick={() => (locked ? null : needsTeam ? onOpenMaps() : onPick(m.id))}
            >
              <span className="bv-menu-btn-stack foe-text">
                <span className="foe-name">{locked ? `🔒 ${m.name}` : m.name}</span>
                <span className="bv-menu-btn-note">{locked ? mapUnlockNote(m.id) : needsTeam ? 'Hire your team in Maps first (tap to open)' : m.short}</span>
              </span>
            </button>
          );
        })}
      </div>
      <button className="bv-menu-back" onClick={onBack}>← Back</button>
    </div>
  );
}
