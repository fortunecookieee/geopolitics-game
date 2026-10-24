import { describe, expect, it } from "vitest";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { COUNTRY_FIELDS, MAX_SEED_BATCH_SIZE, SEED_BATCH_SIZE, batchesOf, planCountrySeed, verifySeed } from "@/data/countrySeed";
import type { ExistingCountries } from "@/data/countrySeed";
import type { CountryRecord } from "@/domain/ports";

const desired = loadCountryRecords();
const codes = desired.map((c) => c.code);
const nothing: ExistingCountries = { good: [], badIds: [], allIds: [] };
const everything: ExistingCountries = { good: structuredClone(desired), badIds: [], allIds: [...codes].sort() };
const withChange = (code: string, change: Partial<CountryRecord>): ExistingCountries => ({
  ...everything,
  good: everything.good.map((c) => (c.code === code ? { ...c, ...change } : c)),
});

describe("planCountrySeed", () => {
  it("an empty collection: create all 234", () => {
    const plan = planCountrySeed(desired, nothing);
    expect(plan).toMatchObject({ desiredCount: 234, unchanged: [], extra: [], damaged: [] });
    expect(plan.create).toHaveLength(234);
    expect(plan.update).toEqual([]);
  });

  it("a collection that is already right: nothing to do, which is what makes a second run harmless", () => {
    const plan = planCountrySeed(desired, everything);
    expect(plan.create).toEqual([]);
    expect(plan.update).toEqual([]);
    expect(plan.unchanged).toHaveLength(234);
    expect(plan.extra).toEqual([]);
  });

  it("a document with a different value is replaced, and only that one", () => {
    const plan = planCountrySeed(desired, withChange("ZA", { population: 1 }));
    expect(plan.update.map((c) => c.code)).toEqual(["ZA"]);
    expect(plan.update[0].population).toBe(desired.find((c) => c.code === "ZA")!.population);
    expect(plan.unchanged).toHaveLength(233);
  });

  it("some missing: creates only those, and keeps the rest", () => {
    const missing = new Set(["ZA", "VA", "IN"]);
    const existing: ExistingCountries = {
      good: desired.filter((c) => !missing.has(c.code)),
      badIds: [],
      allIds: codes.filter((c) => !missing.has(c)).sort(),
    };
    const plan = planCountrySeed(desired, existing);
    expect(plan.create.map((c) => c.code).sort()).toEqual(["IN", "VA", "ZA"]);
    expect(plan.unchanged).toHaveLength(231);
  });

  it("a damaged document (unreadable, or with the wrong fields) is replaced, and listed", () => {
    const plan = planCountrySeed(desired, { good: desired.filter((c) => c.code !== "FR"), badIds: ["FR"], allIds: [...codes].sort() });
    expect(plan.update.map((c) => c.code)).toEqual(["FR"]);
    expect(plan.damaged).toEqual(["FR"]);
  });

  it("an id that is somehow listed as both good and damaged is treated as damaged and replaced", () => {
    const plan = planCountrySeed(desired, { ...everything, badIds: ["ZA"] });
    expect(plan.update.map((c) => c.code)).toEqual(["ZA"]);
    expect(plan.unchanged).toHaveLength(233);
  });

  it("documents that are not in the data files are reported as extra, sorted, and never part of the writes", () => {
    const plan = planCountrySeed(desired, { ...everything, allIds: [...codes, "ZZ", "AA-test", "old"].sort(), badIds: ["old"] });
    expect(plan.extra).toEqual(["AA-test", "ZZ", "old"]);
    expect(plan.damaged).toEqual(["old"]);
    expect([...plan.create, ...plan.update].map((c) => c.code)).not.toContain("ZZ");
  });

  it("refuses data files that repeat a code, or contain an unsafe id", () => {
    expect(() => planCountrySeed([desired[0], desired[0]], nothing)).toThrow(/same country code twice/);
    expect(() => planCountrySeed([{ ...desired[0], code: "games/abc" }], nothing)).toThrow(/not a safe document id/);
    expect(() => planCountrySeed([{ ...desired[0], code: "" }], nothing)).toThrow(/not a safe document id/);
  });

  it("knows the exact fields of a country document", () => {
    expect([...COUNTRY_FIELDS]).toEqual(Object.keys(desired[0]).sort());
  });
});

describe("batchesOf", () => {
  it("splits 234 into batches of 50: 50, 50, 50, 50, 34", () => {
    expect(batchesOf(desired).map((b) => b.length)).toEqual([50, 50, 50, 50, 34]);
    expect(SEED_BATCH_SIZE).toBe(50);
    expect(batchesOf(desired).flat()).toEqual(desired);
  });

  it("handles nothing, an exact multiple and a single batch", () => {
    expect(batchesOf([])).toEqual([]);
    expect(batchesOf(Array.from({ length: 100 }, (_, i) => i)).map((b) => b.length)).toEqual([50, 50]);
    expect(batchesOf([1, 2, 3])).toEqual([[1, 2, 3]]);
  });

  it("refuses a size that is not whole, below 1, or above the allowed maximum", () => {
    for (const size of [0, -1, 1.5, MAX_SEED_BATCH_SIZE + 1, Number.NaN]) expect(() => batchesOf([1], size)).toThrow(RangeError);
    expect(() => batchesOf([1], MAX_SEED_BATCH_SIZE)).not.toThrow();
    expect(MAX_SEED_BATCH_SIZE).toBeLessThan(500); // Firestore's batch limit
  });
});

describe("verifySeed", () => {
  const good = { desired, count: 234, existing: everything, listed: desired };

  it("is happy when the collection is exactly the 234 records, in order", () => {
    expect(verifySeed(good)).toEqual({ ok: true, problems: [] });
  });

  it("reports a wrong count", () => {
    expect(verifySeed({ ...good, count: 235 }).problems[0]).toMatch(/235 documents.*expected exactly 234/);
  });

  it("reports missing and unexpected documents", () => {
    const missing = verifySeed({ ...good, count: 233, existing: { ...everything, allIds: everything.allIds.filter((id) => id !== "ZA") } });
    expect(missing.ok).toBe(false);
    expect(missing.problems.join(" ")).toMatch(/missing documents: ZA/);
    const extra = verifySeed({ ...good, count: 235, existing: { ...everything, allIds: [...everything.allIds, "ZZ"] } });
    expect(extra.problems.join(" ")).toMatch(/unexpected documents: ZZ/);
  });

  it("reports a document that differs from the data files", () => {
    const listed = desired.map((c) => (c.code === "ZA" ? { ...c, soldierValue: 1 } : c));
    expect(verifySeed({ ...good, listed }).problems.join(" ")).toMatch(/1 documents differ.*ZA/);
  });

  it("reports damaged documents and the wrong order", () => {
    expect(verifySeed({ ...good, existing: { ...everything, badIds: ["FR"] } }).problems.join(" ")).toMatch(/unreadable or malformed.*FR/);
    const shuffled = [...desired].reverse();
    expect(verifySeed({ ...good, listed: shuffled }).problems.join(" ")).toMatch(/order of the source list/);
  });
});
