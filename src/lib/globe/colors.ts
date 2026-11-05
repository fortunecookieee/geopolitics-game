// The globe's canvas colours. A canvas cannot read CSS tokens cheaply, so the few it needs live here (components may not hold
// hex colours; this is a plain module). The globe greens equal GlobeMark's (a test keeps them equal); STRIKE is the neon
// green of the attack rings and arc: a test keeps it at least 10 (OKLab x100) from every owner colour, as the colour rule asks.
export const GLOBE_GREENS = { outline: "#43A185", meridian: "#219791", latitude: "#CCDEBD" } as const;
export const STRIKE = "#39ff14";
export const SPHERE = { core: "#0c1513", edge: "#050808" } as const;
export const MARKER_TEXT = "#d6d6d0"; // --text
export const MARKER_HALO = "#070707"; // --bg
// The neon globe (DESIGN.md 9.36), on the game screen and the landing hero: a black ocean with a dark blue limb, a glowing blue
// latitude/longitude grid, land as glowing yellow-green outlines and a blue halo. A test keeps the blue and the yellow-green at least
// 10 (OKLab x100) from every owner colour and every interface colour (and the strike green), as the colour rule asks.
export const NEON = {
  blue: "#2f5bff",
  land: "#cbff0d",
  ocean: { core: "#03060c", edge: "#010308", limb: "#0a1c44" },
} as const;
// The landing hero's pixel globe: the interface green (--phosphor; a test keeps them equal). Land is drawn at full strength, ocean dim.
export const PIXEL_GREEN = "#1bac3d";
