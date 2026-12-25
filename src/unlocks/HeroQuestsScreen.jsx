// Active Quests, opened from the Hero Compendium: every hero who has offered a
// quest that isn't finished yet, and a game set up for each.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HEROES } from '../heroes.js';
import getAssetPath from '../utils/assetPath';
import { HeroCardOverlay } from '../HeroCardOverlay.jsx';
import ExitButton from '../components/ExitButton.jsx';
import { questHeroes, myQuestLines, watchUnlocks, nextUnlocks } from './heroUnlocksClient.js';
import { QuestPlay } from './HeroQuest.jsx';

const heroByName = (name) => HEROES.find((h) => h && h.name === name) || null;

export default function HeroQuestsScreen({ onPlay, onMaps, onBack }) {
  const [list, setList] = useState(questHeroes);
  const [card, setCard] = useState(null);
  useEffect(() => watchUnlocks(() => setList(questHeroes())), []);
  const next = nextUnlocks(100).find((u) => u.level != null && !list.includes(u.hero));

  const screen = (
    <div className="bv-menu bv-compendium hq-screen">
      <ExitButton onClick={onBack} label="Back to Hero Compendium" />
      <h1 className="bv-menu-heading">Active Quests</h1>
      {list.length ? <div className="bv-menu-subheading hq-sub">Do it all in one game</div> : null}
      {list.map((name) => {
        const hero = heroByName(name);
        if (!hero) return null;
        return (
          <div key={name} className="hq-card">
            <button type="button" className="hq-face" onClick={() => setCard(hero)} aria-label={`See ${name}'s card`}>
              {hero.image ? <img src={getAssetPath(hero.image)} alt="" draggable={false} /> : null}
            </button>
            <div className="hq-main">
              <div className="hq-name">{name}</div>
              <ul className="hq-lines">{myQuestLines(name).map((l) => <li key={l.text}>{l.text}</li>)}</ul>
              <QuestPlay name={name} onPlay={onPlay} onMaps={onMaps} className="hq-play" />
            </div>
          </div>
        );
      })}
      {!list.length ? (
        <div className="duel-note duel-empty">{next ? `No quests right now. The next hero comes at level ${next.level}.` : 'Every hero has joined you.'}</div>
      ) : null}
      {card ? <HeroCardOverlay tile={{ hero: card }} onClose={() => setCard(null)} /> : null}
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(screen, document.body) : screen;
}
