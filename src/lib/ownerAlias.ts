// Fictional owner names (DESIGN.md 9.42). Every owner is shown as an invented alias ("Marshal Okonkwo") instead of the real display
// name or the country name. Display only: the stored data, the API answers and the commentary prompts are unchanged; the aliases are
// made in the browser from the game id and the in-game owner ids, so they are the same on every poll and reload, and no two owners of
// one game share a surname. All names are invented (no head of state, no famous person, no country name).
const RANKS = ["Marshal", "Chancellor", "Admiral", "Regent", "Commander", "Consul", "Warden", "Governor", "Premier", "General", "Warlord", "Envoy"] as const;
const SURNAMES = [
  "Okonkwo", "Dray", "Valmont", "Tarasova", "Quill", "Brandt", "Ashgrove", "Moreau", "Zelenko", "Kestrel",
  "Halvorsen", "Ibarra", "Nakamura-Voss", "Delacroix", "Penhallow", "Sorensby", "Tamsin Rook", "Ferreira-Lund", "Odalys", "Wrenfield",
  "Karavel", "Mbeki-Ross", "Lindqvist", "Corvane", "Yasmeen Holt", "Barrowdene", "Tolliver", "Ravenscar", "Ostrander", "Quennell",
  "Draycott", "Ellisande", "Varga-Mott", "Ironside", "Harrowgate", "Pellegrine", "Ngozi Wray", "Stavros Dunn", "Marchetti-Oyelaran", "Thackeray",
] as const;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
const compare = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** The alias of every owner of a game, by owner id. Unique: the surnames are dealt from a per-game shuffle, one to each owner. */
export function ownerAliases(gameId: string, ownerIds: readonly string[]): Record<string, string> {
  const order = SURNAMES.map((s, i) => ({ s, k: hash(`${gameId}|${i}`) })).sort((a, b) => a.k - b.k || compare(a.s, b.s));
  const out: Record<string, string> = {};
  [...ownerIds].sort(compare).forEach((id, i) => {
    out[id] = `${RANKS[hash(`${gameId}|${id}`) % RANKS.length]} ${order[i % order.length].s}`;
  });
  return out;
}

/** One owner's alias. `ownerIds` is every owner of the game (the alias depends on the set so that no two share a name). */
export function ownerAlias(gameId: string, ownerId: string, ownerIds: readonly string[] = [ownerId]): string {
  return ownerAliases(gameId, ownerIds.includes(ownerId) ? ownerIds : [...ownerIds, ownerId])[ownerId];
}

/** A copy of the server's game with the owners' names replaced by their aliases (the real names never reach the screen). */
export function aliasGame<G extends { id: string; ownerName?: string; humanPlayerId?: string; players: { id: string; name: string }[]; result?: { winnerId: string | null; winnerName: string | null } | null }>(game: G): G {
  const names = ownerAliases(game.id, game.players.map((p) => p.id));
  return {
    ...game,
    ownerName: game.humanPlayerId && names[game.humanPlayerId] ? names[game.humanPlayerId] : "Player",
    players: game.players.map((p) => ({ ...p, name: names[p.id] })),
    result: game.result ? { ...game.result, winnerName: game.result.winnerId && names[game.result.winnerId] ? names[game.result.winnerId] : game.result.winnerName === null ? null : "Unknown" } : game.result,
  };
}
