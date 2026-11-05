# Data model (task 3.1)

> **Status: design agreed on 2026-10-24.** This is the design only: nothing described here exists in Firebase yet. It becomes real in tasks 3.2 to 3.6, and nothing is seeded or deployed until the owner says "go".

The game is stored in Cloud Firestore, a NoSQL database. Firestore keeps **documents** (small bundles of named fields, like a JSON object) inside **collections** (named folders of documents). A document can have its own sub-collections.

```
countries/{code}                      static list of countries (seeded once)
users/{uid}                           one small profile per signed-up user
games/{gameId}                        one document per game: the saved Game plus summary fields
  └─ events/{seq}                     one document per thing that happened, in order
```

Only the **server** (using the Firebase Admin SDK) ever writes `countries`, `games` and `events`. The browser can read them, and can only write its own `users` document. This is enforced twice: by the code (the server is the referee) and by `firestore.rules`.

---

## 1. `countries/{code}` (static, about 234 documents)

Document ID: the ISO 3166-1 alpha-2 code, e.g. `ZA`, `IN`, `VA`.

| Field | Type | Meaning |
|---|---|---|
| `code` | string | Same as the document ID. |
| `name` | string | Display name, e.g. `Vatican City`. |
| `sourceName` | string | Exactly as written on Worldometers, e.g. `Holy See`. Kept for traceability. |
| `population` | number | Population from the source list. |
| `soldierValue` | number 1 to 9 | Worked out from the population with the brief's table. Stored, never recalculated. |
| `continent` | string | For the "filter by continent" box on the New Game screen. |
| `flag` | string | Flag emoji built from the code. |
| `sourceRank` | number | Row number on the source page. |

Where the data comes from: see section 9.

## 2. `users/{uid}` (profile): not used for now

**Decision (task 4.1, 2026-10-26): a user's display name lives in their Firebase Authentication profile, not in this collection.** Sign-up saves the name with `updateProfile`, so it travels in the signed ID token as the `name` claim. At game creation (task 5.1) the server reads it from the verified token and runs it through `sanitizeDisplayName` (1 to 40 characters, no control characters, no `@`; anything else becomes "Player", and it is never the email). The browser never sends a name to the server and never writes to Firestore.

Why: it keeps "a browser never writes game data" absolute (an architecture test forbids browser Firestore writes), and needs no extra endpoint. Anyone can set any profile name through the Firebase library, which is why the server always re-checks it.

The `users/{uid}` collection and its rules (section 6) stay in place as a safe default and for a possible later use (for example the optional stats page, task 9.2). Nothing reads or writes it today. If it is used later, the shape would be:

