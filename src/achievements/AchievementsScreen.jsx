import React, { useEffect, useMemo, useState } from 'react';
import {
  ACHIEVEMENTS, HERO_TIERS, LEVEL_REWARDS, REWARD_TYPE_NAMES, ART_REWARD_TYPES,
  heroTrack, tiersReached, totalPoints, levelFor, unitFor, topHeroes, detailFor, TOP_HEROES,
} from '../../shared/achievements.js';
import { skeletonKeyOpen, isSignedIn, loadAchievements, cachedAchievements, flushPending, ACHIEVEMENTS_EVENT } from './achievementsClient.js';
import { chooseTitle } from '../online/asyncApi.js';
import { LevelBar, heroImage, spellName } from './GameResults.jsx';
import ExitButton from '../components/ExitButton.jsx';

const fmt = (n) => Number(n || 0).toLocaleString();
const GROUPS = [
  { id: 'battle', name: 'Battle' },
  { id: 'records', name: 'Records' },
  { id: 'daily', name: 'Daily Challenges' },
  { id: 'computers', name: 'Rivals' },
  { id: 'tower', name: 'Tower' },
  { id: 'story', name: 'Story' },
];

// One track: its milestones as pips, and the bar to the next one.
function Track({ track, progress }) {
  const value = track.value(progress);
  const reached = tiersReached(track, value);
  const next = track.tiers[reached];
  const prev = reached > 0 ? track.tiers[reached - 1] : 0;
  const pct = next != null ? Math.round(((value - prev) / Math.max(1, next - prev)) * 100) : 100;
  const detail = track.id === 'bestCast' && progress.bestCast
    ? `${progress.bestCast.hero ? `${progress.bestCast.hero}’s ` : ''}${spellName(progress.bestCast.spellId)}`
    : null;
  return (
    <div className={`ach-track${reached ? '' : ' ach-track--locked'}`}>
      <div className="ach-row-icon"><span>{track.icon}</span></div>
      <div className="ach-row-main">
        <div className="ach-row-top">
          <span className="ach-row-name">{track.name}</span>
          <span className="ach-pips" aria-label={`${reached} of ${track.tiers.length} milestones`}>
            {track.tiers.map((t, i) => <i key={t} className={i < reached ? 'on' : ''} title={fmt(t)} />)}
          </span>
        </div>
        <div className="ach-bar"><div className="ach-bar-now" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
        <div className="ach-row-sub">
          {detailFor(track, progress) ? detailFor(track, progress) : <>
          {track.record ? `Best: ${fmt(value)}` : fmt(value)}
          {next != null ? ` · next milestone ${fmt(next)} ${unitFor(track, next)}` : ' · every milestone reached'}
          {detail ? ` · ${detail}` : ''}
          </>}
        </div>
      </div>
    </div>
  );
}

