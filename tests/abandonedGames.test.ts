import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGames, POST as createGame } from "@/app/api/games/route";
import { ABANDONED_AFTER_DAYS, ABANDONED_AFTER_MS, MAX_IN_PROGRESS_GAMES } from "@/services/limits";
import { isAbandoned } from "@/services/gameView";
import { actionOf, statusLabel, unfinishedCount, type MyGame } from "@/lib/myGames";
import { buildApi, call, setApi, api } from "./helpers/apiHarness";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

// Games with no move for 30 days stop counting towards the 10-game limit and are marked ABANDONED. It is worked out when
// listing or creating (no scheduler, nothing stored), from the game's last-updated time.

const DAY = 24 * 60 * 60_000;
let later = 0; // how far the server's clock is ahead of the real one

beforeEach(() => {
  later = 0;
  setApi(buildApi({ seed: 1, gameNow: () => Date.now() + later }));
});

const start = () => call(createGame, { as: "owner", body: { countryCode: "ZA" } });

describe("which games are abandoned", () => {
  it("is 30 days, and only for games still in progress", () => {
    expect(ABANDONED_AFTER_DAYS).toBe(30);
    const now = Date.UTC(2026, 10, 30);
    const at = (days: number) => new Date(now - days * DAY);
    expect(isAbandoned({ status: "in_progress", updatedAt: at(29) }, now)).toBe(false);
    expect(isAbandoned({ status: "in_progress", updatedAt: at(31) }, now)).toBe(true);
    expect(isAbandoned({ status: "won", updatedAt: at(90) }, now)).toBe(false);
    expect(isAbandoned({ status: "lost", updatedAt: at(90) }, now)).toBe(false);
    expect(ABANDONED_AFTER_MS).toBe(30 * DAY);
  });
});

describe("the game list", () => {
  it("marks a game abandoned after 30 days without a move, and does not change what is stored", async () => {
    const made = await start();
    expect(made.status).toBe(201);
    expect((await call(listGames, { as: "owner", method: "GET" })).body.games[0].abandoned).toBe(false);
    later = 31 * DAY;
    const listed = await call(listGames, { as: "owner", method: "GET" });
    expect(listed.body.games[0]).toMatchObject({ status: "in_progress", abandoned: true });
    expect((await api.games.find(made.body.game.id))!.status).toBe("in_progress"); // marked when listed, nothing written
  });

  it("makes the screen say ABANDONED, leave it out of the limit count, and still offer Resume", () => {
    const g: MyGame = { id: "g", humanCountryCode: "ZA", humanCountryName: "South Africa", difficulty: "normal", status: "in_progress", round: 2, isYourTurn: false, resigned: false, abandoned: true, createdAt: "", updatedAt: "" };
    expect(statusLabel(g)).toBe("ABANDONED");
    expect(unfinishedCount([g, { ...g, id: "h", abandoned: false }])).toBe(1);
    expect(actionOf(g).label).toBe("Resume");
  });
});

describe("the 10-game limit", () => {
  it("refuses an 11th game while ten are active", async () => {
    for (let i = 0; i < MAX_IN_PROGRESS_GAMES; i++) expect((await start()).status).toBe(201);
    const refused = await start();
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("too_many_games");
  });

  it("lets a new game start once the ten have been abandoned, and counts only the active ones after that", async () => {
    for (let i = 0; i < MAX_IN_PROGRESS_GAMES; i++) await start();
    later = 31 * DAY;
    expect((await start()).status).toBe(201); // all ten are abandoned, so none count
    for (let i = 1; i < MAX_IN_PROGRESS_GAMES; i++) expect((await start()).status).toBe(201); // nine more: ten active now
    expect((await start()).status).toBe(409);
  });

  it("counts every game of the person, so old abandoned ones cannot hide newer active ones", async () => {
    // 3 old games, then (30+ days later) 10 new ones: the 10 active ones are what counts, not the newest 10 of 13 by chance
    for (let i = 0; i < 3; i++) await start();
    later = 31 * DAY;
    for (let i = 0; i < MAX_IN_PROGRESS_GAMES; i++) expect((await start()).status).toBe(201);
    expect((await start()).status).toBe(409);
  });
});