| Field | Type | Meaning |
|---|---|---|
| `displayName` | string | 1 to 40 characters. |
| `createdAt` | timestamp | When they signed up (the server's time). |

No password and no email would be stored there (Firebase Authentication holds those).

## 3. `games/{gameId}` (one per game)

Document ID: **Firestore's own random auto-id** (a 20-character id made by `collection.doc()`), never a counter or anything chosen by a user. It is the shareable link, e.g. `/games/Xk3...`, and it is hard to guess.

| Field | Type | Meaning |
|---|---|---|
| **`snapshot`** | map | **The saved `Game`**: exactly what `Game.snapshot()` returns (players, countries, owners, soldiers, round, whose turn, attack in progress, status, winner, `version: 1`). This is the source of truth. About 3 to 5 KB. |
| `ownerUid` | string | The only user allowed to play the human's turns. |
| `ownerName` | string | Display name, so spectators see who is playing. |
| `humanPlayerId` | string | Which of the 10 players is the human. |
| `humanCountryCode`, `humanCountryName` | string | The country the owner picked. |
| `countryNames` | list of strings | All 10 country names, lower case, used by the "search by country" box. |
| `status` | `in_progress` / `won` / `lost` | Copy of `snapshot.status`, so lists can filter on it. |
| `round`, `currentPlayerId`, `winnerId` | number, string, string or null | Copies from the snapshot, for list screens. |
| `result` | map or null | **The result summary.** `null` while the game is in progress; written in the very same save that ends the game, and never changed after. See "The result summary" below. |
| `lastSeq` | number | Sequence number of the newest event. Starts at 0. Used to number the next events and to detect clashes. |
| `aiCommentaryCalls` | number | **How many Gemini calls this game has been given so far.** Starts at 0, and is increased in the same transaction as the move that plans the calls, so no events are read to count. Capped at 40 (12 of them kept for conquests, eliminations and the end of the game). Games saved before commentary existed have no such field and read as 0. See "Commentary is added later" below. |
| `revision` | number | **Starts at 1** and goes up by 1 on every save. Used to refuse two moves that race each other. |
| `createdAt`, `updatedAt` | timestamp | Set by our server's clock (a clock that tests can replace), stored as Firestore timestamps. |

The copied fields (`status`, `round`, ...) are produced by one set of functions (`src/domain/ports/gameFacts.ts`) from the snapshot, and both the real and the in-memory repositories use them, so they cannot drift apart. If they ever disagree, `snapshot` wins. Some facts are copied **once at creation** and never change (`humanPlayerId`, `humanCountryCode`, `humanCountryName`, `countryNames`); the rest (`status`, `round`, `currentPlayerId`, `winnerId`) are refreshed on every save.

### The result summary (`result`)

Written once, by the save that ends the game (task 5.x). Public, like the rest of the document. A repository refuses a finished game saved without it, a result that disagrees with the game, a result on a game still in progress, and any later save of a finished game.

| Field | Type | Meaning |
|---|---|---|
| `outcome` | `won` / `lost` | Same as the game's `status`. |
| `winnerId` | string or null | The player who owns every country (the human), or `null` for a loss. A loss ends the game when the human has no countries left (assumption A3), so no winner is named. |
| `winnerName` | string or null | The winner's public name (`null` exactly when `winnerId` is). |
| `rounds` | number | The round the game ended in. |
| `conquests` | number | How many times the human conquered a country (taking one back counts again). |
| `countriesConquered` | list of strings | The names of the different countries the human conquered, in the order they first did. |

The conquests are counted from the game's own `conquest` events (those by the human), including the ones in the final save. Games created before the summary existed read as `result: null`.

## 4. `games/{gameId}/events/{seq}` (the event log)

Document ID: the sequence number written with leading zeros, e.g. `000001`, `000002`, ... `000137`. Zero-padding makes alphabetical order equal numeric order.

| Field | Type | Meaning |
|---|---|---|
| `seq` | number | 1, 2, 3, ... with no gaps. |
| `type` | string | What happened (table below). |
| `round` | number | The round it happened in. |
| `actorId` | string or null | The player who acted. |
| `payload` | map | The details for that type, including the soldier counts **after** the event for every country it touched, so the screen can replay without knowing the rules. |
| `reason` | string, optional | For NPC decisions: the one-sentence justification shown to the player. |
| `commentary` | string, optional | The commentator's 1 to 2 sentences (plain text, at most 300 characters kept; 600 is the stored limit). Added after the move, once. |
| `commentarySource` | `"ai"` or `"template"`, optional | **Who wrote `commentary`**: `ai` is text written by the Gemini model, `template` is a sentence built by our own rules (used when a cap was reached, Gemini was slow or failed, or there is no key). Present exactly when `commentary` is, and written in the same update. |
| `createdAt` | timestamp | Set by our server's clock, stored as a Firestore timestamp. |

Event types (first draft):

| `type` | When | Notable payload |
|---|---|---|
| `game_created` | once, `seq` 1 | full starting position, first player |
| `turn_started` | start of each turn | player, round, reinforcement allowance |
| `reinforcements_placed` | after placing | countries and amounts |
| `transfer` | after a transfer | from, to, amount, new counts |
| `npc_decision` | before an NPC action | what it chose, **`reason`** |
| `attack_started` | an attack begins | attacker, defender |
| `battle_round` | each dice round | both dice lists, how each pair went, losses, soldiers left, **`commentary`** |
| `attack_stopped` | a player stops | |
| `conquest` | a country is taken | bonus, extra moved, new counts, **`commentary`** |
| `player_eliminated` | last country lost | who |
| `turn_ended` | skip or end | |
| `game_over` | win or loss | winner (if any), status |

What the server writes today (tasks 5.1 to 5.8). Every payload holds game-internal ids (`p0`, `p1`, ...), names and soldier counts **after** the step, never a Firebase uid, an email or a random seed. Dice appear only as the result of a roll that has already happened.

| `type` | `actorId` | Payload |
|---|---|---|
| `game_created` | `null` | `firstPlayerId`, `players` (id, name, isHuman), `countries` (code, name, ownerId, soldiers, soldierValue, flag) |
| `turn_started` | the player | `playerId`, `playerName`, `reinforcements` (the allowance), `countryCount` |
| `reinforcements_placed` | the player | `countryCode`, `count`, `soldiersAfter`, `remaining` |
| `transfer` | the player | `from`, `to`, `count`, `fromSoldiersAfter`, `toSoldiersAfter` |
| `npc_decision` | the NPC | `playerId`, `playerName`, `reinforcements`, `transfers`, `attack`; the one-sentence justification is in `reason` |
| `attack_started` | the player | `attackerCode/Name`, `defenderCode/Name`, `defenderOwnerId`, `attackerSoldiers`, `defenderSoldiers` |
| `battle_round` | the player | `attackerCode`, `defenderCode`, `defenderOwnerId`, `attackerDice`, `defenderDice`, `pairings` (die vs die by position, winner), `attackerLosses`, `defenderLosses`, `attackerSoldiersAfter`, `defenderSoldiersAfter`, `outcome` (`continue` / `conquered` / `failed`) |
| `attack_stopped` | the player | `attackerCode`, `defenderCode`, `reason` (`stopped` / `failed`) |
| `conquest` | the player | `attackerCode`, `defenderCode`, `defenderName`, `newOwnerId`, `bonusSoldiers`, `extraMoved`, `attackerSoldiersAfter`, `conqueredSoldiersAfter` |
| `player_eliminated` | the conqueror | `playerId`, `playerName`, `byPlayerId` |
| `turn_ended` | the player | `playerId`, `nextPlayerId` |
| `game_over` | the winner or `null` | `status`, `winnerId`, `winnerName`, `story` (task 7.4: `humanCountry`, `attacks`, `conquests` and `eliminations` in order, each with the round and country or player names, at most 14 of each; boiled down from the game's own public events, never the human's display name). The `commentary` attached to this event is the **end-of-game summary** (up to 5 sentences / 600 characters, "how the world was conquered"), written once from `story`, `ai` or `template`. |

Replaying these from `game_created` rebuilds the board exactly (a test does this for whole games).

Events are never edited and never added except through `GameRepository.create` and `save`, with one exception to the first rule: `commentary` is filled in afterwards, once, by a separate update that never blocks a save (see below).

### Commentary is added later and never blocks a save

The AI commentary (Phase 7) takes a second or more to write, so it is **not** part of the save described in section 5.

1. **Before the save**, a pure planner (`CommentaryPlanner`) looks at the move's new events and decides which get a line and whether each line is `ai` or `template`. It uses the game's `aiCommentaryCalls` and the caps below. The number of `ai` lines is added to `aiCommentaryCalls` **in the same transaction as the move**, so the cap needs no reads of events and two racing moves cannot both spend the same calls (the loser's save is refused with the rest of its move).
2. The move is saved with its new events and **no** `commentary` field. The game and its players never wait for the AI.
3. **After the response has been sent** (Next.js `after()` in the route handler), `CommentaryService` writes each line: for an `ai` line it calls Gemini (server only, 4 second limit, at most 10 calls a minute per server instance, and none for 5 minutes after a quota error, HTTP 429), cleans the answer to plain text (no tags, links or markdown; 2 sentences, 300 characters), and on a timeout, an error, an empty answer or the per-minute limit it uses a template sentence instead. A job stops asking Gemini after 40 seconds.
4. The text and its `commentarySource` are written onto that one event with a small update to **only** those two fields. Each event is updated once; an event that already has commentary is never regenerated.
5. Screens that are open receive the change through the same live listener as new events, so the text appears a moment after the dice. A screen that finds an event without commentary simply shows the dice and result and fills the text in when it arrives (replay of an old game finds it already there).

If step 3 or 4 fails, the game is unaffected: the event just has no commentary yet. A planned `ai` call that ends up as a template line still counts against the game's allowance (the counter is an upper bound on calls made).

Which events get a line:

| Event | Line | Draws on |
|---|---|---|
| `battle_round` where the human attacks or is attacked | one per dice round | routine allowance (28 of the 40) |
| `attack_stopped` (any attack that was stopped or failed) | one line for the whole attack, with totals when the attack is in the same save (every NPC attack is) | routine allowance |
| `conquest`, `player_eliminated`, `game_over` | one each | the whole 40, so the 12 reserved calls always cover them |
| `battle_round` between two NPCs | none (the attack's closing event carries one summary line) | |

The caps (`src/domain/commentary/limits.ts`) sit inside the owner's AI Studio limits for Gemini 3.5 Flash Lite (15 requests a minute, 250K tokens a minute, 500 requests a day). A limit that is hit anyway only means more template lines.

What the model is told: only a fixed instruction and one JSON object of game facts (country names from our own list, dice, losses, soldier counts, outcome). The human is always "the human player": their chosen display name is never sent.

### How ordering is guaranteed
- The server numbers events itself, from `lastSeq + 1`, inside the same save that updates `lastSeq` (section 5). The browser never chooses a number.
- The sequence number is also the document ID, so two events can never share a number: a second write to the same ID fails.
- Reading is `orderBy("seq")`. Firestore builds the index for that automatically.

### How the screens read events
- **Normal play and fast-forward:** the browser loads events in ascending `seq` in pages (about 200 at a time) and puts them in a queue. A timer plays the queue one event at a time: dice animation, losses, commentary, NPC reason. **Fast-forward only shortens the timer.** Nothing is skipped, so every NPC reason and every dice roll still appears.
- **Live viewing (spectators):** the page asks `GET /api/games/{id}` every 3 seconds (doubling up to 30 seconds while nothing changes, and nothing while the tab is hidden). When the revision or last event number has moved it reads `GET /api/games/{id}/events?after=<last seq seen>` and puts the new events in the same queue. There is no Firestore listener in the browser. The owner's own screen is driven by their own moves.
- **Replay: not implemented.** The event log would allow it (playing the same queue from `seq` 1), but there is no replay screen or route.
- The board shown on screen is built from the events played so far, not from the game document, so it always matches what is being animated.

## 5. Keeping the game and its events consistent

Each move is saved with **one Firestore transaction** (a group of reads and writes that succeeds completely or not at all):

0. **Creating a game** is one all-or-nothing write of the game document (revision 1) and its first events, the first being `game_created`.
1. Read the game document and check its `revision` is still the one the move was calculated from. If not, someone else (a second tab, a double click) got in first: refuse with "The game changed, please try again".
2. Write the new `snapshot`, the copied summary fields, `lastSeq`, `revision + 1` and `updatedAt` to the game document.
3. Write the new event documents `lastSeq + 1`, `lastSeq + 2`, ... in the same transaction.

Because it is one transaction, a visitor can never see a game that moved on without its events, or events for a move that was not saved.

NPC turns are saved **one NPC turn per transaction**, not all nine at once. Spectators see progress as it happens, and if the server stops half-way the game is still valid. The next request sees an NPC is up and carries on.

The most events one save may add is the named constant `MAX_EVENTS_PER_SAVE` (**400**, in `src/domain/ports/records.ts`). A save over the cap is refused with a clear error **before anything is written**, so one save is at most 401 writes. Firestore's exact batch limit could not be confirmed from the documentation, so the cap is deliberately well under the long-standing limit of 500; creating a game with 400 events, and saving 400 events in a later save, are both exercised against the emulator. A normal turn writes a few dozen. (One `battle_round` document is written per dice round, not one per die.)

## 6. Who may read and write (`firestore.rules`, written and tested in task 3.5)

These rules guard against **browsers**. The server uses the Admin SDK, which is not limited by them (see below).

| Path | Read | Write |
|---|---|---|
| `countries/{code}` | anyone: `get` and `list` | nobody |
| `games/{id}` | anyone with the link: `get` of one document. Nobody can `list` games, in any form (not even the owner's own) | nobody |
| `games/{id}/events/{seq}` | anyone: `get` one event and `list` a game's events (spectating, replay) | nobody |
| `users/{uid}` | that signed-in user only (`get`); nobody can list | that signed-in user only: create and edit, **no delete**. Exactly two fields: `displayName` (a string of 1 to 40 characters) and `createdAt` (must equal the server's time at creation and can never change) |
| anything else, any deeper path, any collection-group query | nobody | nobody |

- **No collection-group rule exists**, so one query cannot sweep every game's events (a stranger cannot enumerate games that way). A test checks this.
- "My games" is served by the server (`GET /api/games`, Admin SDK), so the browser never needs to list games.
- A game's random 20-character id is what makes it available only to people who have the link.

### What a stranger can see (anyone with a game link)
| Field | Public | Private? |
|---|---|---|
| `snapshot` (players, countries, owners, soldiers, round, whose turn, attack in progress) | yes, by design (the brief says everything is visible) | no |
| `status`, `round`, `currentPlayerId`, `winnerId`, `lastSeq`, `revision`, `aiCommentaryCalls` | yes | no |
| `humanPlayerId`, `humanCountryCode`, `humanCountryName`, `countryNames` | yes | no |
| `createdAt`, `updatedAt` | yes | shows when someone plays (minor) |
| `ownerName` | yes | **the display name the user chose: publicly shown, and never defaulted from the email** |
| `ownerUid` | yes | **a stable identifier, but not a credential** (it cannot sign in or act as that user; the server checks the signed token). Owner decision: keep it (option A). The stricter alternative, a server-only `gameOwners` collection, was considered and declined |
| every event field (type, round, `actorId`, payload, NPC `reason`, `commentary`, `commentarySource`) | yes | no. `actorId` is an in-game id, never a Firebase uid |

No email, token, key or password is stored in any game or event. Dice are rolled on the server at the moment of the roll; no random seed or pre-rolled dice is stored in a public document. A public event list also means someone with a link could re-read a long game repeatedly (cost against the free read quota); paging and caching reduce this, and the Phase 10 hardening added rate limits (below); App Check is not used.

### The server is not subject to these rules
The Admin SDK is governed by IAM (account permissions), not by Security Rules. This was shown three ways: on the emulator, with deny-all rules loaded, a request with no credentials got HTTP 403 while the Admin SDK's identical request got 200; the live seed of the real project wrote and read back 234 documents while the real project still had its default deny-all rules; and every emulator test of the repositories and the seed runs through the Admin SDK with these rules loaded. Consequences: rules cannot be tested through the server code, so they have their own browser-style tests; and the rules do not protect against a bug in the server, so every game change is checked on the server too (`AuthGuard`, ownership and turn checks, the revision check).

### How the rules are tested
`tests/emulator/rules.firestore.test.ts` (run by `npm run test:emulator`) uses Firebase's rules testing tool against the local emulator, as a signed-out visitor and as signed-in users (the game's owner, another user), for every collection: what must be allowed, and what must be denied (writes, listing games, collection-group queries, another user's profile, invalid profiles). `tests/firestoreRules.test.ts` (in the fast `npm test`) pins the exact list of `allow` statements and the helper functions, so loosening a rule fails at once even without the emulator.

## 7. Searching and filtering "my games", and indexes

The query the server runs for the My Games screen:

```
games where ownerUid == <me>
      [and status == in_progress | won | lost]     (optional filter)
      order by createdAt, newest first
```

Firestore needs a **composite index** (an index over several fields) for each of these. Two are needed:

| Index | Serves |
|---|---|
| `games`: `ownerUid` ascending, `createdAt` descending | all my games, newest first |
| `games`: `ownerUid` ascending, `status` ascending, `createdAt` descending | my games filtered by status |

- Searching by country name, "oldest first" and "last played" are done in the server's code on that small list, because a person has dozens of games, not thousands, and Firestore cannot search for text in the middle of a word anyway. This keeps the indexes at two.
- Event queries and everything else use the indexes Firestore makes by itself.
- The two indexes are already written in `firestore.indexes.json` (not deployed yet). A test builds every query `listForOwner` can run from the same plan the Firestore code uses, works out the index each needs, and checks it is in the file, with no unused extras. The Firebase tool's own validator accepts the file. Note that the Firestore **emulator does not enforce indexes**, so a missing index would first show up in the live test (3.6), which is why the match is checked in code.
- How they are created: deployed with `firebase deploy --only firestore:indexes` (task 3.5/3.6, on the owner's go). Firestore also prints a link in the error message if an index is ever missing; opening it pre-fills the same index. A new index takes a few minutes to build.

## 8. Size, limits and cost

| Thing | Limit (from Google's documentation) | Our use |
|---|---|---|
| Document size | 1 MiB | game document about 5 KB; event about 0.5 KB |
| Free reads per day | 50,000 | a 400-event game costs about 400 reads each time it is fully loaded |
| Free writes per day | 20,000 | a typical game writes about 400 to 500 documents, so roughly 40 full games per day |
| Free storage | 1 GiB | a long game is a few MB at most |
| Index entries | 200 composite indexes without billing | we use 2 |

- Events live in a sub-collection, never inside the game document, so a long game cannot make the game document grow past 1 MiB.
- How big do games get? In the 1,000-game simulation the average game was 44 turns and the longest 293 turns. That is roughly 300 to 400 events on average and under 3,000 in the worst case.
- To limit reads: events are loaded in pages, live listeners only ask for events newer than the last one seen, and the game list reads only game documents (never events).
- Writing a steadily rising number (like `createdAt`) into an indexed field is limited to about 500 writes per second per collection. We write a few per turn, so this does not matter.
- The free quota is enough for marking. If it ran out, writes would fail until it resets (around midnight Pacific time). Enabling billing is optional.

## 9. Country data source (assumption A4)

- **Source:** Worldometers, "Population by Country (2026)": https://www.worldometers.info/world-population/population-by-country/ (the page the brief links to). The page credits the United Nations Population Division, World Population Prospects 2024 revision.
- **Retrieved:** 2026-10-24. The page shows no "as of" date of its own, so the retrieval date is what is recorded (in the data file, in `data/README.md` and in the README).
- **Content:** all **234** rows (countries and dependent territories), kept as printed, from India (1,476,625,576) down to Holy See (506). Two independent parsers (a TypeScript script and a Python one) produced identical rows, and the script refuses to save a list that is not numbered, sorted and free of duplicate names.
- **Saved as plain files in `data/`**, so the seed script (task 3.4) does not depend on the website:
  - `worldometers-population-2026.json`: the rows plus the source, URL and retrieval date.
  - `country-reference.json`: for each row, the ISO code (used as the document ID), display name, continent and flag emoji.
- **Where the codes, continents and flags come from:** the `world-countries` dataset (version 5.1.0, development-only package), under the **Open Database License (ODbL)**. The file derived from it is shared under the same licence and credited in the README and `data/README.md`.
- **How rows were matched, without guessing:** 222 of 234 matched a dataset name exactly. The other 12 use different names on Worldometers and were matched by explicit, reviewed aliases (Turkey, Côte d'Ivoire, Czech Republic (Czechia), Congo, Macao, Cabo Verde, St. Vincent & Grenadines, U.S. Virgin Islands, Faeroe Islands, Turks and Caicos, Saint Helena, Holy See). The script saves nothing unless every row matches exactly one country and no two rows share a code.
- **Names:** only one display name differs from the source: **Holy See is shown as Vatican City** (the name the brief uses), and the original stays in `sourceName`.
- **Continents:** Africa, Asia, Europe and Oceania follow the dataset; the Americas are split into North America (North, Central and Caribbean) and South America. Some placements are the dataset's choice (for example Cyprus is Europe, Armenia and Georgia are Asia).
- **Flags** are emoji built from the code. Some systems (notably Windows) show two letters instead of a flag; if that matters, Phase 8 can switch to flag images.
- **Soldier values** are computed with `soldierValueFromPopulation` when seeding and stored. Across the 234 rows: 106 countries are worth 1 soldier, 34 are worth 2, 36 worth 3, 27 worth 4, 12 worth 5, 3 worth 6, 5 worth 7, 3 worth 8 and 8 worth 9. (So random opponents will usually be small countries.)
- A unit test (`tests/countryData.test.ts`) checks these files, so a bad edit or refresh is caught.
- **Seeding:** `npm run seed:countries` (see `scripts/README.md`) writes the 234 documents with the country code as the document id, in batches of 50, and reads them back to check. It is safe to re-run. It was proven on the emulator in task 3.4; the live run on the real project is task 3.4b.

## 10. Decisions (answered by the owner, 2026-10-24)

1. **All 234 rows are included**, as in the brief's own source. Vatican City is displayed as "Vatican City" with `sourceName` "Holy See".
2. **Anyone with the link can read a game and list its events; nobody can list all games.** Game ids are Firestore's random auto-ids. The rules in task 3.5 must allow listing events, for spectating and replay.
3. **One NPC turn per save.** Commentary is attached to events later by an update that never blocks a save (see section 4).
4. **`world-countries` is a development-only package** (licence ODbL, checked). The reference file was generated once and committed as plain data, and the source is credited in the README.

## Rate limit counters (`rateLimits/{key}`, Phase 10)

One small document per counter: `{ start, count }` (a fixed window). The key is a hash of the person's uid or the caller's IP address, so neither is readable in a document id. Written only by the server (Admin SDK) in one transaction; the browser rules deny the whole collection. Old windows are overwritten, never deleted. Limits (`src/services/limits.ts`): 10 game starts per hour and 120 moves per minute per signed-in user, 300 list reads a minute per user, 600 public reads (game, events, countries) a minute per IP address. Over a limit: HTTP 429 with a plain message and `Retry-After`. If the counter itself fails, the request is let through (fail open).
