import React, { useState, useEffect, useRef, useCallback } from "react";
import { setBugScreen } from './bugReport/bugReport.js';
import io from 'socket.io-client';
import StartScreen from "./StartScreen";
import DifficultySelect from "./DifficultySelect";
import { stampClock, burnNotice } from "./challenge/DuelTimer.jsx";
import ChallengePick from "./challenge/ChallengePick.jsx";
import { beatenLevels } from "./ai/rivalLadder.js";
import DraftBoard from "./DraftBoard";
import BattlePhase from "./BattlePhase";
// Developer tools (?testBattle, ?spellLab): only in local development, never
// in the public build.
const TestBattle = import.meta.env.DEV ? React.lazy(() => import('./TestBattle')) : null;
const SpellLab = import.meta.env.DEV ? React.lazy(() => import('./SpellLab')) : null;
import musicManager from "./MusicManager";
import { createOfflineSocket, loadSinglePlayerSave, listSinglePlayerSaves, clearSinglePlayerSave, newSinglePlayerSaveId } from "./offline/LocalGameEngine";
import OpenMatchesScreen from './online/OpenMatchesScreen.jsx';
import getAssetPath from "./utils/assetPath";
import { TowerMode } from "./tower";
import { StoryMode } from "./story";
import TrialIce from "./trial/TrialIce.jsx";
import League4Mode from "./League4Mode";
import BettingMode from "./BettingMode";
import { usePhoneLayoutRoot } from "./phoneLayout.js";

import { SERVER_URL } from './utils/serverUrl.js';
import DuelsScreen from './online/DuelsScreen.jsx';
import AsyncMatchSocket from './online/AsyncMatchSocket.js';
import * as asyncApi from './online/asyncApi.js';
import * as cloudSync from './online/cloudSync.js';
import AccountModal from './online/AccountModal.jsx';
import AchievementsScreen from './achievements/AchievementsScreen.jsx';
import { AccountGold } from './gold/Gold.jsx';
import MapsScreen from './maps/MapsScreen.jsx';
import { chooseMapForNewGame, gameSetupForMap } from './maps/mapSettings.js';
import DailyScreen from './daily/DailyScreen.jsx';
import MapPick from './maps/MapPick.jsx';
import ForfeitSim from './forfeit/ForfeitSim.jsx';
import { computerById } from './ai/computers.js';
import { getMap } from '../shared/maps.js';
import { flushPending as flushAchievements } from './achievements/achievementsClient.js';
import LeaderboardScreen from './online/LeaderboardScreen.jsx';
import FriendsScreen from './online/FriendsScreen.jsx';
import { setRelaySocket, describeGame } from './online/gameRelay.js';
import { syncExperience, watchIdentityForExperience } from './experience.js';
import { unlockedHeroList } from './unlocks/heroUnlocksClient.js';
import { withLentHeroes } from '../shared/heroUnlocks.js';
import HeroUnlockCelebration from './unlocks/HeroUnlockCelebration.jsx';
import UpdateBanner from './UpdateBanner.jsx';
import { registerServiceWorker, syncSubscription } from './online/pushAlerts.js';

// Links into the game: ?c=CODE (a duel challenge), ?match=ID (open a duel,
// used by turn alerts), ?player=ID.SECRET (play your duels on this device).
const readLaunchParams = () => {
  if (typeof window === 'undefined') return {};
  const p = new URLSearchParams(window.location.search);
  const out = {
    challenge: p.get('c'),
    match: p.get('match'),
    player: p.get('player'),
    playerName: p.get('name')
  };
  if (out.challenge || out.match || out.player) {
    ['c', 'match', 'player', 'name'].forEach((k) => p.delete(k));
    const rest = p.toString();
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    } catch (e) {}
  }
  return out;
};
const launchParams = readLaunchParams();
if (launchParams.player) asyncApi.adoptIdentityFromToken(launchParams.player, launchParams.playerName);

