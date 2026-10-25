# CLAUDE.md: Geopolitics Game (UCT INF4001 Entrance Exam)

## Source of truth
The assignment brief in `docs/` (`INF4001N - Entrance Exam - Geopolitics (1).pdf`) is the source of truth; the marksheet next to it (`INF4001N MarksheetEntranceExam2027.pdf`) shows how the work is marked. If this file or `TASKS.md` ever disagrees with the brief, the brief wins, and you must tell me about the difference.

## Who I'm working with
The user has **no coding experience**. Explain what you are doing in plain English, one step at a time. Never assume I know a term; define it in one sentence the first time. When something needs me to do something by hand (create an account, paste a key, click a button), say so clearly and give exact steps.

## Working agreements
1. Read `TASKS.md`. Work on **one task at a time**, in order. Do not jump ahead to later phases.
2. Before a big task, show a short plan and wait for my "go".
3. When a task is finished: run it, run the tests, tell me exactly what to click to see it working, then tick the box in `TASKS.md`.
4. Make a git commit after each finished task with a clear message.
5. Never put secrets (API keys, service-account JSON) in code that runs in the browser or in files committed to git. Use `.env.local` and keep it in `.gitignore`.
6. If a rule in the brief is ambiguous, do not guess silently. Add it to "Assumptions" in `TASKS.md` and ask me.
7. Ask before installing anything large or changing the stack.
8. Keep the UI polished and original. Do not produce a generic "AI-generated" look (see UI rules below).

## What we are building
A single-player, Risk-style web game. Player picks a country; 9 other countries are chosen at random; 10 countries total. NPCs play to win. The player wins by conquering all 10. Anyone can watch a game by link; only the logged-in owner can play turns. Any visitor can sign up and start their own game.

