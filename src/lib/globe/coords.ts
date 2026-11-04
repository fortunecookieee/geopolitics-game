import coordsJson from "./coords.json";

/** One country's [latitude, longitude], from the `world-countries` dataset (ODbL; npm run build-globe-data). */
export const COORDS = coordsJson as unknown as Record<string, [number, number]>;

/** Where a country is, or null if the code is unknown. */
export const coordsOf = (code: string): [number, number] | null => COORDS[code] ?? null;
