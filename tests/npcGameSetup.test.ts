import { describe, expect, it } from "vitest";
import { NPC_DIFFICULTY_NAMES, NPC_PROFILE_NAMES } from "@/domain/npcSettings";
import { createGameSchema } from "@/services/moveSchemas";
import { buildApi, PEOPLE } from "./helpers/apiHarness";

// Each NPC gets a profile when the game is created and the player picks the difficulty. Both are saved with the game,
// so the server can rebuild the same NPC brains whenever it loads the game.

const owner = { uid: PEOPLE.owner.uid, displayName: PEOPLE.owner.name };

/** The human places any reinforcements on their country and skips, so the NPCs play. Returns the events of the skip. */
async function humanSkips(api: ReturnType<typeof buildApi>, id: string) {
  const service = api.services.game;
  let record = (await api.games.find(id))!;
  if (record.currentPlayerId !== record.humanPlayerId) {
    await service.advance(owner, record);
    record = (await api.games.find(id))!;
  }
  const view = await service.getGame(id);
  if (view.pendingReinforcements > 0) {
    await service.reinforce(owner, record, { revision: record.revision, placements: [{ code: record.humanCountryCode, count: view.pendingReinforcements }] });
    record = (await api.games.find(id))!;
  }
  return service.skip(owner, record, { revision: record.revision });
}

describe("creating a game with NPC profiles and a difficulty", () => {
  it("the create request accepts a difficulty, defaults to normal, and refuses anything else", () => {
    expect(createGameSchema.parse({ countryCode: "ZA" })).toEqual({ countryCode: "ZA", difficulty: "normal" });
    for (const difficulty of NPC_DIFFICULTY_NAMES) expect(createGameSchema.parse({ countryCode: "ZA", difficulty }).difficulty).toBe(difficulty);
    expect(() => createGameSchema.parse({ countryCode: "ZA", difficulty: "impossible" })).toThrow();
    expect(() => createGameSchema.parse({ countryCode: "ZA", difficulty: "hard", profile: "aggressive" })).toThrow(); // the browser never picks profiles
  });

  it.each(NPC_DIFFICULTY_NAMES)("saves the %s difficulty and a profile for each of the nine NPCs", async (difficulty) => {
    const api = buildApi({ seed: 4, realNpc: true });
    const made = await api.services.game.createGame(owner, { countryCode: "ZA", difficulty });
    const record = await api.games.find(made.game.id);
    expect(record!.npc!.difficulty).toBe(difficulty);
    const npcIds = made.game.players.filter((p) => !p.isHuman).map((p) => p.id);
    expect(Object.keys(record!.npc!.profiles).sort()).toEqual([...npcIds].sort());
    for (const profile of Object.values(record!.npc!.profiles)) expect(NPC_PROFILE_NAMES).toContain(profile);
    expect(made.game.npc).toEqual(record!.npc); // shown to everyone, like the rest of the game
  });

  it("with no difficulty chosen, the game is normal", async () => {
    const api = buildApi({ seed: 4, realNpc: true });
    const made = await api.services.game.createGame(owner, { countryCode: "ZA" });
    expect(made.game.npc!.difficulty).toBe("normal");
  });

  it("the saved setup holds in-game ids only: no Firebase uid, no email, no seed", async () => {
    const api = buildApi({ seed: 4, realNpc: true });
    const made = await api.services.game.createGame(owner, { countryCode: "ZA", difficulty: "hard" });
    const text = JSON.stringify((await api.games.find(made.game.id))!.npc);
    expect(text).not.toContain(PEOPLE.owner.uid);
    expect(text).not.toMatch(/@|seed/i);
    expect(Object.keys(JSON.parse(text).profiles).every((id) => /^p\d$/.test(id))).toBe(true);
  });

  it("different games can give different profiles (they are drawn at random)", async () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const api = buildApi({ seed, realNpc: true });
      const made = await api.services.game.createGame(owner, { countryCode: "ZA" });
      Object.values(made.game.npc!.profiles).forEach((p) => seen.add(p));
    }
    expect(seen.size).toBe(3);
  });

  it("every NPC decision's reason names that NPC's saved profile", async () => {
    const api = buildApi({ seed: 2, realNpc: true });
    const made = await api.services.game.createGame(owner, { countryCode: "ZA", difficulty: "normal" });
    const record = (await api.games.find(made.game.id))!;
    void record;
    for (let lap = 0; lap < 4 && (await api.services.game.getGame(made.game.id)).status === "in_progress"; lap++) await humanSkips(api, made.game.id);
    const events = (await api.events.listAfter(made.game.id, 0, 500)).events.filter((e) => e.type === "npc_decision");
    expect(events.length).toBeGreaterThan(9);
    for (const e of events) {
      const profile = (await api.games.find(made.game.id))!.npc!.profiles[e.actorId!];
      expect(e.reason!.startsWith(profile.charAt(0).toUpperCase() + profile.slice(1) + ": ")).toBe(true);
    }
  });

  it("an old game saved before profiles existed still loads and its NPCs still play (balanced / normal)", async () => {
    const api = buildApi({ seed: 2, realNpc: true });
    const made = await api.services.game.createGame(owner, { countryCode: "ZA" });
    const stored = api.store.games.get(made.game.id)!;
    delete stored.npc; // exactly what an old document looks like
    expect((await api.games.find(made.game.id))!.npc).toBeUndefined();
    const view = await api.services.game.getGame(made.game.id);
    expect(view.npc).toBeNull();
    const after = await humanSkips(api, made.game.id);
    const decisions = after.events.filter((e) => e.type === "npc_decision");
    expect(decisions.length).toBeGreaterThan(0);
    for (const d of decisions) expect(d.reason!.startsWith("Balanced: ")).toBe(true);
  });
});
