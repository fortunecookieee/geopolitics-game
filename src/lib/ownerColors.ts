/**
 * The ten owner colours (DESIGN.md section 2). Slot 0 is always the human player (gold).
 * None of them is close to an interface colour (phosphor, orange, danger, and the greys): a test checks.
 * Colour is never the only signal: every owner is also shown with a flag and an initial.
 * The same values live as `--owner-1` to `--owner-10` in globals.css; a test keeps them equal.
 */
export const OWNER_COLORS = [
  "#f0d947", // 1 human, gold
  "#df6df8", // 2 magenta
  "#00f9db", // 3 aqua
  "#19affe", // 4 azure
  "#a39adf", // 5 lavender
  "#f3a3bb", // 6 rose
  "#e7b375", // 7 sand
  "#98b224", // 8 olive
  "#ff33a0", // 9 hot pink
  "#b2843e", // 10 bronze
] as const;

/** The colour for a player slot (0 to 9). Anything outside that range is a bug in the caller. */
export function ownerColor(slot: number): string {
  const colour = OWNER_COLORS[slot];
  if (colour === undefined) throw new RangeError(`Owner slot must be 0 to 9, got ${slot}`);
  return colour;
}
