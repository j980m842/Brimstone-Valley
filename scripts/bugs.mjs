#!/usr/bin/env node
// Read bug reports from the duel server (server/bugReports.js).
//
//   node scripts/bugs.mjs                 list new reports
//   node scripts/bugs.mjs all             list every report
//   node scripts/bugs.mjs get <id>        save one report to bug-reports/<id>.json and print a summary
//   node scripts/bugs.mjs mark <id> <new|seen|fixed|wontfix> [note]
//
// The admin token is read from $BV_ADMIN_TOKEN or ~/.brimstone-admin-token
// (never printed). The server is $BV_SERVER or the live one.
// Saved reports go in bug-reports/ (ignored by git: they hold player data).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const SERVER = (process.env.BV_SERVER || 'https://brimstone-valley-duels.fly.dev').replace(/\/+$/, '');
const tokenFile = path.join(os.homedir(), '.brimstone-admin-token');
const TOKEN = (process.env.BV_ADMIN_TOKEN || (fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8') : '')).trim();
if (!TOKEN) { console.error(`No admin token: set BV_ADMIN_TOKEN or put it in ${tokenFile}`); process.exit(1); }
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bug-reports');

const call = async (method, p, body) => {
  const r = await fetch(`${SERVER}/bugs${p}`, { method, headers: { 'x-admin-token': TOKEN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${r.status}`);
  return data;
};
const when = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16);

const [cmd = 'new', id, status, ...noteParts] = process.argv.slice(2);
try {
  if (cmd === 'new' || cmd === 'all') {
    const { reports } = await call('GET', `/admin${cmd === 'new' ? '?status=new' : ''}`);
    if (!reports.length) console.log(cmd === 'new' ? 'No new reports.' : 'No reports.');
    for (const r of reports) console.log(`${r.id}  ${when(r.at)}  ${r.kind.padEnd(6)} ${String(r.status).padEnd(7)} ${r.count > 1 ? `x${r.count} ` : ''}${r.version || ''}  ${r.title}`);
  } else if (cmd === 'get' && id) {
    const { report: r } = await call('GET', `/admin/${encodeURIComponent(id)}`);
    fs.mkdirSync(OUT, { recursive: true });
    const file = path.join(OUT, `${r.id}.json`);
    fs.writeFileSync(file, JSON.stringify(r, null, 2));
    console.log(`${r.id}  ${when(r.at)}  ${r.kind}  ${r.status}${r.count > 1 ? `  seen ${r.count} times` : ''}`);
    console.log(`Build ${r.client?.build}  screen: ${r.client?.mode}  ${r.client?.userAgent || ''}`);
    if (r.description) console.log(`\n${r.description}\n`);
    if (r.error) console.log(`\n${r.error.message}\n${r.error.stack}\n`);
    console.log(`Game attached: ${r.game ? Object.keys(r.game).filter((k) => k !== '_trimmed').join(', ') : 'no'}${r.game?._trimmed ? ` (trimmed: ${r.game._trimmed.join('; ')})` : ''}`);
    console.log(`Saved to ${file}`);
  } else if (cmd === 'mark' && id && status) {
    await call('POST', `/admin/${encodeURIComponent(id)}`, { status, ...(noteParts.length ? { note: noteParts.join(' ') } : {}) });
    console.log(`${id} marked ${status}`);
  } else {
    console.log('Usage: node scripts/bugs.mjs [new|all] | get <id> | mark <id> <new|seen|fixed|wontfix> [note]');
  }
} catch (e) {
  console.error(`Failed: ${e.message}`);
  process.exit(1);
}
