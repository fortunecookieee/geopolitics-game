# Country data

Plain data files used to seed the `countries` collection (task 3.4). The seed script reads these files, so the
project does not depend on any website staying the same.

| File | What it is | How it was made |
|---|---|---|
| `worldometers-population-2026.json` | 234 countries and territories with their population, in the order and with the names printed on the source page. | `npm run fetch-population` (`scripts/fetch-population.mts`). Retrieved 2026-10-24. |
| `../src/lib/globe/land.json`, `../src/lib/globe/coords.json` | The game globe's data: faint land outlines (simplified to 0.1 degree) and one latitude/longitude per country code. | `npm run build-globe-data` (`scripts/build-globe-data.mts`), from `world-countries`. |
| `country-reference.json` | For each row above: ISO 3166-1 alpha-2 code, display name, continent, flag emoji. | `npm run build-country-reference` (`scripts/build-country-reference.mts`). |

## Sources and licences

- **Population:** Worldometers, "Population by Country (2026)", https://www.worldometers.info/world-population/population-by-country/ .
  The page credits the United Nations Department of Economic and Social Affairs, Population Division, *World Population Prospects 2024 revision*.
- **Reference data:** `world-countries` 5.1.0 by mledoze, https://github.com/mledoze/countries , under the
  **Open Database License (ODbL) 1.0**, https://opendatacommons.org/licenses/odbl/1-0/ .
  `country-reference.json` is a derived database and is therefore offered under the same ODbL licence, with this credit.
  The licence covers this data only, not the game's code.
  `src/lib/globe/land.json` and `src/lib/globe/coords.json` (the border outlines and `latlng` points used by the game globe) are derived from the same dataset and are offered under the same ODbL licence, with this credit.
  `world-countries` is a development-only dependency used by the build scripts; it is never sent to the browser (only the small derived files are).

## How the matching was done (no guessing)

- 222 of the 234 rows matched a dataset name exactly (ignoring accents and punctuation).
- 12 rows use different names on Worldometers and were matched by an explicit, reviewed alias in the script:
  Turkey (TR), Côte d'Ivoire (CI), Czech Republic (Czechia) (CZ), Congo (CG, the Republic of the Congo; "DR Congo" is CD),
  Macao (MO), Cabo Verde (CV), St. Vincent & Grenadines (VC), U.S. Virgin Islands (VI), Faeroe Islands (FO),
  Turks and Caicos (TC), Saint Helena (SH), Holy See (VA).
- The script refuses to save anything if a row is unmatched or two rows share a code.
- The only display name changed is **Holy See -> Vatican City** (the name the brief uses). The original is kept in `sourceName`.
- Continents follow the dataset's regions, except that "Americas" is split into North America (North, Central and Caribbean)
  and South America. Some placements are the dataset's choice (for example Cyprus is Europe, Armenia and Georgia are Asia).
- Flags are emoji built from the country code. Some systems (notably Windows) show two letters instead of a flag emoji.
