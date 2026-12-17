import React, { useEffect, useRef, useState } from 'react';
import BattlePhase from '../BattlePhase';
import LocalGameEngine from '../offline/LocalGameEngine.js';
import { computerById } from '../ai/computers.js';
import { prepareSimStart, SIM_MOVE_MS, SIM_SPEED, SIM_PLAY_SPEED } from './simStart.js';

export default function ForfeitSim({ startState, level, userSide = 'p1', matchPlayers = null, onDone }) {
  const [gameState, setGameState] = useState(null);
  const [failed, setFailed] = useState(false);
  const engineRef = useRef(null);
  const levelName = (computerById(level) || {}).name || 'The computer';

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const s = await prepareSimStart(startState, level);
        if (!live) return;
        const engine = new LocalGameEngine({ stepGapMs: 0 });
        engineRef.current = engine;
        engine.on('gameState', (gs) => { if (live) setGameState(gs); });
        engine.resume(s);
      } catch (e) {
        console.error('[ForfeitSim] could not start', e);
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; if (engineRef.current) engineRef.current.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return (
      <div className="bv-menu duel-screen" style={{ justifyContent: 'center' }}>
        <div className="duel-note">Couldn’t play out the rest of this game.</div>
        <button type="button" className="bv-menu-btn" onClick={onDone}>Continue</button>
      </div>
    );
  }
  if (!gameState) {
    return (
      <div className="bv-menu duel-screen" style={{ justifyContent: 'center' }}>
        <div className="duel-note">{startState && startState.phase === 'draft' ? 'Finishing the draft…' : 'Playing out the rest of the game…'}</div>
        <div className="sim-sub">{levelName} plays both sides</div>
      </div>
    );
  }
  return (
    <>
      <BattlePhase
        gameState={gameState}
        socket={engineRef.current}
        onGameEnd={onDone}
        aiDifficulty={level}
        autoPlay={true}
        localSide={userSide === 'p2' ? 'p2' : null}
        matchPlayers={matchPlayers}
        battleSpeedMultiplier={SIM_SPEED}
        disableBackgroundFastForward={true}
        resultMode="forfeitSim"
        simulation={{ level, levelName, moveTimeMs: SIM_MOVE_MS, playSpeed: SIM_PLAY_SPEED, onLeave: onDone }}
      />
    </>
  );
}
