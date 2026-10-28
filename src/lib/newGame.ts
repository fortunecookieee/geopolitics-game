// The new-game screen's logic that needs no screen: filtering the country list, and talking to the server.
// Nothing here is random and nothing here works out a rule: the starting soldiers come from the server's list
// (they are the result of soldierValueFromPopulation), and the server draws the rivals and decides everything else.

export type Difficulty = "easy" | "normal" | "hard";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "normal", "hard"];
export const DEFAULT_DIFFICULTY: Difficulty = "normal";

/** One country as GET /api/countries sends it. */
export interface CountryChoice {
  code: string;
  name: string;
  continent: string;
  population: number;
  soldierValue: number;
}

export const ALL_CONTINENTS = "ALL";

/** The continents that really occur in the data, A to Z. */
export function continentsOf(countries: readonly CountryChoice[]): string[] {
  return [...new Set(countries.map((c) => c.continent))].sort((a, b) => a.localeCompare(b, "en"));
}

export interface Row {
  country: CountryChoice;
  /** True when the country is only in the list because it is the chosen one and the filter would have hidden it. */
  outsideFilter: boolean;
}

/**
 * The list the screen shows: countries whose name contains the search words and that are on the chosen continent,
 * A to Z by name. The chosen country always stays in the list, in its place, even if the filter would hide it.
 */
export function filterCountries(
  countries: readonly CountryChoice[],
  query: string,
  continent: string,
  selectedCode: string | null,
): { rows: Row[]; matches: number } {
  const needle = query.trim().toLowerCase();
  const rows: Row[] = [];
  let matches = 0;
  for (const country of countries) {
    const hit = (continent === ALL_CONTINENTS || country.continent === continent) && (needle === "" || country.name.toLowerCase().includes(needle));
    if (hit) matches += 1;
    if (hit || country.code === selectedCode) rows.push({ country, outsideFilter: !hit });
  }
  rows.sort((a, b) => a.country.name.localeCompare(b.country.name, "en"));
  return { rows, matches };
}

/** "234 NATIONS", "1 NATION". */
export function nationsText(count: number): string {
  return `${count} ${count === 1 ? "NATION" : "NATIONS"}`;
}

/** "1 SOLDIER", "2 SOLDIERS": the one place the plural is decided. */
export function soldiersText(count: number): string {
  return `${count} ${count === 1 ? "SOLDIER" : "SOLDIERS"}`;
}

export function populationText(population: number): string {
  return new Intl.NumberFormat("en-US").format(population);
}

// ---------------------------------------------------------------- talking to the server

/** What went wrong, in our own words. Server text is never passed on. */
export type StartFailure = "signed_out" | "network" | "too_many_games" | "unknown_country" | "server";

export const FAILURE_COPY: Record<StartFailure, string> = {
  signed_out: "ERROR: YOU ARE SIGNED OUT. LOG IN AND TRY AGAIN.",
  network: "ERROR: NO CONNECTION. CHECK YOUR NETWORK AND TRY AGAIN.",
  too_many_games: "ERROR: TOO MANY CAMPAIGNS IN PROGRESS. FINISH ONE FIRST.",
  unknown_country: "ERROR: THAT NATION IS NOT AVAILABLE. PICK ANOTHER.",
  server: "ERROR: COULD NOT START CAMPAIGN. TRY AGAIN.",
};

export type StartResult = { ok: true; gameId: string } | { ok: false; failure: StartFailure };

type Fetch = typeof fetch;

/** Asks the server to start a game. Sends only the two choices; the server draws the rivals and rolls everything. */
export async function startCampaign(
  token: string | null,
  countryCode: string,
  difficulty: Difficulty,
  fetchImpl: Fetch = fetch,
): Promise<StartResult> {
  if (!token) return { ok: false, failure: "signed_out" };
  let response: Response;
  try {
    response = await fetchImpl("/api/games", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ countryCode, difficulty }),
    });
  } catch {
    return { ok: false, failure: "network" };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const record = (typeof body === "object" && body !== null ? body : {}) as { error?: unknown; game?: { id?: unknown } };
  if (response.ok) {
    const id = record.game?.id;
    return typeof id === "string" && id !== "" ? { ok: true, gameId: id } : { ok: false, failure: "server" };
  }
  if (response.status === 401) return { ok: false, failure: "signed_out" };
  if (response.status === 409 && record.error === "too_many_games") return { ok: false, failure: "too_many_games" };
  if (response.status === 400 && typeof record.error === "string") return { ok: false, failure: "unknown_country" };
  return { ok: false, failure: "server" };
}

/** The pickable countries, or null if they could not be loaded. */
export async function loadCountries(fetchImpl: Fetch = fetch): Promise<CountryChoice[] | null> {
  try {
    const response = await fetchImpl("/api/countries");
    if (!response.ok) return null;
    const body = (await response.json()) as { countries?: unknown };
    return Array.isArray(body.countries) ? (body.countries as CountryChoice[]) : null;
  } catch {
    return null;
  }
}
