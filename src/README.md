# Source layout

The code is split into layers. Each layer may only depend on the layers **below** it in this list,
so the game rules never know about the database or the screen.

```
app/ (pages)  ->  app/api/ (controllers)  ->  services/  ->  domain/
                                                 |
                                               data/  (the only place Firestore is used)
```

| Folder        | What lives here | Allowed to import |
|---------------|-----------------|-------------------|
| `domain/`     | Pure game rules as TypeScript classes: `Game`, `Player`, `Country`, `DiceRoller`, `BattleEngine`, `RulesService`, `ReinforcementCalculator`, `NpcStrategy`, the soldier-value table. No Firebase, no React, no network calls, so it can be unit-tested with a seeded random number generator. | nothing outside `domain/` |
| `data/`       | Repositories (`GameRepository`, `EventRepository`, `CountryRepository`, `StatsRepository`). The **only** code that reads or writes Firestore. | `domain/`, `lib/` |
| `services/`   | Use cases that orchestrate the domain and repositories: `GameService`, `NpcTurnService`, `CommentaryService` (Gemini with a template fallback), `AuthGuard`. Repositories are passed in through constructors so tests can use fakes. | `domain/`, `data/`, `lib/` |
| `app/api/`    | Thin route handlers (controllers): verify the user's token, validate input with zod, call one service, return JSON. The server is the referee: the browser sends intentions, never results. | `services/`, `lib/` |
| `app/`        | Pages (views) rendered by Next.js. | `components/`, `lib/` |
| `components/` | Reusable UI components (`ui/` holds shadcn/ui base components). | `lib/` |
| `lib/`        | Shared setup: Firebase client config, Firebase admin config (server only), environment-variable checks, small utilities. | — |

Unit tests for `domain/` and `services/` live in `/tests` at the project root.
