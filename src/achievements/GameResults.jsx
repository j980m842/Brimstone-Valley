import React, { useEffect, useRef, useState } from 'react';
import { Gold } from '../gold/Gold.jsx';
import { recordGame } from './achievementsClient.js';
import { XP_PER_DAILY } from '../../shared/achievements.js';
import { getSpellById } from '../spells.js';
import { HEROES } from '../heroes.js';
import getAssetPath from '../utils/assetPath';

const fmt = (n) => Number(n || 0).toLocaleString();
export const spellName = (id) => { const s = id ? getSpellById(id) : null; return (s && s.name) || id || 'a spell'; };
export const heroImage = (name) => { const h = HEROES.find((x) => x && x.name === name); return h && h.image ? getAssetPath(h.image) : null; };

// One achievement's progress bar: where it was, where it is, the next milestone.
export function TrackBar({ change }) {
  const c = change;
  const target = c.next != null ? c.next : c.to;
  const pct = target ? Math.min(100, Math.round((c.to / target) * 100)) : 100;
  const fromPct = target ? Math.min(pct, Math.round((Math.min(c.from, target) / target) * 100)) : 0;
  return (
    <div className={`ach-row${c.reached.length ? ' ach-row--new' : ''}`}>
      <div className="ach-row-icon">
        {c.hero && heroImage(c.name) ? <img src={heroImage(c.name)} alt="" /> : <span>{c.icon || '★'}</span>}
      </div>
      <div className="ach-row-main">
        <div className="ach-row-top">
          <span className="ach-row-name">{c.hero ? `${c.name} victories` : c.name}</span>
          {c.reached.length ? <span className="ach-new">{c.reached.length > 1 ? `${c.reached.length} milestones!` : 'Milestone!'}</span> : null}
        </div>
        <div className="ach-bar" aria-hidden="true">
          <div className="ach-bar-was" style={{ width: `${fromPct}%` }} />
          <div className="ach-bar-now" style={{ width: `${pct}%` }} />
        </div>
        <div className="ach-row-sub">
          {c.detail ? c.detail : (
            <>
              {c.record ? `New record: ${fmt(c.to)}` : `${fmt(c.to)}${c.next != null ? ` / ${fmt(c.next)}` : ''} ${c.unit}`}
              {c.next == null ? ' · every milestone reached' : ''}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function LevelBar({ level, before }) {
  if (!level) return null;
  const span = Math.max(1, level.to - level.from);
  const pct = Math.min(100, Math.round(((level.points - level.from) / span) * 100));
  const up = before && before.level < level.level;
  return (
    <div className={`ach-level${up ? ' ach-level--up' : ''}`}>
      <div className="ach-level-top">
        <span className="ach-level-num">{up ? `Level up! Level ${level.level}` : `Level ${level.level}`}</span>
        <span className="ach-level-pts">{before && level.points > before.points ? <b className="ach-level-gain">+{fmt(level.points - before.points)} XP · </b> : null}{fmt(level.points)} / {fmt(level.to)} XP</span>
      </div>
      <div className="ach-bar"><div className="ach-bar-now" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

// Shown in the victory banner: this game's score and what it did for your achievements.
export default function GameResults({ game, onAccount }) {
  const [shown, setShown] = useState(null);
  const sentFor = useRef(null);

  useEffect(() => {
    if (!game || !game.gameId || sentFor.current === game.gameId) return;
    // A forfeited game played out by the computer: shown, never recorded.
    if (game.mode === 'forfeitSim') return;
    sentFor.current = game.gameId;
    recordGame(game).then((r) => { if (sentFor.current === game.gameId) setShown(r); }).catch(() => {});
  }, [game]);

  if (!game) return null;
  const sp = game.scoreParts;
  const fmtStrength = (v) => (Math.round(Number(v) * 10) / 10).toString();
  return (
    <div className="ach-results" onClick={(e) => e.stopPropagation()}>
      {game.score != null ? (
        <div className="ach-score">
          <div className="ach-score-label">{game.won ? 'Victory score' : 'Score'}</div>
          <div className="ach-score-num">{game.score}</div>
          {sp ? (
            <div className="ach-score-how">
              {sp.strength == null
                ? (game.won
                  ? `100 + ${sp.health} Health left + 3 × ${sp.heroes} heroes standing`
                  : `100 − (${sp.health} Health + 3 × ${sp.heroes} heroes the winner had left)`)
                : (() => {
                  const scale = sp.scale && sp.scale !== 1 ? ` × ${sp.scale === 1.75 ? '7/4' : sp.scale === 1.4 ? '7/5' : sp.scale} for team size` : '';
                  const inner = `${fmtStrength(sp.strength)} strength + 3 × ${sp.heroes} heroes left`;
                  return game.won ? `100 + (${inner})${scale}` : `100 − (the winner’s ${inner})${scale}`;
                })()}
            </div>
          ) : null}
        </div>
      ) : null}

      {shown && shown.gold ? <div className="gold-won">+<Gold amount={shown.gold} /> gold</div> : null}

      {game.rivalName && !(shown && shown.notCounted) ? (
        game.conquered
          ? <div className="ach-conquer">{game.rivalName} conquered!</div>
          : <div className="ach-conquer ach-conquer--not">Win in Challenge Rival mode to conquer {game.rivalName}</div>
      ) : null}

      <div className="ach-game-stats">
        <div><b>{fmt(game.damage)}</b><span>damage dealt</span></div>
        <div><b>{fmt(game.slain)}</b><span>heroes slain</span></div>
        <div><b>{game.bestCast ? fmt(game.bestCast.amount) : '–'}</b><span>{game.bestCast ? `mightiest cast: ${game.bestCast.hero ? `${game.bestCast.hero}’s ` : ''}${spellName(game.bestCast.spellId)}` : 'mightiest cast'}</span></div>
      </div>

      {shown && shown.daily ? (
        <div className={`daily-result${shown.daily.justDone ? ' daily-result--done' : ''}`}>
          <div className="daily-result-top">
            {shown.daily.justDone ? 'Daily challenge complete!' : shown.daily.done ? 'Daily challenge done for today' : 'Daily challenge not finished yet'}
          </div>
          <div className="daily-result-text">{shown.daily.text}</div>
          {shown.daily.justDone ? <div className="daily-result-xp">+{XP_PER_DAILY} XP</div> : <div className="daily-result-reward">Finish it for +{XP_PER_DAILY} XP</div>}
          {shown.daily.done ? (
            <div className="daily-result-streak">🔥 {shown.daily.streak} {shown.daily.streak === 1 ? 'day' : 'days'} in a row · longest {shown.daily.best}</div>
          ) : null}
        </div>
      ) : null}

      {/* Hero quests this game finished, or was set up for and missed. */}
      {shown && shown.quests ? shown.quests.map((q) => (
        <div key={q.hero} className={`daily-result hq-result${q.done ? ' daily-result--done' : ''}`}>
          <div className="daily-result-top">{q.done ? `${q.hero}’s quest complete!` : `${q.hero}’s quest not finished yet`}</div>
          <ul className="hq-lines">
            {q.lines.map((l) => <li key={l.text} className={l.ok ? 'is-met' : 'is-missed'}>{l.text}</li>)}
          </ul>
        </div>
      )) : null}

      {shown && shown.changes && shown.changes.length ? (
        <div className="ach-changes">
          {shown.changes.slice(0, 8).map((c) => <TrackBar key={c.id} change={c} />)}
        </div>
      ) : null}
      {shown && shown.notCounted ? <div className="ach-guest">You haven’t reached this rival yet, so this game doesn’t count.</div> : null}
      {shown ? <LevelBar level={shown.levelAfter} before={shown.levelBefore} /> : null}

      {shown && shown.guest ? (
        <div className="ach-guest">
          Playing as a guest: your level and heroes are kept on this device only.
          {onAccount ? <button type="button" className="lb-link" onClick={onAccount}>Make an account to keep them everywhere</button> : null}
        </div>
      ) : shown && shown.offline ? (
        <div className="ach-guest">Couldn’t reach the server: this game is saved on this device and will be added next time.</div>
      ) : null}
    </div>
  );
}