## Stack
- **Next.js (App Router) + TypeScript**
- **Tailwind CSS + shadcn/ui** (base components, shadcn blocks for layouts), **21st.dev** (component inspiration), **React Bits** (animated effects, used sparingly)
- **Firebase Authentication** (email/password) and **Cloud Firestore** (NoSQL)
- **firebase-admin** on the server only
- **Google Gemini API** for battle commentary (model name in an env var; check Google's current docs for an available model rather than hardcoding an old one)
- **Vitest** (or Jest) for unit tests
- **Deploy on Vercel**

## Architecture rules (these map directly to marking criteria)
Keep layers separate. Dependencies point inward: UI -> controllers -> services -> domain. Only the data layer imports Firebase.

```
src/
  domain/        Pure TypeScript classes. NO Firebase, NO React, NO fetch.
                 Game, Player, Country, DiceRoller, BattleEngine, RulesService,
                 ReinforcementCalculator, NpcStrategy, soldier-value table
  data/          Repositories: the ONLY place Firestore is touched.
                 GameRepository, EventRepository, CountryRepository, StatsRepository
  services/      GameService (orchestrates setup/turns), NpcTurnService,
                 CommentaryService (Gemini + fallback), AuthGuard
  app/api/       Thin route handlers (controllers): verify auth, validate input
                 (zod), call a service, return JSON
  app/           Pages (views)
  components/    UI components
  lib/           firebase client config, firebase admin config, env checks
tests/           Unit tests for domain and services
```

Use classes with private state and public methods (encapsulation). The domain layer must be fully unit-testable with an injected, seedable random number generator.

## Game rules (authoritative, from the brief)
**Soldiers by population:** up to 5M = 1, 10M = 2, 25M = 3, 50M = 4, 75M = 5, 100M = 6, 125M = 7, 150M = 8, more = 9. This is a country's "soldier value".

**Setup:** Player picks a country from the world list; 9 others chosen at random. Each starts with its soldier value. Random player goes first.

**Turn:** a player may attack one country (one attack per turn) or skip. In addition to the attack, they may transfer soldiers between any countries they own, at any time while no attack is in progress and no conquest is pending, with no limit per turn; the source country must keep at least 1 soldier. Proximity is irrelevant: any country can attack any country.

**Reinforcements:** none in round 1. From round 2, at the start of each of a player's turns, they get 2 soldiers per country they control, placed in any combination across their countries. A round is complete when every player has had one turn.

**Attack:** attacker needs at least 2 soldiers in the attacking country. Attack repeats in rounds until (1) defender has 0 soldiers (conquered), (2) attacker is down to 1 soldier (attack fails; attacker keeps the country with 1 soldier; defender keeps theirs), or (3) the player stops (turn ends).
- Dice per side = `min(attacker soldiers - 1, defender soldiers)`.
- Dice are paired by position (die 1 vs die 1, die 2 vs die 2). **No sorting.** Higher die wins; the loser's soldier dies; ties kill nobody.

**Conquest bonus:** attacker gains `max(2, floor(conquered country's soldier value / 2))` soldiers, where the value is the country's population-based starting value. The bonus is placed in the conquered country automatically. The player may then optionally transfer extra soldiers from the attacking country into it; the attacking country keeps at least 1 and the conquered country always ends with at least the bonus. The conquered country cannot attack until the player's next turn. (Assumption A2: this is my interpretation, because the brief is ambiguous about where the gained soldiers go. The alternative reading is a pool of soldiers the player places freely. Declare it in the README.)

**Elimination:** a player with no countries is out; their turns are skipped. **Win:** one player controls all 10 countries. The game records the winning player, human or NPC. If the human is eliminated the game ends as a loss (assumption A3).

**Visibility:** all countries and soldier counts visible at all times. Every battle shown with dice, losses and outcome, with AI commentary. Every NPC decision shown with a short justification, including during fast-forward. Fast-forward only speeds up the display; it never hides anything.

## Design principles
- **The server is the referee.** All rules are enforced on the server. The browser only sends intentions ("attack Brazil from South Africa"), never results.
- **Event log.** Every action (setup, reinforcement, transfer, dice roll, loss, conquest, NPC decision, commentary) is saved as an ordered event in `games/{id}/events`. The UI plays events back. Fast-forward = faster playback. Replay (bonus) = playing old events.
- **NPCs** are rule-based with a scoring function and a written reason for every decision. One shared strategy for all NPCs.

## Privacy and public-data rules (decided with the owner; follow them in every task)
Games and their events are readable by anyone who has the game link, so treat everything in a `games` document and its `events` as public.
- **Never store a random seed, a future random outcome, or pre-rolled dice in a public document** (a game or an event). Dice are rolled on the server at the moment of the roll, and only the result is then recorded as an event.
- **The display name is public.** The sign-up screen must say so. `ownerName` must never default to, or be derived from, the email address. The name lives in the Firebase Auth profile and is re-validated on the server with `sanitizeDisplayName` (1 to 40 characters, no `@`, else "Player"); the browser never sends a name for the server to trust.
- **In-game ids and event `actorId`s are never Firebase uids.** Use game-internal ids such as `p0` or `human`. The only field that holds a Firebase uid is `ownerUid` on the game (owner decision: keep it, option A).
- **No email address, token, key or other secret in any document that a stranger can read.**
- **The app contains no way to delete anything or to plant an event.** The live smoke test's clean-up and stray-event planter live in `scripts/lib/` (never in `src/`), and refuse any game whose owner is not the smoke-test owner `smoke-test-do-not-use`. Architecture tests enforce this. `src/` contains **no delete path at all**: the country seeder (with its `--prune`, which can only touch `countries`) and the smoke-test clean-up both live in `scripts/lib/`, and an architecture test requires zero deletes in `src/`.
- **Firestore rules only guard against browsers.** The server (Admin SDK) ignores them, so the server's own checks (`AuthGuard`, ownership and turn checks, the revision check) are what protect every write. A browser never writes game data.

## UI rules (avoid the "AI slop" look)
- Pick ONE strong visual direction before building (suggestion: 1990s/2000s war-room / strategy-game feel, e.g. retro map-room or CRT-terminal mixed with clean modern layout) and apply it consistently.
- Choose one distinctive font pairing; avoid default Inter-everywhere, purple-blue gradients, and generic glass cards.
- Use shadcn blocks and 21st.dev for structure; use React Bits only for a few high-impact moments (dice roll, conquest, victory), not everywhere.
- Every screen must work on mobile width.
- Always show loading, empty and error states.
