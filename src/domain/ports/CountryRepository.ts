import type { CountryRecord } from "./records";

/** Reads the static country list. Reads only: the seed script does the writing. */
export interface CountryRepository {
  /** Every country, in the order of the Worldometers list (largest population first). */
  list(): Promise<CountryRecord[]>;

  /** One country by its two-letter code, or null. */
  get(code: string): Promise<CountryRecord | null>;
}
