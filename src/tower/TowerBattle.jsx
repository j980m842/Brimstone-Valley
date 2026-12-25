// src/tower/TowerBattle.jsx
// Battle wrapper for Tower of Shattered Champions mode

import React, { useState, useCallback, useEffect, useRef } from 'react';
import BattlePhase from '../BattlePhase.jsx';
import { HEROES } from '../heroes.js';
import { stripBackgroundFromImageData, BG_TRANSPARENCY_TOLERANCE } from '../animations/utils.js';
import { usePhonePortrait } from '../phoneLayout.js';
import { createRunSocket, openRunBattle, startRunBattle, clearRunBattle } from '../offline/runBattle.js';
import { makeEmptyMain, makeReserve } from '../../shared/gameLogic.js';
import { towerPositionToIndex, indexToRow } from '../targeting.js';
import { 
  generateEnemyTeam, 
  generateBossLevel, 
  getPlayerHeroesForBattle,
  generateAugmentChoices,
  advanceLevel,
  completeLevel,
  finishTower,
  noteTowerBattle,
  TOWER_LEVELS,
  TOWER_BOSSES,
  saveTowerRun,
  clearTowerRun,
  loseTowerLife,
  TOWER_MAX_LIVES,
  isBossLevel,
  registerBossSpells
} from './towerState.js';
import { SPELLS } from '../spells.js';
import getAssetPath from '../utils/assetPath.js';
import TowerAugmentChoice from './TowerAugmentChoice.jsx';
import { fillBossBoard } from './bossMinions.js';
import TowerRecruitChoice from './TowerRecruitChoice.jsx';
import { RunScreen, RunPanel, RunButton, RunStats } from '../components/RunParts.jsx';

const keyedDialogueSpriteCache = new Map();
const TOWER_AI_DIFFICULTY = 'easy-plus';

function ChromaKeyImage({ src, alt, className, style, enabled = false, tolerance = BG_TRANSPARENCY_TOLERANCE }) {
  const rawSrc = getAssetPath(encodeURI(src || ''));
  const [resolvedSrc, setResolvedSrc] = useState(rawSrc);

  useEffect(() => {
    if (!rawSrc) {
      setResolvedSrc(rawSrc);
      return;
    }
    if (!enabled) {
      setResolvedSrc(rawSrc);
      return;
    }

    const cacheKey = `${rawSrc}::${tolerance}`;
    const cached = keyedDialogueSpriteCache.get(cacheKey);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = rawSrc;
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        stripBackgroundFromImageData(imageData, tolerance);
        ctx.putImageData(imageData, 0, 0);
        const keyedDataUrl = canvas.toDataURL('image/png');
        keyedDialogueSpriteCache.set(cacheKey, keyedDataUrl);
        if (!cancelled) setResolvedSrc(keyedDataUrl);
      } catch (e) {
        if (!cancelled) setResolvedSrc(rawSrc);
      }
    };
    img.onerror = () => {
      if (!cancelled) setResolvedSrc(rawSrc);
    };

    return () => {
      cancelled = true;
    };
  }, [rawSrc, enabled, tolerance]);

  return <img className={className} src={resolvedSrc} alt={alt} style={style} />;
}

