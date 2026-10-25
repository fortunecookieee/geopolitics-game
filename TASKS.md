# TASKS.md: Geopolitics Game

Work top to bottom. One task at a time. Tick the box (`[x]`) when done, tested and committed.
Tags: **[ME]** = the human does this by hand (the agent gives exact steps). **[AGENT]** = the agent does it.
Marksheet tags in brackets, e.g. *(DB)*, show which criterion each task earns marks for.

---

## Assumptions to confirm (agent: add new ones here; ask the human)
- [x] A1. (agreed for now; user will confirm with tutor) "Conquered country's soldier value" = its **population-based starting value** (India = 9 -> bonus 4), not its current soldiers.
- [x] A2. **My interpretation, because the brief is ambiguous** (declare this in the README): the brief says the conqueror "gains" `max(2, floor(starting soldier value / 2))` soldiers and can "select how many soldiers they want to transfer to this conquered country", but does not say where the gained soldiers go. I place the bonus in the conquered country automatically, then the player may optionally transfer extra soldiers from the attacking country (which keeps at least 1) into it; the conquered country always ends with at least the bonus and cannot attack until the player's next turn. **Alternative reading:** the gained soldiers are a pool the player places freely. The rule lives in one method (`Game.resolveConquest`) so it can be switched.
- [x] A3. If the human player is eliminated, the game ends as a loss (NPCs do not play on). The brief does not say this; it is my assumption, kept by decision. `Game` still records the winning player (human or NPC) whenever one player owns all 10 countries.
- [x] A4. Population figures come from a static dataset seeded into Firestore. Source: Worldometers "Population by Country (2026)" (the list the brief points to), 234 rows, retrieved 2026-10-24 (the page shows no "as of" date; it credits UN World Population Prospects 2024). Saved in `data/worldometers-population-2026.json`; ISO codes, continents and flags come from `world-countries` (ODbL), saved in `data/country-reference.json`. Both are credited in the README.
- [x] A5. Bonus feature chosen: **battle and game replay** (cheap because of the event log). Confirm.
- [x] A6. Missing environment variables: the **production** server refuses to start; the **development** server prints a loud warning but keeps running (so pages work before Firebase is configured). `npm run check-env` always fails hard. Confirm.

---

## PHASE 0: Accounts and tools [ME] (about 1 hour)
- [x] 0.1 Install VS Code, Node.js (LTS), Git. Create a GitHub account and an empty private repo `geopolitics-game`.
- [x] 0.2 Create a Firebase project. Enable **Authentication -> Email/Password** and **Firestore Database** (production mode).
- [x] 0.3 In Firebase project settings, create a **service account key** (for the server) and a **Web app config** (for the browser). Save them somewhere safe; they go in `.env.local`, never in git.
- [x] 0.4 Get a **Gemini API key** from Google AI Studio.
- [x] 0.5 Create a Vercel account and connect it to GitHub.
- [x] 0.6 In Firebase **Users and permissions**, add the three marker emails from the brief (`ammarcanani@gmail.com`, `mc.tanner@uct.ac.za`, `ridewaan.hanslo@uct.ac.za`) so they can see the database. Do this early so you don't forget.
- [x] 0.7 Place `CLAUDE.md` and `TASKS.md` in the project folder, open the folder in VS Code, open the Claude Code panel.

## PHASE 1: Scaffold and structure *(Coding structure)*
- [x] 1.1 [AGENT] Create the Next.js + TypeScript + Tailwind app in this folder. Add shadcn/ui, zod, Vitest, firebase, firebase-admin.
- [x] 1.2 [AGENT] Create the folder layout from `CLAUDE.md` (domain, data, services, app/api, components, lib, tests) with a short `README.md` inside `src/` explaining each layer.
- [x] 1.3 [AGENT] Add `.env.example` listing every variable needed (no real values), a `.gitignore` that excludes `.env.local`, and a startup check that fails with a clear message if variables are missing.
- [x] 1.4 [AGENT] Add a placeholder home page; confirm `npm run dev` works. Commit and push to GitHub.

