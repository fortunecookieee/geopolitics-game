# GeoDominion

## For markers

**Live site:** https://geodominion.vercel.app (nothing to install or set up).
Demo login: see SUBMISSION.txt
Demo video: https://youtu.be/fMEgL0EbjWI

### Try it in 60 seconds

1. Open the live site and sign in (or sign up; the display name you type is public).
2. Click start, pick a country, choose **Easy**, and begin the game.
3. Reinforce if you can, then attack a country, and watch the dice, the losses and the AI commentary in the feed.
4. Copy the game's address (`/games/{id}`) and open it in a second window, ideally a private one where you are not signed in. It shows SPECTATING and LIVE, and replays what you do in the first window.

### Run it yourself (short path)

The keys (Firebase and Gemini) are **not included in the zip**. The live site needs no setup. Locally you need Node 24.x (see `engines` in `package.json`).

1. `npm ci` (installs the exact versions in `package-lock.json`).
2. `npm test`, `npm run typecheck` and `npm run lint`. **These need no keys**: the tests use fakes and run on their own.
3. To run the site itself (`npm run dev`, then http://localhost:3000) you need your own Firebase project and Gemini key. Copy `.env.example` to `.env.local` and fill in the values:
   - `NEXT_PUBLIC_FIREBASE_*` (six values): Firebase console > Project settings > General > Your apps > Web app.
   - `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`: Firebase console > Project settings > Service accounts > Generate new private key (copy the three fields from the downloaded file).
   - `GEMINI_API_KEY` and `GEMINI_MODEL`: Google AI Studio (the model name is only ever set here).
   - Then `npm run check-env` (reports what is missing, prints no values), `npm run seed:countries -- --write` (loads the country list into your Firestore), and `npm run dev`.

**Without our credentials: the Firebase emulators.** The checks below run against local emulators of Firestore and Auth, so they need no keys and touch no real project. Install the Firebase CLI (`npm install -g firebase-tools`) and Java first; `npm ci` does not install either.
- `npm run test:emulator`: security rules, repositories and sign-in tests.
- `npm run seed:emulator`: loads the country list into a temporary emulator and stops.
- `npm run smoke:emulator`: plays through the data layer against an emulator.

These do **not** start the website; the website (`npm run dev`) always needs real Firebase keys. `npm run seed:countries -- --write`, `npm run smoke:live` and `npm run smoke:api` use a real project, so they need credentials (they ask for confirmation before writing).

### Database access

ammarcanani@gmail.com, mc.tanner@uct.ac.za and ridewaan.hanslo@uct.ac.za have been added as viewers on the Firebase project.

### Brief to features

The brief asks for three or more of its ten ideas. Six are built; four are not. Details and tests are in [BONUS_FEATURES.md](BONUS_FEATURES.md).

| # | Idea in the brief | Status | Where to see it |
|---|---|---|---|
| 1 | Use AI/LLM to make decisions for an NPC | Not built | The NPCs are rule-based, with a written reason for every decision; Gemini only writes the battle commentary. |
| 2 | Add analytics for each player | Built | The `[ 03 ] STATISTICS` panel on the result page (`/games/{id}/victory`, via VIEW RESULT in My games). |
| 3 | Add analytics for the player and for the platform as a whole (as you can play many games) | Not built | Only the per-player statistics (idea 2) exist. |
| 4 | Add graphics and animations to beautify the game | Built | The landing page `/`, the attack globe and dice playback on the board (`/games/{id}`), the victory screen and the sounds. |
| 5 | Replay a battle and game history | Not built | No replay screen. |
| 6 | Difficulty levels for NPCs | Built | Easy / Normal / Hard on the new game screen (`/new-game`). |
| 7 | Alliances and diplomacy | Not built | None. |
| 8 | Prevent cheating (e.g. close browser during attack) | Built | Server-side rules, owner and turn checks, revision check, rate limits and Firestore rules: see section 8 of [BONUS_FEATURES.md](BONUS_FEATURES.md). Try it by playing in two tabs and seeing the second move refused. |
| 9 | Create profiles for NPCs (e.g. aggressive attacker, defensive) | Built | An AGGRESSIVE / BALANCED / DEFENSIVE tag on each rival in the PLAYERS panel (`/games/{id}`) and the final standings, and in the reasons in the event feed. |
| 10 | Game URL shared allows viewing in real-time | Built | The spectator link: open `/games/{id}` in another window (SPECTATING and LIVE, no sign-in needed). |

GeoDominion is a single-player, Risk-style web game of world conquest, built for the UCT INF4001 entrance exam. You pick a country from the world list; nine others are chosen at random, giving ten countries and ten players (you and nine AI rivals). You win by holding all ten countries. Anyone with a game's link can watch it; only the signed-in owner can play it. Anyone can sign up and start their own game.

**Live:** https://geodominion.vercel.app (deployed on Vercel, region Cape Town). Test account for markers: see SUBMISSION.txt.

## How to run it locally

Needs Node 24.x (see `engines` in `package.json`) and a Firebase project for the real thing.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values. The variable **names** are: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` (public identifiers), and the server-only secrets `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`, `GEMINI_API_KEY` and `GEMINI_MODEL` (the model name is only ever set here, never in the code). `.env.local` is git-ignored; never commit it.
3. `npm run check-env` checks that the settings are present (it reports which are missing and prints no values).
4. `npm run seed:countries` previews the country list offline; `npm run seed:countries -- --write` writes it to Firestore after you type the project ID. `npm run seed:emulator` seeds an emulator instead.
5. `npm run dev` starts the site on http://localhost:3000.

Tests:
- `npm test` runs the fast unit and component tests. `npm run typecheck` and `npm run lint` check the code.
- `npm run test:emulator` runs the tests that need the Firestore and Auth emulators (security rules, repositories, auth). It uses the `firebase` command-line tool, which is **not** installed by `npm install`; install the Firebase CLI first (and it needs Java for the emulators).
- `npm run test:strength` runs the slow NPC simulations (whole games, and each profile and difficulty against a random bot).
- `npm run smoke:emulator` and `npm run smoke:api` are smoke scripts for the data layer and the deployed API; they ask for confirmation before touching a real project.

## Tech stack

Next.js (App Router) and TypeScript; Tailwind CSS with shadcn/ui components; Firebase Authentication (email and password) and Cloud Firestore; `firebase-admin` on the server only; Google Gemini for battle commentary; Vitest for tests; deployed on Vercel.

## Architecture

Dependencies point inward: UI, then API routes, then services, then the domain. Only the data layer imports Firebase.

- `src/domain/` is pure TypeScript with no Firebase, React or network: `Game`, `Player`, `Country`, `BattleEngine`, `DiceRoller`, `RulesService`, `ReinforcementCalculator`, the NPC strategy and its settings. Random numbers come from an injected, seedable source, so the whole domain is unit-testable.
- `src/data/` holds the repositories, the only code that touches Firestore.
- `src/services/` orchestrates: `GameService` (create a game, apply a move), `NpcTurnService` (plays NPC turns), `CommentaryService` (Gemini with a template fallback), `AuthGuard`, the rate limiter.
- `src/app/api/` has thin route handlers: verify the sign-in, validate the input with zod, call a service, return JSON. Routes: `GET`/`POST /api/games`, `GET /api/games/{id}`, `GET /api/games/{id}/events`, and `POST` for `reinforce`, `transfer`, `attack`, `conquest`, `skip`, `advance` and `resign` under `/api/games/{id}/`, plus `GET /api/countries`.
- **The server is the referee.** The browser only sends intentions ("attack Brazil from South Africa"); every rule is applied on the server, and dice are rolled there at the moment of the roll.
- **Revisions.** Every move carries the game's revision number; a stale or repeated request is refused with 409 and changes nothing. Each move is saved, with its events, in one Firestore transaction.
- **Event log.** Every action (setup, reinforcement, transfer, dice roll, loss, conquest, NPC decision, commentary) is saved as an ordered event in `games/{id}/events`. The screens play events back; fast-forward only shortens the timer and hides nothing. See `docs/data-model.md`.
- **NPCs** are rule-based: one shared scoring strategy, with a personality (profile) and a skill level (difficulty) that are just sets of numbers, and a written reason for every decision. Gemini is **not** used for decisions.
- **Gemini writes commentary only.** It is called from the server, sees only structured facts, and every line is labelled AI or template. It is capped (40 calls a game, 10 a minute, 80 a day per user, a 4 second limit per call, a 5 minute pause after a quota error), and a template line is written instead whenever a cap is hit or Gemini fails.

## Assumptions

The brief is the source of truth; where it is ambiguous, these are the readings implemented (the full list is in [docs/assumptions.md](docs/assumptions.md)):

- **A2, where the conquest bonus goes.** The conqueror gains `max(2, floor(the conquered country's starting soldier value / 2))` soldiers (the value comes from its population, A1). The bonus is placed in the conquered country automatically. The player may then optionally transfer extra soldiers from the attacking country into it; the attacking country keeps at least 1 and the conquered country always ends with at least the bonus. The conquered country cannot attack until the player's next turn. The alternative reading (a pool of soldiers the player places freely) is not implemented; the rule lives in one method, `Game.resolveConquest`.
- **A3, the human is eliminated.** The game ends as a loss and NPCs do not play on. The result then records no winner (A9). `Game` still records the winning player, human or NPC, whenever one player owns all ten countries.
- A11/A12: commentary lines are written for every dice round of a battle the human is in, one summary line per stopped or failed attack, and every conquest, elimination and the end of the game; dice, losses and outcomes are always shown.

## Bonus features

The numbers are the brief's. Evidence for each (files, tests, where it appears, how to see it live) is in [`BONUS_FEATURES.md`](BONUS_FEATURES.md).

| # | Idea | Status |
|---|---|---|
| 10 | Game URL shared allows viewing in real time | built (polling the public routes; no sign-in) |
| 9 | NPC profiles | built (aggressive / balanced / defensive tag on each rival) |
| 6 | Difficulty levels for NPCs | built (easy / normal / hard) |
| 2 | Analytics per player | built (game statistics on the result screen) |
| 8 | Prevent cheating | built (server as referee, revisions, rate limits, caps, headers) |
| 4 | Graphics and animations | built (landing page, attack globe, dice playback, sounds) |
| 5, 3, 1, 7 | Replay, platform analytics, LLM NPC decisions, alliances | **not built** |

## NPC difficulty

From `src/domain/npcSettings.ts`. The rules are the same at every level; only these numbers differ.

| | easy | normal | hard |
|---|---|---|---|
| Dice simulations per win-chance estimate | 30 | 150 | 300 |
| Random error added to each estimate | 0.15 | 0.04 | 0 |
| Chance per turn of a hasty, unscored choice | 25% | 4% | 0% |
| Lends soldiers between its own countries and defends | no | yes | yes |

Each NPC also gets a random profile when the game is created (aggressive, balanced or defensive), which sets how keen it is to attack, how long it keeps fighting and how much it keeps at home. The simulation tests check that every profile and difficulty beats a random bot at least 60% of the time; they do not compare the levels with each other.

## Security and hardening

- Browsers never write game data (`firestore.rules`); the server checks sign-in, ownership, turn and revision on every move.
- Everything in a game or its events is public, so no email, token, key, random seed or pre-rolled dice is stored there, and in-game ids are never Firebase user ids (the one exception is `ownerUid`, a stable id that cannot be used to sign in). The display name is public and re-checked on the server.
- `src/` contains no delete path. Smoke-test clean-up lives in `scripts/lib/` and refuses any game not owned by the smoke-test account.
- Rate limits (game creation, moves, list and public reads), a limit of 10 games in progress per user, games idle for 30 days marked abandoned and no longer counted, and the Gemini caps above.
- Security headers: `nosniff`, referrer policy, `X-Frame-Options: DENY`, an enforced `frame-ancestors 'none'`, a permissions policy, and a full Content-Security-Policy in report-only mode.
- The dependency `@grpc/grpc-js` is pinned to a patched version (`overrides` in `package.json`).

## The NPC brain

NPC profiles (aggressive, defensive, balanced) and difficulty levels (easy, normal, hard) are part of the NPC brain: each is a named set of numbers in `src/domain/npcSettings.ts`. The player picks the difficulty when starting a game, each NPC is given a random profile, and both are saved with the game. `npm test` is the fast run; `npm run test:strength` runs the slow NPC strength simulations.

## AI commentary: what is AI-written

Battle commentary is written by Google Gemini (called from the server only, with plain `fetch`; the model name comes from the `GEMINI_MODEL` setting, never from the code). **Only the lines whose `commentarySource` is `"ai"` are AI-written.** Every line is labelled in the event log: `"ai"` is text produced by the model, `"template"` is a sentence built by our own rules. Nothing else in the game is AI-generated: dice, rules, and every NPC decision and its one-line reason come from ordinary code.

- **Which events get a line:** every dice round of a battle the human is in; one summary line for each attack that was stopped or failed (so each NPC against NPC attack gets one line, not one per round); and every conquest, elimination and the end of the game. Dice, losses and outcome of every battle are always shown, with or without a line (assumption: a line per round for battles between two NPCs would use up the free allowance).
- **End-of-game summary:** when a game ends, its `game_over` event carries a `story` (the order of conquests and eliminations, from the public event log) and the line attached to it is a short "how the world was conquered" report, up to 5 sentences. It is written once, by Gemini or, if that is unavailable, by a template built from the same story, and labelled `ai` or `template` like every other line.
- **Template lines** replace AI lines when a game has used its allowance (40 Gemini calls per game, 12 of them kept for conquests, eliminations and the end), when more than 10 calls a minute are being made, when the player has used 80 calls in the last 24 hours (all their games together), for 5 minutes after Google answers "quota used up" (HTTP 429), when Gemini takes longer than 4 seconds or fails, and when there is no key. The game never waits for commentary: it is added to the event a moment after the move.
- **Safety:** the model is given only structured facts (country names, dice, numbers), never text typed by a person (the human is "the human player", not their display name). Its answer is cleaned to plain text (no tags, links or markdown, at most two sentences and 300 characters) and shown as text, never as HTML.

## Data sources and credits

- **Population figures:** [Worldometers, "Population by Country (2026)"](https://www.worldometers.info/world-population/population-by-country/),
  the page the assignment brief points to. Worldometers credits the United Nations Department of Economic and Social Affairs,
  Population Division, *World Population Prospects 2024 revision*. Retrieved **2026-10-24** (the page shows no "as of" date of its own).
  Saved as plain data in [`data/worldometers-population-2026.json`](data/worldometers-population-2026.json).
- **Country codes, continents and flags:** matched using the [`world-countries`](https://github.com/mledoze/countries) dataset by
  Mohammed Le Doze (version 5.1.0), used under the **Open Database License (ODbL)**. The derived file
  [`data/country-reference.json`](data/country-reference.json) is shared under the same licence.
  See [`data/README.md`](data/README.md).
- **Flag images:** [flag-icons](https://github.com/lipis/flag-icons) version **7.6.0** by Panayiotis Lipiridis, used under the
  **MIT licence**. Only the 4:3 SVGs for our 234 countries are copied into [`public/flags`](public/flags), with the licence
  file next to them (`public/flags/LICENSE`).
- **Dither background, start button and step cards:** [React Bits](https://reactbits.dev) (MIT + Commons Clause: free to use as
  part of an application) "Dither" (JavaScript + CSS variant, [`src/components/Dither.tsx`](src/components/Dither.tsx)
  and `Dither.css`), "SpecularButton" ([`src/components/vendor/SpecularButton.tsx`](src/components/vendor/SpecularButton.tsx)) and
  "PixelCard" ([`src/components/vendor/PixelCard.tsx`](src/components/vendor/PixelCard.tsx)) and "Grainient" ([`src/components/vendor/Grainient.tsx`](src/components/vendor/Grainient.tsx)). No extra packages. Used only on the landing (and
  victory) screens, through [`BackgroundDither`](src/components/BackgroundDither.tsx),
  [`StartButton`](src/components/landing/StartButton.tsx) and [`StepCard`](src/components/landing/StepCard.tsx).
  **Edits to the vendored files** (the new ones are listed in [`src/components/vendor/README.md`](src/components/vendor/README.md),
  each also in DESIGN.md 9.7 to 9.32):
  - all of them: a typed props interface; no `loseContext()` in the cleanup (React dev mode re-runs it on the same canvas).
  - Dither: `maxFps` (an optional frame-rate cap, 30 on phones) and `onFailure` (a silent signal when there is no WebGL2
    context, a shader fails or the context is lost, so the page shows its static CSS dither).
  - SpecularButton: `onFailure` and a solid fallback look, `as` (a real link), CSS variables for the colours, still frame under reduced motion.
  - PixelCard: not a tab stop, still frame under reduced motion, CSS variables for the colours.
  - Grainient: `onFailure` and `onReady` (the game board's background falls back to a static CSS dither), `maxFps`, `pauseWhile`.
- **Interface components:** [shadcn/ui](https://ui.shadcn.com) (MIT) and Base UI (`@base-ui/react`), with Tailwind CSS and `lucide-react` icons, installed from npm; the design is our own.
- **Fonts:** VT323 (display), IBM Plex Mono and IBM Plex Sans, loaded with `next/font/google` (open licences).

## What is public

Anyone who has the link to a game can see it, with no account (that is a requirement of the brief). Specifically, a stranger can:

- read **one game** by its link: all ten countries, who owns them, every soldier count, whose turn it is, the round, the status and winner, and when it was created and last played;
- read the **events** of that game: every battle (dice, losses, outcome), every NPC decision with its reason, and the AI commentary;
- read the **countries** list.

They can **not** list or browse games, write anything, or read anyone's profile. A game's link is a random 20-character id, so it cannot be guessed.

The display name is chosen at sign-up and saved in the owner's Firebase profile; the server re-checks it when a game is created (1 to 40 characters, no `@`, otherwise "Player"). Two things in a game identify its owner: **`ownerName`**, the display name the owner chose (the sign-up screen says it is shown publicly, and it never defaults to the email address), and **`ownerUid`**, their Firebase user id. A uid is not a password: it cannot be used to sign in or to act as that user, and the server checks the signed-in user's token, not the uid. It is, however, a stable identifier, so someone could tell that two games share an owner.

No email address, password, key or token is stored in any game or event. In-game ids (such as `p0`) and event actors are never Firebase uids. Dice are rolled on the server at the moment of the roll; no random seed or pre-rolled dice is ever stored.

The rules in `firestore.rules` (tested in `tests/emulator/rules.firestore.test.ts`) guard against browsers. The server uses the Admin SDK, which is not limited by them, so every game change is checked on the server too.
