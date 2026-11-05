# Bonus features

The brief says "add 3+ features to take this platform further" and lists ten ideas. This file uses **the brief's numbering** (taken from the numbering used in this repository's task list; the brief PDF itself was not re-read when this file was last updated). Only what is built and can be shown is claimed, with the files and tests next to it, and a way for a marker to see it working in the live game.

| Brief # | Idea | Status |
|---|---|---|
| 10 | Game URL shared allows viewing in real time | **built** (polling; no sign-in needed) |
| 9 | NPC profiles | **built** (a tag on each rival) |
| 6 | Difficulty levels for NPCs | **built** (easy / normal / hard) |
| 2 | Analytics per player | **built** (game statistics panel) |
| 8 | Prevent cheating | **built** (server is the referee, and more) |
| 4 | Graphics and animations | **built** (landing page, attack globe, dice playback, sounds) |

Six are claimed. Four ideas are **not built**; see the last section.

---

## 10. Game URL shared allows viewing in real time (done)

**Components.** `src/lib/live.ts` (the waiting times: `LIVE_MIN_MS` 3 s, `LIVE_MAX_MS` 30 s, `nextDelay`); `src/components/board/useLiveGame.ts` (the timer: one question at a time, nothing while the tab is hidden); `src/components/board/useBoard.ts` (`poll`, which reads the public game and the events after the last one seen and hands them to the same playback the owner's own moves use); `BoardScreen.tsx` (a small LIVE / PAUSED tag in the existing SPECTATING style).
**Where it appears.** `/games/{id}` for anyone who is not the owner, signed in or not: SPECTATING plus LIVE. The owner's page has no tag and is not polled; it is driven by their own moves.
**Data flow.** Every 3 s (doubling to 30 s while nothing changes, and again after a failure; back to 3 s after a change) the page calls `GET /api/games/{id}`. Only when the revision or last event number has moved does it call `GET /api/games/{id}/events?after=<last seen>` (up to 5 pages) and queue those events into the board's playback (1X / 2X / 4X, SKIP, commentary re-reads), which ends on the server's exact state. No hidden tab, no finished game, no write, no new route, no new package, no Firestore listener from the browser.
**Marks justification.** The shared link is the platform's showcase: a second person watches the same game unfold, with the same reasons, dice and commentary, with no sign-in. Polling reuses the two public routes already covered by the security rules and tests, so it adds no new attack surface. Cost: about 3 to 20 small reads a minute per watching tab, less when idle, none when hidden.
**Evidence.** `tests/liveView.test.tsx` (fake timers: the waiting times; a visitor without sign-in sees LIVE and sends only GETs; new events arrive and play back; back-off 3, 6, 12 s and back to 3 s after a change; PAUSED and back-off on failures; no questions while the tab is hidden or after the game ended or the page closed; the owner is never polled); `tests/board.test.tsx` (spectator cases).
**How to test it with two windows.** Start a campaign in window A (signed in). Copy the address `/games/{id}`. Open it in window B, a private window where you are not signed in. B shows SPECTATING and LIVE. Play in A (reinforce, attack, end turn); within about 3 seconds B plays the new events in the feed and the countries change, and the rivals' turns replay in B just as they do in A. Leave A alone: B asks less often (every 6, 12, 24, 30 s). Switch B to another tab: its tag reads PAUSED and it asks nothing until you come back.

## 9. NPC profiles (done)

**Components.** `src/domain/npcSettings.ts` (`NPC_PROFILES`: aggressive, balanced, defensive; `assignProfiles`), `ScoringNpcStrategy` (one shared scoring function, with the profile's weights and thresholds), `src/services/GameService.ts` (`createGame` gives each NPC a random profile and saves it), `src/lib/board.ts` (`profileOf`, which turns the saved name into a label), `PlayersPanel.tsx` and `VictoryScreen.tsx` (the small tag).
**Where it appears.** A small AGGRESSIVE / BALANCED / DEFENSIVE tag on each rival in the PLAYERS panel of the board (`/games/{id}`) and in the final standings (`/games/{id}/victory`); none on the human's row. The effect also shows in each NPC decision's written reason in the event feed.
**Data flow.** `createGame` draws a profile for each of the nine NPCs on the server and saves it with the game (`npc.profiles`, by in-game player id, never a uid). `GET /api/games/{id}` already sent that label map, so no API changed. `NpcTurnService` rebuilds each NPC's brain from it every turn. The browser only reads the label; the weights and thresholds behind it never leave the server.
**Marks justification.** Different personalities from one shared strategy (the brief's "one strategy" is kept; only numbers differ), and visible to the player. Because the label is the whole disclosure, a player learns an NPC's temperament, which is part of the fiction, but not its numbers or its next move.
**Evidence.** `tests/npcSettings.test.ts`, `tests/npcGameSetup.test.ts`, `tests/ScoringNpcStrategy.test.ts` (the profiles and what they do); `tests/npcProfileTags.test.tsx` (nine tags on the PLAYERS panel and in the standings, none for the human, none for an older game without profiles, the public view holds the labels but no numbers or uid).

## 6. Difficulty levels for NPCs (built)

**Components.** `src/domain/npcSettings.ts` (`NPC_DIFFICULTIES`, the three named sets of numbers below); `src/domain/NpcStrategy.ts` (`ScoringNpcStrategy`, which reads them); `src/domain/AttackEstimator.ts` (the dice simulation behind each win-chance estimate); `src/services/moveSchemas.ts` (`createGameSchema` accepts `difficulty`); `src/components/newgame/NewGameScreen.tsx` (the choice, one plain line each); `src/lib/myGames.ts` (shows it in the list).
**What the three levels are (the numbers in the code).**

| | easy | normal | hard |
|---|---|---|---|
| Dice simulations per win-chance estimate (`trials`) | 30 | 150 | 300 |
| Random error added to each estimate (`estimateNoise`, 0 to 1) | 0.15 | 0.04 | 0 |
| Chance per turn of a hasty, unscored choice (`blunderChance`) | 25% | 4% | 0% |
| Lends soldiers between its own countries and defends threatened ones (`usesLogistics`) | no | yes | yes |

The rules never change between levels; only these numbers do. The difficulty is chosen once, when the game is created.
**Where it appears.** `/new-game`, step `[ 03 ] DIFFICULTY`; each row of `/games` shows the game's difficulty.
**Data flow.** The browser sends `{countryCode, difficulty}` to `POST /api/games`. The server saves the choice in the game (`npc.difficulty`) and rebuilds each NPC's brain from it on every NPC turn. The browser never sends or receives NPC numbers. A game saved before difficulty existed plays as normal.
**Why it earns marks.** A clean extension of the single shared NPC strategy: different judgement from the same code, with every number in one reviewable file and no per-level branches except `usesLogistics`.
**What the tests show, and what they do not.** `tests/npcSettings.test.ts`, `tests/ScoringNpcStrategy.test.ts`, `tests/npcGameSetup.test.ts`, `tests/newGame.test.tsx`, `tests/myGames.test.tsx` check the numbers, how they are used and the screens. The slow simulation tests (`npm run test:strength`, `tests/strength/npcVsRandom.test.ts`) check that **every profile and difficulty beats a random bot in at least 60% of its games**. They do **not** check that harder levels win more often than easier ones, and this file makes no such claim.
**How a marker sees it live.** Start two campaigns, one on easy and one on hard, and read the NPC reasons in the event feed (`/games/{id}`); the difficulty is also listed on My games.

## 2. Analytics per player: game statistics (done)

**Components.** `src/lib/gameStats.ts` (the pure function `computeGameStats`, `luckText`, `sampleTerritory`); `src/components/victory/StatsPanel.tsx` (draws it); `src/components/victory/VictoryScreen.tsx` (loads the game and its events).
**Where it appears.** `/games/{id}/victory`, panel `[ 03 ] STATISTICS`; reached from the `> VIEW RESULT` button on My games. Per nation: attacks won / lost, conquests, soldiers lost, dice wins against the 15-in-36 chance; plus rounds played and the human's territory round by round as segmented bars.
**Data flow.** The browser fetches `GET /api/games/{id}` and the paged `GET /api/games/{id}/events`; `computeGameStats` reads `game_created`, `battle_round`, `conquest`, `attack_stopped` and each event's round, and returns plain numbers. Nothing is stored, no new endpoint, nothing secret is read.
**Marks justification.** A real analysis of the event log (ownership followed through every conquest, both sides of every dice pair, an expected-value comparison), with the logic a pure, tested function and the component only drawing. Evidence: `tests/gameStats.test.ts` (answers worked out by hand from `tests/helpers/statsLog.ts`), `tests/statsPanel.test.tsx`, `tests/victory.test.tsx`.

## 8. Preventing cheating (built)

**What the server does, and the test or file that shows it.**
1. **The server is the referee.** Every rule is applied on the server (`src/domain/`, `src/services/GameService.ts`); the browser sends only intentions such as "attack Brazil from South Africa" (`src/services/moveSchemas.ts`: strict zod schemas, unknown fields refused, so a result cannot even be sent). Tests: `tests/gameApi.test.ts`, `tests/gameFlow.test.ts`, `tests/boardActions.test.tsx`.
2. **Dice are rolled on the server at the moment of the roll**, and only the result is stored. No seed or pre-rolled dice is in any public document. Test: `tests/gameFlow.test.ts` ("no random state appears in the stored game or events").
3. **Only the owner can play, and only on their turn.** `withUser` proves who is calling (401), `assertCanPlay` checks owner and turn (403 / 409), and the service repeats the check. Tests: `tests/assertCanPlay.test.ts`, `tests/authGuard.test.ts`, `tests/gameFlow.test.ts`, `tests/gameFullFlow.test.ts`.
4. **Revision check.** Every move carries the game's revision; a stale or repeated request is refused with 409 and applies nothing, and the save is all-or-nothing against the revision it loaded. Tests: `tests/gameApi.test.ts`, `tests/gameFlow.test.ts` ("the same roll sent twice rolls once").
5. **A closed browser mid-attack is safe.** The attack in progress (and a conquest waiting to be settled) is part of the saved game, so reopening the page resumes the same attack and a different attack cannot be started to escape a bad roll. Tests: `tests/gameFlow.test.ts`, `tests/Game.test.ts`.
6. **Spectators are read-only.** Anyone with the link can read one game and its events; they get no controls, and `firestore.rules` denies every browser write to `games` and `events` and any listing of games. Only the server (Admin SDK) writes. `src/` has no delete path, and no secret or Firebase uid other than `ownerUid` is in a public document. Tests: `tests/architecture.test.ts`, `tests/emulator/rules.firestore.test.ts` (needs the Firestore emulator), `tests/board.test.tsx` (spectator cases).
7. **Rate limits** (`src/services/limits.ts`, `src/services/RateLimiter.ts`, fixed windows counted in Firestore; test `tests/rateLimit.test.ts`): starting games 10 an hour per user; moves 120 a minute per user; a user's own game list 300 a minute; public reads 600 a minute per IP address.
8. **Gemini caps** (commentary is the only use of Gemini; NPC decisions never depend on it). Per game 40 calls, 12 of them kept for conquests, eliminations and the end of the game; 10 calls a minute per server instance; 80 a day per user; a 4 second limit per call; after a quota error (HTTP 429) no Gemini calls for 5 minutes. Over any cap, template lines are written instead, and every line is labelled AI or template. Constants in `src/domain/commentary/limits.ts` and `limits.ts`; tests `tests/commentary.test.ts`, `tests/commentaryDailyCap.test.ts`, `tests/commentaryFlow.test.ts`.
9. **Security headers** (`src/lib/securityHeaders.ts`, applied in `next.config.ts`, test `tests/securityHeaders.test.ts`): `nosniff`, a strict referrer policy, `X-Frame-Options: DENY`, an enforced `frame-ancestors 'none'` Content-Security-Policy, a permissions policy that turns off camera, microphone, location, payment and USB, and a fuller Content-Security-Policy in **report-only** mode (it reports in the browser console and blocks nothing).
10. **Abandoned games** (`src/services/limits.ts`, `src/services/gameView.ts`, `src/lib/myGames.ts`, test `tests/abandonedGames.test.ts`): a game still in progress with no move for 30 days is marked ABANDONED in My games and stops counting toward the limit of 10 games in progress. This is worked out from the game's last-updated time when needed; nothing is stored and there is no scheduler. Making a move makes it active again. Nothing ends or deletes the game.
11. **Resign.** The owner can end a game that was left open: `POST /api/games/{id}/resign` is owner only, revision-checked, works on any turn (a mid-attack is dropped) and is refused while a conquest waits to be settled. The game is saved as lost with no winner and no longer counts toward the limit of 10. Tests: `tests/resign.test.ts`, `tests/resignUi.test.tsx`.
**Where it appears.** Behind every action on the board; visible as the "state was out of date, reloaded" and "action refused" lines and the `> RESIGN` control.
**Why it earns marks.** Anti-cheat is built into the architecture rather than added on, and each claim has a test.
**Known limits (honest).** There is no automatic timeout that ends a game: an attack left open stays as it is until the owner returns or resigns. The creation limit of 10 is checked just before saving, so two simultaneous creations could briefly make 11 (accepted as assumption A10). The Content-Security-Policy is report-only apart from `frame-ancestors`.
**How a marker sees it live.** Open a game link in a private window (SPECTATING: no controls). As the owner, play a move in two tabs and see the second one refused with the "out of date" line. Close the tab mid-attack and reopen it: the same attack resumes.

## 4. Graphics and animations (built)

**Components and where each appears.**
- **Landing page `/`** (`src/components/landing/`):
  - the Dither wave background (`BackgroundDither.tsx`, vendored `Dither.tsx`), which slows while the page scrolls;
  - the hero (`LandingHero.tsx`): headline and tagline straight on the dither under a soft shade, and the pixel hero globe (`HeroGlobe.tsx`, `src/lib/globe/hero.ts`), a dot-matrix earth in the interface green drawn on a plain 2D canvas, with a still SVG first and a single frame under reduced motion;
  - the orange start button (`StartButton.tsx`) built on the vendored React Bits SpecularButton (`src/components/vendor/SpecularButton.tsx`): a light edge that follows the cursor, and a solid fallback look if WebGL2 is unavailable;
  - "How it works" (`HowItWorks.tsx`, `StepCard.tsx`): three React Bits PixelCards (`src/components/vendor/PixelCard.tsx`) with green pixels that appear on scroll and hover;
  - the boot screen (`BootScreen.tsx`, `src/lib/bootGate.ts`), a terminal start-up on the first visit of a session, which does not flash.
- **Every page:** scanlines, the blinking cursor, neon hover and press effects, cut-corner panels (`src/app/globals.css`, `src/components/hud/`), a page fade on route change.
- **Board `/games/{id}`:**
  - the attack globe (`GlobePanel.tsx`, `src/lib/globe/`): a 2D-canvas orthographic globe with land outlines and a flag marker for each country, which turns to the target of an attack, draws an arc from the attacker and pulses a ring, and flashes the new owner's colour on a conquest;
  - dice tiles shown in pair order with the losses on each side and a short highlight (`BattlePanel.tsx`);
  - events played back one by one at 1X / 2X / 4X or skipped (`EventFeed.tsx`, `useBoard.ts`);
  - a "what now" line and a phase tracker (`GuideBar.tsx`, `src/lib/gameGuide.ts`).
- **Victory screen:** the pixel globe, animated for a win and a single still frame for a loss (`VictoryScreen.tsx`); segmented bars for the statistics.
- **Sounds** (`src/lib/sound.ts`, `src/lib/sfx.ts`), built on Web Audio with no sound files: an 8-bit boot jingle, and short synthesised sounds for your turn, an attack, the dice, wins and losses of a die, a conquest, being conquered, winning, losing, a soft button click, and quiet ticks for rivals' events (thinned at 2X, none at 4X). At most 4 sounds a second, gain capped at 0.15, nothing before the first interaction, silent without error when the browser blocks audio, and the SOUND ON/OFF switch in the header (saved) is the only control.
**Data flow.** Presentation only. The board's animations play back events the server already saved; they decide nothing.
**Care taken.** Every canvas animation pauses when it is off screen or the tab is hidden, and shows one still frame under `prefers-reduced-motion`. The landing page's WebGL (the dither and the start button's light) has a fallback where WebGL2 is missing (iPhone Safari); the globes use no WebGL at all. There is no backdrop blur anywhere; hover and press transitions take 150 to 250 ms. DESIGN.md records the design decisions.
**Why it earns marks.** One visual direction (a dark 90s war room) applied everywhere, effects kept to a few high-impact moments, and each one with a fallback and a reduced-motion path.
**Evidence.** `tests/designRules.test.ts`, `tests/signatureDetails.test.tsx`, `tests/colourRule.test.ts`, `tests/landingHero.test.tsx`, `tests/howItWorks.test.tsx`, `tests/specularButton.test.tsx`, `tests/gameGlobe.test.tsx`, `tests/gameUsability.test.tsx`, `tests/gameScreenPolish.test.tsx`, `tests/smoothness.test.tsx`, `tests/victory.test.tsx`, `tests/bootScreen.test.tsx`, `tests/bootGate.test.tsx`, `tests/sound.test.tsx`, `tests/sfx.test.tsx`, `tests/boardSounds.test.tsx`.
**How a marker sees it live.** Open the landing page in a fresh session (boot screen, pixel globe, start button, scroll to the pixel cards). Start a campaign: pick a target and the globe turns to it; attack and watch the dice and the sounds (SOUND ON in the header); change playback speed in the event feed.

---

## Not built

These ideas from the brief are **not implemented**, and nothing above claims them:

- **5. Replay a battle and game history.** There is no replay screen or route. The saved event log would make one possible (the board already plays events back), but it was not built.
- **3. Analytics for player and platform.** Only the per-player game statistics (#2) exist; there is no page across a player's games and no platform totals.
- **1. LLM NPC decisions.** The NPCs are rule-based, with a written reason for every decision. Gemini only writes the battle commentary.
- **7. Alliances and diplomacy.**