## PHASE 2: Game rules engine (pure TypeScript, no Firebase) *(Coding structure, OOP, Sophistication)*
- [x] 2.1 [AGENT] `soldierValueFromPopulation(pop)` implementing the population table exactly. Tests for every boundary (5,000,000 -> 1; 5,000,001 -> 2; 150,000,001 -> 9).
- [x] 2.2 [AGENT] `DiceRoller` class with an injectable seeded RNG so tests are repeatable.
- [x] 2.3 [AGENT] `BattleEngine.resolveRound(attackerSoldiers, defenderSoldiers)`: dice count = `min(attacker-1, defender)`, positional pairing, higher wins, ties kill nobody. Return the dice, each pairing's result, and the losses. Tests must include the three worked examples from the brief and the 10-vs-2 example (attacker 1 and 4 vs defender 2 and 3 -> each loses 1).
- [x] 2.4 [AGENT] `BattleEngine.runAttackStep` outcome detection: conquered (defender 0), failed (attacker 1), or can continue. Tests for each.
- [x] 2.5 [AGENT] `ReinforcementCalculator`: 0 in round 1, then 2 per owned country. `conquestBonus(soldierValue)` = `max(2, floor(value/2))` (India 9 -> 4, Vatican 1 -> 2).
- [x] 2.6 [AGENT] `Game` aggregate class: players, countries, owners, soldier counts, round counter, turn order (random first player), elimination, skipping eliminated players, win detection. All mutation through methods (encapsulation).
- [x] 2.7 [AGENT] `RulesService` validators with clear error messages: legal attack (owns attacker, doesn't own target, >=2 soldiers, one attack per turn), legal transfer (own both, keeps >=1, not mid-attack), legal reinforcement placement (total equals allowance).
- [x] 2.8 [AGENT] Write a short **simulation test**: 1,000 NPC-vs-NPC games always terminate, never break an invariant (no country below 1 soldier, no owner-less country, soldier totals consistent).
- [x] 2.9 [AGENT] Refactor: split `Country` and `Player` out of `Game` into their own classes (private state, public methods, their own small rules). Pure refactor: no behaviour change, snapshot format unchanged, all existing tests pass, and the 1,000-game simulation fingerprint is identical before and after. *(OOP, Coding structure)*

## PHASE 3: Database layer *(Database layer, Connection, Design)*
- [x] 3.1 [AGENT] Design the Firestore model and write it up in `docs/data-model.md` (diagram or table). Suggested collections:
  `countries` (static: name, code, population, soldierValue, flag), `users` (profile), `games/{gameId}` (ownerUid, status, round, currentPlayerId, players, country state, winner, timestamps), `games/{gameId}/events` (seq, type, payload, reason, commentary, createdAt), `stats` (optional analytics).
- [x] 3.2 [AGENT] Firebase client config (`lib/firebase.client.ts`) and admin config (`lib/firebase.admin.ts`), reading only from environment variables.
- [x] 3.3 [AGENT] Repositories (`data/`): `CountryRepository`, `GameRepository`, `EventRepository`. These are the only files importing Firestore. Services receive them through constructors so they can be swapped with fakes in tests.
- [x] 3.4 [AGENT] Seed script `scripts/seed-countries.mts` (`npm run seed:countries`), **built and proven on the Firestore emulator only** (tsx as the runner, dev-only). Three levels: preview (offline, default), `--compare` (read-only), `--write` (types-the-project-ID confirmation against a real project), plus `--prune` (only the `countries` collection, listed first, its own typed confirmation). Loads the 234 countries from the two committed files in `data/` through the same function the in-memory fake uses (document id = country code, batches of 50, read back and checked: Firestore count exactly 234 and every document identical). Re-runnable: a second run writes nothing. See `scripts/README.md`. **Not yet run against the real project: see 3.4b.** **Later (2026-10-25): the seeder class `FirestoreCountrySeeder` and its `--prune` moved from `src/data/firestore/` to `scripts/lib/FirestoreCountrySeeder.mts`, so that nothing under `src/` can delete anything; an architecture test now requires zero delete paths in `src/`.**
- [x] 3.4b [ME] Live seed of the real project, in the human's own terminal: `npm run seed:countries` (preview), then `-- --compare`, then `-- --write` (type the project ID), then `-- --write` again (must write nothing), then `-- --compare` (must say IN SYNC). Report the results to the agent before ticking. Optionally look at the `countries` collection in the Firebase console (234 documents). **Done 2026-10-24: the human ran it on the real project; a read-only `--compare` re-run printed IN SYNC, 234 documents, 0 extra, Firestore's own count 234.**
- [x] 3.5 [AGENT] `firestore.rules` written and **proven on the Firestore emulator only** (not deployed). Countries: anyone can get and list, nobody can write. Games: anyone with the link can get ONE game, nobody can list games, nobody can write. Events: anyone can get and list a game's events (spectating, replay), nobody can write. Users: a signed-in user can get, create and edit only their own `users/{uid}`, with exactly the fields `displayName` (1 to 40 characters) and `createdAt` (the server's timestamp), no delete and no list. Everything else denied; no collection-group rule. Tested with `@firebase/rules-unit-testing` (dev-only) in `tests/emulator/rules.firestore.test.ts` (43 cases, allowed and denied, signed out and as different users, plus the Admin SDK still working), and pinned by a fast shape test, `tests/firestoreRules.test.ts`. 20 deliberate loosenings of the rules were all caught. See `docs/data-model.md` section 6 for what a stranger can see.
- [x] 3.5b [ME] Deploy the rules and the two indexes to the real project, in the human's own terminal: `firebase deploy --only firestore:rules,firestore:indexes --project frtdan017-geopolitics-game`. Then check the console: Firestore Database > Rules tab shows the new rules with today's Published time (try the Rules Playground: `get /games/x` signed out is allowed, `list /games` is denied), and the Indexes tab > Composite shows the two `games` indexes moving from Building to Enabled. Report the results to the agent before ticking. **Done 2026-10-24: the human ran the deploy; the terminal ended with "Deploy complete!", the Rules tab shows the rules published, a signed-out `get /games/anything` in the Rules Playground was allowed (the Playground has no list; listing is proven denied by the 43 automated tests), and the Indexes tab shows both composite indexes on `games` with status Enabled.**
- [x] 3.6 [AGENT] Live smoke test `scripts/smoke-live.mts` (`npm run smoke:live`), **built and proven on the Firestore emulator only**. It is a purpose-built script, not a run of the whole repository contract, for two reasons: the contract has several 400 to 520-event cases that would cost roughly 5,000 or more writes (plus as many deletes) against a 20,000-a-day free quota, and its countries tests assume an empty collection and would try to re-seed the real `countries`. The script uses the same real repositories with about 120 events (about 300 writes) and checks: no leftovers from an earlier run; the 234 countries read back identical (read only); create and load a game identically; save a move; a stale revision is refused and changes nothing; two simultaneous saves of one revision (exactly one wins); about 120 events read back in 3 pages of 50, in order; commentary attached once and refused a second time with the game untouched; a lost game and the owner's list newest first with both status filters (this runs both composite indexes on the real server, which the emulator cannot check); a save colliding with a planted stray event is refused with nothing half-written; and a stranger's (signed-out) view of the deployed rules (get one game, list its events and the countries allowed; list games, read a profile, create/change/delete a game denied; the game unchanged), reported as INCONCLUSIVE rather than passed if the control request cannot get through. Then it deletes every throwaway game and its events and checks that none is left, even if a step failed. Safe by default: no flag is an offline preview; `--run` makes the human type the project ID on a real project and refuses without a person at the keyboard; `--cleanup-only` sweeps leftovers (same confirmation). Throwaway games belong to the fixed fake owner `smoke-test-do-not-use`; the guarded clean-up and stray-event planter live in `scripts/lib/smokeSupport.mts`, NOT in `src/` (architecture tests forbid `src/` from importing them or from containing any delete path at all), and both refuse any game whose owner is not the smoke owner. **Not yet run against the real project: see 3.6b.**
- [x] 3.6b [ME] Live smoke test of the real project, in the human's own terminal: `npm run smoke:live` (preview, offline), then `npm run smoke:live -- --run` (type the project ID). Expect `SMOKE TEST PASSED on REAL PROJECT frtdan017-geopolitics-game.` with 18 passed, 0 failed, 0 skipped and `2 games and 123 events deleted, 0 left`. If a step says INCONCLUSIVE or FAIL, or the run is interrupted, report it; leftovers are removed with `npm run smoke:live -- --cleanup-only`. Report the results to the agent before ticking. **Done 2026-10-25: the human ran it on the real project. 18 passed, 0 failed, 0 skipped; clean-up deleted 2 games and 123 events with 0 left. The `games` collection no longer shows in the console (a collection with no documents disappears, as expected) and `countries` still has 234 documents.**

