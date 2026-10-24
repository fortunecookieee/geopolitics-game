import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { CountryRecord, CountryRepository } from "@/domain/ports";
import { COLLECTIONS } from "./paths";
import { countryRecordFromDoc } from "./documents";

/** Reads the countries. Reads only: the seed script (task 3.4) does the writing. */
export class FirestoreCountryRepository implements CountryRepository {
  constructor(private readonly db: Firestore) {}

  async list(): Promise<CountryRecord[]> {
    const snap = await this.db.collection(COLLECTIONS.countries).orderBy("sourceRank").get();
    return snap.docs.map((doc) => countryRecordFromDoc(doc.id, doc.data()));
  }

  async get(code: string): Promise<CountryRecord | null> {
    if (typeof code !== "string" || code === "") return null;
    const snap = await this.db.collection(COLLECTIONS.countries).doc(code).get();
    return snap.exists ? countryRecordFromDoc(snap.id, snap.data()) : null;
  }
}
