// One-off script (run by hand, not part of the app): downloads the Worldometers population table
// the brief points to and saves it as plain data in data/worldometers-population-2026.json.
//   npm run fetch-population
// The seed script reads the saved file, so the project does not depend on the website staying the same.
import { writeFileSync } from "node:fs";

const SOURCE_URL = "https://www.worldometers.info/world-population/population-by-country/";
const OUTPUT = new URL("../data/worldometers-population-2026.json", import.meta.url);

const response = await fetch(SOURCE_URL, { headers: { "user-agent": "geopolitics-game-student-project" } });
if (!response.ok) throw new Error(`Worldometers answered ${response.status}`);
const html = await response.text();

const text = (cell: string) => cell.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, " ").trim();

const rows = [...html.matchAll(/<tr id="[^"]*">([\s\S]*?)<\/tr>/g)].map((m) => {
  const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]));
  return { rank: Number(cells[0]), name: cells[1], population: Number(cells[2].replace(/,/g, "")) };
});

// Sanity checks: fail loudly rather than save bad data.
const problems: string[] = [];
if (rows.length < 200) problems.push(`only ${rows.length} rows found`);
rows.forEach((r, i) => {
  if (r.rank !== i + 1) problems.push(`row ${i + 1} has rank ${r.rank}`);
  if (!r.name) problems.push(`row ${i + 1} has no name`);
  if (!Number.isInteger(r.population) || r.population < 1) problems.push(`${r.name}: bad population`);
  if (i > 0 && r.population > rows[i - 1].population) problems.push(`${r.name}: list is not sorted by population`);
});
if (new Set(rows.map((r) => r.name)).size !== rows.length) problems.push("duplicate names");
if (problems.length > 0) throw new Error(`Refusing to save:\n  - ${problems.join("\n  - ")}`);

const retrievedOn = new Date().toISOString().slice(0, 10);
const file = {
  _meta: {
    source: "Worldometers, Population by Country (2026)",
    url: SOURCE_URL,
    retrievedOn,
    note:
      "The page shows no 'as of' date of its own. Worldometers credits the United Nations Department of Economic and Social Affairs, " +
      "Population Division, World Population Prospects 2024 revision (medium-fertility variant). Names are exactly as printed on the page.",
    rowCount: rows.length,
  },
  rows,
};
writeFileSync(OUTPUT, JSON.stringify(file, null, 2) + "\n");
console.log(`Saved ${rows.length} rows (retrieved ${retrievedOn}) to data/worldometers-population-2026.json`);