## PHASE 4: Authentication and access control *(Security, Data validation)*
- [ ] 4.1 [AGENT] Sign up, log in, log out pages with Firebase Auth (email/password). Validate inputs; friendly error messages. **Privacy (decided): the sign-up screen must say the display name is shown publicly; `ownerName` must never default to or be derived from the email; the profile document is created with exactly `displayName` and `createdAt: serverTimestamp()` to satisfy the Firestore rules; validate and trim the name (1 to 40 characters) because the rules cannot trim.**
- [ ] 4.2 [AGENT] `AuthGuard` on the server: verify the Firebase ID token on every API call that changes a game.
- [ ] 4.3 [AGENT] Authorization rule: a move is accepted only if token uid == `game.ownerUid` AND it is the human's turn. Visitors and other users get a clear 401/403.
- [ ] 4.4 [AGENT] Test: logged-out visitor can open a game link and watch; the same visitor sees no "play" controls; a direct API call from another account is rejected.

## PHASE 5: Game service and API (the server is the referee) *(Functionality, Controls, Sophistication)*
- [ ] 5.1 [AGENT] `POST /api/games`: create a game for the logged-in user: chosen country + 9 random others, starting soldiers, random first player. Save setup events. Validate with zod. **Privacy (decided): in-game player ids are game-internal (`p0`, `human`), never the Firebase uid; only `ownerUid` holds the uid. Events' `actorId` follows the same rule.**
- [ ] 5.2 [AGENT] `GET` list of the user's games with **search and filter** (status: in progress / won / lost; by country name; sort by date). Public read view of a single game by URL.
- [ ] 5.3 [AGENT] `POST /api/games/{id}/reinforce`: place the allowance.
- [ ] 5.4 [AGENT] `POST /api/games/{id}/transfer`: move soldiers between own countries (rules enforced).
- [ ] 5.5 [AGENT] `POST /api/games/{id}/attack/start` and `.../attack/roll`: one dice round per call; server rolls the dice, writes dice and loss events, detects conquered / failed. `.../attack/stop` ends the turn. State must survive a closed browser: the attack-in-progress is stored in the game document, so reopening the page resumes it (anti-cheat: no escaping a bad roll by closing the tab). **Privacy (decided): dice are rolled on the server at the moment of the roll; never store a random seed or pre-rolled dice in the game or an event.**
- [ ] 5.6 [AGENT] `POST /api/games/{id}/conquest`: apply bonus soldiers and the player's chosen distribution.
- [ ] 5.7 [AGENT] `POST /api/games/{id}/skip`: ends the turn; hands over to the next non-eliminated player.
- [ ] 5.8 [AGENT] After the human's turn ends, `NpcTurnService` runs every NPC turn until it is the human's turn again (or the game ends), saving all events in order with timestamps. Detect win and loss and set game status.
- [ ] 5.9 [AGENT] Integration tests of the full flow with fake repositories.

