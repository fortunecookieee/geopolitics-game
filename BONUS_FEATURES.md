# Bonus features

The brief says "add 3+ features to take this platform further" and lists ten ideas. This file uses **the brief's numbering**. Only what is built and can be shown is claimed, with the evidence next to it.

| Brief # | Idea | Status |
|---|---|---|
| 1 | LLM NPC decisions | not planned (the NPCs are rule-based by design; Gemini only writes commentary) |
| 2 | Analytics per player | **done** (game statistics panel) |
| 3 | Analytics for player and platform | optional, only if time allows |
| 4 | Graphics and animations | **done** (audio is still to come) |
| 5 | Replay a battle and game history | optional, only if time allows |
| 6 | Difficulty levels for NPCs | **done** |
| 7 | Alliances and diplomacy | not planned |
| 8 | Prevent cheating | **done**, with one honest gap (see below) |
| 9 | NPC profiles | **done** (shown as a tag on the board and the result) |
| 10 | Game URL shared allows viewing in real time | **done** (polling; see the section) |

Six are claimed (2, 4, 6, 8, 9, 10), all built and demonstrable (4 still has the audio to add).

---

## 6. Difficulty levels for NPCs (done)

**Components.** `src/domain/npcSettings.ts` (`NPC_DIFFICULTIES`: easy, normal, hard, each a named set of numbers for how well an NPC judges fights and how often it blunders); `ScoringNpcStrategy` (reads the numbers); `src/services/moveSchemas.ts` (`createGameSchema` accepts `difficulty`); `src/components/newgame/NewGameScreen.tsx` (the easy / normal / hard choice, one plain line each).
**Where it appears.** New campaign screen `/new-game`, `[ 03 ] DIFFICULTY`; the difficulty is shown on each row of My games (`/games`).
**Data flow.** The browser sends `{countryCode, difficulty}` to `POST /api/games`; the server saves the choice in the game (`npc.difficulty`), rebuilds each NPC's brain from it on every NPC turn, and the browser never sends NPC numbers.
**Marks justification.** The rules never change between levels, only the NPC's judgement, so it is a clean extension of the NPC strategy. Evidence: `tests/npcSettings.test.ts`, `tests/ScoringNpcStrategy.test.ts`, `tests/npcGameSetup.test.ts`, `tests/newGame.test.tsx`, `tests/myGames.test.tsx`, and the slow strength simulations in `tests/strength/` (`npm run test:strength`) that check harder levels play better.

## 9. NPC profiles (done)

