import { InvalidGameDataError } from "./errors";

/** Small helpers for reading stored (untrusted) data. Every failure is an `InvalidGameDataError`. */

export function bad(message: string): never {
  throw new InvalidGameDataError(message);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readInt(value: unknown, label: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    bad(`${label} must be a whole number from ${min}${max === Number.MAX_SAFE_INTEGER ? "" : ` to ${max}`}`);
  }
  return value;
}

export function readString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") bad(`${label} must be a non-empty string`);
  return value;
}

export function readList(value: unknown, label: string, length: number): unknown[] {
  if (!Array.isArray(value) || value.length !== length) bad(`${label} must be a list of ${length}`);
  return value;
}