## PHASE 6: NPC brain *(Sophistication, Functionality)*
- [ ] 6.1 [AGENT] `NpcStrategy` (same for all NPCs). For every possible (my country -> target) pair compute a score using: estimated win probability (Monte Carlo of the real dice rules, a few hundred trials), soldiers gained on conquest, whether the target could eliminate a rival, and the risk of leaving the attacking country at 1 soldier.
- [ ] 6.2 [AGENT] Decision rules: attack only if the best score clears a threshold; during an attack, **stop** when win probability drops below a cutoff or soldiers run low; otherwise continue.
- [ ] 6.3 [AGENT] Reinforcement logic: concentrate new soldiers on the country with the best attack opportunity (or on the weakest if under threat).
- [ ] 6.4 [AGENT] Transfer logic: move soldiers from safe, strong interiors to the best attacking country, always leaving at least 1.
- [ ] 6.5 [AGENT] Every decision returns `{action, target, reason}` where `reason` is a short human sentence (e.g. "Attacking Chad: 78% win chance, +4 soldiers on conquest, my best country has 9 troops"). Saved as an event so it appears in the UI, including in fast-forward.
- [ ] 6.6 [AGENT] Tests: NPC never makes an illegal move; NPC beats a random-move bot in at least ~80% of 200 simulated games.

## PHASE 7: AI commentary *(AI application)*
- [ ] 7.1 [AGENT] `CommentaryService` calling Gemini from the **server only**. Input: the structured battle round (attacker, defender, dice, losses, soldiers left, outcome). Output: 1 to 2 lively sentences in a sports/war-correspondent voice.
- [ ] 7.2 [AGENT] Speed and cost: generate commentary per battle round (or per short batch), save it onto the event so it's never regenerated, and use a **template fallback** if Gemini is slow or fails so the game never blocks.
- [ ] 7.3 [AGENT] Small prompt-injection safety: only send structured data (no user free text) to the model.
- [ ] 7.4 [AGENT] Optional extra with big visible value: an end-of-game AI summary ("how the world was conquered").

