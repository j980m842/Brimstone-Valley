# Duel server admin

Tools for dealing with a bad player name or a troublemaker. They're off until
the server has an `ADMIN_TOKEN` secret.

## Turning them on (once)

Make a long random token (at least 16 characters; shorter ones leave the tools off), save it in your password manager, then give it to
the server (this restarts it):

```bash
fly secrets set ADMIN_TOKEN=<your token> -a brimstone-valley-duels
```

Below, `$T` is that token and `$S` is `https://brimstone-valley-duels.fly.dev`.

## Find a player

Searches names and usernames (up to 50 results); gives each player's `id`.

```bash
curl -s -H "x-admin-token: $T" "$S/async/admin/players?q=somename"
```

## Rename a player

Changes the name everywhere, including their duels.

```bash
curl -s -H "x-admin-token: $T" -H "content-type: application/json" \
  -d '{"id":"PLAYER_ID","name":"Player"}' "$S/async/admin/rename"
```

## Block or unblock a player

Blocking signs them out on every device, keeps them out, and resets their
name to "Player". Send `"blocked":false` to let them back in.

```bash
curl -s -H "x-admin-token: $T" -H "content-type: application/json" \
  -d '{"id":"PLAYER_ID"}' "$S/async/admin/block"
```

## What runs on its own

- Names (guest names, usernames, renames) go through a filter
  (`server/moderation.js`) for swearing, slurs, sexual words, and names
  pretending to be staff ("admin", "moderator", "official"). It sees through
  l33t spelling, spacing and repeated letters. Names saved before the filter
  existed are reset to "Player" when the server starts.
  - To block another word, add it to `ANYWHERE` (matched inside other
    letters) or `WHOLE_WORD` (matched only on its own). If a fair name gets
    refused, add the ordinary word to `ALLOWED`.
- Limits per address: 20 new guests and 10 new accounts an hour, 600
  requests a minute, 30 open live connections, 60 challenge-link tries per
  10 minutes; sign-in already allows 10 wrong tries per name and 40 per
  address per 15 minutes.
- Limits per player: 30 challenges and 10 name changes an hour.
- Limits per live connection: 1200 messages a minute, 30 searches for a
  match a minute, 10 new betting lobbies a minute.

## Backups

Two kinds, both automatic:

- **Fly snapshots:** Fly copies the whole data disk once a day and keeps 14
  days of copies. Restore one with
  `fly volumes snapshots list vol_4oy7qw07xykgdn9r` and then
  `fly volumes create bv_data --snapshot-id <id> -a brimstone-valley-duels`
  (makes a new disk from it; the machine then needs moving onto that disk).
- **Off-site copy:** every day the "Back up duel server data" GitHub job
  downloads the data, encrypts it, and keeps it for 30 days under the job's
  run (Actions tab → a run → Artifacts). It's encrypted because the repository
  is public.

The off-site copies open only with the private key
`~/BrimstoneValley-backup-key.pem` on the Mac that set this up. **Keep a copy of that file
somewhere safe (a password manager).** Without it the off-site copies can't be
opened. Anyone who has it can read the backups, so never commit or share it.

### Restoring an off-site copy

```bash
gh run download <run id> -R j980m842/Brimstone-Valley
openssl cms -decrypt -binary -inform DER -inkey ~/BrimstoneValley-backup-key.pem \
  -in bv-data-<date>.tar.gz.cms -out data.tar.gz
tar -tzf data.tar.gz          # look inside first
```

Then put it on the server and unpack it over the data folder:

```bash
fly ssh sftp shell -a brimstone-valley-duels     # then: put data.tar.gz /data/restore.tar.gz
fly ssh console -a brimstone-valley-duels -C "tar -xzf /data/restore.tar.gz -C /data"
fly machine restart -a brimstone-valley-duels
```

The backup download needs the `BACKUP_TOKEN` secret, set on both Fly and
GitHub (same value). To change it, set a new random value in both places.

## Bug reports

Players send reports from **Report a Bug** (main menu, and Options during a
game); the game also sends its own errors. They're saved on the server
(`/data/bug-reports`, part of the daily backup) and deleted after 180 days.
Reading them needs the same `ADMIN_TOKEN`. Put the token in
`~/.brimstone-admin-token` (one line, `chmod 600`), then:

```bash
node scripts/bugs.mjs            # new reports
node scripts/bugs.mjs all        # every report
node scripts/bugs.mjs get <id>   # save one to bug-reports/<id>.json (not committed)
node scripts/bugs.mjs mark <id> fixed "note"
```
