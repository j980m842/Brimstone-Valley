# Launch checklist

What Brimstone Valley needs before it goes public. Targets: Cloudflare Pages,
web game sites (itch.io, Newgrounds, CrazyGames, Poki, Game Jolt), all sharing
the one duel server; then the App Store and Google Play if donations cover the
fees. No ads or sales for now, but nothing should make adding them later hard.

Status: [ ] to do · [~] in progress · [x] done · [k] keep in mind (no task yet)

## 1. Before any public launch

- [x] 1.1 Shrink the game download: 402 MB → 79 MB. Images are WebP made by `scripts/optimize_images.py` from originals in `art-source/` (365 MB → 27 MB); spell sheets also fixed to show whole frames. Images and sounds load when needed.
  - [x] 1.1b Sounds re-encoded (52 MB → 27 MB) by `scripts/optimize_audio.sh` from originals in `art-source/sounds/`. Whole game now 56 MB.
- [x] 1.2 Empty matchmaking: the online lobby shows how many players are online; with too few, it offers Challenge a Friend, Play vs Computer, or Search anyway; after 45 s of searching it suggests the same.
- [k] 1.3 Asset rights: art is AI-made. Keep in mind: no hero or spell should look like a known character or artist's work; answer honestly if a portal or store asks about AI content. Quick web search found no "Brimstone Valley" trademark or game.
  - [ ] 1.3b Free name search on the USPTO trademark database (tmsearch.uspto.gov) for "Brimstone Valley".
- [x] 1.4 Server data backups: Fly disk snapshots daily (kept 14 days) plus an encrypted off-site copy daily from a GitHub job (kept 30 days). Restore steps in `server/ADMIN.md`.
  - [x] 1.4b Second copy of `~/BrimstoneValley-backup-key.pem` kept off this Mac (the only key that opens the off-site copies).
  - [x] 1.4c Backup job is on master and runs daily at 07:23 UTC. If backup.yml changes, copy it to master too.
- [x] 1.5 Server abuse protection: rate limits on new guests/accounts, challenges, name changes and live connections; filter for offensive or staff-impersonating names; admin rename and block (see `server/ADMIN.md`).
  - [ ] 1.5b Set the `ADMIN_TOKEN` secret on Fly so the admin tools work.
  - [k] 1.5c A "report player" button, if we ever add anything players can write besides names.
- [x] 1.6 Version check: each build writes version.json; the game checks it and the server's protocol (`shared/protocol.js`) every 10 minutes and shows a Reload banner. Bump PROTOCOL_VERSION when a server change breaks older copies.
- [x] 1.7 Leftover development files removed; Spell Lab and Test Battle only load in local development.
- [x] 1.8 Difficulty names are Easy, Medium, Hard (a harder computer later becomes "Extra Hard").
  - [ ] 1.8b Finish Betting Lobbies, 4-Player League and Relic Hunt before launch.
- [k] 1.9 Bug pass on real phones and desktop; clean rejoin after a dropped connection in live matches.

## 1S. Security minimum

- [x] Passwords stored as slow salted hashes (scrypt); sign-in tokens stored hashed; wrong-password limits.
- [x] HTTPS everywhere (GitHub Pages / Cloudflare and Fly).
- [x] Server decides game results (players can't send a made-up win); request size limits.
- [x] Abuse limits and name filter (1.5); admin block (needs `ADMIN_TOKEN`, 1.5b).
- [x] Secrets only in GitHub/Fly secrets, none in the repository (checked history).
- [x] Push alerts only to real browser push services.
- [x] Basic response headers for Cloudflare (`src/public/_headers`).
- [x] Backups (1.4).
- [x] S1 Server packages updated to versions without known security holes (npm audit: 0).
- [k] S2 Check dependencies again before launch and every few months (`npm audit` in `server/`).
- [k] S3 Spending cap stays on (monthlyBudget.js) so attacks can't run up a bill.

## 2. Legal basics

- [x] 2.1 Privacy Policy and Terms of Use at `legal/privacy.html` and `legal/terms.html` (linked from Options and account creation). Run by "the Brimstone Valley team"; no governing-law clause.
  - [ ] 2.1b Replace `[CONTACT EMAIL]` in both pages before launch.
- [x] 2.2 Account deletion in the account screen (password to confirm); guests can delete their guest player too.
- [x] 2.3 Accounts are 13+ (checkbox when creating one, also enforced by the server); anyone can play as a guest.

## 3. Web game sites

- [k] 3.1 Running inside a portal's frame: guests may be wiped each visit, so tell players an account gives the best experience; notifications need the browser permission; per-site settings (share-link address, features on/off).
- [k] 3.2 Per-site switches for outside links (donation link), portal sign-in systems, portal ad SDKs.
- [k] 3.3 Portal review needs: load time, loading screen, works without fullscreen, sound pauses when the tab is hidden.
- [k] 3.4 Store-page material: icon, cover, screenshots, trailer, description.

## 4. App Store and Google Play (when donations cover it)

- [k] 4.1 Wrap with Capacitor (not the Electron desktop app).
- [k] 4.2 iOS: no outside donation links; tips only through Apple in-app purchase, or hide the link.
- [k] 4.3 Native notifications (APNs / FCM) in place of web push.
- [k] 4.4 Costs: Apple $99/year; Google $25 once, plus a 12-tester, 14-day closed test for new personal accounts.
- [k] 4.5 Store listings: screenshots per device size, age rating, privacy details.

## 5. Worth doing, not blocking

- [k] 5.1 Donation button, switchable per platform (see 3.2, 4.2).
- [k] 5.2 Crash and error reporting (e.g. Sentry free tier).
- [k] 5.3 Privacy-friendly visit counts (Cloudflare Web Analytics, no cookies).
- [k] 5.4 Performance on cheap Android phones; proper loading screen.
- [k] 5.5 A `main` branch for releases, separate from `phone-test`.

## Notes

- The Electron desktop app (src/electron) is left alone for now.
- Every new site's address must be added to the duel server's allowed origins (CORS_ORIGINS in server/server.js).