## PHASE 8: User interface *(User Interface, Navigation, Functionality)*
Design first, then build. Use shadcn blocks and 21st.dev for structure, React Bits for a few high-impact moments.
- [ ] 8.1 [AGENT] Propose 2 visual directions (palette, fonts, mood board description) and wait for the human to choose. Set up design tokens (colors, fonts) in Tailwind.
- [ ] 8.2 [AGENT] App shell and navigation: landing page, log in / sign up, "My games", "New game", game page. Clear nav, responsive.
- [ ] 8.3 [AGENT] **New game screen:** searchable country picker (hundreds of countries, filter by name/continent), shows population and soldier value, "Start game" button.
- [ ] 8.4 [AGENT] **My games** list with search, status filter and sort (the "lists, searching, filtering, viewing" criterion).
- [ ] 8.5 [AGENT] **Game board:** all 10 countries and their soldier counts always visible, owner colour-coded, current player highlighted, round counter, an "attackable targets" list/cards. Proximity doesn't matter, so a card grid, a stylised world map, or a war-room table all work.
- [ ] 8.6 [AGENT] **Turn controls (owner only):** reinforce allocation, transfer, choose attacker + target, Roll, Stop attack, Skip turn. Disable illegal actions and explain why (e.g. "needs at least 2 soldiers").
- [ ] 8.7 [AGENT] **Battle arena:** animated dice for each pair, losses, outcome, and the AI commentary appearing as the battle unfolds.
- [ ] 8.8 [AGENT] **Event feed:** plays events in order. NPC decisions show their one-line reason.
- [ ] 8.9 [AGENT] **Fast-forward button:** speeds up the playback of NPC moves until the human's next turn; everything still renders, including reasons and dice.
- [ ] 8.10 [AGENT] **Public spectator mode:** a shared link shows the game read-only with no controls and a "Log in to play" prompt for visitors. Live updates through Firestore `onSnapshot`.
- [ ] 8.11 [AGENT] Victory, defeat and eliminated-player screens. Loading, empty and error states everywhere. Accessibility basics (labels, contrast, keyboard use).

## PHASE 9: Bonus feature (one) *(Sophistication, Effort)*
- [ ] 9.1 [AGENT] **Replay:** a "Replay" button on finished (and in-progress) games that plays the stored event log from the start, with speed control and pause. Include a battle-by-battle jump list.
- [ ] 9.2 **OPTIONAL, only if time is left after everything else.** [AGENT] Simple stats page: games played, win rate, countries conquered.

## PHASE 10: Hardening and deployment *(Security, Functionality)*
- [ ] 10.1 [AGENT] Review: no secrets in client bundles or git history; all API inputs validated; rules file tested; rate-limit the commentary and game-creation endpoints.
- [ ] 10.2 [AGENT] Manual test checklist run end to end: sign up, create game, play several rounds, fast-forward, win a game, lose a game, close the tab mid-attack and reopen, open the link logged-out, try to play from a second account.
- [ ] 10.3 [AGENT] Deploy to Vercel. [ME] Add the environment variables in the Vercel dashboard. Add the Vercel domain to Firebase Auth "Authorized domains".
- [ ] 10.4 [ME] Test the live link on your phone and in a private browser window.

## PHASE 11: Submission pack *(all criteria + Effort)*
- [ ] 11.1 [AGENT] `README.md`: what the game is, stack, architecture diagram, how to run locally (step by step), environment variables, how to seed, how to run tests, deployed URL, test account, assumptions (including A2, the conquest-bonus wording taken from the brief), and the bonus feature. **Reminder for the README:** list **Replay** as the one declared bonus feature (the brief allows one), and describe live viewing, anti-cheat (closed-tab attack resumes) and animations as part of the core build, not as extra bonuses.
- [ ] 11.2 [AGENT] Create a **test account** for the markers and a clean seeded game they can open.
- [ ] 11.3 [AGENT] Self-mark against the marksheet in `docs/self-assessment.md`, one line of evidence per criterion (file/folder names).
- [ ] 11.4 [ME] Zip the source **without** `node_modules`, `.next` and `.env.local`. Collect: zip, deployed URL, app login, database access confirmation (the three markers were added in 0.6), README. Submit on the INF4001 Amathuba assignment folder.
