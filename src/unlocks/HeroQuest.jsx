// One hero's quest: the screen where the hero asks for it (when it's first
// offered, and again from the Hero Compendium), and the button that plays it.
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import getAssetPath from '../utils/assetPath';
import ExitButton from '../components/ExitButton.jsx';
import { HeroCardOverlay } from '../HeroCardOverlay.jsx';
import { myQuestLines, myQuestSetup, unlockedMaps, mapUnlockNote } from './heroUnlocksClient.js';
import { getMarketTeam } from '../maps/mapSettings.js';
import { teamCost, getMap } from '../../shared/maps.js';
import { HERO_QUESTS } from '../../shared/heroQuests.js';
import { RIVAL_COUNT } from '../../shared/dailyChallenges.js';
import { QUEST_OFFER } from './questWords.js';

// A game for this quest: { mapId, levels, note, quest } (App.jsx, dailySetup).
export function gameForQuest(name) {
  const quest = myQuestSetup(name);
  const levels = [];
  for (let l = quest.rival; l <= RIVAL_COUNT; l += 1) levels.push(l);
  return { mapId: quest.mapId, levels, quest, note: `${name}'s quest: ${myQuestLines(name).map((l) => l.text).join(' · ')}` };
}

// Plays the quest, or says what has to come first.
export function QuestPlay({ name, onPlay, onMaps, className = '' }) {
  const q = HERO_QUESTS[name];
  if (q.map && !unlockedMaps().has(q.map)) {
    return <button type="button" className={`bv-menu-btn bv-menu-btn--iron ${className}`} disabled>{getMap(q.map).name}: {mapUnlockNote(q.map)}</button>;
  }
  const team = q.gold ? getMarketTeam() : null;
  if (q.gold && !(team && teamCost(team) <= q.gold)) {
    return <button type="button" className={`bv-menu-btn bv-menu-btn--tide ${className}`} onClick={onMaps}>Hire a team</button>;
  }
  return <button type="button" className={`bv-menu-btn bv-menu-btn--ember ${className}`} onClick={() => onPlay(gameForQuest(name))}>Play</button>;
}

// `children`: the buttons under the quest. onClose: adds an exit button.
export function QuestOffer({ hero, note, onClose = null, children }) {
  const [card, setCard] = useState(false);
  const content = (
    <div className="hu-overlay" role="dialog" aria-label={`${hero.name}'s quest`}>
      <div className="hu-rays" aria-hidden="true" />
      {onClose ? <ExitButton onClick={onClose} label="Back to Hero Compendium" /> : null}
      <div className="hu-body">
        <div className="hu-kicker">Hero quest</div>
        <button type="button" className="hu-portrait hu-portrait--tap" onClick={() => setCard(true)} aria-label={`See ${hero.name}'s card`}>
          {hero.image ? <img src={getAssetPath(hero.image)} alt="" draggable={false} /> : null}
        </button>
        <div className="hu-name">{hero.name}</div>
        <div className="hu-says">“{QUEST_OFFER}”</div>
        <ul className="hq-lines hu-quest">
          {myQuestLines(hero.name).map((l) => <li key={l.text}>{l.text}</li>)}
        </ul>
        <div className="hu-note">{note}</div>
        {children}
        <button type="button" className="lb-link hu-again" onClick={() => setCard(true)}>See the full card</button>
      </div>
      {card ? <HeroCardOverlay tile={{ hero }} onClose={() => setCard(false)} /> : null}
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
