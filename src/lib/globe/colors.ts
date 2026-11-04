// The globe's canvas colours. A canvas cannot read CSS tokens cheaply, so the few it needs live here (components may not hold
// hex colours; this is a plain module). The globe greens equal GlobeMark's (a test keeps them equal); STRIKE is the neon
// green of the attack rings and arc: a test keeps it at least 10 (OKLab x100) from every owner colour, as the colour rule asks.
export const GLOBE_GREENS = { outline: "#43A185", meridian: "#219791", latitude: "#CCDEBD" } as const;
export const STRIKE = "#39ff14";
export const SPHERE = { core: "#0c1513", edge: "#050808" } as const;
export const MARKER_TEXT = "#d6d6d0"; // --text
export const MARKER_HALO = "#070707"; // --bg
// The landing hero's pixel globe: the interface green (--phosphor; a test keeps them equal). Land is drawn at full strength, ocean dim.
export const PIXEL_GREEN = "#1bac3d";
