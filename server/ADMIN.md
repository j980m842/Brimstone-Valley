# Duel server admin

Tools for dealing with a bad player name or a troublemaker. They're off until
the server has an `ADMIN_TOKEN` secret.

## Turning them on (once)

Make a long random token, save it in your password manager, then give it to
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
