# Scripts

Small command-line tools, run by hand. They are not part of the app.

| Command | What it does |
|---|---|
| `npm run check-env` | Checks that every setting in `.env.local` is present. |
| `npm run fetch-population` | Downloads the Worldometers table into `data/worldometers-population-2026.json`. |
| `npm run build-country-reference` | Builds `data/country-reference.json` (codes, continents, flags). |
| `npm run seed:countries` | **Seeds the `countries` collection** (see below). |
| `npm run seed:emulator` | Runs the seed against a throwaway local emulator (nothing real is touched). |
| `npm run smoke:live` | **The live smoke test** (see below). |
| `npm run smoke:api` | **The live API smoke test** for a deployed site (task 5.10): see `docs/vercel-deploy.md`. Preview with no flag; `-- --run --url https://...` runs it (asks you to type the project ID); `-- --cleanup-only` removes leftovers. Makes two throwaway accounts and a game, then deletes them. |
| `npm run smoke:emulator` | Runs the whole smoke test against a throwaway local emulator (nothing real is touched). |

Scripts that use the server's Firebase connection run with `tsx` (a development-only tool) and Node's `react-server`
setting, which is what lets `server-only` code load outside the Next.js server. The npm scripts already include it.

## Seeding the countries

Safe by default: with no flag it connects to nothing.

```
npm run seed:countries                    # PREVIEW: offline, reads and writes nothing
npm run seed:countries -- --compare       # reads the target and shows what a write would change; writes nothing
npm run seed:countries -- --write         # compares, shows the plan, asks you to type the project ID, writes, verifies
npm run seed:countries -- --write --prune # as --write, then lists extra documents and, after a second typed confirmation, deletes exactly those
```

- **Where it writes:** if the Firestore emulator's address is set (`firebase emulators:exec` sets it) it connects to the
  emulator only and never reads `.env.local`. Otherwise it is the real project named in `.env.local`, and it refuses unless
  `.env.local` and `.firebaserc` agree on the project. The first line of output always says which target it is.
- **Confirmation:** against a real project, `--write` shows the project ID and the plan and makes you **type the project ID**.
  Anything else cancels. It refuses to run without a person at the keyboard. There is no `--yes`.
- **Re-runnable:** the document id is the country code, and documents that are already right are skipped, so running it
  twice gives the same result with no duplicates and no writes the second time.
- **Batches:** 50 documents at a time (Firestore allows 500).
- **Checked afterwards:** Firestore's own count must be exactly 234, and every document is read back and compared with the
  data files (in the order the game reads them).
- **Where the code lives:** the seeder class (`scripts/lib/FirestoreCountrySeeder.mts`) is in `scripts/`, not in `src/`: the app contains no delete path at all, and an architecture test enforces that.
- **`--prune`:** deletes only documents in the `countries` collection that are not in the data files, lists each one first
  (`countries/XX`), and needs its own typed confirmation. It cannot be pointed at any other collection.
- **Secrets:** it prints only the project ID, never a key or any other value from `.env.local`.
- **Rules:** until the rules from task 3.5 are deployed, only the server can read `countries`; after that, anyone can read it
  (and no one but the server can write it).

The data comes from `data/` (see `data/README.md`), built into records by the same function the in-memory fake uses.

## The live smoke test

Proves, on the real database, the things the emulator cannot: that the two composite indexes work, that real transactions behave
(stale revisions refused, two simultaneous saves with exactly one winner, a failed save leaving nothing half-written), and that the
**deployed** rules look right from a stranger's side. It is a purpose-built script, not a run of the whole repository contract
(that would cost thousands of writes and would try to re-seed the real countries).

```
npm run smoke:live                    # PREVIEW: offline, lists the steps, touches nothing
npm run smoke:live -- --run           # run it; on a real project you must type the project ID first
npm run smoke:live -- --cleanup-only  # delete throwaway games left by an interrupted run (also asks for the project ID)
```

- **Throwaway data:** a few games owned by the fixed fake owner `smoke-test-do-not-use` (display name "SMOKE TEST (safe to delete)"),
  about 120 events in all, roughly 300 writes. It never touches `users` and never changes `countries` (it only reads them).
- **Clean-up always runs**, even after a failed step, and ends by checking that no throwaway game is left.
- **The guarded clean-up** (`scripts/lib/smokeSupport.mts`) lives in `scripts/`, not in `src/`: the app has no way to delete a game.
  It only touches a game whose owner is the smoke owner and whose id is a plain 20-character id, so it cannot reach a real user's game.
- **Stranger's view:** it asks the deployed database, signed out, using the public web key from your settings (never printed). If even
  the allowed request cannot get through (a restricted key, no network) the step says INCONCLUSIVE and the final line says so,
  rather than reporting a pass.
- **Secrets:** it prints only the project ID.

