import type { CountryRecord, CountryRepository } from "@/domain/ports";
import { loadCountryRecords } from "../countryDataFiles";

export class InMemoryCountryRepository implements CountryRepository {
  private readonly records: CountryRecord[];

  /** Pass records, or leave out to use the 234 countries from the committed data files. */
  constructor(records: CountryRecord[] = loadCountryRecords()) {
    this.records = structuredClone(records).sort((a, b) => a.sourceRank - b.sourceRank);
  }

  async list(): Promise<CountryRecord[]> {
    return structuredClone(this.records);
  }

  async get(code: string): Promise<CountryRecord | null> {
    const found = this.records.find((c) => c.code === code);
    return found ? structuredClone(found) : null;
  }
}
