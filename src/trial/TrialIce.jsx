// Trial by Ice (alpha): story screens between guided fights that grow from
// 1v1 to a full 4v4 Skirmish. The stages and words are in iceScript.js.
import React, { useEffect, useState } from 'react';
import DraftBoard from '../DraftBoard.jsx';
import BattlePhase from '../BattlePhase.jsx';
import { createOfflineSocket } from '../offline/LocalGameEngine.js';
import { makeEmptyMain } from '../../shared/gameLogic.js';
import { tileToIndex } from '../../shared/maps.js';
import { HEROES } from '../heroes.js';
import { isPhonePortraitViewport } from '../phoneLayout.js';
import getAssetPath from '../utils/assetPath.js';
import { ICE_NAME, ICE_TAG, ICE_STAGES, iceStage, iceBattleGuide, getIceStage, setIceStage, markIceDone, getIceKept, setIceKept } from './iceScript.js';

const FOE = 'super-easy';
const clone = (o) => JSON.parse(JSON.stringify(o));
const heroByName = (name) => {
  const h = HEROES.find((x) => x && x.name === name);
  return h ? clone(h) : null;
};

// A small fight's opening state: the enemy already placed, heroes kept from
// the last fight standing where you left them, the new ones to pick and
// place (one pick each, all yours).
function fightState(stage) {
  const p1Main = makeEmptyMain('player1');
  const p2Main = makeEmptyMain('player2');
  const kept = getIceKept();
  const keep = (stage.keep || []).filter((n) => stage.mine.includes(n));
  for (const name of keep) {
    let i = Number.isInteger(kept[name]) ? kept[name] : tileToIndex(2, 'player1');
    if (!p1Main[i] || p1Main[i].hero) i = p1Main.findIndex((t) => t && !t.hero);
    const hero = heroByName(name);
    if (hero && p1Main[i]) p1Main[i] = { ...p1Main[i], hero };
  }
  const toPick = stage.mine.filter((n) => !keep.includes(n));
  for (const [name, tile] of stage.enemy) {
    const i = tileToIndex(tile, 'player2');
    const hero = heroByName(name);
    if (hero && p2Main[i]) p2Main[i] = { ...p2Main[i], hero };
  }
  return {
    phase: 'draft',
    step: 0,
    roundNumber: 0,
    p1Main,
    p1Reserve: [],
    p2Main,
    p2Reserve: [],
    availableHeroes: toPick.map(heroByName).filter(Boolean),
    bans: [],
    priorityPlayer: 'player1',
    priorityDecided: true,
    gameMode: 'classic',
    mapId: 'skirmish',
    noBans: true,
    ice: {
      stage: stage.id,
      plan: toPick.map(() => ({ type: 'pick', player: 'player1' })),
      totals: { player1: stage.mine.length, player2: stage.enemy.length },
      preplaced: stage.mine.length - toPick.length,
    },
  };
}

function IceFight({ stage, onEnd }) {
  const [socket, setSocket] = useState(null);
  const [gameState, setGameState] = useState(null);
  const [phone] = useState(() => isPhonePortraitViewport());

  useEffect(() => {
    const engine = createOfflineSocket();
    engine.on('gameState', (st) => setGameState(st));
    engine._emit('connect');
    if (stage.kind === 'skirmish') engine.emit('resetGame', { mapId: 'skirmish', heroPool: stage.pool, ice: { stage: stage.id } });
    else engine.emit('setTestState', fightState(stage));
    setSocket(engine);
    return () => engine.close();
  }, [stage]);

  // Remember where your heroes stood when the battle began, so the next fight
  // can start them in the same spots.
  const battleStarted = !!gameState && gameState.phase !== 'draft';
  useEffect(() => {
    if (!battleStarted || stage.kind === 'skirmish') return;
    const spots = {};
    (gameState.p1Main || []).forEach((t, i) => { if (t && t.hero && t.hero.name) spots[t.hero.name] = i; });
    setIceKept(spots);
  }, [battleStarted]);

  if (!socket || !gameState) return null;
  if (gameState.phase === 'draft') {
    return <DraftBoard aiDifficulty={FOE} socket={socket} gameState={gameState} onForfeit={() => onEnd(null)} forfeitLabel="Leave the fight" />;
  }
  return (
    <BattlePhase
      gameState={gameState}
      socket={socket}
      aiDifficulty={FOE}
      autoPlay={true}
      disableBackgroundFastForward={true}
      guide={iceBattleGuide(stage.id, phone)}
      onGameEnd={(winner) => onEnd(winner)}
      onForfeit={() => onEnd(null)}
    />
  );
}

