// The game board's Grainient background (DESIGN.md 9.38): the palette and settings, and the arithmetic that bounds the brightest pixel the
// palette can produce, so a test can prove the text on top of it stays readable. Plain module, so the colours may be hex.

/** Page background first, then up to the highlight. Orange, but not the bright #f97316 or the pale #fed7aa. */
export const GAME_BG_PALETTE = ["#090b09", "#1a0d08", "#4a1d0c", "#9a3412", "#b04f17"] as const;
/** The highlight the brief asked for. It was darkened to GAME_BG_PALETTE[4] because #c2561a, even under the veil, left the green links on the page just under 4.5:1. */
export const BRIEF_HIGHLIGHT = "#c2561a";

export const GAME_BG_SETTINGS = {
  type: "linear" as const,
  angle: 55,
  flow: 0.8,
  silk: 0.1,
  speed: 0.3,
  grainAmount: 0.05,
  grainAnimated: false,
  interactive: false,
  clickSwirl: false,
  intro: false,
  dpr: 1.5,
  /** The animation is drawn at most this many times a second. */
  maxFps: 30,
};

/** How much of the page black is laid over the live background (`board-shade` in globals.css). A test reads the same number from the stylesheet. */
export const GAME_BG_VEIL_PERCENT = 66;

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/**
 * An upper bound, as sRGB 0 to 255, on the brightest pixel the palette can produce (before the veil): the brightest palette colour, lifted
 * by the most the silk can lift it, plus the most the grain can add. The shader's silk scales a colour's distance from the base colour by
 * 1 + (0.35 d + 0.6 max(d, 0) d) silk, with d (the light on the folds) no more than about 0.5 in magnitude, so at silk 0.1 that is at most
 * 1.05; the grain adds at most grain x (0.45 + 2.2 L (1 - L)) <= grain x 1.0 to every channel (L is the brightness of the pixel).
 */
export function brightestPixel(palette: readonly string[] = GAME_BG_PALETTE, silk = GAME_BG_SETTINGS.silk, grain = GAME_BG_SETTINGS.grainAmount): [number, number, number] {
  const top = palette.map(rgb).reduce((best, c) => (c[0] + c[1] + c[2] > best[0] + best[1] + best[2] ? c : best));
  const silkLift = 1 + (0.35 * 0.5 + 0.6 * 0.5 * 0.5) * silk;
  return top.map((v) => Math.min(255, v * silkLift + grain * 255)) as [number, number, number];
}

/** The result page's flat veil, a little stronger than the game screen's so the danger red keeps 4.5:1 (DESIGN.md 9.47). */
export const RESULT_BG_VEIL_PERCENT = 70;
