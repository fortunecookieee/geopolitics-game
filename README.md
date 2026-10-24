# Geopolitics

A single-player, Risk-style web game of world conquest, built for the UCT INF4001 entrance exam.
You pick a country, nine others are chosen at random, and you play against NPC opponents.

> **Work in progress.** The full README (how to run, environment variables, architecture, test account,
> assumptions, the bonus feature) is written in task 11.1. This page currently records the data credits.

## Data sources and credits

- **Population figures:** [Worldometers, "Population by Country (2026)"](https://www.worldometers.info/world-population/population-by-country/),
  the page the assignment brief points to. Worldometers credits the United Nations Department of Economic and Social Affairs,
  Population Division, *World Population Prospects 2024 revision*. Retrieved **2026-10-24** (the page shows no "as of" date of its own).
  Saved as plain data in [`data/worldometers-population-2026.json`](data/worldometers-population-2026.json).
- **Country codes, continents and flags:** matched using the [`world-countries`](https://github.com/mledoze/countries) dataset by
  Mohammed Le Doze (version 5.1.0), used under the **Open Database License (ODbL)**. The derived file
  [`data/country-reference.json`](data/country-reference.json) is shared under the same licence.
  See [`data/README.md`](data/README.md).
