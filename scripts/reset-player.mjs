#!/usr/bin/env node
// Puts one account back to level 1, as if it had just been made, to see the
// game as a new player does. Needs to be signed in to Fly (`fly auth login`).
//
//   node scripts/reset-player.mjs show  <username>
//   node scripts/reset-player.mjs reset <username>
//   node scripts/reset-player.mjs undo  <username>   # back to before the last reset
//
// Reset clears level, achievements, rival wins, daily streak, title and hero /
// map unlocks. It keeps the login, friends, rating, duels, saved games and
// best leaderboard score. What it clears is first saved on the server in
// /data/player-resets, which is what undo reads.
//
// The server keeps players in memory, so reset and undo restart it (under a
// minute; live games are interrupted). Each device also remembers rivals
// beaten and heroes seen: clear the site's data there and sign in again.
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';

const APP = 'brimstone-valley-duels';
export const FIELDS = ['achievements', 'title', 'unlockAll', 'skeletonOpen', 'experience', 'createdAt'];

// Runs on the server. Plain CommonJS, sent as text.
export async function remote(action, username, dataDir, FIELDS) {
  const fs = require('fs');
  const path = require('path');
  const file = path.join(dataDir, 'async-players.json');
  const dir = path.join(dataDir, 'player-resets');
  const players = JSON.parse(fs.readFileSync(file, 'utf8'));
  const found = Object.values(players).filter((p) => p.username && p.username.toLowerCase() === username.toLowerCase());
  if (found.length !== 1) { console.log(`ERROR: ${found.length} accounts called ${username}`); return; }
  const p = found[0];
  const safeId = String(p.id).replace(/[^A-Za-z0-9_-]/g, '');
  const save = (f, v) => { fs.writeFileSync(`${f}.reset.tmp`, JSON.stringify(v)); fs.renameSync(`${f}.reset.tmp`, f); };
  if (action === 'reset') {
    fs.mkdirSync(dir, { recursive: true });
    const before = {};
    FIELDS.forEach((k) => { if (k in p) before[k] = p[k]; });
    save(path.join(dir, `${safeId}-${Date.now()}.json`), before);
    FIELDS.forEach((k) => { delete p[k]; });
    p.experience = 'new';
    p.createdAt = Date.now(); // accounts older than the rival ladder have every rival open
    save(file, players);
  } else if (action === 'undo') {
    const last = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => f.startsWith(`${safeId}-`) && f.endsWith('.json')).sort().pop();
    if (!last) { console.log('ERROR: nothing to undo'); return; }
    const before = JSON.parse(fs.readFileSync(path.join(dir, last), 'utf8'));
    FIELDS.forEach((k) => { delete p[k]; });
    Object.assign(p, before);
    save(file, players);
    fs.renameSync(path.join(dir, last), path.join(dir, `${last}.undone`));
  }
  const { levelFor, totalPoints } = await import(path.join(process.cwd(), 'shared/achievements.js'));
  const a = p.achievements || {};
  console.log(`RESULT ${JSON.stringify({
    username: p.username, level: levelFor(totalPoints(a)).level, games: a.games || 0,
    rivalsBeaten: Object.keys(a.cpu || {}).filter((k) => a.cpu[k] && a.cpu[k].wins > 0),
    title: p.title || null, unlockAll: !!p.unlockAll, experience: p.experience || null,
    createdAt: new Date(p.createdAt).toISOString(), friends: (p.friends || []).length, rating: p.rating,
  })}`);
}

const onServer = (action, username) => {
  const code = `(${remote.toString()})(${JSON.stringify(action)}, ${JSON.stringify(username)}, process.env.DATA_DIR || '/data', ${JSON.stringify(FIELDS)}).catch((e) => console.log('ERROR: ' + e.message));`;
  const b64 = Buffer.from(code).toString('base64');
  const out = execFileSync('fly', ['ssh', 'console', '-a', APP, '-C', `sh -c 'echo ${b64} | base64 -d | node -'`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const line = out.split('\n').find((l) => /^(RESULT|ERROR)/.test(l.trim()));
  if (!line || line.trim().startsWith('ERROR')) throw new Error(line ? line.trim() : `No answer from the server:\n${out}`);
  return JSON.parse(line.trim().slice(7));
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, username] = process.argv.slice(2);
  if (!['show', 'reset', 'undo'].includes(action) || !username) {
    console.error('Usage: node scripts/reset-player.mjs show|reset|undo <username>');
    process.exit(1);
  }
  try {
    console.log('Now:   ', onServer('show', username));
    if (action !== 'show') {
      const wrote = onServer(action, username);
      const [machine] = JSON.parse(execFileSync('fly', ['machine', 'list', '-a', APP, '--json'], { encoding: 'utf8' }));
      execFileSync('fly', ['machine', 'restart', machine.id, '-a', APP], { stdio: 'inherit' });
      const after = onServer('show', username);
      console.log('After: ', after);
      // A save by the running server just before the restart would undo the edit.
      if (after.createdAt !== wrote.createdAt || after.level !== wrote.level) throw new Error('The change did not stick; run it again.');
      console.log('Done.');
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
