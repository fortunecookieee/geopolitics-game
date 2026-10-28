import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listCountries } from "@/app/api/countries/route";
import { soldierValueFromPopulation } from "@/domain/soldierValue";
import { buildApi, call, setApi } from "./helpers/apiHarness";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

beforeEach(() => setApi(buildApi({ seed: 1 })));

describe("GET /api/countries (task 8.3)", () => {
  it("is public and read-only: no sign-in needed, and it sends only name, continent, population and starting soldiers", async () => {
    const r = await call(listCountries, { as: "visitor" });
    expect(r.status).toBe(200);
    expect(r.body.countries.length).toBeGreaterThan(200);
    expect(Object.keys(r.body.countries[0]).sort()).toEqual(["code", "continent", "name", "population", "soldierValue"]);
  });

  it("lists A to Z by name, and each starting value is the one the rules give for that population", async () => {
    const r = await call(listCountries, { as: "visitor" });
    const names: string[] = r.body.countries.map((c: { name: string }) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
    for (const c of r.body.countries) expect(c.soldierValue, c.name).toBe(soldierValueFromPopulation(c.population));
  });
});
