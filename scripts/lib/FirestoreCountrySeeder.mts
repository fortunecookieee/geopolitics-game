import type { Firestore } from "firebase-admin/firestore";
import { COUNTRY_FIELDS, COUNTRY_ID_PATTERN, SEED_BATCH_SIZE, batchesOf, verifySeed } from "@/data/countrySeed";
import type { ExistingCountries, VerifyReport } from "@/data/countrySeed";
import type { CountryRecord } from "@/domain/ports";
import { COLLECTIONS } from "@/data/firestore/paths";
import { countryRecordFromDoc } from "@/data/firestore/documents";

export interface BatchProgress {
  /** 1-based number of the batch just finished. */
  batch: number;
  batches: number;
  /** Documents in this batch. */
  size: number;
}

/**
 * Writes the static country list (and, with --prune, deletes extra documents). It lives in scripts/, not in src/,
 * because the app itself must never contain a way to delete anything.
 * It touches ONE collection, `countries`, and nothing else: it builds every
 * document reference itself from a country code, and refuses anything that is not a plain code, so it cannot
 * be pointed at another collection. Give it the Firestore object; building it connects to nothing.
 * Reading is done by `FirestoreCountryRepository`; this class is the only thing that writes countries.
 */
export class FirestoreCountrySeeder {
  constructor(private readonly db: Firestore) {}

  private get countries() {
    return this.db.collection(COLLECTIONS.countries);
  }

  /** Reads the whole collection, sorting each document into "good" or "bad" without ever throwing on a bad one. */
  async readExisting(): Promise<ExistingCountries> {
    const snap = await this.countries.get();
    const good: CountryRecord[] = [];
    const badIds: string[] = [];
    for (const doc of snap.docs) {
      const data = doc.data();
      const keys = Object.keys(data).sort();
      const exactFields = keys.length === COUNTRY_FIELDS.length && keys.every((k, i) => k === COUNTRY_FIELDS[i]);
      try {
        const record = countryRecordFromDoc(doc.id, data);
        if (exactFields && record.code === doc.id) good.push(record);
        else badIds.push(doc.id);
      } catch {
        badIds.push(doc.id);
      }
    }
    return { good, badIds: badIds.sort(), allIds: snap.docs.map((d) => d.id).sort() };
  }

  /** Firestore's own count of the documents in the collection (one read, however many documents there are). */
  async count(): Promise<number> {
    const snap = await this.countries.count().get();
    return snap.data().count;
  }

  /** Writes (creates or replaces) each country under its own code, in small batches. Safe to repeat. */
  async write(records: readonly CountryRecord[], onBatch?: (progress: BatchProgress) => void, batchSize: number = SEED_BATCH_SIZE): Promise<{ batches: number; written: number }> {
    for (const record of records) requireCountryId(record.code);
    const batches = batchesOf(records, batchSize);
    for (const [i, group] of batches.entries()) {
      const batch = this.db.batch();
      for (const record of group) batch.set(this.countries.doc(record.code), record);
      await batch.commit();
      onBatch?.({ batch: i + 1, batches: batches.length, size: group.length });
    }
    return { batches: batches.length, written: records.length };
  }

  /** Deletes the listed country documents, and only those, in small batches. Ids must be plain codes. */
  async prune(ids: readonly string[], onBatch?: (progress: BatchProgress) => void, batchSize: number = SEED_BATCH_SIZE): Promise<{ batches: number; deleted: number }> {
    const unique = [...new Set(ids)];
    for (const id of unique) requireCountryId(id);
    const batches = batchesOf(unique, batchSize);
    for (const [i, group] of batches.entries()) {
      const batch = this.db.batch();
      for (const id of group) batch.delete(this.countries.doc(id));
      await batch.commit();
      onBatch?.({ batch: i + 1, batches: batches.length, size: group.length });
    }
    return { batches: batches.length, deleted: unique.length };
  }

  /** Reads the collection back and checks it against the records: exactly these documents, identical, in order. */
  async verify(desired: readonly CountryRecord[]): Promise<VerifyReport> {
    const count = await this.count();
    const existing = await this.readExisting();
    const snap = await this.countries.orderBy("sourceRank").get(); // the order the app reads them in
    const listed: CountryRecord[] = [];
    for (const doc of snap.docs) {
      try {
        listed.push(countryRecordFromDoc(doc.id, doc.data()));
      } catch {
        // already reported through existing.badIds
      }
    }
    return verifySeed({ desired, count, existing, listed });
  }
}

function requireCountryId(id: string): void {
  if (typeof id !== "string" || !COUNTRY_ID_PATTERN.test(id)) {
    throw new Error(`Refusing to touch "${String(id)}": the country seeder only works on plain country codes in the countries collection`);
  }
}

