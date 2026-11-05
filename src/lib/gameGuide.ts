// The game screen's guidance (usability pass). Pure functions that turn the state the server already sent into short plain
// English: the "what now?" sentence, the turn step, the event sentences and each rival's last move. THE SERVER IS THE
// REFEREE: nothing here decides a fight, a dice result or who owns what. It only reads the game view and the events.

import type { BoardEvent, Command, GameView, HintInput } from "./board";

export const soldiersWord = (n: number) => `${n} ${n === 1 ? "soldier" : "soldiers"}`;

// ---------------------------------------------------------------- the turn steps: Reinforce > Attack > Move

export const STEPS = [
  { id: "reinforce", label: "Reinforce" },
  { id: "attack", label: "Attack" },
  { id: "move", label: "Move" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

/**
 * Which step of the person's turn is lit, or null when nothing is theirs to do (rivals playing, spectating, game over).
 * Reinforce while the allowance is unplaced; Attack from then until the attack is done; Move after the attack (or while
 * choosing a transfer) and when soldiers are moving into a conquered country.
 */
export function stepOf(h: { game: Pick<GameView, "status" | "hasAttackedThisTurn">; command: Command; mode: "attack" | "transfer" | "reinforce" | null }): StepId | null {
  if (h.game.status !== "in_progress") return null;
  switch (h.command.phase) {
    case "watching":
      return null;
    case "reinforce":
      return "reinforce";
    case "battle":
      return "attack";
    case "conquest":
      return "move";
    default:
      return h.mode === "transfer" || h.game.hasAttackedThisTurn ? "move" : "attack";
  }
}

// ---------------------------------------------------------------- the "what now?" sentence

export interface WhatNowInput extends HintInput {
  /** A country's name from its code. */
  countryName: (code: string) => string;
  /** The player whose turn it is when it is not the person's (for "Waiting for rivals..."), else null. */
  rival: string | null;
}

/** One sentence that always says the current step and what to do about it. It reads the same state the buttons do. */
export function whatNow(h: WhatNowInput): string {
  const { game, command: c } = h;
  if (game.status !== "in_progress") return "Game over.";
  if (h.spectating) return h.rival ? `Spectating. ${h.rival} is playing.` : "Spectating.";
  if (h.waiting || c.phase === "watching") return h.rival ? `Waiting for rivals... ${h.rival} is playing.` : "Waiting for rivals...";
  if (c.phase === "conquest") return "Move soldiers into the conquered country, then confirm.";
  if (c.phase === "battle") return h.rolled ? "Roll again, or end the attack. Ending it ends your turn." : "Roll the dice.";
  if (c.phase === "reinforce") {
    return h.to
      ? `Reinforce: press Place ${h.amount} to put them in ${h.countryName(h.to)} (${game.pendingReinforcements} left to place).`
      : `Reinforce: place ${soldiersWord(game.pendingReinforcements)}. Pick one of YOUR COUNTRIES.`;
  }
  if (h.mode === "attack") {
    if (!h.from) return "Pick from YOUR COUNTRIES: the country to attack from (it needs 2 or more soldiers).";
    if (!h.to) return `Pick a target from ENEMY COUNTRIES for ${h.countryName(h.from)}.`;
    return `Press Start attack: ${h.countryName(h.from)} against ${h.countryName(h.to)}.`;
  }
  if (h.mode === "transfer") {
    if (!h.from) return "Move soldiers: pick the country to take them from, in YOUR COUNTRIES.";
    if (!h.to) return `Pick the country in YOUR COUNTRIES that receives soldiers from ${h.countryName(h.from)}.`;
    return `Press Transfer ${h.amount} to move ${soldiersWord(h.amount)}.`;
  }
  const attacked = game.hasAttackedThisTurn ? "You have attacked this turn. " : "";
  if (!c.attackBlocked) return "Attack one country, move soldiers, or end your turn.";
  if (!c.transferBlocked) return `${attacked}Move soldiers, or end your turn.`;
  return `${attacked}End your turn.`;
}

// ---------------------------------------------------------------- the event log in plain English

/** A piece of a sentence. A piece with a playerId is a player's name and is drawn in that player's colour. */
export interface Part {
  text: string;
  playerId?: string;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Who owned each country before each conquest (by event seq), read by walking the events from the start. Display only. */
export function previousOwners(events: readonly BoardEvent[]): Map<number, string> {
  const owner = new Map<string, string>();
  const before = new Map<number, string>();
  for (const e of events) {
    if (e.type === "game_created" && Array.isArray(e.payload.countries)) {
      for (const c of e.payload.countries as { code?: unknown; ownerId?: unknown }[]) if (typeof c.code === "string" && typeof c.ownerId === "string") owner.set(c.code, c.ownerId);
    } else if (e.type === "conquest") {
      const code = str(e.payload.defenderCode);
      const was = code ? owner.get(code) : undefined;
      if (was) before.set(e.seq, was);
      const now = str(e.payload.newOwnerId);
      if (code && now) owner.set(code, now);
    }
  }
  return before;
}

/** One event as a plain sentence, as pieces so that player names can carry their colour: "Daneen took Montserrat from Gabon." */
export function plainEvent(e: BoardEvent, game: Pick<GameView, "players" | "countries">, fromOwner: string | null = null): Part[] {
  const p = e.payload;
  const player = (id: string | null): Part => ({ text: game.players.find((x) => x.id === id)?.name ?? "Someone", ...(id && game.players.some((x) => x.id === id) ? { playerId: id } : {}) });
  const country = (code: unknown): string => game.countries.find((c) => c.code === code)?.name ?? String(code ?? "a country");
  const who = player(e.actorId);
  const t = (text: string): Part => ({ text });
  switch (e.type) {
    case "game_created":
      return [t("The campaign begins.")];
    case "turn_started":
      return [t(`Round ${e.round}: `), who, t(" to move.")];
    case "reinforcements_placed":
      return [who, t(` placed ${soldiersWord(num(p.count) ?? 0)} in ${country(p.countryCode)}.`)];
    case "transfer":
      return [who, t(` moved ${soldiersWord(num(p.count) ?? 0)} from ${country(p.from)} to ${country(p.to)}.`)];
    case "npc_decision":
      return [who, t(" made a decision.")];
    case "attack_started":
      return [who, t(` attacks ${country(p.defenderCode)} from ${country(p.attackerCode)}.`)];
    case "battle_round": {
      const a = num(p.attackerLosses) ?? 0;
      const d = num(p.defenderLosses) ?? 0;
      return [t(`${country(p.attackerCode)} lost ${a}, ${country(p.defenderCode)} lost ${d}.`)];
    }
    case "attack_stopped":
      return p.reason === "failed" ? [t(`The attack on ${country(p.defenderCode)} failed.`)] : [who, t(" stopped the attack.")];
    case "conquest": {
      const parts: Part[] = [who, t(` took ${country(p.defenderCode)}`)];
      if (fromOwner) parts.push(t(" from "), player(fromOwner));
      parts.push(t("."));
      return parts;
    }
    case "player_eliminated":
      return [player(str(p.playerId)), t(" was eliminated.")];
    case "turn_ended":
      return [who, t(" ended their turn.")];
    case "player_resigned":
      return [who, t(" resigned.")];
    case "game_over":
      return [t(p.winnerName ? `Game over. ${game.players.find((x) => x.id === p.winnerId)?.name ?? String(p.winnerName)} wins.` : "Game over.")];
    default:
      return [t(e.type.replace(/_/g, " ").replace(/^./, (ch) => ch.toUpperCase()) + ".")];
  }
}

/** The sentence as one string (for labels and tests). */
export const partsText = (parts: readonly Part[]) => parts.map((x) => x.text).join("");

// ---------------------------------------------------------------- a rival's last move

/**
 * What a player did on their most recent turn, as a few words: "Took Chile", "Attack on Peru failed", "Attacked Peru",
 * "Moved 3 soldiers", "Reinforced Peru" or "Skipped". "No move yet" before their first turn. Read from the events shown so far.
 */
export function lastMoveOf(events: readonly BoardEvent[], game: Pick<GameView, "countries">, playerId: string): string {
  const country = (code: unknown) => game.countries.find((c) => c.code === code)?.name ?? String(code ?? "a country");
  let start = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === "turn_started" && (str(events[i].payload.playerId) ?? events[i].actorId) === playerId) {
      start = i;
      break;
    }
  }
  if (start < 0) return "No move yet";
  const turn = events.slice(start + 1).filter((e) => e.actorId === playerId);
  const last = (type: string) => [...turn].reverse().find((e) => e.type === type);
  const conquest = last("conquest");
  if (conquest) return `Took ${country(conquest.payload.defenderCode)}`;
  const stopped = last("attack_stopped");
  if (stopped?.payload.reason === "failed") return `Attack on ${country(stopped.payload.defenderCode)} failed`;
  const attack = last("attack_started");
  if (attack) return `Attacked ${country(attack.payload.defenderCode)}`;
  const move = last("transfer");
  if (move) return `Moved ${soldiersWord(num(move.payload.count) ?? 0)}`;
  const reinforce = last("reinforcements_placed");
  if (reinforce) return `Reinforced ${country(reinforce.payload.countryCode)}`;
  return turn.some((e) => e.type === "turn_ended") ? "Skipped" : "Turn started";
}
