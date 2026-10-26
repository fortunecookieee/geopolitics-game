import { Game, PLAYER_COUNT } from "@/domain/Game";

// Shared by the stand-in simulation and the strength simulations: the checks that must hold after every action.

/** Throws a plain error describing the first broken rule of the game's state. */
export function checkInvariants(
  game: Game,
  expectedTotal: number,
  eliminatedEver: Set<string>,
  lastRound: { value: number },
  roundCap: number,
  action: string,
): void {
  const fail = (message: string): never => {
    throw new Error(`invariant broken after "${action}" (round ${game.round}, ${game.currentPlayerId}'s turn): ${message}`);
  };

  const countries = game.countries();
  const players = game.players();
  const playerIds = new Set(players.map((p) => p.id));
  const awaiting = game.pendingConquest?.defenderCode ?? null;

  if (countries.length !== PLAYER_COUNT) fail(`expected ${PLAYER_COUNT} countries, found ${countries.length}`);
  let total = 0;
  for (const c of countries) {
    if (!playerIds.has(c.ownerId)) fail(`${c.name} has no valid owner ("${c.ownerId}")`);
    if (!Number.isInteger(c.soldiers)) fail(`${c.name} has ${c.soldiers} soldiers`);
    if (c.soldiers < 1 && !(c.soldiers === 0 && c.code === awaiting)) {
      fail(`${c.name} has ${c.soldiers} soldiers and is not the country awaiting conquest`);
    }
    total += c.soldiers;
  }
  if (total !== expectedTotal) fail(`soldier total is ${total} but the rules say it should be ${expectedTotal}`);

  for (const p of players) {
    const owned = game.countriesOwnedBy(p.id).length;
    if (owned !== p.countryCount) fail(`${p.name} reports ${p.countryCount} countries but owns ${owned}`);
    if (p.eliminated) eliminatedEver.add(p.id);
    if (eliminatedEver.has(p.id) && owned > 0) fail(`${p.name} was eliminated but owns ${owned} country(ies)`);
  }
  if (players.reduce((sum, p) => sum + p.countryCount, 0) !== PLAYER_COUNT) fail("country counts do not add up to 10");

  if (!game.isOver) {
    if (game.getPlayer(game.currentPlayerId).eliminated) fail("an eliminated player has the turn");
    if (eliminatedEver.has(game.currentPlayerId)) fail("an eliminated player has the turn");
  }
  if (game.round < lastRound.value) fail(`round went backwards (${lastRound.value} -> ${game.round})`);
  lastRound.value = game.round;
  if (game.round > roundCap + 1) fail(`round ${game.round} is past the cap of ${roundCap}`);

  if (game.isOver) {
    const owners = new Set(countries.map((c) => c.ownerId));
    const human = players.find((p) => p.isHuman)!;
    if (game.status === "won" && !(owners.size === 1 && owners.has(human.id))) fail("won, but the human does not own everything");
    if (game.status === "lost" && !human.eliminated && owners.size !== 1) fail("lost, but the human is still in the game");
    if ((owners.size === 1) !== (game.winnerId !== null)) fail("winnerId does not match who owns the countries");
  }
}