export default function AchievementsScreen({ onBack, onAccount }) {
  const signedIn = isSignedIn();
  const [view, setView] = useState(() => (signedIn ? cachedAchievements() : null));
  const [error, setError] = useState('');
  const [busyTitle, setBusyTitle] = useState(false);

  useEffect(() => {
    if (!signedIn) return undefined;
    let live = true;
    flushPending().catch(() => {}).finally(() => {
      loadAchievements().then((v) => { if (live) setView(v); }).catch((e) => { if (live && !view) setError(e.message || String(e)); });
    });
    const onChange = () => { const c = cachedAchievements(); if (c && live) setView(c); };
    window.addEventListener(ACHIEVEMENTS_EVENT, onChange);
    return () => { live = false; window.removeEventListener(ACHIEVEMENTS_EVENT, onChange); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  const progress = (view && view.progress) || {};
  const level = view && view.level ? view.level : levelFor(totalPoints(progress));
  // Your top heroes by wins (only these count toward your level).
  const heroes = useMemo(() => {
    const wins = progress.heroWins || {};
    return topHeroes(progress).map((name) => ({ name, wins: wins[name] || 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.heroWins]);

  const pickTitle = async (title) => {
    setBusyTitle(true);
    try { const v = await chooseTitle(title); setView(v); } catch (e) { setError(e.message || String(e)); }
    setBusyTitle(false);
  };

  if (!signedIn) {
    return (
      <div className="bv-menu duel-screen">
        <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Achievements</h1>
        <div className="bv-menu-panel duel-panel lb-me">
          <div>Achievements are saved to your account.</div>
          <button type="button" className="lb-link" onClick={onAccount}>Sign in or create an account</button>
          <div className="lb-small">As a guest you still see what each game would earn on the results screen, but it starts over every game.</div>
        </div>
        <button className="bv-menu-back" onClick={onBack}>← Back to Main Menu</button>
      </div>
    );
  }

  const titles = (view && view.titles) || [];
  return (
    <div className="bv-menu duel-screen ach-screen">
      <ExitButton onClick={onBack} label="Back to Main Menu" />
      <h1 className="bv-menu-heading">Achievements</h1>

      <div className="ach-panel ach-summary">
        <div className="ach-summary-level">Level {level.level}</div>
        {view && view.title ? <div className="ach-summary-title">{view.title}</div> : null}
        <LevelBar level={level} />
        <div className="ach-summary-stats">
          <div><b>{fmt(progress.games)}</b><span>games</span></div>
          <div><b>{fmt(progress.wins)}</b><span>wins</span></div>
          <div><b>{progress.bestScore != null ? fmt(progress.bestScore) : '–'}</b><span>best score</span></div>
        </div>
        {titles.length ? (
          <label className="ach-title-pick">
            <span>Title</span>
            <select className="bv-menu-input" value={(view && view.title) || ''} disabled={busyTitle} onChange={(e) => pickTitle(e.target.value || null)}>
              <option value="">None</option>
              {titles.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        ) : null}
      </div>

      {error ? <div className="bv-menu-panel duel-panel duel-error">{error}</div> : null}
      {!view && !error ? <div className="bv-menu-panel duel-panel duel-note">Loading…</div> : null}

      {GROUPS.map((g) => (
        <section key={g.id} className="ach-section">
          <h2 className="ach-section-title">{g.name}</h2>
          {ACHIEVEMENTS.filter((t) => t.group === g.id && (!t.hunt || skeletonKeyOpen())).map((t) => <Track key={t.id} track={t} progress={progress} />)}
        </section>
      ))}

      <section className="ach-section">
        <h2 className="ach-section-title">Favorite Heroes</h2>
        <div className="lb-small ach-section-note">Your top {TOP_HEROES} heroes by wins (every hero on a winning team counts). Milestones at {HERO_TIERS.join(', ')} wins.</div>
        {heroes.length === 0 ? <div className="lb-small ach-section-note">Win a game and your heroes show up here.</div> : null}
        <div className="ach-heroes">
          {heroes.map((h) => {
            const reached = tiersReached(heroTrack(h.name), h.wins);
            return (
              <div key={h.name} className={`ach-hero${h.wins ? '' : ' ach-hero--none'}`} title={`${h.name}: ${h.wins} wins`}>
                {heroImage(h.name) ? <img src={heroImage(h.name)} alt="" loading="lazy" /> : <div className="ach-hero-blank" />}
                <div className="ach-hero-name">{h.name}</div>
                <div className="ach-hero-wins">{h.wins} {h.wins === 1 ? 'win' : 'wins'}</div>
                {reached ? <div className="ach-hero-tier" aria-label={`${reached} milestones`}>{'★'.repeat(reached)}</div> : null}
              </div>
            );
          })}
        </div>
      </section>

      <section className="ach-section">
        <h2 className="ach-section-title">Level Rewards</h2>
        <div className="ach-rewards">
          {LEVEL_REWARDS.map((r) => {
            const got = level.level >= r.level;
            const art = ART_REWARD_TYPES.includes(r.type);
            return (
              <div key={`${r.level}-${r.name}`} className={`ach-reward${got ? ' ach-reward--got' : ''}`}>
                <span className="ach-reward-level">Lv {r.level}</span>
                <span className="ach-reward-name">{r.name}</span>
                <span className="ach-reward-type">{REWARD_TYPE_NAMES[r.type]}{art ? ' · art coming soon' : ''}</span>
              </div>
            );
          })}
        </div>
      </section>

      <button className="bv-menu-back" onClick={onBack}>← Back to Main Menu</button>
    </div>
  );
}