const styles = {
  container: {
    minHeight: '100vh',
    backgroundColor: '#0d0015',
    backgroundImage: `url(${getAssetPath('/images/background/TowerBackground.webp')})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat'
  }
};

// Battle phases
const PHASE = {
  PRE_BATTLE: 'pre_battle',
  PRE_BATTLE_DIALOGUE: 'pre_battle_dialogue',
  BATTLE: 'battle',
  AUGMENT_CHOICE: 'augment_choice',
  RECRUIT_CHOICE: 'recruit_choice',
  VICTORY: 'victory',
  DEFEAT: 'defeat',
  DRAW: 'draw',
  TOWER_COMPLETE: 'tower_complete'
};

export default function TowerBattle({ runState: initialRunState, onExit, onRunStateChange }) {
  const [phase, setPhase] = useState(() => (
    (Array.isArray(initialRunState?.pendingAugmentChoice) && initialRunState.pendingAugmentChoice.length > 0)
      ? PHASE.AUGMENT_CHOICE
      : (initialRunState?.pendingRecruitChoice ? PHASE.RECRUIT_CHOICE : PHASE.PRE_BATTLE)
  ));
  const [runState, setRunState] = useState(initialRunState);
  const [battleData, setBattleData] = useState(null);
  const [socket, setSocket] = useState(null);
  const [gameState, setGameState] = useState(null);
  const socketRef = useRef(null);
  const battleEndHandledRef = useRef(false);
  const battleEndTimerRef = useRef(null);
  const phoneLayout = usePhonePortrait();
  const [logKey, setLogKey] = useState(null);
  const pendingBattleStateRef = useRef(null);
  const [preBattleDialogueIndex, setPreBattleDialogueIndex] = useState(0);
  const [preBattleDialogueActive, setPreBattleDialogueActive] = useState(false);
  const [preBattleTypedText, setPreBattleTypedText] = useState('');

  const getActivePreBattleDialogue = () => {
    if (Array.isArray(battleData?.fixedBattle?.dialogue) && battleData.fixedBattle.dialogue.length > 0) {
      return battleData.fixedBattle.dialogue;
    }
    if (Array.isArray(battleData?.bossDialogue) && battleData.bossDialogue.length > 0) {
      return battleData.bossDialogue;
    }
    return [];
  };

  // Ensure boss spells are registered in the global spell registry
  useEffect(() => {
    try { registerBossSpells(SPELLS); } catch (e) {}
  }, []);

  // Create local socket for battle
  useEffect(() => {
    const localSocket = createRunSocket('tower');
    socketRef.current = localSocket;
    setSocket(localSocket);

    localSocket.on('gameState', (state) => {
      
      setGameState(state);
    });

    return () => {
      if (localSocket) {
        localSocket.close();
      }
    };
  }, []);

  // Detect game over from gameState and auto-advance
  useEffect(() => {
    if (phase !== PHASE.BATTLE || battleEndHandledRef.current) return;
    if (!gameState || !gameState.lastAction) return;
    
    const lastAction = gameState.lastAction;
    const winner = lastAction.winner || (lastAction.type === 'gameEnd' ? lastAction.winner : null);
    
    if (winner) {
      battleEndHandledRef.current = true;
      // Small delay to let player see the final state
      battleEndTimerRef.current = setTimeout(() => handleBattleEnd(winner), 2000);
    }
  }, [gameState, phase]);

  // Left during that delay: the result is saved and counts on the way back in.
  useEffect(() => () => clearTimeout(battleEndTimerRef.current), []);

  // Reset battleEndHandled when starting a new battle
  useEffect(() => {
    if (phase === PHASE.PRE_BATTLE) {
      battleEndHandledRef.current = false;
    }
  }, [phase]);

  useEffect(() => {
    if (onRunStateChange) {
      onRunStateChange(runState);
    }
  }, [runState, onRunStateChange]);

  // Setup battle when entering pre-battle phase and socket is ready
  useEffect(() => {
    if (phase === PHASE.PRE_BATTLE && socket && runState) {
      prepareBattle();
    }
  }, [phase, socket, runState]);

  const prepareBattle = () => {
    if (!socket) return;
    setGameState(null);
    
    const level = runState.currentLevel;
    const isBoss = isBossLevel(level);
    const battleId = `${runState.startedAt}:${level}`;

    // This level's battle was already under way: carry on with it.
    const open = openRunBattle('tower', battleId);
    if (open) {
      setBattleData(open.data.battleData);
      setLogKey(open.logKey);
      if (open.winner) {
        battleEndHandledRef.current = true;
        handleBattleEnd(open.winner, open.data.battleData);
        return;
      }
      if (open.state) {
        socket.resume(open.state);
        setPhase(PHASE.BATTLE);
        return;
      }
    }

    const applyTowerEffectsToTile = (tile) => {
      if (!tile || !tile.hero) return;
      const towerEffects = tile.hero._towerEffects;
      if (!Array.isArray(towerEffects) || towerEffects.length === 0) return;

      const basePassives = (tile.hero && Array.isArray(tile.hero.passives))
        ? tile.hero.passives.map(e => (e ? { ...e } : e))
        : [];

      if (!tile._passives) {
        tile._passives = basePassives.filter(Boolean);
      }

      towerEffects.forEach(effect => {
        if (!effect) return;
        const cloned = { ...effect };
        if (cloned.kind === 'passive') {
          tile._passives = tile._passives || [];
          tile._passives.push(cloned);
          return;
        }
        tile.effects = tile.effects || [];
        tile.effects.push(cloned);
      });
    };

    // Get player heroes with augments applied
    const playerHeroes = getPlayerHeroesForBattle(runState);

    const applyRowAugments = (tile, battleIndex) => {
      if (!tile || !tile.hero) return;
      const row = indexToRow(battleIndex, 'p1'); // 0=front,1=middle,2=back
      if (row === 0 && tile.hero._towerFrontlineVanguard) {
        tile.hero._towerFrontlineVanguardActive = true;
      }
      if (row === 2 && tile.hero._towerRearguard) {
        tile.hero._towerRearguardActive = true;
      }
    };
    
    // Place player heroes according to their stored positions (auto-assign unpositioned heroes)
    // Format: { hero, boardName, index } for main board
    // Format: { id, player, index, hero, type } for reserve slots
    const p1Main = makeEmptyMain('p1');
    const p1Reserve = makeReserve('p1');
    
    let reserveIndex = 0;
    const usedPositions = new Set();
    const unassigned = [];
    runState.selectedHeroes.forEach((heroEntry, index) => {
      const hero = playerHeroes[index];
      if (!hero) return;

      const battleIndex = towerPositionToIndex(heroEntry.position, 'p1');
      if (battleIndex !== null && battleIndex >= 0 && battleIndex < 9 && !usedPositions.has(battleIndex)) {
        // Hero is on the board
        p1Main[battleIndex].hero = { ...hero };
        applyRowAugments(p1Main[battleIndex], battleIndex);
        applyTowerEffectsToTile(p1Main[battleIndex]);
        usedPositions.add(battleIndex);
      } else {
        unassigned.push({ hero, preferredReserve: heroEntry.position === null || heroEntry.position === undefined });
      }
    });

    // Respect explicit reserve placement first.
    unassigned
      .filter(entry => entry && entry.preferredReserve)
      .forEach((entry) => {
        const hero = entry.hero;
        if (!hero) return;
        if (reserveIndex < 2) {
          p1Reserve[reserveIndex].hero = { ...hero };
          applyTowerEffectsToTile(p1Reserve[reserveIndex]);
          reserveIndex++;
          return;
        }
        const mainCount = p1Main.filter(t => t && t.hero).length;
        if (mainCount < 5) {
          const openIdx = p1Main.findIndex(t => t && !t.hero);
          if (openIdx >= 0) {
            p1Main[openIdx].hero = { ...hero };
            applyRowAugments(p1Main[openIdx], openIdx);
            applyTowerEffectsToTile(p1Main[openIdx]);
          }
        }
      });

    // Auto-assign remaining heroes to open main slots then reserve.
    unassigned
      .filter(entry => entry && !entry.preferredReserve)
      .forEach((entry) => {
      const hero = entry.hero;
      if (!hero) return;
      const mainCount = p1Main.filter(t => t && t.hero).length;
      if (mainCount < 5) {
        const openIdx = p1Main.findIndex(t => t && !t.hero);
        if (openIdx >= 0) {
          p1Main[openIdx].hero = { ...hero };
          applyRowAugments(p1Main[openIdx], openIdx);
          applyTowerEffectsToTile(p1Main[openIdx]);
          return;
        }
      }
      if (reserveIndex < 2) {
        p1Reserve[reserveIndex].hero = { ...hero };
        applyTowerEffectsToTile(p1Reserve[reserveIndex]);
        reserveIndex++;
      }
    });
    
    const launch = (enemy, data, dialogue) => {
      pendingBattleStateRef.current = {
        p1Main,
        p1Reserve,
        p2Main: enemy.p2Main,
        p2Reserve: enemy.p2Reserve,
        phase: 'battle',
        priorityPlayer: 'player1',
        round: 0
      };
      setBattleData(data);
      if (dialogue && dialogue.length > 0) {
        setPreBattleDialogueIndex(0);
        setPreBattleDialogueActive(true);
        setPhase(PHASE.PRE_BATTLE_DIALOGUE);
        return;
      }
      socket.emit('setTestState', pendingBattleStateRef.current);
      setPhase(PHASE.BATTLE);
    };
    const begin = (enemy, data, dialogue) => {
      const record = startRunBattle('tower', battleId, { ...enemy, battleData: data, dialogue });
      setLogKey(record.logKey);
      launch(enemy, data, dialogue);
    };

    // Left before the first round: the same enemies wait, and your team stands
    // where you have it now.
    if (open && open.data.p2Main) {
      launch({ p2Main: open.data.p2Main, p2Reserve: open.data.p2Reserve }, open.data.battleData, open.data.dialogue);
      return;
    }

    // Generate enemy team
    
    if (isBoss) {
      const bossData = generateBossLevel(level);
      // Boss battle - boss in random main-board position
      const p2Main = makeEmptyMain('p2');
      // The boss starts behind its front line.
      const bossIndex = [1, 4, 7, 2, 5, 8][Math.floor(Math.random() * 6)];
      p2Main[bossIndex].hero = bossData.boss;
      if (bossData.boss && Array.isArray(bossData.boss._startingEffects) && bossData.boss._startingEffects.length > 0) {
        p2Main[bossIndex].effects = bossData.boss._startingEffects.map(e => (e ? { ...e } : e)).filter(Boolean);
      }
      applyTowerEffectsToTile(p2Main[bossIndex]);
      fillBossBoard(p2Main);
      // Empty reserve slots for boss
      const p2Reserve = makeReserve('p2');
      const bossDialogue = Array.isArray(bossData?.bossConfig?.preFightDialogue)
        ? bossData.bossConfig.preFightDialogue
        : [];
      begin({ p2Main, p2Reserve }, {
        aiDifficulty: TOWER_AI_DIFFICULTY,
        level: level,
        isBoss: true,
        bossId: bossData?.bossConfig?.id || null,
        fixedBattle: null,
        bossDialogue,
        bossPortrait: {
          name: bossData?.boss?.name || bossData?.bossConfig?.name || 'Boss',
          image: bossData?.boss?.image || null
        }
      }, bossDialogue);
    } else {
      const teamData = generateEnemyTeam(level, { playerMainBoard: p1Main });
      const fixedBattleMeta = teamData.fixedBattle || null;
      // Convert to board format: { hero, boardName, index }
      const p2Main = makeEmptyMain('p2');
      teamData.mainBoard.forEach(entry => {
        const battleIndex = towerPositionToIndex(entry.position, 'p2');
        if (battleIndex !== null && battleIndex >= 0 && battleIndex < 9) {
          p2Main[battleIndex].hero = entry.hero;
          applyTowerEffectsToTile(p2Main[battleIndex]);
        }
      });
      // Reserve slots for enemy team
      const p2Reserve = makeReserve('p2');
      if (p2Reserve[0]) {
        p2Reserve[0].hero = teamData.reserve?.[0] || null;
        applyTowerEffectsToTile(p2Reserve[0]);
      }
      if (p2Reserve[1]) {
        p2Reserve[1].hero = teamData.reserve?.[1] || null;
        applyTowerEffectsToTile(p2Reserve[1]);
      }
      begin({ p2Main, p2Reserve }, {
        aiDifficulty: TOWER_AI_DIFFICULTY,
        level: level,
        isBoss: false,
        bossId: null,
        fixedBattle: fixedBattleMeta
      }, fixedBattleMeta?.dialogue || []);
    }
  };

  const launchPreparedBattle = () => {
    if (!socket || !pendingBattleStateRef.current) return;
    socket.emit('setTestState', pendingBattleStateRef.current);
    setPhase(PHASE.BATTLE);
  };

  const handlePreBattleDialogueAdvance = () => {
    const dialogue = getActivePreBattleDialogue();
    if (!dialogue.length) {
      setPreBattleDialogueActive(false);
      launchPreparedBattle();
      return;
    }
    if (preBattleDialogueIndex >= dialogue.length - 1) {
      setPreBattleDialogueActive(false);
      launchPreparedBattle();
      return;
    }
    setPreBattleDialogueIndex(prev => prev + 1);
  };

  const handlePreBattleDialogueSkip = () => {
    setPreBattleDialogueActive(false);
    launchPreparedBattle();
  };

  useEffect(() => {
    if (!preBattleDialogueActive || phase !== PHASE.PRE_BATTLE_DIALOGUE) {
      setPreBattleTypedText('');
      return;
    }

    const dialogue = getActivePreBattleDialogue();
    const step = dialogue[preBattleDialogueIndex];
    if (!step?.text) {
      setPreBattleTypedText('');
      return;
    }

    const fullText = step.text;
    const baseMsPerChar = 40;
    const durationMs = Math.min(3200, Math.max(1400, fullText.length * baseMsPerChar));
    const intervalMs = Math.max(16, Math.floor(durationMs / Math.max(1, fullText.length)));
    let index = 0;
    setPreBattleTypedText('');

    const timer = setInterval(() => {
      index += 1;
      setPreBattleTypedText(fullText.slice(0, index));
      if (index >= fullText.length) {
        clearInterval(timer);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [phase, preBattleDialogueActive, preBattleDialogueIndex, battleData]);

  const handleBattleEnd = (result, data = battleData) => {
    // result is 'player1', 'player2', or 'draw'
    // In tower mode, player is always player1
    const open = runState ? openRunBattle('tower', `${runState.startedAt}:${runState.currentLevel}`) : null;
    // Not decided on the board: the player forfeited, which scores 0.
    noteTowerBattle(runState, result, open && open.winner ? open.result : { score: 0 });
    clearRunBattle('tower');
    if (result === 'draw') {
      // Nobody won: no life lost, the level is fought again.
      setPhase(PHASE.DRAW);
      return;
    }
    if (result === 'player1') {
      // Player won
      if (runState.currentLevel >= TOWER_LEVELS) {
        finishTower(runState, data?.bossId || null);
        setPhase(PHASE.TOWER_COMPLETE);
        return;
      }
      if (runState) {
        const nextRun = runState;
        nextRun.pendingBossId = data?.isBoss ? (data.bossId || null) : null;
        if (!Array.isArray(nextRun.pendingAugmentChoice) || nextRun.pendingAugmentChoice.length === 0) {
          generateAugmentChoices(nextRun);
        } else {
          saveTowerRun(nextRun);
        }
        setRunState(nextRun);
        if (onRunStateChange) onRunStateChange(nextRun);
      }
      // Advance to augment choice
      setPhase(PHASE.AUGMENT_CHOICE);
    } else {
      // Player lost
      const nextRun = loseTowerLife(runState);
      setRunState({ ...nextRun });
      if (nextRun.lives <= 0) {
        clearTowerRun();
        if (onRunStateChange) onRunStateChange(null);
      } else {
        if (onRunStateChange) onRunStateChange(nextRun);
      }
      setPhase(PHASE.DEFEAT);
    }
  };

  const handleAugmentConfirm = (updatedRun) => {
    // After augment, proceed to recruit
    const nextRun = { ...updatedRun, pendingRecruitChoice: true };
    saveTowerRun(nextRun);
    setRunState(nextRun);
    setPhase(PHASE.RECRUIT_CHOICE);
  };

  const handleAugmentSkip = (currentRun) => {
    // Proceed to recruit even if augment is skipped
    const nextRun = { ...currentRun, pendingRecruitChoice: true };
    saveTowerRun(nextRun);
    setRunState(nextRun);
    setPhase(PHASE.RECRUIT_CHOICE);
  };

  const handleAugmentExit = (currentRun) => {
    // Save progress and keep recruit pending for next session
    const nextRun = { ...currentRun, pendingRecruitChoice: true };
    saveTowerRun(nextRun);
    if (onExit) onExit();
  };

  const handleRecruitConfirm = (updatedRun) => {
    const bossId = battleData?.isBoss ? (battleData.bossId || null) : (updatedRun?.pendingBossId || null);
    const nextRun = bossId ? completeLevel(updatedRun, bossId) : advanceLevel(updatedRun);
    saveTowerRun(nextRun);
    const nextRunState = { ...nextRun };
    setRunState(nextRunState);
    setPhase(PHASE.PRE_BATTLE);
  };

  const handleRecruitSkip = (currentRun) => {
    const bossId = battleData?.isBoss ? (battleData.bossId || null) : (currentRun?.pendingBossId || null);
    const nextRun = bossId ? completeLevel(currentRun, bossId) : advanceLevel(currentRun);
    saveTowerRun(nextRun);
    const nextRunState = { ...nextRun };
    setRunState(nextRunState);
    setPhase(PHASE.PRE_BATTLE);
  };

  const handleRecruitExit = (currentRun = runState) => {
    const nextRun = { ...currentRun, pendingRecruitChoice: true };
    saveTowerRun(nextRun);
    if (onExit) onExit();
  };

  const handleExitToMenu = () => {
    if (onExit) onExit();
  };

  // Render based on phase
  if (phase === PHASE.BATTLE && battleData && socket && gameState) {
    return (
      <div style={styles.container}>
        {/* The actual battle component */}
        <BattlePhase
          gameState={gameState}
          socket={socket}
          onGameEnd={handleBattleEnd}
          aiDifficulty={battleData.aiDifficulty}
          towerLevel={battleData.level}
          autoPlay={true}
          showReturnToMenu={false}
          logKey={logKey}
          onExitMatch={phoneLayout ? handleExitToMenu : null}
          exitLabel="Leave"
          onForfeit={() => { battleEndHandledRef.current = true; clearTimeout(battleEndTimerRef.current); handleBattleEnd('player2'); }}
          forfeitLabel="Forfeit battle (lose 1 life and 100 points)"
          modeBadge={{
            name: `${battleData.isBoss ? 'Boss · ' : ''}Level ${battleData.level}`,
            sub: `${runState.lives ?? TOWER_MAX_LIVES} ${(runState.lives ?? TOWER_MAX_LIVES) === 1 ? 'life' : 'lives'}`
          }}
        />
        {phoneLayout ? null : <button className="duel-exit" onClick={handleExitToMenu} title="This battle is saved and waits for you">‹ Leave</button>}
      </div>
    );
  }

  if (phase === PHASE.PRE_BATTLE_DIALOGUE && preBattleDialogueActive) {
    const dialogue = getActivePreBattleDialogue();
    const step = dialogue[preBattleDialogueIndex] || null;
    const isEndBossDialogue = !!battleData?.isBoss && (Number(battleData?.level) === 35 || Number(battleData?.level) === 40);
    const enemyPortraits = battleData?.fixedBattle
      ? (battleData.fixedBattle.enemyHeroIds || [])
          .map(heroId => HEROES.find(hero => hero.id === heroId))
          .filter(Boolean)
          .map(hero => ({
            name: hero.name,
            image: hero.image,
            spriteChromaKey: !!hero.spriteChromaKey,
            spriteFit: hero.spriteFit || 'cover',
            spriteOffsetY: Number.isFinite(hero.spriteOffsetY) ? Number(hero.spriteOffsetY) : 0,
            spriteOffsetYPx: Number.isFinite(hero.spriteOffsetYPx) ? Number(hero.spriteOffsetYPx) : 0,
            spriteScale: Number.isFinite(hero.spriteScale) ? Number(hero.spriteScale) : 1
          }))
      : (battleData?.bossPortrait ? [battleData.bossPortrait] : []);

    const portraitCount = enemyPortraits.length;
    const portraitGap = portraitCount >= 7 ? 8 : 12;
    const portraitRowMaxWidth = 860;
    const basePortraitSize = portraitCount > 0
      ? Math.max(88, Math.min(120, Math.floor((portraitRowMaxWidth - (portraitGap * Math.max(0, portraitCount - 1))) / portraitCount)))
      : 120;
    const portraitSize = isEndBossDialogue
      ? Math.min(260, Math.round(basePortraitSize * 2))
      : basePortraitSize;
    const portraitRowWidth = portraitCount > 0
      ? (portraitCount * portraitSize) + (Math.max(0, portraitCount - 1) * portraitGap)
      : 0;
    const portraitRowOffset = Math.max(0, (900 - portraitRowWidth) / 2);
    const allPortraits = enemyPortraits;
    const normalizedSpeaker = step?.speaker?.toLowerCase?.() || '';
    const speakerIndex = allPortraits.findIndex(p => (p?.name || '').toLowerCase() === normalizedSpeaker);
    const safeSpeakerIndex = speakerIndex >= 0 ? speakerIndex : 0;
    const speakerPortraitLeft = portraitRowOffset + (safeSpeakerIndex * (portraitSize + portraitGap));
    const speakerPortraitCenter = speakerPortraitLeft + portraitSize / 2;
    const primaryLabel = preBattleDialogueIndex >= Math.max(0, dialogue.length - 1) ? 'Engage' : 'Continue';
    const estimatedDialogueLines = Math.ceil(((step?.text || '').length) / 52);
    const dialogueContainerMinHeight = isEndBossDialogue
      ? Math.max(220, 96 + estimatedDialogueLines * 30)
      : Math.max(160, 74 + estimatedDialogueLines * 28);
    const dialogueBubbleVerticalNudge = isEndBossDialogue ? '-22px' : '0px';

    return (
      <div
        className="story-scene"
        style={{
          ...styles.container,
          backgroundImage: `url(${getAssetPath('/images/background/BSVBackground.webp')})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      >
        <div className="story-scene__overlay" />
        <div className="story-scene__content">
          <div className="story-scene__panel">
            <div className="story-dialogue__row">
              <div className="story-dialogue__stack">
                <div className="story-dialogue__bubble-container" style={{ minHeight: `${dialogueContainerMinHeight}px` }}>
                  <div
                    className="story-dialogue__bubble story-dialogue__bubble--above"
                    style={{
                      '--bubble-center': `${speakerPortraitCenter}px`,
                      width: 'min(520px, calc(100% - 24px))',
                      marginTop: dialogueBubbleVerticalNudge
                    }}
                  >
                    <div className="story-dialogue__speaker">{step?.speaker || 'Tower Guardian'}</div>
                    <div className="story-dialogue__text-wrap">
                      <div className="story-dialogue__text story-dialogue__text--ghost">{step?.text || ''}</div>
                      <div className="story-dialogue__text story-dialogue__text--typed">{preBattleTypedText}</div>
                    </div>
                  </div>
                </div>
                <div className="story-dialogue__portraits">
                  <div className="story-dialogue__portrait-group left" />
                  <div
                    className="story-dialogue__portrait-group right"
                    style={{
                      marginLeft: 0,
                      width: '100%',
                      justifyContent: 'center',
                      gap: `${portraitGap}px`
                    }}
                  >
                    {enemyPortraits.map((portrait, index) => (
                      <div className={`story-dialogue__media${index === speakerIndex ? ' story-dialogue__media--speaking' : ''}${portraitCount === 1 ? ' story-dialogue__media--solo' : ''}${portrait?.spriteChromaKey ? ' story-dialogue__media--cutout' : ''}`} key={`tower-right-${index}-${portrait.name}`}>
                        {portrait?.image ? (
                          <ChromaKeyImage
                            className="story-dialogue__avatar"
                            src={portrait.image}
                            alt={portrait.name || 'Enemy'}
                            enabled={!!portrait?.spriteChromaKey}
                            style={{
                              width: `${portraitSize}px`,
                              height: `${portraitSize}px`,
                              objectFit: portrait?.spriteFit || 'cover',
                              transform: [
                                Number.isFinite(portrait?.spriteOffsetY) && portrait.spriteOffsetY !== 0
                                  ? `translateY(${portrait.spriteOffsetY}%)`
                                  : '',
                                Number.isFinite(portrait?.spriteOffsetYPx) && portrait.spriteOffsetYPx !== 0
                                  ? `translateY(${Math.round(portrait.spriteOffsetYPx)}px)`
                                  : '',
                                Number.isFinite(portrait?.spriteScale) && portrait.spriteScale !== 1
                                  ? `scale(${portrait.spriteScale})`
                                  : ''
                              ].filter(Boolean).join(' ') || 'none'
                            }}
                          />
                        ) : (
                          <div
                            className="story-dialogue__avatar story-dialogue__avatar--fallback"
                            style={{ width: `${portraitSize}px`, height: `${portraitSize}px` }}
                          >
                            {(portrait?.name || '?').charAt(0)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="story-scene__actions">
              <button className="bv-menu-btn bv-menu-btn--iron story-scene__button" onClick={handlePreBattleDialogueSkip}>Skip</button>
              <button className="bv-menu-btn bv-menu-btn--arcane story-scene__button" onClick={handlePreBattleDialogueAdvance}>
                {primaryLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === PHASE.AUGMENT_CHOICE) {
    return (
      <TowerAugmentChoice
        runState={runState}
        onConfirm={handleAugmentConfirm}
        onSkip={handleAugmentSkip}
        onExit={handleAugmentExit}
      />
    );
  }

  if (phase === PHASE.RECRUIT_CHOICE) {
    return (
      <TowerRecruitChoice
        runState={runState}
        onConfirm={handleRecruitConfirm}
        onSkip={handleRecruitSkip}
        onExit={handleRecruitExit}
      />
    );
  }

  if (phase === PHASE.DEFEAT) {
    // Calculate total augments from selectedHeroes structure
    const totalAugments = (runState.selectedHeroes || []).reduce(
      (sum, entry) => sum + (entry?.augments?.length || 0), 
      0
    );

    return (
      <RunScreen
        mode="tower"
        center
        title="Defeat"
        lead={runState.lives > 0
          ? `Your champions have fallen at Level ${runState.currentLevel}. ${runState.lives} ${runState.lives === 1 ? 'life remains' : 'lives remain'}.`
          : `Your champions have fallen at Level ${runState.currentLevel}. Your run is over.`}
      >
        <RunPanel>
          <RunStats
            stats={[
              [runState.currentLevel - 1, 'Levels cleared'],
              [totalAugments, 'Augments earned'],
              [Math.floor((runState.currentLevel - 1) / 5), 'Bosses defeated'],
              [runState.lives ?? 0, 'Lives left'],
              [(runState.score || 0).toLocaleString(), 'Total score'],
            ]}
          />
          <RunButton onClick={handleExitToMenu}>Return to Tower</RunButton>
        </RunPanel>
      </RunScreen>
    );
  }

  if (phase === PHASE.DRAW) {
    return (
      <RunScreen mode="tower" center title="Draw" lead={`Both teams fell at Level ${runState.currentLevel}. No life lost.`}>
        <RunPanel>
          <RunButton onClick={() => setPhase(PHASE.PRE_BATTLE)}>Fight Again</RunButton>
          <RunButton quiet onClick={handleExitToMenu}>Return to Tower</RunButton>
        </RunPanel>
      </RunScreen>
    );
  }

  if (phase === PHASE.TOWER_COMPLETE) {
    // Calculate total augments from selectedHeroes structure
    const totalAugments = (runState.selectedHeroes || []).reduce(
      (sum, entry) => sum + (entry?.augments?.length || 0), 
      0
    );

    return (
      <RunScreen mode="tower" center title="Tower Conquered" lead="Your champions have conquered all 40 levels!">
        <RunPanel>
          <RunStats stats={[[40, 'Levels cleared'], [totalAugments, 'Augments earned'], [TOWER_BOSSES, 'Bosses defeated'], [(runState.score || 0).toLocaleString(), 'Total score']]} />
          <RunButton onClick={handleExitToMenu}>Return to Tower</RunButton>
        </RunPanel>
      </RunScreen>
    );
  }

  // Loading/preparing battle
  return (
    <RunScreen mode="tower" center lead={`Preparing Level ${runState.currentLevel}…`} />
  );
}
