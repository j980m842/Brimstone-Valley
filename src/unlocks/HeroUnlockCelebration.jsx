import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HEROES } from '../heroes.js';
import getAssetPath from '../utils/assetPath';
import { getSpellById } from '../spells.js';
import { HeroCardOverlay } from '../HeroCardOverlay.jsx';
import { pendingUnlocks, markHeroesSeen, unlockReason, mapUnlockReason, earnedByQuest, isBought, watchUnlocks, notifyUnlocksChanged } from './heroUnlocksClient.js';
import { MAPS } from '../../shared/maps.js';
import { QuestOffer } from './HeroQuest.jsx';
import { QUEST_WORTHY } from './questWords.js';
import { OmensPattern } from '../maps/MapBadge.jsx';

// The screen for a newly unlocked hero, and for a hero offering a quest. The player has to open the hero's
// full card (all three spells) before they can carry on.
// Shown a moment after unlocks appear, so a game's Victory card is seen first.
const SHOW_AFTER_MS = 2200;
const BOUGHT_AFTER_MS = 250; // a hero just paid for

const heroByName = (name) => HEROES.find((h) => h && h.name === name) || null;
const mapOf = (entry) => (typeof entry === 'string' && entry.startsWith('map:') ? MAPS.find((m) => m.id === entry.slice(4)) || null : null);
const questOf = (entry) => (typeof entry === 'string' && entry.startsWith('quest:') ? heroByName(entry.slice(6)) : null);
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
      if (heroByName(next) || mapOf(next) || questOf(next)) { setCurrent(next); setStage('reveal'); }
      else { markHeroesSeen([next]); check(); }
    }, isBought(queue[0]) ? BOUGHT_AFTER_MS : SHOW_AFTER_MS);
    return () => { clearTimeout(timerRef.current); timerRef.current = null; };
  }, [queue, current, check]);

  const finish = () => {
    if (!current) return;
    markHeroesSeen([current]);
    setCurrent(null);
    notifyUnlocksChanged();
  };

  if (!current) return null;
  const more = Math.max(0, queue.filter((n) => n !== current).length);
  const map = mapOf(current);
  if (map) {
    // A new battlefield: its name and rules, then Continue.
    const mapContent = (
      <div className="hu-overlay" role="dialog" aria-label={`New battlefield unlocked: ${map.name}`}>
        <div className="hu-rays" aria-hidden="true" />
        <div className="hu-body">
          <div className="hu-kicker">New battlefield unlocked</div>
          <div className={`hu-map hu-map--${map.id}`} style={map.tint ? { '--map-tint': map.tint } : null}>
            <div className="hu-map-name">{map.name}</div>
            <div className="hu-map-short">{map.short}</div>
          </div>
          <div className="hu-reason">{mapUnlockReason(map.id)}</div>
          <div className="hu-map-about">{map.about}</div>
          {map.id === 'omens' ? <div className="hu-map-pattern"><OmensPattern /></div> : null}
          {map.id === 'market' ? <div className="hu-note">Hire your team in Maps before you play it.</div> : <div className="hu-note">It can now come up when you play a rival.</div>}
          <button type="button" className="bv-menu-btn hu-btn" onClick={finish}>{more ? `Continue (${more} more)` : 'Continue'}</button>
        </div>
      </div>
    );
    return typeof document !== 'undefined' ? createPortal(mapContent, document.body) : mapContent;
  }
  const asking = questOf(current);
  if (asking) {
    // A hero this level brings: they ask for something first.
    return (
      <QuestOffer key={asking.name} hero={asking} note="All in one game. Find it any time in the Hero Compendium.">
        <button type="button" className="bv-menu-btn hu-btn" onClick={finish}>{more ? `Accept (${more} more)` : 'Accept'}</button>
      </QuestOffer>
    );
  }
  const hero = heroByName(current);
  if (!hero) return null;
  const quested = earnedByQuest(hero.name);
  const spells = ['front', 'middle', 'back'].map((k) => hero.spells && hero.spells[k]).filter(Boolean);

  const content = (
    <div className="hu-overlay" role="dialog" aria-label={`New hero unlocked: ${hero.name}`}>
      <div className="hu-rays" aria-hidden="true" />
      <div className="hu-body">
        <div className="hu-kicker">{quested ? 'Quest complete' : 'New hero unlocked'}</div>
        <div className="hu-portrait">
          {hero.image ? <img src={getAssetPath(hero.image)} alt="" draggable={false} /> : null}
        </div>
        <div className="hu-name">{hero.name}</div>
        {quested ? <div className="hu-says">“{QUEST_WORTHY}”</div> : <div className="hu-reason">{unlockReason(hero.name)}</div>}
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
