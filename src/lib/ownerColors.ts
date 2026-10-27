/**
 * The ten owner colours (DESIGN.md section 2). Slot 0 is always the human player (lime).
 * Colour is never the only signal: every owner is also shown with a flag and an initial.
 * The same values live as `--owner-1` to `--owner-10` in globals.css; a test keeps them equal.
 */
export const OWNER_COLORS = [
  "#b6f23a", // 1 human, lime
  "#5cc8ff", // 2 ice
  "#ff8a2a", // 3 orange
  "#dde6f0", // 4 silver
  "#a98bff", // 5 violet
  "#ff6fd8", // 6 pink
  "#2ee6c5", // 7 teal
  "#ffd84d", // 8 yellow
  "#ff5a5a", // 9 coral
  "#4f86ff", // 10 blue
] as const;

/** The colour for a player slot (0 to 9). Anything outside that range is a bug in the caller. */
export function ownerColor(slot: number): string {
  const colour = OWNER_COLORS[slot];
  if (colour === undefined) throw new RangeError(`Owner slot must be 0 to 9, got ${slot}`);
  return colour;
}
