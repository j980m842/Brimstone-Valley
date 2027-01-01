#!/usr/bin/env node
// Read the recorded games against rivals from the duel server
// (server/gameReviews.js keeps the 30 most recent).
//
//   node scripts/reviews.mjs                 list the games, newest first
//   node scripts/reviews.mjs get [n|id]      save one (default: the newest; n=2 is
//                                            the one before) to game-reviews/<id>.json
//                                            and print a turn-by-turn summary
//   node scripts/reviews.mjs training        fetch the games kept for training the top
//                                            rivals (new ones only) to game-reviews/training/
//
// The admin token is read from $BV_ADMIN_TOKEN or ~/.brimstone-admin-token
// (never printed). The server is $BV_SERVER or the live one.
// Saved games go in game-reviews/ (ignored by git: they hold player data).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const SERVER = (process.env.BV_SERVER || 'https://brimstone-valley-duels.fly.dev').replace(/\/+$/, '');
const tokenFile = path.join(os.homedir(), '.brimstone-admin-token');
const TOKEN = (process.env.BV_ADMIN_TOKEN || (fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8') : '')).trim();
if (!TOKEN) { console.error(`No admin token: set BV_ADMIN_TOKEN or put it in ${tokenFile}`); process.exit(1); }
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'game-reviews');

const NAMES = { cpu1: 'Dimwick', 'super-easy': 'Randor', easy: 'Gearhart', cpu4: 'Brassmind', medium: 'Brassmind', cpu5: 'Crankton', cpu6: 'Perplexa', cpu7: 'Vaultmind', cpu8: 'Sapiento', cpu9: 'Mnemos', cpu10: 'Thomas', cpu11: 'Sir Hokmash', seer: 'The Magi Karedin', floren: 'Lady Floren', cpu12: 'Prof. Lockte', 'extra-hard': 'Perplexa' };
const rival = (lv) => (NAMES[lv] ? `${NAMES[lv]} (${lv})` : lv || '?');

const call = async (p) => {
  const r = await fetch(`${SERVER}/reviews${p}`, { headers: { 'x-admin-token': TOKEN } });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${r.status}`);
  return data;
};
const when = (t) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// "Water Golem 9/9 R" style, by side.
const ROWS = ['front', 'mid', 'back'];
function boardLine(b) {
  if (!b) return '(none)';
  return Object.entries(b).map(([slot, t]) => `${t.n}${t.dead ? ' †' : ` ${t.hp}hp`} ${slot.startsWith('R') ? 'reserve' : ROWS[t.row] || slot}`).join(', ');
}

function report(g) {
  const lines = [];
  const say = (s = '') => lines.push(s);
  say(`${g.id}  ${when(g.receivedAt)}  build ${g.build}`);
  say(`Player: ${g.player ? (g.player.username || g.player.name) : 'guest'}   Rival: ${rival(g.level)}   Map: ${g.map}   Mode: ${g.mode}${g.resumed ? '   (resumed from a save)' : ''}`);
  if (g.device) say(`Device: ${g.device.w}x${g.device.h}${g.device.touch ? ' touch' : ''}  ${g.device.ua}`);
  const r = g.result || {};
  say(`Result: ${r.left ? 'left before the end' : `winner ${r.winner}`} after ${r.rounds} round(s)`);
  say();
  const picks = (side) => g.draft.filter((d) => d.t === 'pick' && d.side === side).map((d) => `${d.hero} (${d.row === 'R' ? 'reserve' : ROWS[d.row]})`).join(', ');
  say(`Draft  you: ${picks('p1')}`);
  say(`       rival: ${picks('p2')}`);
  const bans = (side) => g.draft.filter((d) => d.t === 'ban' && d.side === side).map((d) => d.hero || '(skipped)').join(', ');
  if (g.draft.some((d) => d.t === 'ban')) { say(`Bans   you: ${bans('p1')}`); say(`       rival: ${bans('p2')}`); }
  say();
  if (g.problems && g.problems.length) {
    say(`PROBLEMS (${g.problems.length}):`);
    for (const p of g.problems) say(`  round ${p.round}: ${p.kind}${p.outcome ? ` - ${p.outcome}` : ''}${p.reason ? ` - ${p.reason}` : ''}${p.error ? ` - ${String(p.error).split('\n')[0]}` : ''}${p.hero ? ` (${p.hero})` : ''}`);
    say();
  } else {
    say('No problems recorded.');
    say();
  }
  let rivalMoves = 0;
  let rivalSkips = 0;
  for (const rd of g.rounds) {
    say(`Round ${rd.n} (priority ${rd.priority})`);
    say(`  you:   ${boardLine(rd.before && rd.before.p1)}`);
    say(`  rival: ${boardLine(rd.before && rd.before.p2)}`);
    for (const a of rd.ai || []) {
      say(`  rival thought ${a.ms != null ? `${(a.ms / 1000).toFixed(1)}s` : ''}: ${a.chosen || '(nothing)'}${a.hero ? ` [${a.hero}]` : ''}${a.error ? '  ERROR' : ''}${a.dropped ? `  DROPPED: ${a.dropped}` : ''}`);
    }
    for (const m of rd.moves || []) {
      const what = m.from === m.to ? 'stays put' : `${m.hero} ${m.from} -> ${m.to}${m.swappedWith ? ` (swaps with ${m.swappedWith})` : ''}`;
      say(`  ${m.side === 'p2' ? 'rival' : 'you  '} move: ${what}  [${m.outcome}]`);
      if (m.side === 'p2') { if (m.from === m.to || m.outcome !== 'applied') rivalSkips += 1; else rivalMoves += 1; }
    }
  }
  say();
  say(`Rival moves made: ${rivalMoves}, skipped or refused: ${rivalSkips}`);
  const lastRival = g.rounds.length ? (g.rounds[g.rounds.length - 1].after || {}).p2 : null;
  const benched = lastRival ? Object.entries(lastRival).filter(([slot, t]) => slot.startsWith('R') && !t.dead) : [];
  if (benched.length) say(`Rival heroes still in reserve at the end: ${benched.map(([, t]) => `${t.n} ${t.hp}hp`).join(', ')}`);
  return lines.join('\n');
}

const [cmd = 'list', which] = process.argv.slice(2);
if (cmd === 'training') {
  try {
    const { games } = await call('/admin/training');
    const dir = path.join(OUT, 'training');
    fs.mkdirSync(dir, { recursive: true });
    let fetched = 0;
    for (const g of games) {
      const file = path.join(dir, `${g.id}.json`);
      if (fs.existsSync(file)) continue;
      if (fetched) await new Promise((r) => setTimeout(r, 1200)); // the server allows 60 a minute
      const { game } = await call(`/admin/training/${encodeURIComponent(g.id)}`);
      fs.writeFileSync(file, JSON.stringify(game));
      fetched += 1;
    }
    const wins = games.filter((g) => g.won).length;
    console.log(`${games.length} game(s) kept: people won ${wins}, lost ${games.length - wins}. Fetched ${fetched} new to ${dir}`);
    process.exit(0);
  } catch (e) {
    console.error(`Failed: ${e.message}`);
    process.exit(1);
  }
}
try {
  const { games } = await call('/admin');
  if (cmd === 'list') {
    if (!games.length) console.log('No games recorded yet.');
    games.forEach((s, i) => console.log(`${String(i + 1).padStart(2)}. ${s.id}  ${when(s.at)}  ${(s.player || 'guest').padEnd(14)} vs ${rival(s.level).padEnd(18)} ${String(s.map).padEnd(9)} ${s.mode.padEnd(6)} ${s.left ? 'left' : `won by ${s.winner}`} in ${s.rounds}r${s.problems ? `  ${s.problems} problem(s)` : ''}`));
  } else if (cmd === 'get') {
    const pick = !which ? games[0] : (/^\d+$/.test(which) ? games[Number(which) - 1] : games.find((s) => s.id === which));
    if (!pick) throw new Error('No such game');
    const { game } = await call(`/admin/${encodeURIComponent(pick.id)}`);
    fs.mkdirSync(OUT, { recursive: true });
    const file = path.join(OUT, `${game.id}.json`);
    fs.writeFileSync(file, JSON.stringify(game, null, 1));
    console.log(report(game));
    console.log(`\nFull record saved to ${file}`);
  } else {
    console.log('Usage: node scripts/reviews.mjs [list] | get [n|id] | training');
  }
} catch (e) {
  console.error(`Failed: ${e.message}`);
  process.exit(1);
}
