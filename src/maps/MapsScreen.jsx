import React, { useEffect, useMemo, useState } from 'react';
import { OmensPattern } from './MapBadge.jsx';
import { MAPS, getMap, OMENS_PATTERN, MARKET_BUDGET, MARKET_TEAM_SIZE, priceOf, teamCost, checkMarketTeam, goldText, cheapestFill } from '../../shared/maps.js';
import { HEROES } from '../heroes.js';
import getAssetPath from '../utils/assetPath';
import { unlockedHeroList, unlockedMaps, mapUnlockNote } from '../unlocks/heroUnlocksClient.js';
import { MiniTile } from '../DraftBoard.jsx';
import { getEnabledMaps, setMapEnabled, getMarketTeam, setMarketTeam, savedMarketTeamProblem, fallbackMapId, MAPS_EVENT } from './mapSettings.js';
import ExitButton from '../components/ExitButton.jsx';

// Players hire from the heroes they've unlocked.
const heroList = () => unlockedHeroList();

// The 15-round Omens pattern as a small table, so players can learn it.

function MarketBuilder({ onDone }) {
  const [team, setTeam] = useState(() => getMarketTeam() || []);
  const [sort, setSort] = useState('price');
  const cost = teamCost(team);
  const check = checkMarketTeam(team);
  const heroes = useMemo(() => {
    const list = heroList();
    return sort === 'name'
      ? list.slice().sort((a, b) => a.name.localeCompare(b.name))
      : list.slice().sort((a, b) => priceOf(b.name) - priceOf(a.name) || a.name.localeCompare(b.name));
  }, [sort]);
  const toggle = (name) => {
    if (team.includes(name)) setTeam(team.filter((n) => n !== name));
    else if (team.length < MARKET_TEAM_SIZE) setTeam([...team, name]);
  };
  // Heroes still for hire, to tell which ones leave enough gold for a full team.
  const free = heroes.map((h) => h.name).filter((n) => !team.includes(n));
  const save = () => { setMarketTeam(team); onDone(); };

  return (
    <div className="maps-market">
      <div className="maps-market-top">
        <div className={`maps-gold${cost > MARKET_BUDGET ? ' maps-gold--over' : ''}`}>{goldText(cost)} / {goldText(MARKET_BUDGET)} gold</div>
        <div className="maps-count">{team.length} / {MARKET_TEAM_SIZE} heroes</div>
        <button type="button" className="lb-link" onClick={() => setSort(sort === 'price' ? 'name' : 'price')}>Sort by {sort === 'price' ? 'name' : 'price'}</button>
      </div>
      <div className="maps-market-team">
        {Array.from({ length: MARKET_TEAM_SIZE }).map((_, i) => {
          const name = team[i];
          const hero = name && HEROES.find((h) => h.name === name);
          return (
            <button key={i} type="button" className={`maps-slot${name ? ' maps-slot--full' : ''}`} onClick={() => name && toggle(name)} title={name ? `Remove ${name}` : 'Empty'}>
              {hero && hero.image ? <img src={getAssetPath(hero.image)} alt="" /> : null}
              {name ? <span className="maps-price">{goldText(priceOf(name))}</span> : null}
            </button>
          );
        })}
      </div>
      <div className="maps-market-grid">
        {heroes.map((h) => {
          const picked = team.includes(h.name);
          const tooMuch = !picked && (team.length >= MARKET_TEAM_SIZE || cost + priceOf(h.name) + cheapestFill(free.filter((n) => n !== h.name), MARKET_TEAM_SIZE - team.length - 1) > MARKET_BUDGET);
          return (
            <button key={h.name} type="button" className={`maps-hero${picked ? ' maps-hero--picked' : ''}${tooMuch ? ' maps-hero--dim' : ''}`} onClick={() => toggle(h.name)}>
              {h.image ? <img src={getAssetPath(h.image)} alt="" loading="lazy" /> : null}
              <span className="maps-hero-name">{h.name}</span>
              <span className="maps-price">{goldText(priceOf(h.name))}</span>
            </button>
          );
        })}
      </div>
      <div className="maps-market-actions">
        <button type="button" className="bv-menu-btn bv-menu-btn--bronze maps-btn" disabled={!check.ok} onClick={save}>{check.ok ? 'Save team' : check.error}</button>
        <button type="button" className="bv-menu-btn bv-menu-btn--iron maps-btn" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

export default function MapsScreen({ onBack, backLabel = '← Back to Main Menu' }) {
  const [enabled, setEnabled] = useState(getEnabledMaps);
  const have = unlockedMaps();
  const [team, setTeam] = useState(getMarketTeam);
  const [building, setBuilding] = useState(false);
  useEffect(() => {
    const on = () => { setEnabled(getEnabledMaps()); setTeam(getMarketTeam()); };
    window.addEventListener(MAPS_EVENT, on);
    return () => window.removeEventListener(MAPS_EVENT, on);
  }, []);

  if (building) {
    return (
      <div className="bv-menu duel-screen maps-screen">
        <ExitButton onClick={() => setBuilding(false)} label="Cancel" />
        <h1 className="bv-menu-heading">Mercenary Market</h1>
        <div className="lb-small maps-note">Hire {MARKET_TEAM_SIZE} heroes with {goldText(MARKET_BUDGET)} gold. Tap a hero to hire or dismiss them.</div>
        <MarketBuilder onDone={() => setBuilding(false)} />
      </div>
    );
  }

  return (
    <div className="bv-menu duel-screen maps-screen">
      <ExitButton onClick={onBack} label={backLabel.replace('← ', '')} />
      <h1 className="bv-menu-heading">Maps</h1>
      <div className="lb-small maps-note">When you choose Random for a game against a rival, it picks from the maps turned on here. New maps unlock as you level up and beat rivals.</div>
      {MAPS.map((m) => {
        const on = enabled.includes(m.id);
        if (!have.has(m.id)) {
          return (
            <div key={m.id} className={`maps-card maps-card--${m.id} maps-card--off maps-card--locked`} style={m.tint ? { '--map-tint': m.tint } : null}>
              <div className="maps-card-top">
                <h2 className="maps-card-name">🔒 {m.name}</h2>
              </div>
              <div className="maps-card-short">{m.short}</div>
              <div className="maps-card-lock">{mapUnlockNote(m.id)}</div>
            </div>
          );
        }

        return (
          <div key={m.id} className={`maps-card maps-card--${m.id}${on ? '' : ' maps-card--off'}`} style={m.tint ? { '--map-tint': m.tint } : null}>
            <div className="maps-card-top">
              <h2 className="maps-card-name">{m.name}</h2>
              <label className="maps-toggle">
                <input type="checkbox" checked={on} onChange={(e) => setMapEnabled(m.id, e.target.checked)} />
                <span>{on ? 'On' : 'Off'}</span>
              </label>
            </div>
            <div className="maps-card-short">{m.short}</div>
            <div className="maps-card-about">{m.about}</div>
            {m.id === 'omens' ? <OmensPattern /> : null}
            {m.id === 'market' ? (
              <div className="maps-market-summary">
                {team ? (
                  <>
                    <span>Your team ({goldText(teamCost(team))} gold):</span>
                    <div className="maps-team-cards">
                      {team.map((name) => {
                        const hero = HEROES.find((h) => h.name === name);
                        return hero ? (
                          <div key={name} className="maps-team-card" title={name}>
                            <MiniTile tile={{ hero }} />
                            <span className="maps-team-card-name">{name}</span>
                            <span className="maps-team-card-price">{goldText(priceOf(name))} gold</span>
                          </div>
                        ) : null;
                      })}
                    </div>
                  </>
                ) : <span className="maps-warn">{savedMarketTeamProblem() || 'Hire a team to play this map. Until then it won’t come up against rivals.'}</span>}
                <button type="button" className="bv-menu-btn bv-menu-btn--bronze maps-btn" onClick={() => setBuilding(true)}>{team ? 'Change team' : 'Hire your team'}</button>
              </div>
            ) : null}
          </div>
        );
      })}
      {enabled.length === 0 ? <div className="bv-menu-panel duel-panel duel-note">With every map off, Random uses {getMap(fallbackMapId()).name}.</div> : null}
      <button className="bv-menu-back" onClick={onBack}>{backLabel}</button>
    </div>
  );
}
