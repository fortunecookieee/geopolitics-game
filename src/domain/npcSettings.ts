import type { RandomSource } from "./random";

// The NPC brain is driven by a settings object: a PROFILE (a personality) and a DIFFICULTY (how well it plays) are
// each just a named set of numbers, and `buildNpcSettings` joins them. To tune an NPC, change numbers here; no
// strategy code needs to change. Everything in this file is public data: it names things, it holds no secrets.

export const NPC_PROFILE_NAMES = ["aggressive", "defensive", "balanced"] as const;
export type NpcProfileName = (typeof NPC_PROFILE_NAMES)[number];

export const NPC_DIFFICULTY_NAMES = ["easy", "normal", "hard"] as const;
export type NpcDifficulty = (typeof NPC_DIFFICULTY_NAMES)[number];

export const DEFAULT_NPC_PROFILE: NpcProfileName = "balanced";
export const DEFAULT_NPC_DIFFICULTY: NpcDifficulty = "normal";

/** The personality: how keen to attack, how long to keep fighting, how much to keep at home. */
export interface ProfileNumbers {
  /** An attack is only started when its best score reaches this. */
  attackThreshold: number;
  /** ... and only when the estimated win chance (0 to 1) is at least this. */
  minWinChance: number;
  /** During an attack, stop when the win chance falls below this. */
  continueCutoff: number;
  /** During an attack, stop when the attacking country is down to this many soldiers or fewer (1 = never stop early). */
  minAttackerLeft: number;
  // Score weights (see ScoringNpcStrategy.scoreAttack).
  winWeight: number;
  gainWeight: number;
  eliminateWeight: number;
  riskWeight: number;
  lossWeight: number;
  /** Fraction of the strongest enemy country's soldiers that a safe country keeps at home before it may lend soldiers. */
  homeGuard: number;
  /** Share of the reinforcements put on the most threatened country (0 = all go to the attack). */
  defendShare: number;
  /** Share of the soldiers expected to be left after a conquest that are moved into the conquered country. */
  conquestMoveShare: number;
}

/** How well it plays: how careful the estimates are, how often it blunders, which tricks it uses. */
export interface DifficultyNumbers {
  /** Dice simulations per estimate. More = steadier, slower. */
  trials: number;
  /** Random error added to each win-chance estimate (a standard-deviation-like size, 0 to 1). */
  estimateNoise: number;
  /** Chance per turn of a hasty, unscored choice (attack at random, or do nothing). */
  blunderChance: number;
  /** Whether it lends soldiers between its own countries and defends threatened ones. */
  usesLogistics: boolean;
}

export interface NpcSettings extends ProfileNumbers, DifficultyNumbers {
  profile: NpcProfileName;
  difficulty: NpcDifficulty;
}

export const NPC_PROFILES: Record<NpcProfileName, ProfileNumbers> = {
  aggressive: {
    attackThreshold: 0.2, minWinChance: 0.35, continueCutoff: 0.2, minAttackerLeft: 1,
    winWeight: 1, gainWeight: 0.7, eliminateWeight: 0.5, riskWeight: 0.3, lossWeight: 0.1,
    homeGuard: 0, defendShare: 0, conquestMoveShare: 0.5,
  },
  balanced: {
    attackThreshold: 0.45, minWinChance: 0.5, continueCutoff: 0.35, minAttackerLeft: 2,
    winWeight: 1, gainWeight: 0.5, eliminateWeight: 0.4, riskWeight: 0.6, lossWeight: 0.3,
    homeGuard: 0.15, defendShare: 0.25, conquestMoveShare: 0.35,
  },
  defensive: {
    attackThreshold: 0.6, minWinChance: 0.65, continueCutoff: 0.5, minAttackerLeft: 3,
    winWeight: 1, gainWeight: 0.4, eliminateWeight: 0.3, riskWeight: 0.9, lossWeight: 0.5,
    homeGuard: 0.35, defendShare: 0.5, conquestMoveShare: 0.2,
  },
};

export const NPC_DIFFICULTIES: Record<NpcDifficulty, DifficultyNumbers> = {
  easy: { trials: 30, estimateNoise: 0.15, blunderChance: 0.25, usesLogistics: false },
  normal: { trials: 150, estimateNoise: 0.04, blunderChance: 0.04, usesLogistics: true },
  hard: { trials: 300, estimateNoise: 0, blunderChance: 0, usesLogistics: true },
};

export function buildNpcSettings(profile: NpcProfileName, difficulty: NpcDifficulty): NpcSettings {
  return { profile, difficulty, ...NPC_PROFILES[profile], ...NPC_DIFFICULTIES[difficulty] };
}

export function isNpcProfileName(value: unknown): value is NpcProfileName {
  return typeof value === "string" && (NPC_PROFILE_NAMES as readonly string[]).includes(value);
}

export function isNpcDifficulty(value: unknown): value is NpcDifficulty {
  return typeof value === "string" && (NPC_DIFFICULTY_NAMES as readonly string[]).includes(value);
}

/**
 * What is saved with a game so the server can rebuild every NPC's brain later: the difficulty the player chose and
 * the profile each NPC was given (by in-game player id, e.g. "p3"; never a Firebase uid).
 */
export interface NpcSetup {
  difficulty: NpcDifficulty;
  profiles: Record<string, NpcProfileName>;
}

/** Gives each NPC a profile at random, using the injected random source (so tests can fix it). */
export function assignProfiles(npcPlayerIds: string[], random: RandomSource): Record<string, NpcProfileName> {
  const profiles: Record<string, NpcProfileName> = {};
  for (const id of npcPlayerIds) {
    const index = Math.min(NPC_PROFILE_NAMES.length - 1, Math.floor(random.next() * NPC_PROFILE_NAMES.length));
    profiles[id] = NPC_PROFILE_NAMES[index];
  }
  return profiles;
}

/** The settings for one NPC. A game saved before profiles existed (`setup` missing) gets balanced / normal. */
export function settingsForPlayer(setup: NpcSetup | undefined, playerId: string): NpcSettings {
  const profile = setup?.profiles[playerId];
  const difficulty = setup?.difficulty;
  return buildNpcSettings(isNpcProfileName(profile) ? profile : DEFAULT_NPC_PROFILE, isNpcDifficulty(difficulty) ? difficulty : DEFAULT_NPC_DIFFICULTY);
}

export function describeProfile(profile: NpcProfileName): string {
  return profile.charAt(0).toUpperCase() + profile.slice(1);
}
