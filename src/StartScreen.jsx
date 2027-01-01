import React, { useEffect, useState } from 'react';
import OnlineLobby from './online/OnlineLobby.jsx';
import OptionsModal from './OptionsModal';
import musicManager from './MusicManager';
import { TRIAL_NAME, TRIAL_NOTE } from './trial/trialScript.js';
import { ICE_NAME, ICE_TAG } from './trial/iceScript.js';
import { useExperience, isTrialDone, getShowTrial } from './experience.js';
import HeroCompendium from './HeroCompendium.jsx';
import BugReportModal from './bugReport/BugReportModal.jsx';
import { dailyStatus, DAILY_EVENT } from './daily/dailyClient.js';
import { ACHIEVEMENTS_EVENT, cachedAchievements, skeletonKeyOpen } from './achievements/achievementsClient.js';
import { onlineStatus, questHeroes, watchUnlocks, ONLINE_LEVEL, ONLINE_RIVAL_NAME } from './unlocks/heroUnlocksClient.js';
import ExitButton from './components/ExitButton.jsx';

export default function StartScreen({ onSelectMode, onPlayQuest, onMatchFound, onAccount, socket, onlineUser, onCornerTaken = null, openMatchCount = 0, waitingOnYouCount = 0 }) {
  const [showOnlineMenu, setShowOnlineMenu] = useState(false);
  // 'main' (Play, Leaderboard, Hero Compendium, Settings) or 'play' (the modes).
  const [menuView, setMenuView] = useState('main');
  // "Start here" on Trial by Fire until it's been played (or the player is Experienced).
  useExperience(); // re-renders when the Trial settings change
  // Played once (on this device, or by this account): Trial by Fire leaves
  // the Play menu unless Settings brings it back.
  const trialDone = isTrialDone() || !!(((cachedAchievements() || {}).progress || {}).trial);
  const isNewPlayer = !trialDone;
  const showTrial = !trialDone || getShowTrial();
  const [showCompendium, setShowCompendium] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [showBugReport, setShowBugReport] = useState(false);
  // Off the first menu, the top right corner is the way back, so App hides the account button.
  const cornerTaken = showOnlineMenu || menuView !== 'main' || showOptions || showBugReport;
  useEffect(() => { if (onCornerTaken) onCornerTaken(cornerTaken); }, [cornerTaken]); // eslint-disable-line react-hooks/exhaustive-deps
  const [daily, setDaily] = useState(() => dailyStatus());
  const [online, setOnline] = useState(() => onlineStatus());
  const [quests, setQuests] = useState(() => questHeroes().length);
  useEffect(() => watchUnlocks(() => { setOnline(onlineStatus()); setQuests(questHeroes().length); }), []);
  useEffect(() => {
    const refresh = () => setDaily(dailyStatus());
    window.addEventListener(DAILY_EVENT, refresh);
    window.addEventListener(ACHIEVEMENTS_EVENT, refresh);
    return () => { window.removeEventListener(DAILY_EVENT, refresh); window.removeEventListener(ACHIEVEMENTS_EVENT, refresh); };
  }, []);

  return (
    <div
      className={`bv-menu${showOnlineMenu || menuView !== 'main' ? ' bv-menu--sub' : ' bv-menu--home'}`}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        gap: '20px',
        padding: '20px',
        zIndex: 1000,
      }}
    >
      <h1 className="bv-menu-title">
        <span className="bv-menu-title-top">Brimstone</span>
        <span className="bv-menu-title-bottom">Valley</span>
      </h1>

      {showOnlineMenu && (
        <OnlineLobby
          socket={socket}
          onlineUser={onlineUser}
          onMatchFound={onMatchFound}
          onSelectMode={onSelectMode}
          onAccount={onAccount}
          onBack={() => setShowOnlineMenu(false)}
        />
      )}

      {!showOnlineMenu && menuView === 'main' && (
        <>
          <button
            className="bv-menu-btn bv-menu-btn--ember bv-menu-continue"
            onClick={() => {
              musicManager.tryPlay();
              setMenuView('play');
            }}
          >
            Play
            {waitingOnYouCount > 0 ? <span className="bv-menu-badge" aria-label={`${waitingOnYouCount} waiting on you`}>{waitingOnYouCount}</span> : null}
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--gold"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('daily');
            }}
          >
            <span className="bv-menu-btn-stack">
              <span>Daily Challenge{daily.done ? ' ✓' : ''}</span>
              <span className="bv-menu-btn-note">{daily.streak > 0 ? `🔥 ${daily.streak} ${daily.streak === 1 ? 'day' : 'days'} in a row` : 'A new puzzle every day'}</span>
            </span>
            {!daily.done ? <span className="bv-menu-badge" aria-label="Today's challenge is waiting">!</span> : null}
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--iron"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('leaderboard');
            }}
          >
            Leaderboard
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--iron"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('friends');
            }}
          >
            Friends
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--gold"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('achievements');
            }}
          >
            Achievements
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--tide"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('maps');
            }}
          >
            Maps
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--jade"
            onClick={() => {
              musicManager.tryPlay();
              setShowCompendium(true);
            }}
          >
            Hero Compendium
            {quests > 0 ? <span className="bv-menu-badge" aria-label={`${quests} hero ${quests === 1 ? 'quest' : 'quests'}`}>!</span> : null}
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--iron"
            onClick={() => {
              musicManager.tryPlay();
              setShowOptions(true);
            }}
          >
            Settings
          </button>

          <button className="bv-menu-btn bv-menu-btn--iron" onClick={() => setShowBugReport(true)}>
            Report a Bug
          </button>
        </>
      )}

      {!showOnlineMenu && menuView === 'play' && (
        <>
          <ExitButton onClick={() => setMenuView('main')} />
          {showTrial ? (
          <button
            className={`bv-menu-btn ${isNewPlayer ? 'bv-menu-btn--gold bv-menu-trial bv-menu-start-here' : 'bv-menu-btn--iron'}`}
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('trial');
            }}
          >
            {isNewPlayer ? <span className="bv-menu-start-shine" aria-hidden="true" /> : null}
            {isNewPlayer ? (
              <span className="bv-menu-btn-stack">
                <span>{TRIAL_NAME}</span>
                <span className="bv-menu-btn-note">{TRIAL_NOTE}</span>
              </span>
            ) : TRIAL_NAME}
          </button>
          ) : null}

          <button
            className="bv-menu-btn bv-menu-btn--tide"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('ice');
            }}
          >
            <span className="bv-menu-btn-stack">
              <span>{ICE_NAME}</span>
              <span className="bv-menu-btn-note">{ICE_TAG}</span>
            </span>
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--ember"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('singlePlayer');
            }}
          >
            Single Player vs. Rivals
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--crimson"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('duels');
            }}
          >
            Duel a Friend
          </button>

          <button
            className="bv-menu-btn bv-menu-btn--bronze bv-menu-continue"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('openMatches');
            }}
          >
            Open Matches
            {waitingOnYouCount > 0 ? <span className="bv-menu-badge" aria-label={`${waitingOnYouCount} waiting on you`}>{waitingOnYouCount}</span> : null}
          </button>

          {/* Not ready for everyone yet: only with the skeleton key unlocked. */}
          {skeletonKeyOpen() ? (
            <button
              className="bv-menu-btn bv-menu-btn--jade"
              onClick={() => {
                musicManager.tryPlay();
                onSelectMode('story');
              }}
            >
              Relic Hunt (Story)
            </button>
          ) : null}

          <button
            className="bv-menu-btn bv-menu-btn--arcane"
            onClick={() => {
              musicManager.tryPlay();
              onSelectMode('tower');
            }}
          >
            Tower of Shattered Champions
          </button>

          <button
            className={`bv-menu-btn bv-menu-btn--tide${online.open ? '' : ' bv-menu-btn--locked'}`}
            aria-disabled={!online.open}
            onClick={() => {
              if (!online.open) return;
              musicManager.tryPlay();
              setShowOnlineMenu(true);
            }}
          >
            {online.open ? 'Multiplayer Online' : (
              <span className="bv-menu-btn-stack">
                <span>🔒 Multiplayer Online</span>
                <span className="bv-menu-btn-note">
                  {[online.beatRival ? null : `Conquer ${ONLINE_RIVAL_NAME}`, online.level >= ONLINE_LEVEL ? null : `Reach level ${ONLINE_LEVEL} (you're ${online.level})`].filter(Boolean).join(' · ')}
                </span>
              </span>
            )}
          </button>

          <button className="bv-menu-back" onClick={() => setMenuView('main')}>
            ← Back
          </button>
        </>
      )}

      {/* Settings */}
      {showOptions && <OptionsModal onClose={() => setShowOptions(false)} />}
      {showCompendium && <HeroCompendium onBack={() => setShowCompendium(false)} onPlayQuest={onPlayQuest} onMaps={() => onSelectMode('maps')} />}
      {showBugReport && <BugReportModal onClose={() => setShowBugReport(false)} />}
    </div>
  );
}
