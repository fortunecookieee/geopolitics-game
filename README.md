# GeoDominion

A single-player, Risk-style web game of world conquest, built for the UCT INF4001 entrance exam.
You pick a country, nine others are chosen at random, and you play against NPC opponents.

> **Work in progress.** The full README (how to run, environment variables, architecture, test account,
> assumptions, the bonus feature) is written in task 11.1. This page currently records the data credits.

## The NPC brain

NPC profiles (aggressive, defensive, balanced) and difficulty levels (easy, normal, hard) are part of the NPC brain: each is a named set of numbers in `src/domain/npcSettings.ts`. The player picks the difficulty when starting a game, each NPC is given a random profile, and both are saved with the game. `npm test` is the fast run; `npm run test:strength` runs the slow NPC strength simulations.

## Data sources and credits

- **Population figures:** [Worldometers, "Population by Country (2026)"](https://www.worldometers.info/world-population/population-by-country/),
  the page the assignment brief points to. Worldometers credits the United Nations Department of Economic and Social Affairs,
  Population Division, *World Population Prospects 2024 revision*. Retrieved **2026-10-24** (the page shows no "as of" date of its own).
  Saved as plain data in [`data/worldometers-population-2026.json`](data/worldometers-population-2026.json).
- **Country codes, continents and flags:** matched using the [`world-countries`](https://github.com/mledoze/countries) dataset by
  Mohammed Le Doze (version 5.1.0), used under the **Open Database License (ODbL)**. The derived file
  [`data/country-reference.json`](data/country-reference.json) is shared under the same licence.
  See [`data/README.md`](data/README.md).

## What is public

Anyone who has the link to a game can see it, with no account (that is a requirement of the brief). Specifically, a stranger can:

- read **one game** by its link: all ten countries, who owns them, every soldier count, whose turn it is, the round, the status and winner, and when it was created and last played;
- read the **events** of that game: every battle (dice, losses, outcome), every NPC decision with its reason, and the AI commentary;
- read the **countries** list.

They can **not** list or browse games, write anything, or read anyone's profile. A game's link is a random 20-character id, so it cannot be guessed.

The display name is chosen at sign-up and saved in the owner's Firebase profile; the server re-checks it when a game is created (1 to 40 characters, no `@`, otherwise "Player"). Two things in a game identify its owner: **`ownerName`**, the display name the owner chose (the sign-up screen says it is shown publicly, and it never defaults to the email address), and **`ownerUid`**, their Firebase user id. A uid is not a password: it cannot be used to sign in or to act as that user, and the server checks the signed-in user's token, not the uid. It is, however, a stable identifier, so someone could tell that two games share an owner.

No email address, password, key or token is stored in any game or event. In-game ids (such as `p0`) and event actors are never Firebase uids. Dice are rolled on the server at the moment of the roll; no random seed or pre-rolled dice is ever stored.

The rules in `firestore.rules` (tested in `tests/emulator/rules.firestore.test.ts`) guard against browsers. The server uses the Admin SDK, which is not limited by them, so every game change is checked on the server too.