function IceShell({ children }) {
  return (
    <div className="ice-screen" style={{ backgroundImage: `url(${getAssetPath(encodeURI('/images/background/BSVBackground.webp'))})` }}>
      <div className="ice-screen-shade" />
      <div className="ice-card">{children}</div>
    </div>
  );
}

function Steps({ at }) {
  const fights = ICE_STAGES.filter((s) => s.kind !== 'story');
  const idx = ICE_STAGES.findIndex((s) => s.id === at);
  return (
    <div className="ice-steps">
      {fights.map((f) => {
        const fi = ICE_STAGES.indexOf(f);
        const state = fi < idx ? 'done' : (fi === idx ? 'now' : 'next');
        return <span key={f.id} className={`ice-step ice-step--${state}`}>{f.blurb}</span>;
      })}
    </div>
  );
}

export default function TrialIce({ onExit }) {
  const [stageId, setStageId] = useState(() => getIceStage());
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState(null); // after a fight: 'won' | 'lost'
  const [playing, setPlaying] = useState(false);
  const stage = iceStage(stageId) || ICE_STAGES[0];
  const index = ICE_STAGES.indexOf(stage);

  const goTo = (id) => { setIceStage(id); setStageId(id); setOutcome(null); setPlaying(false); setAttempt(0); };
  const next = () => {
    if (stage.last || index + 1 >= ICE_STAGES.length) { markIceDone(); onExit(); return; }
    goTo(ICE_STAGES[index + 1].id);
  };
  const restart = () => goTo(ICE_STAGES[0].id);

  if (stage.kind === 'story') {
    return (
      <IceShell>
        <div className="ice-title">{ICE_NAME} <span className="ice-tag">{ICE_TAG}</span></div>
        <Steps at={stage.id} />
        <p className="ice-story">{stage.text}</p>
        <div className="ice-actions">
          <button type="button" className="bv-menu-btn bv-menu-btn--tide" onClick={next}>{stage.last ? 'Finish' : 'Continue'}</button>
          <button type="button" className="bv-menu-btn bv-menu-btn-small bv-menu-btn--iron" onClick={onExit}>Leave</button>
        </div>
        {index > 0 && !stage.last ? <button type="button" className="ice-link" onClick={restart}>Start over</button> : null}
      </IceShell>
    );
  }

  if (playing) {
    return (
      <IceFight
        key={`${stage.id}-${attempt}`}
        stage={stage}
        onEnd={(winner) => { setPlaying(false); setOutcome(winner === 'player1' ? 'won' : 'lost'); }}
      />
    );
  }

  if (outcome) {
    const won = outcome === 'won';
    return (
      <IceShell>
        <div className="ice-title">{won ? 'Victory' : 'Defeat'}</div>
        <Steps at={stage.id} />
        {won ? null : <p className="ice-story">Try placing your heroes differently.</p>}
        <div className="ice-actions">
          {won
            ? <button type="button" className="bv-menu-btn bv-menu-btn--tide" onClick={next}>Continue</button>
            : <button type="button" className="bv-menu-btn bv-menu-btn--tide" onClick={() => { setAttempt(attempt + 1); setOutcome(null); setPlaying(true); }}>Try again</button>}
          <button type="button" className="bv-menu-btn bv-menu-btn-small bv-menu-btn--iron" onClick={onExit}>Leave</button>
        </div>
        {!won ? <button type="button" className="ice-link" onClick={next}>Skip this fight (alpha)</button> : null}
      </IceShell>
    );
  }

  // Before a fight.
  return (
    <IceShell>
      <div className="ice-title">{stage.title}</div>
      <Steps at={stage.id} />
      <div className="ice-lineup">
        {stage.kind === 'skirmish'
          ? <div className="ice-side"><span className="ice-side-label">Draft from</span><span>{stage.pool.join(', ')}</span></div>
          : (
            <>
              <div className="ice-side"><span className="ice-side-label">You</span><span>{stage.mine.join(', ')}</span></div>
              {stage.keep && stage.keep.length ? <div className="ice-side ice-side--kept"><span className="ice-side-label">Kept</span><span>{stage.keep.join(', ')} stays where you placed it</span></div> : null}
              <div className="ice-side ice-side--foe"><span className="ice-side-label">Foe</span><span>{stage.enemy.map(([n]) => n).join(', ')}</span></div>
            </>
          )}
      </div>
      <div className="ice-actions">
        <button type="button" className="bv-menu-btn bv-menu-btn--gold" onClick={() => setPlaying(true)}>Fight</button>
        <button type="button" className="bv-menu-btn bv-menu-btn-small bv-menu-btn--iron" onClick={onExit}>Leave</button>
      </div>
      <button type="button" className="ice-link" onClick={restart}>Start over</button>
    </IceShell>
  );
}