**Components.** `src/domain/npcSettings.ts` (`NPC_PROFILES`: aggressive, balanced, defensive; `assignProfiles`), `ScoringNpcStrategy` (one shared scoring function, with the profile's weights and thresholds), `src/services/GameService.ts` (`createGame` gives each NPC a random profile and saves it), `src/lib/board.ts` (`profileOf`, which turns the saved name into a label), `PlayersPanel.tsx` and `VictoryScreen.tsx` (the small tag).
**Where it appears.** A small AGGRESSIVE / BALANCED / DEFENSIVE tag on each rival in the PLAYERS panel of the board (`/games/{id}`) and in the final standings (`/games/{id}/victory`); none on the human's row. The effect also shows in each NPC decision's written reason in the event feed.
**Data flow.** `createGame` draws a profile for each of the nine NPCs on the server and saves it with the game (`npc.profiles`, by in-game player id, never a uid). `GET /api/games/{id}` already sent that label map, so no API changed. `NpcTurnService` rebuilds each NPC's brain from it every turn. The browser only reads the label; the weights and thresholds behind it never leave the server.
**Marks justification.** Different personalities from one shared strategy (the brief's "one strategy" is kept; only numbers differ), and visible to the player. Because the label is the whole disclosure, a player learns an NPC's temperament, which is part of the fiction, but not its numbers or its next move.
**Evidence.** `tests/npcSettings.test.ts`, `tests/npcGameSetup.test.ts`, `tests/ScoringNpcStrategy.test.ts` (the profiles and what they do); `tests/npcProfileTags.test.tsx` (nine tags on the PLAYERS panel and in the standings, none for the human, none for an older game without profiles, the public view holds the labels but no numbers or uid).

## 2. Analytics per player: game statistics (done)

**Components.** `src/lib/gameStats.ts` (the pure function `computeGameStats`, `luckText`, `sampleTerritory`); `src/components/victory/StatsPanel.tsx` (draws it); `src/components/victory/VictoryScreen.tsx` (loads the game and its events).
**Where it appears.** `/games/{id}/victory`, panel `[ 03 ] STATISTICS`; reached from the `> VIEW RESULT` button on My games. Per nation: attacks won / lost, conquests, soldiers lost, dice wins against the 15-in-36 chance; plus rounds played and the human's territory round by round as segmented bars.
**Data flow.** The browser fetches `GET /api/games/{id}` and the paged `GET /api/games/{id}/events`; `computeGameStats` reads `game_created`, `battle_round`, `conquest`, `attack_stopped` and each event's round, and returns plain numbers. Nothing is stored, no new endpoint, nothing secret is read.
**Marks justification.** A real analysis of the event log (ownership followed through every conquest, both sides of every dice pair, an expected-value comparison), with the logic a pure, tested function and the component only drawing. Evidence: `tests/gameStats.test.ts` (answers worked out by hand from `tests/helpers/statsLog.ts`), `tests/statsPanel.test.tsx`, `tests/victory.test.tsx`.

## 4. Graphics and animations (done; audio planned)

**Components and where each appears.**
- Landing page `/`: the Dither wave background (`BackgroundDither.tsx`, `Dither.tsx`), the metal campaign card (`CampaignCard.tsx`, `ReflectiveCard.tsx`), the boot screen (`BootScreen.tsx`), the radar in "How it works" (`RadarScope.tsx`, `Radar.tsx`, SVG fallback `RadarFallback.tsx`).
- Every page: scanlines, the blinking cursor, neon hover and press effects, HUD panels with cut corners (`src/app/globals.css`, `src/components/hud/`).
- Board `/games/{id}`: dice tiles shown in pair order and events played back one by one at 1X / 2X / 4X or skipped (`BattlePanel.tsx`, `EventFeed.tsx`, `useBoard.ts`).
- Victory screen: the radar for a win, a still radar frame for a loss (`VictoryScreen.tsx`); segmented bars for the statistics.
- Audio, built so far: the 8-bit boot jingle on the landing page's boot screen (`playBootJingle` and `armSoundUnlock` in `src/lib/sound.ts`, used by `BootScreen.tsx`): square and triangle Web Audio oscillators, no sound files, about 2.5 s, played once, behind the SOUND ON/OFF switch and a 0.15 gain cap, silent without error when the browser blocks audio and unlocked by the first press or key. - Game sounds (task 8.12, `src/lib/sfx.ts`, DESIGN.md 9.23): one map from event name to synth for your turn, attack, dice rattle, die win / loss ticks, conquest, being conquered, win, loss, a soft button click, and quiet ticks for rivals' events (every event at 1X, every second at 2X, none at 4X and SKIP); at most 4 sounds a second, gain at most 0.15, no loops, nothing before the first interaction, silent without error when audio is blocked, and the SOUND ON/OFF switch (saved) is the only control, with OFF never touching the audio engine. Evidence: `tests/sfx.test.tsx` (every event maps to a sound, nothing plays when OFF, nothing throws when the AudioContext is blocked or missing, the rate limit holds, gain under the cap, speed thinning, the click) and `tests/boardSounds.test.tsx` (the board plays them as events appear).
- The boot screen no longer flashes: a head script marks a first visit before the first paint and CSS covers the page until the boot screen takes over (`src/lib/bootGate.ts`, `tests/bootGate.test.tsx`).
**Data flow.** Presentation only. The board's animations play back events the server already saved; they decide nothing.
**Marks justification.** One strong visual direction, applied everywhere; effects are limited to a few high-impact moments; at most one animated canvas at a time, paused off screen and when the tab is hidden, with a still SVG where WebGL is missing (iPhone) and under reduced motion. Evidence: `tests/designRules.test.ts`, `tests/signatureDetails.test.tsx`, `tests/radarFallback.test.tsx`, `tests/victory.test.tsx`, `tests/colourRule.test.ts`; for the boot jingle `tests/sound.test.tsx` (silent when OFF, no throw when the AudioContext is blocked or missing, the unlock fires once, gain under the cap, the jingle can be cut and starts from where the boot is) and `tests/bootScreen.test.tsx` (a click no longer ends the boot, nothing plays after it ends); for the no-flash boot `tests/bootGate.test.tsx`.

## 8. Preventing cheating (done; one gap)

**What the server does, and the test or file that shows it.**
1. **The server is the referee.** Every rule is applied on the server (`src/domain/`, `src/services/GameService.ts`); the browser sends only intentions such as "attack Brazil from South Africa" (`src/services/moveSchemas.ts`: strict zod schemas, unknown fields refused, so a result cannot even be sent). Tests: `tests/gameApi.test.ts`, `tests/gameFlow.test.ts`, `tests/boardActions.test.tsx` ("the board computes nothing", "no dice, no randomness, no rules engine and no domain import in the board's action code").
2. **Dice are rolled on the server at the moment of the roll**, and only the result is stored. No seed or pre-rolled dice is in any public document. Test: `tests/gameFlow.test.ts` ("no random state appears in the stored game or events").
3. **Only the owner can play, and only on their turn.** `withUser` proves who is calling (401), `assertCanPlay` checks owner and turn (403 / 409), and the service repeats the check. Tests: `tests/assertCanPlay.test.ts`, `tests/authGuard.test.ts`, the "guards" tests in `tests/gameFlow.test.ts` and `tests/gameFullFlow.test.ts`. Spectators and other accounts get no controls (`tests/board.test.tsx`).
4. **Revision check.** Every move carries the game's revision; a stale or repeated request is refused with 409 and applies nothing, and the save itself is all-or-nothing against the revision it loaded. Tests: `tests/gameApi.test.ts` ("a stale revision is 409... a retried request cannot act twice"), `tests/gameFlow.test.ts` ("the same roll sent twice rolls once").
5. **A closed browser mid-attack is safe.** The attack in progress (and a conquest waiting to be settled) is part of the saved game, so reopening the page resumes the same attack, and a different attack cannot be started to escape a bad roll. Test: `tests/gameFlow.test.ts` ("the attack survives a closed browser and a restarted server: reopening resumes it and cannot be escaped"), `tests/Game.test.ts` (save and restore with an attack in progress or a conquest pending).
6. **Browsers never write game data.** `firestore.rules` denies every write to `games` and `events`; only the server (Admin SDK) writes. `src/` has no delete path, and no secret or uid is in a public document (`tests/architecture.test.ts`, `tests/firestoreRules.test.ts`).
**Where it appears.** Behind every action on the board; visible as the fixed "state was out of date, reloaded" and "action refused" lines.
**Marks justification.** Anti-cheat is built into the architecture rather than added on, and each claim has a test.
7. **Resign (added 2026-10-28).** The owner can end a game that was left open: `POST /api/games/{id}/resign` is owner only, revision-checked, takes nothing but the revision, works on any turn (also mid-attack, which is dropped), and is refused while a conquest waits to be settled. The game is saved as lost with no winner and `result.resigned`, and no longer counts toward the limit of 10. Tests: `tests/resign.test.ts`, `tests/resignUi.test.tsx`.
**Where it appears.** Behind every action on the board; visible as the fixed "state was out of date, reloaded" and "action refused" lines; and the `> RESIGN` control (two taps) on the board and in My games.
**Marks justification.** Anti-cheat is built into the architecture rather than added on, and each claim has a test.
**Gap (honest).** There is still no automatic timeout: an attack left open stays exactly as it is until the owner returns or resigns, and until then the game counts toward the limit of 10. It cannot be used to change an outcome. The owner can now end such a game by resigning, so it is no longer stuck for good.

## 10. Game URL shared allows viewing in real time (done)

**Components.** `src/lib/live.ts` (the waiting times: `LIVE_MIN_MS` 3 s, `LIVE_MAX_MS` 30 s, `nextDelay`); `src/components/board/useLiveGame.ts` (the timer: one question at a time, nothing while the tab is hidden); `src/components/board/useBoard.ts` (`poll`, which reads the public game and the events after the last one seen and hands them to the same playback the owner's own moves use); `BoardScreen.tsx` (a small LIVE / PAUSED tag in the existing SPECTATING style).
**Where it appears.** `/games/{id}` for anyone who is not the owner, signed in or not: SPECTATING plus LIVE. The owner's page has no tag and is not polled; it is driven by their own moves.
**Data flow.** Every 3 s (doubling to 30 s while nothing changes, and again after a failure; back to 3 s after a change) the page calls `GET /api/games/{id}`. Only when the revision or last event number has moved does it call `GET /api/games/{id}/events?after=<last seen>` (up to 5 pages) and queue those events into the board's playback (1X / 2X / 4X, SKIP, commentary re-reads), which ends on the server's exact state. No hidden tab, no finished game, no write, no new route, no new package, no Firestore listener from the browser.
**Marks justification.** The shared link is the platform's showcase: a second person watches the same game unfold, with the same reasons, dice and commentary, with no sign-in. Polling reuses the two public routes already covered by the security rules and tests, so it adds no new attack surface. Cost: about 3 to 20 small reads a minute per watching tab, less when idle, none when hidden.
**Evidence.** `tests/liveView.test.tsx` (fake timers: the waiting times; a visitor without sign-in sees LIVE and sends only GETs; new events arrive and play back; back-off 3, 6, 12 s and back to 3 s after a change; PAUSED and back-off on failures; no questions while the tab is hidden or after the game ended or the page closed; the owner is never polled); `tests/board.test.tsx` (spectator cases).
**How to test it with two windows.** Start a campaign in window A (signed in). Copy the address `/games/{id}`. Open it in window B, a private window where you are not signed in. B shows SPECTATING and LIVE. Play in A (reinforce, attack, end turn); within about 3 seconds B plays the new events in the feed and the countries change, and the rivals' turns replay in B just as they do in A. Leave A alone: B asks less often (every 6, 12, 24, 30 s). Switch B to another tab: its tag reads PAUSED and it asks nothing until you come back.

---

## Optional, only if time allows

- **5. Replay a battle and game history** (task 9.1): play the stored event log from the start with speed control, pause and a battle-by-battle jump list. The board's existing playback would be reused.
- **3. Analytics for player and platform** (task 9.2): a page across all of a player's games (games played, win rate, countries conquered), plus platform totals.

## Not planned

- **1. LLM NPC decisions.** The NPCs are rule-based with a written reason for every decision (the brief's rule); Gemini only writes commentary.
- **7. Alliances and diplomacy.**
