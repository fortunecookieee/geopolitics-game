# Source layout

The code is split into layers. Each layer may only depend on the layers **below** it in this list,
so the game rules never know about the database or the screen. Tests in `tests/architecture.test.ts` check this.

```
app/ (pages)  ->  components/ ,  lib/
app/api/ (controllers)  ->  services/  ->  domain/ (rules + the repository interfaces, called "ports")
        |                                      ^
        +--> data/ (database classes)  --------+     data implements the ports; it never calls upwards
```

| Folder        | What lives here | Allowed to import |
|---------------|-----------------|-------------------|
| `domain/`     | Pure game rules as TypeScript classes. `Game` runs one match (turns, rounds, conquest, win and loss, save and load). `Country` and `Player` each own and protect their own data and small rules: a country never drops below 1 soldier except a defender waiting to be conquered, and a player's elimination is permanent. `BattleEngine` and `DiceRoller` resolve dice rounds, `ReinforcementCalculator` and the soldier-value table do the arithmetic, `RulesService` is the player-facing rulebook with friendly refusal messages, and `NpcStrategy` (Phase 6) will choose NPC moves. No Firebase, no React, no network calls, so it can be unit-tested with a seeded random number generator. | nothing outside `domain/` |
| `domain/ports/` | The **repository interfaces** (`GameRepository`, `EventRepository`, `CountryRepository`), the records they store, their errors, and the rules every implementation shares (event checks, how the extra fields are derived from a game, the "my games" query plan). Pure TypeScript with no database named anywhere, so services depend on these and never on a database. | `domain/` |
| `data/`       | The classes that implement the ports. `data/firestore/` are the real ones and the **only** code in the app that reads or writes Firestore (each is handed the Firestore object, so building one connects to nothing). Nothing in `src/` can delete anything: the tools that write countries or delete (the country seeder, the smoke-test clean-up) live in `scripts/lib/`, and an architecture test enforces it. `data/memory/` are fakes with identical behaviour for tests and development without a database. `countryRecords.ts` and `countryDataFiles.ts` turn the committed country files into records. | `domain/` |
| `services/`   | Use cases that orchestrate the domain through the ports: `GameService`, `NpcTurnService`, `CommentaryService` (Gemini with a template fallback), `AuthGuard` (checks `Authorization: Bearer <token>`; it is given a `TokenVerifier` from `lib/tokenVerifier.ts`, never a Firebase package; the real one, `lib/tokenVerifier.admin.ts`, is plugged in by `app/api/_lib/guard.ts`, which route handlers use through `withUser`). A service is given its repositories through its constructor, so tests use the fakes. It never imports a database class. | `domain/`, `lib/` |
| `app/api/`    | Thin route handlers (controllers): verify the user's token, validate input with zod, call one service, return JSON. This is the one place where the real database classes are plugged into the services. The server is the referee: the browser sends intentions, never results. | `services/`, `domain/`, `lib/`, `data/` (only to plug the repositories in) |
| `app/`        | Pages (views) rendered by Next.js. | `components/`, `lib/` |
| `components/` | Reusable UI components (`ui/` holds shadcn/ui base components; `auth/` holds the sign-up and log-in forms, the account strip and the provider that knows who is signed in). They never import a Firebase package: they go through `lib/`. | `lib/` |
| `lib/`        | Shared setup. `firebase.client.ts` is the browser's connection (public `NEXT_PUBLIC_*` settings only). `firebase.admin.ts` is the server's connection with the secret key: server only, guarded by the `server-only` package plus a browser check, made lazily on first use and reused, and it logs nothing and scrubs the key from errors. Both only make connection objects; neither writes anything. `env.client.ts`, `env.server.ts` and `env.ts` hold the environment-variable checks (public, secret and both), and `redact.ts` hides secrets in text. `auth.client.ts` is the **only** file that uses Firebase Authentication (sign up, log in, log out, who is signed in); `authSchemas.ts`, `authErrors.ts` and `safeRedirect.ts` are the pure rules, friendly messages and redirect check around it. | `lib/` |

Two folders are called `data`: `src/data/` is this layer, and `data/` at the top of the project holds the committed country files
(see `data/README.md`).

Unit tests live in `/tests` at the project root. The repository contract (`tests/contract/`) runs the same tests on the fakes (`npm test`) and on the Firestore classes against the Firestore emulator (`npm run test:emulator`).
