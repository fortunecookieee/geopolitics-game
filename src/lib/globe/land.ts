import landJson from "./land.json";

export interface Land {
  /** Degrees per stored unit. */
  unit: number;
  /** Each ring is a flat list [lng, lat, lng, lat, ...] in stored units. */
  rings: number[][];
}

/** The faint land outlines (about 42 KB). Loaded on demand, only when the canvas globe starts. */
export const LAND = landJson as unknown as Land;
