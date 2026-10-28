# Bonus features

At least three bonus features are declared (owner decision, 2026-10-28). One section each: components, where it appears, data flow, marks justification.

| # | Feature | Status |
|---|---------|--------|
| 1 | Game statistics | built |
| 2 | Replay | planned (Phase 9, task 9.1) |
| 3 | Retro audio system | planned (task 8.12) |
| spare | Campaign analytics page | only if time allows (task 9.2) |

---

## Bonus 1: Game statistics (built)

**What it is.** A statistics panel for a finished game: attacks won, lost and stopped; dice luck (the dice pairs a player won, against the 15-in-36 pairs a fair die predicts); soldiers lost and conquests for every nation; rounds played; and how many countries the human held at the end of each round, drawn as segmented terminal bars.

**Components.**
- `src/lib/gameStats.ts`: the pure function `computeGameStats(events)`, plus `luckText`, `luckOf` and `sampleTerritory`. No clock, no random numbers, no network, no React.
- `src/components/victory/StatsPanel.tsx`: draws the numbers (HUD panel, `SegmentedBar`); it adds up nothing itself.
- `src/components/victory/VictoryScreen.tsx`: loads the game and its events and places the panel under the final standings.
- Tests: `tests/gameStats.test.ts` (answers worked out by hand from `tests/helpers/statsLog.ts`), `tests/statsPanel.test.tsx`, `tests/victory.test.tsx`.

**Where it appears.** At `/games/{id}/victory`, under the final standings. A finished campaign's `> VIEW RESULT` button on My games (`/games`) leads there. A game still in progress shows the board link instead.

**Data flow.** The browser fetches the public game (`GET /api/games/{id}`) and its whole event log (`GET /api/games/{id}/events`, paged). `computeGameStats` reads `game_created` (the players and the starting owners), `battle_round` (each dice pair's winner and each side's losses), `conquest` (the new owner), `attack_stopped` (`failed` or `stopped`) and every event's round. It returns plain numbers; the panel draws them. Nothing is stored: no new collection, no new field, no new endpoint, and no secret or uid is read. The same log always gives the same numbers, so the figures can be re-checked by hand.

**Marks justification.**
- *Sophistication / Effort:* a real analysis of the event log (ownership tracked through every conquest, both sides of every dice pair counted, an expected-value comparison for luck) rather than a counter.
- *Architecture:* the logic is a pure, separately tested function in `lib`; the component only draws; the data layer is untouched; no Firebase in the browser.
- *Testing:* a hand-made game with every figure worked out on paper, plus edge cases (empty log, wrong field types, missing defender id, determinism, input not changed).
- *Privacy:* computed from the already-public event log, so it reveals nothing new.
- *UI:* in the project's terminal style (segmented bars instead of a chart library), works at phone width, with a clear empty state.

---

## Bonus 2: Replay (planned)

*Planned for Phase 9 (task 9.1); not built yet. This section is filled in when it is.*

- **Idea:** play a game's stored event log back from the start, with speed control, pause and a battle-by-battle jump list. The board already plays events back for the NPC turns, so replay reuses that playback.
- **Components, where it appears, data flow, marks justification:** to be written when built.

## Bonus 3: Retro audio system (planned)

*Planned for task 8.12; not built yet. This section is filled in when it is.*

- **Idea:** short Web Audio effects (no sound files) for dice rolls, conquests, turn changes, victory and defeat, behind the existing SOUND ON/OFF choice; nothing plays until the visitor switches sound on; the master volume stays low.
- **Components, where it appears, data flow, marks justification:** to be written when built.

## Spare: campaign analytics page (only if time allows)

Task 9.2: a page across all of a player's games (games played, win rate, countries conquered). Not started.