const isLocalServerUrl = (url) => {
  try {
    const parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : undefined);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

// Check if we're running in offline mode
const forceOffline = typeof window !== 'undefined' && (
  new URLSearchParams(window.location.search).has('offline') ||
  localStorage.getItem('forceOffline') === 'true'
);

// Initialize UI scale on app load
function initializeUIScale() {
  if (typeof window === 'undefined') return;
  
  const UI_SCALE_OPTIONS = ['ui-scale-100', 'ui-scale-125', 'ui-scale-150', 'ui-scale-175', 'ui-scale-200'];
  const saved = localStorage.getItem('uiScale');
  
  let scale = saved;
  if (!scale) {
    // Auto-detect based on screen width
    const width = window.screen.width;
    if (width >= 3840) scale = '175';
    else if (width >= 3000) scale = '150';
    else if (width >= 2560) scale = '125';
    else scale = '100';
  }
  
  const html = document.documentElement;
  UI_SCALE_OPTIONS.forEach(cls => html.classList.remove(cls));
  html.classList.add(`ui-scale-${scale}`);
}

// Run initialization
initializeUIScale();

function App() {
  // If the URL contains ?testBattle, render the TestBattle harness
  const params = new URLSearchParams(window.location.search);
  const spellLabMode = !!SpellLab && params.has('spellLab');
  const testMode = !!TestBattle && params.has("testBattle");

  const isPhoneLayout = usePhoneLayoutRoot();
  const [currentScreen, setCurrentScreen] = useState(() => ((launchParams.challenge || launchParams.match) ? 'duels' : 'start'));
  const [aiDifficulty, setAiDifficulty] = useState(null);
  // Set from the Daily Challenge screen: the next computer game uses this map / hero.
  const [dailySetup, setDailySetup] = useState(null);
  // The computer chosen on the foe screen, while the player picks a map.
  const [pendingFoe, setPendingFoe] = useState(null);
  // Challenge Rival (true) or a normal duel (false); null when the rival is already conquered.
  const [pendingChallenge, setPendingChallenge] = useState(null);
  const [mapsBackTo, setMapsBackTo] = useState('start');
  // Trial by Fire: the guided first game against the computer.
  const [trialMode, setTrialMode] = useState(false);
  // Trial by Fire was chosen: the foe screen offers Duel a Friend too, and a
  // challenge made from there is a Trial by Fire duel.
  const [trialChoosing, setTrialChoosing] = useState(false);
  const [trialDuel, setTrialDuel] = useState(false);
  const [socket, setSocket] = useState(null);
  const [gameState, setGameState] = useState(null);
  const pendingResetRef = useRef(false);
  const [forceDraft, setForceDraft] = useState(false);
  // Who the live server has signed in (a duel player record), or null.
  const [onlineUser, setOnlineUser] = useState(null);
  const [localSide, setLocalSide] = useState(null);
  const [matchPlayers, setMatchPlayers] = useState(null); // { p1: username, p2: username, p3?: username }
  const [offlineMode, setOfflineMode] = useState(forceOffline);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [gameMode, setGameMode] = useState('classic');
  const [autoPlayLocal, setAutoPlayLocal] = useState(false);
  
  // Separate sockets for online (multiplayer) and local (single-player) modes
  const [onlineSocket, setOnlineSocket] = useState(null);
  const [localSocket, setLocalSocket] = useState(null);
  const [isSinglePlayer, setIsSinglePlayer] = useState(false);
  const isSinglePlayerRef = useRef(false); // Ref for use in event handlers

  // The move timer's clock in a duel with another player (server/duelClock.js).
  const [turnClock, setTurnClock] = useState(null);
  // Async duels
  const [inviteCode, setInviteCode] = useState(launchParams.challenge || null);
  const [asyncMatchId, setAsyncMatchId] = useState(null);
  const asyncSocketRef = useRef(null);
  const asyncActiveRef = useRef(false);
  const [duelsRefreshKey, setDuelsRefreshKey] = useState(0);
  const [yourTurnCount, setYourTurnCount] = useState(0);
  const [duelList, setDuelList] = useState(null);
  const [duelsError, setDuelsError] = useState('');
  const [localSaves, setLocalSaves] = useState(() => listSinglePlayerSaves());
  const [currentSaveId, setCurrentSaveId] = useState(null); // the game vs computer being played
  const [matchesNotice, setMatchesNotice] = useState('');
  // Watching a friend's live game: { friend, matchId }, or null.
  const [watching, setWatching] = useState(null);
  const watchingRef = useRef(null);
  watchingRef.current = watching;
  // After a dropped connection the new socket isn't in the watched game's
  // room: anything it hears is ignored until it has joined again.
  const watchRejoinRef = useRef(false);
  const [friendsNotice, setFriendsNotice] = useState('');
  // Bug reports say where the player was.
  useEffect(() => {
    const parts = [currentScreen, gameState && gameState.phase ? `phase ${gameState.phase}` : null, gameMode !== 'classic' ? gameMode : null, isSinglePlayer ? `vs computer${aiDifficulty ? ` (${aiDifficulty})` : ''}` : null, asyncMatchId ? `duel ${asyncMatchId}` : null, trialMode ? 'trial' : null];
    setBugScreen(parts.filter(Boolean).join(' · '));
  }, [currentScreen, gameState && gameState.phase, gameMode, isSinglePlayer, aiDifficulty, asyncMatchId, trialMode]);
  const [duelToast, setDuelToast] = useState(null); // { text, matchId }
  const duelToastTimerRef = useRef(null);

  // Music phase management
  useEffect(() => {
    if (currentScreen === 'tower') return;

    // Determine current music phase based on screen/game state
    let musicPhase = 'menu';
    
    // Check if we're in battle
    const phase = gameState?.phase || null;
    const battleActive = !forceDraft && phase && phase !== 'draft';
    
    if (currentScreen === 'start' || currentScreen === 'difficulty' || currentScreen === 'challengePick' || currentScreen === 'mapPick') {
      musicPhase = 'menu';
    } else if (currentScreen === 'draft' && !battleActive) {
      musicPhase = 'draft';
    } else if (battleActive) {
      musicPhase = 'battle';
    }
    
    musicManager.playPhase(musicPhase);
  }, [currentScreen, gameState, forceDraft]);

  useEffect(() => {
    // Don't connect to server in dev harness modes.
    if (testMode || spellLabMode) return;

    // If forcing offline mode, use local engine
    if (forceOffline || offlineMode) {
      
      const localSocket = createOfflineSocket();
      setSocket(localSocket);
      setConnectionStatus('offline');
      
      localSocket.on('gameState', (state) => {
        
        setGameState(state);
        if (state && state.phase === 'draft') {
          setForceDraft(false);
        }
      });

      localSocket.on('authResult', (payload) => {
        if (payload && payload.ok) {
          setOnlineUser(payload.user ? { ...payload.user, serverInstanceId: payload.serverInstanceId || null } : null);
        }
      });

      localSocket.on('error', (msg) => {
        console.error('[Offline] Error:', msg);
      });

      // Trigger initial connection event
      localSocket._emit('connect');
      
      return () => {
        localSocket.close();
      };
    }
    
    // Try to connect to server
    const localServer = isLocalServerUrl(SERVER_URL);
    const newSocket = io(SERVER_URL, {
      timeout: 15000,
      reconnectionAttempts: 20,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      transports: ['websocket'],
      rememberUpgrade: !localServer,
      // Tells the server this client can rebuild battle steps from board changes.
      query: { stepPatch: '1' }
    });
    if (!asyncActiveRef.current) setSocket(newSocket); // a duel already open keeps its own
    setOnlineSocket(newSocket); // Keep reference to online socket
    setRelaySocket(newSocket); // friends can watch this player's games

    newSocket.on('connect', () => {
      
      setConnectionStatus('online');
      setOfflineMode(false);
      const duelToken = asyncApi.identityToken();
      if (duelToken) newSocket.emit('asyncWatch', { token: duelToken });
      // Live play signs in with the same player as the duels.
      setOnlineUser(null);
      if (duelToken) newSocket.emit('auth', { token: duelToken });
      if (pendingResetRef.current) {
        newSocket.emit('resetGame');
        pendingResetRef.current = false;
      }
      // Watching a friend's game: join it again on the new connection (after
      // signing in, which the server handles first since events keep order).
      const w = watchingRef.current;
      if (w && !w.ended && w.friendId) {
        watchRejoinRef.current = true;
        newSocket.emit('watchMatch', { friendId: w.friendId }, (reply) => {
          watchRejoinRef.current = false;
          if (!watchingRef.current) return;
          if (!reply || !reply.ok || reply.matchId !== watchingRef.current.matchId) {
            setWatching((cur) => (cur ? { ...cur, ended: true } : cur));
            return;
          }
          if (reply.state) setGameState(reply.state);
        });
      }
    });

    newSocket.on('gameState', (state) => {
      // Only apply game state from online socket if we're not in single-player mode
      // (single-player uses its own localSocket)
      
      if (!isSinglePlayerRef.current && !asyncActiveRef.current) {
        if (watchingRef.current && watchRejoinRef.current) return;
        setGameState(state);
        if (watchingRef.current) setForceDraft(false);
        if (state && state.phase === 'draft') {
          setForceDraft(false);
        }
      }
    });

    newSocket.on('turnClock', (clock) => {
      if (!isSinglePlayerRef.current && !asyncActiveRef.current) setTurnClock(stampClock(clock));
    });

    newSocket.on('asyncUpdate', (payload) => {
      handleAsyncUpdateRef.current && handleAsyncUpdateRef.current(payload);
    });

    // The game being watched ended (a player left or lost connection).
    newSocket.on('watchEnded', (payload) => {
      const w = watchingRef.current;
      if (!w || !payload || payload.matchId !== w.matchId) return;
      if (payload.relay && payload.reason === 'disconnect') {
        // The game runs on the friend's device, which lost its connection:
        // it usually comes back in a moment, so keep trying for a while.
        let tries = 0;
        const retry = () => {
          const cur = watchingRef.current;
          if (!cur || cur.friendId !== w.friendId || cur.ended) return;
          newSocket.emit('watchMatch', { friendId: w.friendId }, (reply) => {
            const now = watchingRef.current;
            if (!now || now.friendId !== w.friendId) return;
            if (reply && reply.ok && reply.relay) {
              setWatching((c) => (c ? { ...c, matchId: reply.matchId, reconnecting: false } : c));
              if (reply.state) setGameState(reply.state);
            } else if ((tries += 1) < 10) {
              setTimeout(retry, 3000);
            } else {
              setWatching((c) => (c ? { ...c, ended: true, reconnecting: false } : c));
            }
          });
        };
        setWatching((cur) => (cur ? { ...cur, reconnecting: true } : cur));
        setTimeout(retry, 2000);
        return;
      }
      setWatching((cur) => (cur ? { ...cur, ended: true } : cur));
    });

    newSocket.on('authResult', (payload) => {
      if (payload && payload.ok) {
        setOnlineUser(payload.user ? { ...payload.user, serverInstanceId: payload.serverInstanceId || null } : null);
      } else {
        setOnlineUser(null);
        console.warn('[Online] Server sign-in failed');
      }
    });

    newSocket.on('error', (msg) => {
      console.error('Server error:', msg);
    });

    // Handle connection errors - fallback to offline mode
    newSocket.on('connect_error', (error) => {
      const extra = error && typeof error === 'object'
        ? {
            message: error.message,
            description: error.description,
            context: error.context,
            type: error.type
          }
        : { message: String(error || 'unknown') };
      console.warn('[App] Connection error:', extra);
      setConnectionStatus('error');
    });

    // After max reconnection attempts, remain in online mode and surface error.
    // Automatically switching to offline can make matchmaking/auth appear broken.
    newSocket.io.on('reconnect_failed', () => {
      setConnectionStatus('offline');
      console.warn('[App] Reconnect attempts exhausted; staying online socket for manual retry');
    });

    // Handle opponent disconnecting or leaving during a match
    newSocket.on('opponentDisconnected', (payload) => {
      
      alert('Your opponent disconnected. Returning to main menu.');
      setCurrentScreen('start');
      setLocalSide(null);
      setGameState(null);
    });

    newSocket.on('opponentLeft', (payload) => {
      
      alert('Your opponent left the match. Returning to main menu.');
      setCurrentScreen('start');
      setLocalSide(null);
      setGameState(null);
    });

    return () => {
      if (newSocket) newSocket.close();
    };
  }, [testMode, spellLabMode, offlineMode]);

  // ---------- async duels ----------
  const closeAsyncMatch = () => {
    if (asyncSocketRef.current) asyncSocketRef.current.close();
    asyncSocketRef.current = null;
    asyncActiveRef.current = false;
    setAsyncMatchId(null);
  };

  const showDuelToast = (text, matchId = null, { top = false } = {}) => {
    clearTimeout(duelToastTimerRef.current);
    setDuelToast({ text, matchId, top });
    duelToastTimerRef.current = setTimeout(() => setDuelToast(null), top ? 4000 : 6000);
  };

  const openAsyncMatch = (matchId) => {
    if (!matchId) return;
    if (asyncSocketRef.current && asyncSocketRef.current.matchId === matchId) return;
    closeAsyncMatch();
    if (localSocket) {
      localSocket.close();
      setLocalSocket(null);
    }
    setCurrentSaveId(null);
    const adapter = new AsyncMatchSocket(matchId, {
      onView: (view, prevView) => {
        setTurnClock(view.clock || null);
        // Over without a last round to watch: say so and leave the board.
        if (view.status === 'finished' && prevView && prevView.status === 'active' && (view.endReason === 'resign' || view.endReason === 'timeout')) {
          const won = view.winner === view.mySide;
          const opp = view.opponentName || 'Your opponent';
          const text = view.endReason === 'resign' ? (won ? `${opp} gave up. You win!` : 'You gave up the duel.') : (won ? `${opp} ran out of time. You win!` : `You ran out of time. ${opp} wins.`);
          setTimeout(() => { if (asyncSocketRef.current === adapter) { leaveToOpenMatchesRef.current(); setMatchesNotice(text); } }, 0);
          return;
        }
        setLocalSide(view.mySide === 'player2' ? 'p2' : 'p1');
        setMatchPlayers({ p1: view.players?.player1 || 'Player 1', p2: view.players?.player2 || 'Player 2' });
      },
      onError: (e) => showDuelToast(e && e.message ? e.message : 'Something went wrong')
    });
    adapter.on('gameState', (state) => {
      setGameState(state);
      setForceDraft(false);
    });
    asyncSocketRef.current = adapter;
    asyncActiveRef.current = true;
    isSinglePlayerRef.current = false;
    setIsSinglePlayer(false);
    setAiDifficulty(null);
    setGameMode('classic');
    setAutoPlayLocal(true);
    setGameState(null);
    setForceDraft(true);
    setAsyncMatchId(matchId);
    setSocket(adapter);
    setCurrentScreen('draft');
    adapter.refresh();
  };

  // Step out of the match being played (it stays saved) to Open Matches.
  const leaveToOpenMatches = () => {
    closeAsyncMatch();
    if (localSocket) {
      localSocket.close();
      setLocalSocket(null);
    }
    if (onlineSocket) setSocket(onlineSocket);
    setCurrentSaveId(null);
    setGameState(null);
    setLocalSide(null);
    setMatchPlayers(null);
    setAiDifficulty(null);
    setIsSinglePlayer(false);
    isSinglePlayerRef.current = false;
    setMatchesNotice('');
    setLocalSaves(listSinglePlayerSaves());
    setDuelsRefreshKey((k) => k + 1);
    setCurrentScreen('openMatches');
  };

  // Give up the match being played: a duel is resigned on the server, a game
  // vs the computer is deleted, a live match is left (the server tells the
  // other player).
  // Then the computer plays the rest of the game out at hyper speed and
  // shows how it would have ended. Nothing about it is recorded.
  const [forfeitSim, setForfeitSim] = useState(null);
  const simStartFor = (saveId) => {
    if (trialMode || (gameState && (gameState.trial || gameState.gameMode === 'ffa3' || gameState.winner))) return null;
    if (aiDifficulty) {
      const save = saveId ? loadSinglePlayerSave(saveId) : null;
      return (save && save.state) || (localSocket && localSocket.gameState) || gameState || null;
    }
    return gameState || null;
  };
  const forfeitMatch = async () => {
    const saveId = currentSaveId;
    const sim = {
      startState: simStartFor(saveId),
      userSide: localSide === 'p2' ? 'p2' : 'p1',
      matchPlayers,
      then: asyncMatchId ? 'openMatches' : 'start',
    };
    if (asyncMatchId) {
      try {
        await asyncApi.resignMatch(asyncMatchId);
      } catch (e) {
        window.alert(`Couldn't forfeit: ${e.message || e}`);
        return;
      }
      leaveToOpenMatches();
    } else {
      handleBackToMenu();
      if (saveId) {
        clearSinglePlayerSave(saveId);
        setLocalSaves(listSinglePlayerSaves());
      }
    }
    if (sim.startState) {
      setForfeitSim(sim);
      setCurrentScreen('forfeitSim');
    }
  };
  const endForfeitSim = () => {
    const then = (forfeitSim && forfeitSim.then) || 'start';
    setForfeitSim(null);
    if (then === 'openMatches') setDuelsRefreshKey((k) => k + 1);
    setCurrentScreen(then);
  };

  // New/Experienced follows the signed-in player across devices.
  useEffect(() => {
    syncExperience();
    return watchIdentityForExperience();
  }, []);

  // ---------- account ----------
  const [who, setWho] = useState(() => asyncApi.getIdentity());
  const [accountOpen, setAccountOpen] = useState(false);
  const [cornerTaken, setCornerTaken] = useState(false); // the start screen has its own top-right button up
  // The results card after a game can ask for the account window; achievements
  // saved on this device while offline are sent once the app opens.
  useEffect(() => {
    const open = () => setAccountOpen(true);
    window.addEventListener('bv-open-account', open);
    flushAchievements().catch(() => {});
    return () => window.removeEventListener('bv-open-account', open);
  }, []);
  useEffect(() => {
    const onId = () => {
      setWho(asyncApi.getIdentity());
      // Live play follows the player: sign the socket in again as them.
      const s = onlineSocketRef.current;
      const token = asyncApi.identityToken();
      setOnlineUser(null);
      if (s && s.connected && token) s.emit('auth', { token });
    };
    window.addEventListener(asyncApi.IDENTITY_EVENT, onId);
    return () => window.removeEventListener(asyncApi.IDENTITY_EVENT, onId);
  }, []);
  // Bring this device up to date with the account while on the menus (never
  // under a match being played).
  const currentScreenRef = useRef(currentScreen);
  currentScreenRef.current = currentScreen;
  const pullAccount = useCallback(() => {
    if (!cloudSync.isSignedIn()) return;
    if (!['start', 'openMatches', 'duels'].includes(currentScreenRef.current)) return;
    cloudSync.pull()
      .then(() => setLocalSaves(listSinglePlayerSaves()))
      .catch(() => {});
  }, []);
  useEffect(() => { pullAccount(); }, [currentScreen, who && who.username, pullAccount]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') pullAccount(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [pullAccount]);
  // Back on a match after a while away: if it was played on from another
  // device meanwhile, step out so this one doesn't carry on from an old spot.
  const matchKeyRef = useRef(null);
  matchKeyRef.current = asyncMatchId ? `duel:${asyncMatchId}` : (currentSaveId ? `sp:${currentSaveId}` : null);
  const leaveToOpenMatchesRef = useRef(null);
  leaveToOpenMatchesRef.current = leaveToOpenMatches;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const key = matchKeyRef.current;
      if (!key || !cloudSync.isSignedIn()) return;
      if (!['draft', 'battle'].includes(currentScreenRef.current)) return;
      cloudSync.movedOnElsewhere(key).then((moved) => {
        if (!moved || matchKeyRef.current !== key) return;
        leaveToOpenMatchesRef.current && leaveToOpenMatchesRef.current();
        setMatchesNotice('That match was played on from another device. Here it is, up to date.');
      }).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  const handleSignedIn = () => {
    setDuelsRefreshKey((k) => k + 1);
    syncSubscription(false).catch(() => {});
    pullAccount();
  };
  const handleSignedOut = async () => {
    cloudSync.forgetAccountData();
    await asyncApi.signOut();
    setLocalSaves(listSinglePlayerSaves());
    setDuelList([]);
    setYourTurnCount(0);
  };

  // The server says a duel changed (opponent moved, accepted, ...).
  const handleAsyncUpdateRef = useRef(null);
  handleAsyncUpdateRef.current = (payload) => {
    const adapter = asyncSocketRef.current;
    if (adapter && payload && adapter.matchId === payload.matchId) {
      adapter.refresh();
      return;
    }
    setDuelsRefreshKey((k) => k + 1);
    if (payload && payload.notice) { showDuelToast(payload.notice); return; }
    if (payload && payload.matchId) {
      asyncApi.getMatch(payload.matchId).then((view) => {
        if (!view || !view.yourTurn) return;
        const opp = view.mySide === 'player1' ? view.players?.player2 : view.players?.player1;
        showDuelToast(`Your turn against ${opp || 'your opponent'}. Tap to play.`, view.id);
      }).catch(() => {});
    }
  };

  // Live duel updates for this device's player (also once a name is chosen).
  const onlineSocketRef = useRef(null);
  onlineSocketRef.current = onlineSocket;
  useEffect(() => {
    const watch = () => {
      const s = onlineSocketRef.current;
      const token = asyncApi.identityToken();
      if (s && s.connected && token) s.emit('asyncWatch', { token });
    };
    watch();
    window.addEventListener(asyncApi.IDENTITY_EVENT, watch);
    return () => window.removeEventListener(asyncApi.IDENTITY_EVENT, watch);
  }, [onlineSocket]);

  // Coming back to the app: catch up on anything that happened meanwhile.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (asyncSocketRef.current) asyncSocketRef.current.refresh();
      setDuelsRefreshKey((k) => k + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  // A timed duel: say so when someone's time runs out.
  const burnSeenRef = useRef({ game: null, n: 0 });
  useEffect(() => {
    const timer = !isSinglePlayer && gameState && gameState.timer;
    if (!timer) return;
    const game = asyncMatchId || 'live';
    const n = timer.last ? timer.last.n : 0;
    const seen = burnSeenRef.current;
    const isNew = seen.game === game && n > seen.n;
    burnSeenRef.current = { game, n };
    if (isNew) showDuelToast(burnNotice(timer.last, localSide, matchPlayers), null, { top: true });
  }, [gameState]); // eslint-disable-line react-hooks/exhaustive-deps

  // Turn alerts: keep the service worker registered, and open the duel an
  // alert was tapped for.
  useEffect(() => {
    if (testMode || spellLabMode) return undefined;
    registerServiceWorker();
    if (asyncApi.getIdentity()) syncSubscription(false).catch(() => {});
    if (launchParams.match && asyncApi.getIdentity()) openAsyncMatch(launchParams.match);
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      const data = event.data || {};
      if (data.type !== 'bv-open' || !data.url) return;
      try {
        const id = new URL(data.url).searchParams.get('match');
        if (id) openAsyncMatchRef.current(id);
      } catch (e) {}
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openAsyncMatchRef = useRef(openAsyncMatch);
  openAsyncMatchRef.current = openAsyncMatch;

  // How many duels are waiting on this player (for the menu badge and tab title).
  useEffect(() => {
    if (!asyncApi.getIdentity()) return undefined;
    let live = true;
    asyncApi.listMatches()
      .then((list) => {
        if (!live) return;
        setDuelList(list);
        setDuelsError('');
        setYourTurnCount(list.filter((m) => (m.status === 'active' && m.yourTurn) || m.noTimerAsk).length);
      })
      .catch((e) => {
        if (live) setDuelsError(e && e.status === 0 ? 'Your duels are safe on the server, but it can\u2019t be reached right now. Try again in a bit.' : (e && e.message) || '');
      });
    return () => { live = false; };
  }, [duelsRefreshKey, currentScreen]);
  useEffect(() => {
    setLocalSaves(listSinglePlayerSaves());
  }, [currentScreen]);
  useEffect(() => {
    document.title = yourTurnCount > 0 ? `(${yourTurnCount}) Brimstone Valley` : 'Brimstone Valley';
  }, [yourTurnCount]);

  // Everything in progress counts toward the cap: games vs the computer on
  // this device, duels, and challenges not yet accepted.
  const openDuelCount = (duelList || []).filter((m) => m.status === 'active' || m.status === 'open').length;
  const openMatchCount = localSaves.length + openDuelCount;
  const atMatchCap = openMatchCount >= asyncApi.MAX_OPEN_MATCHES;
  const showCapNotice = () => {
    setMatchesNotice(`You have ${asyncApi.MAX_OPEN_MATCHES} open matches. Finish or give up one to start a new game.`);
    setCurrentScreen('openMatches');
  };

  const resetGameOnServer = () => {
    pendingResetRef.current = true;
    // In offline mode, socket.connected is always true (it's a local engine property)
    if (socket) {
      socket.emit('resetGame');
    }
    setGameState(null);
  };

  // Trial by Fire: a guided game against the easiest computer, drafting from
  // the simplest heroes with no bans. Not saved; it's a one-sitting game.
  const startTrial = (difficulty = 'super-easy') => {
    setTrialChoosing(false);
    setForceDraft(true);
    setTrialMode(true);
    setIsSinglePlayer(true);
    isSinglePlayerRef.current = true;
    setAiDifficulty(difficulty);
    setGameMode('classic');
    setLocalSide(null);
    setMatchPlayers(null);
    setGameState(null);
    setAutoPlayLocal(true);
    setCurrentSaveId(null);
    if (localSocket) localSocket.close();
    const engine = createOfflineSocket({ record: { level: difficulty, mode: 'trial' } });
    setLocalSocket(engine);
    setSocket(engine);
    engine.on('gameState', (state) => {
      setGameState(state);
      if (state && state.phase === 'draft') setForceDraft(false);
    });
    engine._emit('connect');
    engine.emit('resetGame', { trial: true });
    setCurrentScreen('draft');
  };

  const handleSelectMode = (mode) => {
    if (mode === 'trial') {
      setTrialChoosing(true);
      setCurrentScreen('difficulty');
      return;
    }
    if (mode === 'trialDuel') {
      setTrialChoosing(false);
      setTrialMode(false);
      setTrialDuel(true);
      setDuelsRefreshKey((k) => k + 1);
      setCurrentScreen('duels');
      return;
    }
    setTrialMode(false);
    setTrialChoosing(false);
    setTrialDuel(false);
    if (mode === 'leaderboard') {
      setCurrentScreen('leaderboard');
      return;
    }
    if (mode === 'friends') {
      setFriendsNotice('');
      setCurrentScreen('friends');
      return;
    }
    if (mode === 'achievements') {
      setCurrentScreen('achievements');
      return;
    }
    if (mode === 'daily') {
      setCurrentScreen('daily');
      return;
    }
    if (mode === 'maps') {
      setCurrentScreen('maps');
      return;
    }
    if (mode === 'openMatches') {
      setMatchesNotice('');
      setDuelsRefreshKey((k) => k + 1);
      setCurrentScreen('openMatches');
      return;
    }
    if (mode === 'singlePlayer' && atMatchCap) {
      showCapNotice();
      return;
    }
    if (mode === 'duels') {
      setDuelsRefreshKey((k) => k + 1);
      setCurrentScreen('duels');
      return;
    }
    setForceDraft(true);
    if (mode === 'bettingOnline') {
      setIsSinglePlayer(false);
      isSinglePlayerRef.current = false;
      setGameState(null);
      setAiDifficulty(null);
      setLocalSide(null);
      if (onlineSocket) {
        setSocket(onlineSocket);
        try {
          if (!onlineSocket.connected) onlineSocket.connect();
        } catch (e) {}
      }
      setCurrentScreen('betting');
      return;
    }
    if (mode === 'ffa3Local') {
      setGameMode('ffa3');
      setIsSinglePlayer(true);
      isSinglePlayerRef.current = true;
      setAiDifficulty(null);
      setLocalSide(null);
      setGameState(null);
      setAutoPlayLocal(true);

      if (localSocket) {
        localSocket.close();
      }
      const newLocalSocket = createOfflineSocket();
      setLocalSocket(newLocalSocket);
      setSocket(newLocalSocket);

      newLocalSocket.on('gameState', (state) => {
        setGameState(state);
        if (state && state.phase === 'draft') {
          setForceDraft(false);
        }
      });

      newLocalSocket._emit('connect');
      newLocalSocket.emit('resetGame', { gameMode: 'ffa3' });

      setCurrentScreen('draft');
      return;
    }
    if (mode === 'tower') {
      // Tower of Shattered Champions mode
      setIsSinglePlayer(true);
      isSinglePlayerRef.current = true;
      setCurrentScreen('tower');
      return;
    }
    if (mode === 'ice') {
      setIsSinglePlayer(true);
      isSinglePlayerRef.current = true;
      setCurrentScreen('ice');
      return;
    }
    if (mode === 'story') {
      setIsSinglePlayer(true);
      isSinglePlayerRef.current = true;
      setCurrentScreen('story');
      return;
    }
    if (mode === 'multiplayerLocal') {
      // Local multiplayer uses the shared server
      setIsSinglePlayer(false);
      isSinglePlayerRef.current = false;
      setGameMode('classic');
      setAutoPlayLocal(true);
      if (onlineSocket) {
        setSocket(onlineSocket);
        onlineSocket.emit('resetGame', { gameMode: 'classic' });
      }
      setCurrentScreen('draft');
      setAiDifficulty(null);
      setLocalSide(null);
    } else if (mode === 'singlePlayer') {
      // Single player will use a local socket (set in handleSelectDifficulty)
      setIsSinglePlayer(true);
      isSinglePlayerRef.current = true;
      setAutoPlayLocal(false);
      setCurrentScreen('difficulty');
    }
  };

  const handleMatchFound = (payload) => {
    setTrialMode(false);
    setForceDraft(true);
    setAiDifficulty(null);
    setGameMode(payload?.gameMode || 'classic');
    setLocalSide(payload?.side || null);
    // Store player names for display - use stored session as fallback
    const me = asyncApi.getIdentity();
    const myUsername = onlineUser?.username || (me && (me.username || me.name)) || 'You';

    if (payload?.players) {
      setMatchPlayers({
        p1: payload.players.p1 || 'Player 1',
        p2: payload.players.p2 || 'Player 2',
        p3: payload.players.p3 || 'Player 3',
        p4: payload.players.p4 || 'Player 4'
      });
    } else {
      const opponentUsername = payload?.opponent?.username || 'Opponent';
      if (payload?.side === 'p1') {
        setMatchPlayers({ p1: myUsername, p2: opponentUsername });
      } else {
        setMatchPlayers({ p1: opponentUsername, p2: myUsername });
      }
    }
    if ((payload?.gameMode || 'classic') === 'league4') {
      setCurrentScreen('league4');
    } else {
      setCurrentScreen('draft');
    }
  };

  // A daily challenge or hero quest: choose the rival, then its game is set up.
  const playSetup = (setup) => {
    if (atMatchCap) { showCapNotice(); return; }
    setDailySetup(setup);
    setTrialChoosing(false);
    setCurrentScreen('difficulty');
  };

  // After choosing a computer: pick the map, unless the daily challenge or quest sets it.
  // A rival not conquered yet: first, a timed challenge or a normal duel.
  const handleChooseFoe = (difficulty) => {
    const foe = computerById(difficulty);
    setPendingChallenge(null);
    setPendingFoe(difficulty);
    if (foe && foe.level && !beatenLevels().has(foe.level)) { setCurrentScreen('challengePick'); return; }
    foeChosen(difficulty, null);
  };
  const foeChosen = (difficulty, challenge) => {
    setPendingChallenge(challenge);
    if (dailySetup && dailySetup.mapId) { setPendingFoe(null); handleSelectDifficulty(difficulty, null, challenge); return; }
    setCurrentScreen('mapPick');
  };

  const handleSelectDifficulty = (difficulty, chosenMapId = null, challenge = null) => {
    setTrialMode(false);
    setForceDraft(true);
    setAiDifficulty(difficulty);
    setGameMode('classic');
    setLocalSide(null);
    setGameState(null);
    setAutoPlayLocal(true);
    
    // Create a fresh local socket for single-player games
    // This prevents interfering with other players on the shared server
    if (localSocket) {
      localSocket.close();
    }
    const saveId = newSinglePlayerSaveId();
    setCurrentSaveId(saveId);
    const newLocalSocket = createOfflineSocket({ saveMeta: { aiDifficulty: difficulty, saveId }, record: { level: difficulty, mode: dailySetup && !dailySetup.quest ? 'daily' : 'cpu' } });
    setLocalSocket(newLocalSocket);
    setSocket(newLocalSocket);
    
    newLocalSocket.on('gameState', (state) => {
      setGameState(state);
      if (state && state.phase === 'draft') {
        setForceDraft(false);
      }
    });
    
    // Trigger connection and reset
    newLocalSocket._emit('connect');
    // The map the player chose, or a random one from those turned on in the
    // Maps menu; the daily challenge can set the map and a hero.
    let setup = (chosenMapId && gameSetupForMap(chosenMapId)) || chooseMapForNewGame();
    if (dailySetup) {
      if (dailySetup.mapId) setup = gameSetupForMap(dailySetup.mapId) || setup;
      if (dailySetup.hero) setup = { ...setup, includeHeroes: [dailySetup.hero] };
      // A hero quest: the heroes it asks for are always in the draft.
      if (dailySetup.quest) setup = { ...setup, includeHeroes: dailySetup.quest.heroes, quest: dailySetup.quest };
      setDailySetup(null);
    }
    // Players draft from the heroes they've unlocked, with some lent to fill a bigger map.
    setup = { ...setup, heroPool: withLentHeroes(unlockedHeroList().map((h) => h.name), setup.mapId), ...(typeof challenge === 'boolean' ? { challenge } : {}) };
    newLocalSocket.emit('resetGame', setup);
    
    setCurrentScreen('draft');
  };

  // Continue a game against the computer that was saved on this device.
  const handleResumeSinglePlayer = (saveId) => {
    setTrialMode(false);
    const save = loadSinglePlayerSave(saveId);
    if (!save) {
      setLocalSaves(listSinglePlayerSaves());
      return;
    }
    setCurrentSaveId(save.meta.saveId);
    closeAsyncMatch();
    if (localSocket) localSocket.close();
    setIsSinglePlayer(true);
    isSinglePlayerRef.current = true;
    setAiDifficulty(save.meta.aiDifficulty);
    setGameMode(save.state.gameMode || 'classic');
    setLocalSide(null);
    setMatchPlayers(null);
    setAutoPlayLocal(true);
    setGameState(null);
    setForceDraft(false);
    const engine = createOfflineSocket({ saveMeta: save.meta, record: { level: save.meta.aiDifficulty, mode: 'cpu' } });
    setLocalSocket(engine);
    setSocket(engine);
    engine.on('gameState', (state) => {
      setGameState(state);
      setForceDraft(false);
    });
    engine._emit('connect');
    engine.resume(save.state);
    setCurrentScreen('draft');
  };

  // Watch a friend's live game: the server adds this player to the game's
  // room, and the normal draft and battle screens show it read-only, facing
  // the friend's side.
  const startWatching = (friend) => {
    if (!onlineSocket || !onlineSocket.connected) {
      setFriendsNotice('Can’t reach the game server right now');
      return;
    }
    setFriendsNotice('');
    onlineSocket.emit('watchMatch', { friendId: friend.id }, (reply) => {
      if (!reply || !reply.ok) {
        setFriendsNotice((reply && reply.error) || 'Could not open that game');
        return;
      }
      closeAsyncMatch();
      if (localSocket) {
        localSocket.close();
        setLocalSocket(null);
      }
      isSinglePlayerRef.current = false;
      setIsSinglePlayer(false);
      setSocket(onlineSocket);
      setTrialMode(false);
      setAiDifficulty(null);
      setCurrentSaveId(null);
      setGameMode(reply.gameMode || 'classic');
      setLocalSide(reply.side || 'p1');
      setMatchPlayers(reply.players || null);
      setWatching({ friend: friend.username, friendId: friend.id, matchId: reply.matchId, relay: !!reply.relay, ended: false });
      setGameState(reply.state || null);
      setTurnClock(stampClock(reply.clock));
      setForceDraft(reply.relay ? false : !reply.state);
      setCurrentScreen('draft');
    });
  };
  const stopWatching = () => {
    if (onlineSocket) onlineSocket.emit('stopWatching');
    setWatching(null);
    setGameState(null);
    setLocalSide(null);
    setMatchPlayers(null);
    setFriendsNotice('');
    setCurrentScreen('friends');
  };

  const handleBackToMenu = () => {
    if (watchingRef.current) { stopWatching(); return; }
    setTrialMode(false);
    setTrialChoosing(false);
    setTrialDuel(false);
    if (asyncActiveRef.current) {
      // A duel just waits; nothing to tell the server.
      closeAsyncMatch();
    } else if (localSide && onlineSocket && onlineSocket.connected) {
      // If in an online match, notify server we're leaving
      onlineSocket.emit('leaveMatch');
    }
    
    // Clean up local socket if we were in single-player mode
    if (isSinglePlayer && localSocket) {
      localSocket.close();
      setLocalSocket(null);
    }
    
    // Restore online socket for menu/matchmaking
    if (onlineSocket) {
      setSocket(onlineSocket);
    }
    
    setGameState(null);
    setCurrentScreen('start');
    setAiDifficulty(null);
    setLocalSide(null);
    setMatchPlayers(null);
    setIsSinglePlayer(false);
    isSinglePlayerRef.current = false;
    setCurrentSaveId(null);
  };

  // Main menu in the in-game menu: the game waits where it can be saved, and
  // the player is asked first where leaving costs them something.
  const mainMenu = {
    onMainMenu: () => {
      if (watching) stopWatching();
      else if (asyncMatchId || currentSaveId) leaveToOpenMatches();
      else handleBackToMenu();
      setCurrentScreen('start');
    },
    mainMenuNote: watching || (gameState && gameState.winner) ? null : 'Your game is saved. Pick it up again from Open Matches.',
    mainMenuAsk: watching || asyncMatchId || currentSaveId || (gameState && gameState.winner) ? null
      : (localSide ? 'A live match can’t be saved. Leaving ends it, and your opponent wins.'
        : 'This game isn’t saved. You’ll start it over next time.'),
  };

  if (spellLabMode) {
    return <React.Suspense fallback={null}><SpellLab /></React.Suspense>;
  }

  if (testMode) {
    return <React.Suspense fallback={null}><TestBattle /></React.Suspense>;
  }

  const phase = gameState?.phase || null;
  const inBattle = !forceDraft && phase && phase !== 'draft';

  return (
    <div className={`app-container${watching && currentScreen === 'draft' ? ' fr-watching' : ''}`}>
      <UpdateBanner />
      {/* A newly unlocked hero: its own screen, and the full card to read. */}
      <HeroUnlockCelebration />
      {/* Static Background Image */}
      <img
        className="video-background"
        src={getAssetPath("/images/background/BSVBackground.webp")}
        alt=""
      />
      {/* Maps: until each has its own art, a colored wash over the background. */}
      {(currentScreen === 'draft' || currentScreen === 'battle' || inBattle) && gameState && gameState.mapId && getMap(gameState.mapId).tint ? (
        <div className="map-tint" style={{ background: getMap(gameState.mapId).tint }} aria-hidden="true" />
      ) : null}
      
      <div className="app-content">
        {currentScreen === 'start' && !cornerTaken && (
          <button className={`acct-pill${who && who.username ? '' : ' acct-pill-guest'}`} onClick={() => setAccountOpen(true)}>
            <AccountGold guest="Sign in" />
          </button>
        )}
        {accountOpen && (
          <AccountModal
            who={who}
            onClose={() => setAccountOpen(false)}
            onSignedIn={handleSignedIn}
            onSignedOut={handleSignedOut}
          />
        )}
        {currentScreen === 'start' && <StartScreen onCornerTaken={setCornerTaken} onSelectMode={handleSelectMode} onPlayQuest={playSetup} onMatchFound={handleMatchFound} onAccount={() => setAccountOpen(true)} socket={socket} onlineUser={onlineUser} openMatchCount={openMatchCount} waitingOnYouCount={yourTurnCount + localSaves.length} />}
        {currentScreen === 'maps' && (
          <MapsScreen backLabel={mapsBackTo === 'mapPick' ? '← Back to Choose the Battlefield' : undefined} onBack={() => { setCurrentScreen(mapsBackTo); setMapsBackTo('start'); }} />
        )}
        {currentScreen === 'challengePick' && pendingFoe && (
          <ChallengePick
            foe={computerById(pendingFoe)}
            onPick={(challenge) => foeChosen(pendingFoe, challenge)}
            onBack={() => { setPendingFoe(null); setCurrentScreen('difficulty'); }}
          />
        )}
        {currentScreen === 'mapPick' && pendingFoe && (
          <MapPick
            foeName={computerById(pendingFoe)?.name || null}
            onPick={(mapId) => { const foe = pendingFoe; setPendingFoe(null); handleSelectDifficulty(foe, mapId, pendingChallenge); }}
            onOpenMaps={() => { setMapsBackTo('mapPick'); setCurrentScreen('maps'); }}
            onBack={() => { if (pendingChallenge != null) { setCurrentScreen('challengePick'); return; } setPendingFoe(null); setCurrentScreen('difficulty'); }}
          />
        )}
        {currentScreen === 'daily' && (
          <DailyScreen
            onPlay={playSetup}
            onMaps={() => setCurrentScreen('maps')}
            onBack={() => setCurrentScreen('start')}
            onAccount={() => setAccountOpen(true)}
          />
        )}
        {currentScreen === 'achievements' && (
          <AchievementsScreen onBack={() => setCurrentScreen('start')} onAccount={() => setAccountOpen(true)} />
        )}
        {currentScreen === 'leaderboard' && (
          <LeaderboardScreen onBack={() => setCurrentScreen('start')} onAccount={() => setAccountOpen(true)} />
        )}
        {currentScreen === 'friends' && (
          <FriendsScreen
            signedIn={!!((onlineUser && onlineUser.signedIn) || (asyncApi.getIdentity() && asyncApi.getIdentity().username))}
            notice={friendsNotice}
            onWatch={startWatching}
            onBack={() => setCurrentScreen('start')}
            onAccount={() => setAccountOpen(true)}
          />
        )}
        {currentScreen === 'openMatches' && (
          <OpenMatchesScreen
            localSaves={localSaves}
            duels={duelList}
            duelsError={duelsError}
            notice={matchesNotice}
            onOpenLocal={handleResumeSinglePlayer}
            onAbandonLocal={(id) => { clearSinglePlayerSave(id); setLocalSaves(listSinglePlayerSaves()); }}
            onOpenDuel={openAsyncMatch}
            onChanged={() => setDuelsRefreshKey((k) => k + 1)}
            onNewComputerGame={() => handleSelectMode('singlePlayer')}
            onChallenge={() => handleSelectMode('duels')}
            onBack={() => setCurrentScreen('start')}
            onAccount={() => setAccountOpen(true)}
          />
        )}
        {currentScreen === 'duels' && (
          <DuelsScreen
            inviteCode={inviteCode}
            onInviteDone={() => setInviteCode(null)}
            onOpenMatch={openAsyncMatch}
            onOpenMatches={() => handleSelectMode('openMatches')}
            onBack={() => { setInviteCode(null); setTrialDuel(false); setCurrentScreen('start'); }}
            trial={trialDuel}
            refreshKey={duelsRefreshKey}
            onYourTurnCount={setYourTurnCount}
            localOpenCount={localSaves.length}
          />
        )}
        {currentScreen === 'difficulty' && (
          <DifficultySelect
            trial={trialChoosing}
            onSelectDifficulty={trialChoosing ? startTrial : handleChooseFoe}
            onDuelFriend={() => handleSelectMode('trialDuel')}
            highlight={!trialChoosing && dailySetup && (dailySetup.levels || dailySetup.note) ? dailySetup : null}
            onBack={() => { setDailySetup(null); handleBackToMenu(); }}
          />
        )}
        {currentScreen === 'tower' && <TowerMode onExit={handleBackToMenu} />}
        {currentScreen === 'story' && <StoryMode onExit={handleBackToMenu} />}
        {currentScreen === 'ice' && <TrialIce onExit={handleBackToMenu} />}
        {currentScreen === 'league4' && <League4Mode gameState={gameState} socket={socket} localSide={localSide} matchPlayers={matchPlayers} onExit={handleBackToMenu} />}
        {currentScreen === 'forfeitSim' && forfeitSim && (
          <ForfeitSim
            key={`sim-${forfeitSim.then}`}
            startState={forfeitSim.startState}
            userSide={forfeitSim.userSide}
            matchPlayers={forfeitSim.matchPlayers}
            onDone={endForfeitSim}
          />
        )}
        {currentScreen === 'betting' && <BettingMode socket={socket} onExit={handleBackToMenu} />}
        {currentScreen === 'draft' && asyncMatchId && !gameState && (
          <div className="bv-menu duel-screen" style={{ justifyContent: 'center' }}>
            <div className="duel-note">Opening your duel…</div>
          </div>
        )}
        {currentScreen === 'draft' && watching && !gameState && (
          <div className="bv-menu duel-screen" style={{ justifyContent: 'center' }}>
            <div className="duel-note">{watching.ended ? 'The game has ended' : `Opening ${watching.friend}’s game…`}</div>
          </div>
        )}
        {currentScreen === 'draft' && !inBattle && (!asyncMatchId || gameState) && !(watching && !gameState) && <DraftBoard clock={isSinglePlayer ? null : turnClock} gameId={watching || asyncMatchId ? null : currentSaveId} relayInfo={watching ? null : describeGame({ aiDifficulty, trial: trialMode, asyncDuel: !!asyncMatchId, matchPlayers, localSide, gameMode })} key={watching ? `watch-${watching.matchId}` : (asyncMatchId || currentSaveId || 'draft')} onExitMatch={isPhoneLayout && (asyncMatchId || currentSaveId) ? leaveToOpenMatches : null} mainMenu={mainMenu} onForfeit={watching ? null : forfeitMatch} forfeitLabel={asyncMatchId ? 'Forfeit duel' : (aiDifficulty ? 'Forfeit game' : 'Forfeit match')} aiDifficulty={aiDifficulty} socket={socket} gameState={gameState} localSide={localSide} matchPlayers={matchPlayers} spectating={!!watching} />}
        {currentScreen === 'draft' && inBattle && (
          <BattlePhase
            clock={isSinglePlayer ? null : turnClock}
            gameState={gameState}
            socket={socket}
            key={watching ? `watch-${watching.matchId}` : (asyncMatchId || currentSaveId || 'battle')}
            gameId={watching || asyncMatchId ? null : currentSaveId}
            spectating={!!watching}
            asyncDuel={!!asyncMatchId}
            logKey={asyncMatchId ? `duel:${asyncMatchId}` : (currentSaveId ? `sp:${currentSaveId}` : null)}
            onExitMatch={isPhoneLayout && (asyncMatchId || (currentSaveId && !(gameState && gameState.winner))) ? leaveToOpenMatches : null}
            mainMenu={mainMenu}
            onGameEnd={watching ? stopWatching : (asyncMatchId ? leaveToOpenMatches : handleBackToMenu)}
            onForfeit={watching || (gameState && gameState.winner) ? null : forfeitMatch}
            aiDifficulty={aiDifficulty}
            trial={!watching && (trialMode || !!(gameState && gameState.trial))}
            resultMode={watching || trialMode || (gameState && gameState.trial) ? null : (aiDifficulty ? 'cpu' : (asyncMatchId ? 'duel' : (localSide ? 'online' : null)))}
            autoPlay={autoPlayLocal || !!aiDifficulty || !!localSide}
            localSide={localSide}
            disableBackgroundFastForward={true}
            matchPlayers={matchPlayers}
          />
        )}
        {currentScreen === 'draft' && watching && (
          <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--tide fr-watch-bar" onClick={stopWatching} title="Stop watching">
            <span className="fr-watch-title">{watching.ended ? 'The game has ended' : (watching.reconnecting ? `${watching.friend} lost connection…` : `Watching ${watching.friend}`)}</span>
            <span className="fr-watch-leave">Leave ›</span>
          </button>
        )}
        {currentScreen === 'draft' && !isPhoneLayout && (asyncMatchId || currentSaveId) && !(currentSaveId && gameState && gameState.winner) && (
          <button className="duel-exit" onClick={leaveToOpenMatches} title="This match is saved and waits for you">‹ Matches</button>
        )}
        {duelToast && !(asyncMatchId && duelToast.matchId === asyncMatchId) && (
          <div
            className={`duel-toast${duelToast.top ? ' duel-toast--top' : ''}`}
            role="status"
            onClick={() => { const id = duelToast.matchId; setDuelToast(null); if (id) openAsyncMatch(id); }}
          >
            {duelToast.text}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;