# GeoDominion

**INF4001 Entrance Exam (Geopolitics Game)** — a single-player, Risk-style web game of world conquest.

| | |
|---|---|
| **Student number** | FRTDAN017 |
| **Full name** | Daneen Fortune |

## Submission details

1. **Deployed site:** https://geodominion.vercel.app (nothing to install or set up)
2. **Application login (demo account):**
   - Email: `daneen4tune@gmail.com`
   - Password: `daneen1234`
3. **Source code:** `GeoDominion-source.zip` (attached). It has no keys in it. How to run it: see [Running the project](#10-running-the-project).
4. **Database access:** ammarcanani@gmail.com, mc.tanner@uct.ac.za and ridewaan.hanslo@uct.ac.za have been added as viewers on the project's Firebase project.
5. **Demo / "How to play" video:** https://youtu.be/fMEgL0EbjWI
6. **Files in this submission:** `GeoDominion-source.zip`, `README.md`, `SUBMISSION.txt`

## Table of contents

1. [Overview](#1-overview)
2. [Tech stack and rationale](#2-tech-stack-and-rationale)
3. [System architecture](#3-system-architecture)
4. [Game workflow](#4-game-workflow)
5. [Key features and bonus features](#5-key-features-and-bonus-features)
6. [User roles and workflows](#6-user-roles-and-workflows)
7. [Public viewer workflow](#7-public-viewer-workflow)
8. [UX/UI enhancements](#8-uxui-enhancements)
9. [Project structure](#9-project-structure)
10. [Running the project](#10-running-the-project)
11. [Troubleshooting](#11-troubleshooting)
12. [Additional documentation](#12-additional-documentation)
13. [Acknowledgments and author](#13-acknowledgments-and-author)

## 1. Overview

GeoDominion is a single-player, Risk-style web game of world conquest, built for the UCT INF4001 entrance exam. You pick a country from the world list; nine others are chosen at random, giving **ten countries and ten players**: you and nine computer-controlled rivals. Each country starts with soldiers set by its population. You win by holding all ten countries; you lose if you lose your last one.

Anyone with a game's link can watch it live; only the signed-in owner can play it. Anyone can sign up and start their own game. The server is the referee: it checks every move and rolls every die itself, so nothing can be faked from the browser.

### Try it in 60 seconds

1. Open https://geodominion.vercel.app and sign in with the demo login above (or sign up; the display name you type is public).
2. Click start, pick a country, choose **Easy**, and begin the game.
3. Reinforce if you can, then attack a country, and watch the dice, the losses and the AI commentary in the feed.
4. Copy the game's address (`/games/{id}`) and open it in a second window, ideally a private one where you are not signed in. It shows SPECTATING and LIVE, and replays what you do in the first window.

A short "How to play" guide is on the site at `/how-it-works` (linked in the footer).

## 2. Tech stack and rationale

| Layer | Choice | Why |
|---|---|---|
| Web framework | Next.js (App Router) and TypeScript | Pages and API routes live in one project and deploy together; TypeScript catches rule and data mistakes before they run. |
| Styling | Tailwind CSS with shadcn/ui components | Fast, consistent, accessible building blocks, with a custom dark HUD look on top. |
| Sign-in | Firebase Authentication (email and password) | Proven sign-in without storing passwords ourselves. |
| Database | Cloud Firestore | A game and its ordered event log are naturally documents; public reads need no account. |
| Server access to the database | `firebase-admin`, on the server only | Browsers can never write game data (`firestore.rules`), so the server is the only writer and the referee. |
| Commentary | Google Gemini | Used for battle commentary only, with caps and a template fallback, so it can never block or change the game. |
| Tests | Vitest, plus Firebase emulators | Fast unit and component tests, and rule and repository tests against local emulators. |
| Hosting | Vercel (region Cape Town) | Simple deployment from the repository, close to the players. |

**Architecture rationale.** Dependencies point inward: UI, then API routes, then services, then the domain. Only the data layer imports Firebase. The domain (rules, dice, battles, NPC strategy) is pure TypeScript with an injected, seedable random source, so the whole game can be unit-tested without a database or a network. Every action is saved as an ordered event, so screens simply play events back and a spectator sees exactly what the player sees.

## 3. System architecture

```mermaid
flowchart LR
  subgraph Client["Browser"]
    UI["Game screens and spectator view"]
  end
  subgraph Vercel["Vercel (Next.js, region Cape Town)"]
    API["API routes: verify sign-in, validate input"]
    SVC["Services: GameService, NpcTurnService, CommentaryService, rate limiter"]
    DOM["Domain: rules, dice, battle engine, NPC strategy"]
    DATA["Data layer: repositories"]
  end
  AUTH["Firebase Authentication"]
  DB[("Cloud Firestore")]
  GEM["Google Gemini (commentary only)"]
  UI -->|"sign in"| AUTH
  UI -->|"intentions plus ID token"| API
  UI -->|"public reads, no sign-in"| API
  API -.->|"verify ID token"| AUTH
  API --> SVC
  SVC --> DOM
  SVC --> DATA
  DATA --> DB
  SVC -.->|"structured facts only"| GEM
```

**How one move travels through the system:**

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API route
  participant S as GameService
  participant F as Firestore
  participant G as Gemini
  B->>A: Intention plus revision number
  A->>A: Verify sign-in and validate input
  A->>S: Apply the move
  S->>S: Check rules, owner and turn, roll dice on the server
  S->>F: Save game and events in one transaction
  F-->>S: Saved (a stale revision is refused with 409)
  S-->>A: New state and events
  A-->>B: Response, the screen plays the events
  S--)G: Ask for commentary (capped, template fallback)
```

- `src/domain/` is pure TypeScript with no Firebase, React or network: `Game`, `Player`, `Country`, `BattleEngine`, `DiceRoller`, `RulesService`, `ReinforcementCalculator`, the NPC strategy and its settings.
- `src/data/` holds the repositories, the only code that touches Firestore.
- `src/services/` orchestrates: `GameService` (create a game, apply a move), `NpcTurnService` (plays rival turns), `CommentaryService` (Gemini with a template fallback), `AuthGuard`, the rate limiter.
- `src/app/api/` has thin route handlers: verify the sign-in, validate the input with zod, call a service, return JSON. Routes: `GET`/`POST /api/games`, `GET /api/games/{id}`, `GET /api/games/{id}/events`, and `POST` for `reinforce`, `transfer`, `attack`, `conquest`, `skip`, `advance` and `resign` under `/api/games/{id}/`, plus `GET /api/countries`.
- **Revisions.** Every move carries the game's revision number; a stale or repeated request is refused with 409 and changes nothing. Each move is saved, with its events, in one Firestore transaction.
- **Event log.** Every action (setup, reinforcement, transfer, dice roll, loss, conquest, rival decision, commentary) is saved as an ordered event in `games/{id}/events`. The screens play events back; fast-forward only shortens the timer and hides nothing. See `docs/data-model.md`.

## 4. Game workflow

```mermaid
flowchart TD
  A["Pick your country and a difficulty"] --> B["Nine rivals are chosen, soldiers set by population"]
  B --> C["Your turn"]
  C --> D{"Round 2 or later?"}
  D -->|"yes"| E["Reinforce: 2 soldiers per country you hold"]
  D -->|"no"| F["Attack one country, or skip"]
  E --> F
  F --> G["Move soldiers between your own countries"]
  G --> H["End turn"]
  H --> I["Rivals play one after another"]
  I --> J{"Game over?"}
  J -->|"you hold all ten"| K["Victory: result page and victory card"]
  J -->|"you lost your last country"| L["Defeat: result page"]
  J -->|"neither"| C
```

**Your turn**

- **Reinforce.** From round 2, at the start of your turn you get 2 soldiers for every country you hold and place them wherever you like. There are no reinforcements in round 1.
- **Attack.** You may attack one country per turn, or skip. Any country can attack any other, because distance does not matter. You need at least 2 soldiers in the attacking country.
- **Move.** Whenever no attack is in progress you can move soldiers between your own countries, as often as you like. The country you move from must keep at least 1 soldier.

**How a battle works.** Each side rolls one die for every soldier it can fight with (the attacker keeps one soldier behind). The dice are compared in pairs: the higher die wins and the loser loses a soldier; a tie costs nobody anything. The attack repeats until the defender has no soldiers left (you conquer the country and gain bonus soldiers), you are down to one soldier (the attack fails), or you stop.

**Starting soldiers** are set by population: one soldier for up to 5 million people, up to nine for the biggest countries. A player with no countries is out. When your turn ends, the rivals play theirs, and every battle and decision they make is shown with its dice and its reason.

## 5. Key features and bonus features

### Core features

- Single-player Risk-style conquest of ten countries against nine rivals.
- **The server is the referee:** the browser only sends intentions ("attack Brazil from South Africa"); every rule is applied on the server and dice are rolled there at the moment of the roll.
- Rivals that follow exactly the same rules as the player, each with a written reason for every decision.
- AI battle commentary, clearly labelled.
- A full event log, played back on the board, with the dice and losses of every battle.
- Game statistics and a victory card when a game ends.
- Sign-up and sign-in, a My games list, and resume of any unfinished game (even mid-attack).

### Bonus features 

Below are the bonus features implemented in GeoDominion. Evidence for each (files, tests, where it appears, how to see it live) is in [`BONUS_FEATURES.md`](BONUS_FEATURES.md).

| # | Bonus feature | Where to see it |
|---|---|---|
| 2 | Add analytics for each player | The `[ 03 ] STATISTICS` panel on the result page (`/games/{id}/victory`, via VIEW RESULT in My games). |
| 4 | Add graphics and animations to beautify the game | The landing page `/`, the attack globe and dice playback on the board (`/games/{id}`), the victory screen and card, and the sounds. |
| 6 | Difficulty levels for NPCs | Easy / Normal / Hard on the new game screen (`/new-game`). |
| 8 | Prevent cheating (e.g. close browser during attack) | Server-side rules, owner and turn checks, revision check, rate limits and Firestore rules: see section 8 of [BONUS_FEATURES.md](BONUS_FEATURES.md). Try it by playing in two tabs and seeing the second move refused, or by closing the browser mid-attack and reopening the game. |
| 9 | Create profiles for NPCs (e.g. aggressive attacker, defensive) | An AGGRESSIVE / BALANCED / DEFENSIVE tag on each rival in the PLAYERS panel (`/games/{id}`) and the final standings, and in the reasons in the event feed. |
| 10 | Game URL shared allows viewing in real-time | The spectator link: open `/games/{id}` in another window (SPECTATING and LIVE, no sign-in needed). |

### NPC difficulty and profiles

From `src/domain/npcSettings.ts`. The rules are the same at every level; only these numbers differ.

| | easy | normal | hard |
|---|---|---|---|
| Dice simulations per win-chance estimate | 30 | 150 | 300 |
| Random error added to each estimate | 0.15 | 0.04 | 0 |
| Chance per turn of a hasty, unscored choice | 25% | 4% | 0% |
| Lends soldiers between its own countries and defends | no | yes | yes |

Each rival also gets a random profile when the game is created (aggressive, balanced or defensive), which sets how keen it is to attack, how long it keeps fighting and how much it keeps at home. Both the difficulty (chosen by the player) and the profiles are saved with the game. The simulation tests check that every profile and difficulty beats a random bot at least 60% of the time; they do not compare the levels with each other. `npm test` is the fast run; `npm run test:strength` runs the slow strength simulations.

### AI commentary: what is AI-written

Battle commentary is written by Google Gemini (called from the server only, with plain `fetch`; the model name comes from the `GEMINI_MODEL` setting, never from the code). **Only the lines whose `commentarySource` is `"ai"` are AI-written.** Every line is labelled: AI-WRITTEN in the commentary panel and AI in the event feed, and plain template lines are marked LOG. Nothing else in the game is AI-generated: dice, rules, and every rival's decision and its one-line reason come from ordinary code.

- **Which events get a line:** every dice round of a battle the human is in; one summary line for each attack that was stopped or failed; and every conquest, elimination and the end of the game. Dice, losses and outcome of every battle are always shown, with or without a line.
- **End-of-game summary:** when a game ends, a short "how the world was conquered" report (up to 5 sentences) is written once, by Gemini or, if that is unavailable, by a template built from the same story.
- **Template lines** replace AI lines when a game has used its allowance (40 Gemini calls per game, 12 of them kept for conquests, eliminations and the end), when more than 10 calls a minute are being made, when the player has used 80 calls in the last 24 hours, for 5 minutes after Google answers "quota used up", when Gemini takes longer than 4 seconds or fails, and when there is no key. The game never waits for commentary.
- **Safety:** the model is given only structured facts (country names, dice, numbers), never text typed by a person (the human is "the human player"). Its answer is cleaned to plain text and shown as text, never as HTML.

### Security and hardening

- Browsers never write game data (`firestore.rules`); the server checks sign-in, ownership, turn and revision on every move.
- Everything in a game or its events is public, so no email, token, key, random seed or pre-rolled dice is stored there.
- `src/` contains no delete path. Smoke-test clean-up lives in `scripts/lib/` and refuses any game not owned by the smoke-test account.
- Rate limits (game creation, moves, list and public reads), a limit of 10 games in progress per user, games idle for 30 days marked abandoned and no longer counted, and the Gemini caps above.
- Security headers: `nosniff`, referrer policy, `X-Frame-Options: DENY`, an enforced `frame-ancestors 'none'`, a permissions policy, and a full Content-Security-Policy in report-only mode.
- The dependency `@grpc/grpc-js` is pinned to a patched version (`overrides` in `package.json`).

## 6. User roles and workflows

| Role | What they can do | What they cannot do |
|---|---|---|
| **Visitor** (not signed in) | Read the landing page and the How to play guide; sign up or sign in; watch any game they have the link to. | Play, or list and browse games. |
| **Player** (signed-in owner) | Start games (up to 10 in progress, 10 new games an hour); play their own game on their turn; resign; see My games; open the result page and victory card. | Play anyone else's game, or play out of turn. |
| **Rival** (computer) | Plays its turn on the server, under the same rules as the player. Not an account. | Break a rule; make a move the server would refuse. |
| **Reviewer** (Firebase viewer) | Look at the project's data in the Firebase console. | Change anything. |

**Player workflow**

1. Sign up or sign in. The display name you choose is public.
2. Open **New game**: pick a country and a difficulty.
3. Play your turns: reinforce, attack (or skip), move, end turn. Rivals then play and every battle is shown with its dice and reason.
4. If you close the browser, nothing is lost: the game (even an attack in progress) is saved, and **My games** lets you resume.
5. The game ends when you hold all ten countries (victory) or lose your last one (defeat). The **result page** shows standings, how the game ended and statistics. On a win, a **victory card** opens with a QR code to the public result page.

## 7. Public viewer workflow

Every game has its own link, `/games/{id}`, a random 20-character id that cannot be guessed. Games cannot be listed or browsed.

1. The player copies the game's address and shares it.
2. Anyone opens the link, with no account. The page shows **SPECTATING** and **LIVE**.
3. The viewer sees all ten countries, who owns them, every soldier count, whose turn it is, every battle with its dice, and the commentary.
4. The page keeps itself up to date by asking the server every few seconds while things are changing, slows down when nothing happens, and stops while the browser tab is hidden.
5. Viewers get no controls and cannot change anything.

**What is public.** A stranger with the link can read **one game** (all ten countries, owners, soldier counts, whose turn it is, round, status, winner, timestamps), the **events** of that game (every battle, every rival decision with its reason, the commentary) and the **countries** list. They cannot list games, write anything, or read anyone's profile.

The display name is chosen at sign-up and re-checked on the server (1 to 40 characters, no `@`, otherwise "Player"). Two things in a game identify its owner: `ownerName` (the display name) and `ownerUid` (a stable Firebase user id that cannot be used to sign in or act as that user). No email address, password, key or token is stored in any game or event, and dice are rolled on the server at the moment of the roll; no random seed or pre-rolled dice is ever stored. The rules in `firestore.rules` (tested in `tests/emulator/rules.firestore.test.ts`) guard against browsers; the server uses the Admin SDK and checks every change itself.

## 8. UX/UI enhancements

- **A consistent dark HUD look:** black and grey with calm green and orange accents, cut-corner panel frames, and the VT323, IBM Plex Mono and IBM Plex Sans fonts.
- **A 3D neon globe** on the landing page and the game board. You can drag it to spin it; during an attack it turns to the target and draws the attack arc, with country markers showing soldier counts.
- **Dice and battle playback:** dice faces, the battle panel with before and after soldier counts, and an event feed that explains every rival move. The feed can be collapsed.
- **Animated backgrounds:** a slow orange Grainient background on the game board and result page, and a dither background on the landing page, each with a static fallback if WebGL is not available.
- **A retro computer** frame around the AI commentary on wide screens.
- **Sounds,** including a short victory fanfare, with a SOUND on/off toggle; the browser's autoplay rule is respected.
- **A victory card** with a shine that follows the pointer, your statistics and a QR code to the public result page.
- **Invented names for the nine rivals,** so the board reads like a real-world stage (display only; the stored data is unchanged). You always appear under your own name.
- **Statistics:** rounds played, attacks won and lost, conquests, soldiers lost, how your dice compared with chance, and how many countries you held in each round.
- **A How to play guide** at `/how-it-works`, and a landing page that explains the game in three steps.
- **Care for accessibility and devices:** text kept at a 4.5:1 contrast or better (checked by tests), owner colours kept clearly apart from interface colours (checked by a colour-rule test), reduced-motion settings show a still frame, animations pause when off-screen or when the tab is hidden, and the layout works on phones.

## 9. Project structure

```
GeoDominion/
├── src/
│   ├── app/            Pages (landing, new game, game board, result and victory, how to play)
│   │   └── api/        API route handlers
│   ├── components/     Screens and UI pieces; vendor/ holds the adapted React Bits components
│   ├── domain/         Pure rules: Game, BattleEngine, DiceRoller, RulesService, NPC strategy and settings
│   ├── services/       GameService, NpcTurnService, CommentaryService, AuthGuard, rate limiter
│   ├── data/           Repositories (the only code that touches Firestore)
│   └── lib/            Shared helpers and site settings
├── tests/              Unit, component and emulator tests (tests/emulator, tests/fixtures)
├── scripts/            Seed, check-env and smoke scripts (see scripts/README.md)
├── data/               Country and population data used by the seed scripts
├── docs/               data-model.md, assumptions.md, the brief and marksheet, design references
├── public/             Flags (public/flags) and static files
├── firestore.rules     Firestore security rules
├── BONUS_FEATURES.md   Evidence for each bonus feature
├── DESIGN.md           Design decisions
└── .env.example        Names of the settings (no values)
```

## 10. Running the project

**The live site needs no setup.** The keys (Firebase and Gemini) are **not included in the zip**. Locally you need Node 24.x (see `engines` in `package.json`).

### Without any keys

1. `npm ci` (installs the exact versions in `package-lock.json`).
2. `npm test`, `npm run typecheck` and `npm run lint`. **These need no keys**: the tests use fakes and run on their own.

### The website itself

To run the site (`npm run dev`, then http://localhost:3000) you need your own Firebase project and Gemini key.

1. Copy `.env.example` to `.env.local` and fill in the values (`.env.local` is git-ignored; never commit it):
   - `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`: Firebase console > Project settings > General > Your apps > Web app.
   - `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`: Firebase console > Project settings > Service accounts > Generate new private key (copy the three fields from the downloaded file).
   - `GEMINI_API_KEY` and `GEMINI_MODEL`: Google AI Studio (the model name is only ever set here).
2. `npm run check-env` reports which settings are missing (it prints no values).
3. `npm run seed:countries -- --write` writes the country list to your Firestore (after you type the project ID). Without `--write` it previews the list offline.
4. `npm run dev` starts the site on http://localhost:3000.

### Tests and emulators

- `npm test` runs the fast unit and component tests. `npm run typecheck` and `npm run lint` check the code.
- `npm run test:emulator` runs the tests that need the Firestore and Auth emulators (security rules, repositories, auth). It uses the `firebase` command-line tool and Java, which `npm ci` does **not** install: install the Firebase CLI (`npm install -g firebase-tools`) and Java first.
- `npm run seed:emulator` loads the country list into a temporary emulator and stops.
- `npm run smoke:emulator` plays through the data layer against an emulator.
- `npm run test:strength` runs the slow rival simulations (whole games, and each profile and difficulty against a random bot).
- `npm run smoke:live` and `npm run smoke:api` use a real project, so they need credentials; they ask for confirmation before writing.

The emulator commands do **not** start the website; the website always needs real Firebase keys.

## 11. Troubleshooting

| Problem | What to do |
|---|---|
| `npm run dev` fails or the site cannot sign you in | Run `npm run check-env`; it lists which settings are missing without printing values. Check that `.env.local` exists and is filled in. |
| Wrong Node version or odd install errors | Use Node 24.x (see `engines` in `package.json`) and run `npm ci`. |
| Port 3000 is already in use | Stop the other program, or start the site on another port: `npm run dev -- -p 3001`. |
| `npm run test:emulator` or `smoke:emulator` fails to start | Install the Firebase CLI (`npm install -g firebase-tools`) and Java, then retry. |
| A move is refused or the page reloads | The server refused a stale or repeated move (revision check, status 409) and reloaded the true state. This is normal if the game is open in two tabs. |
| You cannot start a new game | At most 10 games can be in progress at once and 10 new games can be started an hour. A game left alone for 30 days is marked abandoned and stops counting. |
| Commentary lines are marked LOG instead of AI | Gemini was unavailable or a cap was reached, so a plain template line was used. The game never waits for commentary. |
| The globe or background does not move | WebGL may be unavailable, or your device asks for reduced motion; the page then shows a still or static version. Animations also pause when the tab is hidden. |
| No sound | Browsers block audio until you interact with the page, and the SOUND toggle in the top bar may be off. |
| The spectator page is not updating | It updates every few seconds while the game changes, slows down when nothing happens, and stops while the tab is hidden. Bring the tab to the front. |
| The QR code on the victory card does not open | It holds the address of the page it was made on. On the live site it opens the public result page; made on `localhost` it only works on that computer. |

## 12. Additional documentation

- [`BONUS_FEATURES.md`](BONUS_FEATURES.md): evidence for each bonus feature.
- [`DESIGN.md`](DESIGN.md): design decisions and the reasons behind them.
- [`docs/data-model.md`](docs/data-model.md): the saved game and event data.
- [`docs/assumptions.md`](docs/assumptions.md): the full list of assumptions (A1 to A12) where the brief is ambiguous.
- [`scripts/README.md`](scripts/README.md): what each script does.
- [`data/README.md`](data/README.md): the data sources and licences.
- [`src/components/vendor/README.md`](src/components/vendor/README.md): the adapted third-party components and our edits.
- The assignment brief and marksheet PDFs are in `docs/`.

**Two assumptions worth reading**:

- **A2, where the conquest bonus goes.** The conqueror gains `max(2, floor(the conquered country's starting soldier value / 2))` soldiers (the value comes from its population, A1). The bonus is placed in the conquered country automatically. The player may then optionally transfer extra soldiers from the attacking country into it; the attacking country keeps at least 1 and the conquered country always ends with at least the bonus. The conquered country cannot attack until the player's next turn. The rule lives in one method, `Game.resolveConquest`.
- **A3, the human is eliminated.** The game ends as a loss, and rivals do not play on. The result then records no winner (A9).

## 13. Acknowledgments and author

**Author:** Daneen Fortune (student number FRTDAN017), UCT INF4001 entrance exam (Honours 2027).

**Data sources and credits**

- **Population figures:** [Worldometers, "Population by Country (2026)"](https://www.worldometers.info/world-population/population-by-country/), the page the assignment brief points to. Worldometers credits the United Nations Department of Economic and Social Affairs, Population Division, *World Population Prospects 2024 revision*. Retrieved **2026-10-24**. Saved as plain data in [`data/worldometers-population-2026.json`](data/worldometers-population-2026.json).
- **Country codes, continents and flags:** matched using the [`world-countries`](https://github.com/mledoze/countries) dataset by Mohammed Le Doze (version 5.1.0), used under the **Open Database License (ODbL)**. The derived file [`data/country-reference.json`](data/country-reference.json) is shared under the same licence. See [`data/README.md`](data/README.md).
- **Flag images:** [flag-icons](https://github.com/lipis/flag-icons) version **7.6.0** by Panayiotis Lipiridis, used under the **MIT licence**. Only the 4:3 SVGs for our 234 countries are copied into [`public/flags`](public/flags), with the licence file next to them.
- **Animated components:** [React Bits](https://reactbits.dev) (MIT + Commons Clause: free to use as part of an application): Dither, SpecularButton, PixelCard, Grainient and the card used for the victory card, adapted under `src/components/vendor/`. Our edits (a typed props interface, no `loseContext()` in the cleanup, `onFailure` fallbacks, frame-rate caps, still frames under reduced motion) are listed in [`src/components/vendor/README.md`](src/components/vendor/README.md).
- **QR code:** the `qrcode-generator` package.
- **Interface components:** [shadcn/ui](https://ui.shadcn.com) (MIT) and Base UI (`@base-ui/react`), with Tailwind CSS and `lucide-react` icons, installed from npm; the design is our own.
- **Fonts:** VT323 (display), IBM Plex Mono and IBM Plex Sans, loaded with `next/font/google` (open licences).
- **Services:** Firebase (Authentication and Firestore), Google Gemini (battle commentary) and Vercel (hosting).
