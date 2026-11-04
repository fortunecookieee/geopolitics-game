# GeoDominion

A single-player, Risk-style web game of world conquest, built for the UCT INF4001 entrance exam.
You pick a country, nine others are chosen at random, and you play against NPC opponents.

> **Work in progress.** The full README (how to run, environment variables, architecture, test account,
> assumptions, the bonus feature) is written in task 11.1. This page currently records the data credits.

## Bonus features (plan)

The brief asks for 3+ features from its list of ideas; the numbers below are the brief's. Evidence for each (files, routes, tests, where it appears) is in [`BONUS_FEATURES.md`](BONUS_FEATURES.md).

- **Claimed:** 6 NPC difficulty levels, 9 NPC profiles, 2 per-player analytics (game statistics), 4 graphics and animations, 8 preventing cheating (server as referee), 10 real-time shared URL (spectators poll the public routes).
- **Optional, only if time allows:** 5 replay of a battle and game history, 3 analytics for player and platform.
- **Not planned:** 1 LLM NPC decisions, 7 alliances and diplomacy.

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
  "PixelCard" ([`src/components/vendor/PixelCard.tsx`](src/components/vendor/PixelCard.tsx)), plus an unused "ReflectiveCard"
  ([`src/components/ReflectiveCard.tsx`](src/components/ReflectiveCard.tsx)). No extra packages. Used only on the landing (and
  victory) screens, through [`BackgroundDither`](src/components/BackgroundDither.tsx),
  [`StartButton`](src/components/landing/StartButton.tsx) and [`StepCard`](src/components/landing/StepCard.tsx).
  **Edits to the vendored files** (the new ones are listed in [`src/components/vendor/README.md`](src/components/vendor/README.md),
  each also in DESIGN.md 9.7 to 9.32):
  - all of them: a typed props interface; no `loseContext()` in the cleanup (React dev mode re-runs it on the same canvas).
  - Dither: `maxFps` (an optional frame-rate cap, 30 on phones) and `onFailure` (a silent signal when there is no WebGL2
    context, a shader fails or the context is lost, so the page shows its static CSS dither).
  - SpecularButton: `onFailure` and a solid fallback look, `as` (a real link), CSS variables for the colours, still frame under reduced motion.
  - PixelCard: not a tab stop, still frame under reduced motion, CSS variables for the colours.
  - ReflectiveCard: two icons from an icon package replaced by text glyphs (no icon package installed), no console
    output on a shader failure, and an optional `dpr` cap.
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
