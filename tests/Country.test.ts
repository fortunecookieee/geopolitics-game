import { describe, expect, it } from "vitest";
import { Country, type CountryData } from "@/domain/Country";
import { GameRuleError, InvalidGameDataError } from "@/domain/errors";

const india: CountryData = { code: "IN", name: "India", soldierValue: 9, ownerId: "p1", soldiers: 9 };
const chad: CountryData = { code: "TD", name: "Chad", soldierValue: 3, ownerId: "p2", soldiers: 4 };

describe("Country: creating", () => {
  it("exposes its data through read-only getters", () => {
    const country = Country.create(india);
    expect(country.code).toBe("IN");
    expect(country.name).toBe("India");
    expect(country.soldierValue).toBe(9);
    expect(country.ownerId).toBe("p1");
    expect(country.soldiers).toBe(9);
    expect(country.isOwnedBy("p1")).toBe(true);
    expect(country.isOwnedBy("p2")).toBe(false);
  });

  it("refuses bad data with clear messages", () => {
    expect(() => Country.create({ ...india, code: "" })).toThrow(/country.code must be a non-empty string/);
    expect(() => Country.create({ ...india, name: "  " })).toThrow(/country.name/);
    expect(() => Country.create({ ...india, soldierValue: 10 })).toThrow(/country.soldierValue must be a whole number from 1 to 9/);
    expect(() => Country.create({ ...india, soldierValue: 0 })).toThrow(InvalidGameDataError);
    expect(() => Country.create({ ...india, ownerId: "" })).toThrow(/country.ownerId/);
    expect(() => Country.create({ ...india, soldiers: -1 })).toThrow(/country.soldiers must be a whole number from 0/);
    expect(() => Country.create({ ...india, soldiers: 1.5 })).toThrow(InvalidGameDataError);
  });

  it("names the field in stored data using the label it is given", () => {
    expect(() => Country.fromData({ ...india, soldiers: -3 }, "countries[4]")).toThrow(/countries\[4\]\.soldiers/);
    expect(() => Country.fromData("nope", "countries[4]")).toThrow(/countries\[4\] must be an object/);
    expect(() => Country.fromData(null, "x")).toThrow(InvalidGameDataError);
  });
});

describe("Country: soldiers", () => {
  it("adds soldiers (reinforcements)", () => {
    const country = Country.create(india);
    country.addSoldiers(3);
    expect(country.soldiers).toBe(12);
  });

  it("refuses to add zero, negative or fractional soldiers", () => {
    const country = Country.create(india);
    for (const bad of [0, -1, 1.5, NaN]) expect(() => country.addSoldiers(bad)).toThrow(GameRuleError);
    expect(country.soldiers).toBe(9);
  });

  it("knows how many soldiers can leave while 1 stays behind", () => {
    expect(Country.create(india).movableSoldiers).toBe(8);
    expect(Country.create({ ...india, soldiers: 1 }).movableSoldiers).toBe(0);
    expect(Country.create({ ...india, soldiers: 0 }).movableSoldiers).toBe(0);
  });

  it("sends soldiers to another country, keeping at least 1", () => {
    const from = Country.create(india);
    const to = Country.create(chad);
    from.sendSoldiersTo(to, 8);
    expect(from.soldiers).toBe(1);
    expect(to.soldiers).toBe(12);
  });

  it("refuses to send so many that the country is emptied, and changes nothing", () => {
    const from = Country.create(india);
    const to = Country.create(chad);
    expect(() => from.sendSoldiersTo(to, 9)).toThrow(/must keep at least 1 \(at most 8 can move\)/);
    expect(from.soldiers).toBe(9);
    expect(to.soldiers).toBe(4);
    for (const bad of [0, -2, 0.5]) expect(() => from.sendSoldiersTo(to, bad)).toThrow(GameRuleError);
  });
});

describe("Country: battle losses", () => {
  it("an attacker keeps at least 1 soldier", () => {
    const attacker = Country.create(india);
    attacker.lose(8, "attacker");
    expect(attacker.soldiers).toBe(1);
    expect(() => attacker.lose(1, "attacker")).toThrow(/must keep at least 1 soldier/);
    expect(attacker.soldiers).toBe(1);
  });

  it("a defender can be beaten down to 0, but not below", () => {
    const defender = Country.create(chad);
    defender.lose(4, "defender");
    expect(defender.soldiers).toBe(0);
    expect(defender.isDefeated).toBe(true);

    const other = Country.create(chad);
    expect(() => other.lose(5, "defender")).toThrow(/cannot lose 5: it only has 4/);
    expect(other.soldiers).toBe(4);
  });

  it("losing nothing is fine on either side", () => {
    const country = Country.create({ ...chad, soldiers: 1 });
    expect(() => country.lose(0, "attacker")).not.toThrow();
    expect(() => country.lose(0, "defender")).not.toThrow();
  });

  it("assertCanLose checks without changing anything", () => {
    const country = Country.create(chad);
    expect(() => country.assertCanLose(3, "attacker")).not.toThrow();
    expect(() => country.assertCanLose(4, "attacker")).toThrow(GameRuleError);
    expect(() => country.assertCanLose(-1, "defender")).toThrow(GameRuleError);
    expect(() => country.assertCanLose(1.5, "defender")).toThrow(GameRuleError);
    expect(country.soldiers).toBe(4);
  });
});

describe("Country: being conquered", () => {
  it("a defeated country changes hands and gets the bonus as its soldiers", () => {
    const country = Country.create(india);
    country.lose(9, "defender");
    country.conquer("p7", 4);
    expect(country.ownerId).toBe("p7");
    expect(country.soldiers).toBe(4);
    expect(country.soldierValue).toBe(9); // the starting value never changes
    expect(country.isDefeated).toBe(false);
  });

  it("cannot be conquered while it still has soldiers", () => {
    const country = Country.create(india);
    expect(() => country.conquer("p7", 4)).toThrow(/still has 9 soldiers and is not conquered/);
    expect(country.ownerId).toBe("p1");
    expect(country.soldiers).toBe(9);
  });

  it("refuses a bad bonus", () => {
    const country = Country.create({ ...india, soldiers: 0 });
    for (const bad of [0, -1, 2.5]) expect(() => country.conquer("p7", bad)).toThrow(GameRuleError);
    expect(country.ownerId).toBe("p1");
  });
});

describe("Country: copies and encapsulation", () => {
  it("toData and toView return copies, so editing them does not change the country", () => {
    const country = Country.create(india);
    const data = country.toData();
    data.soldiers = 999;
    data.ownerId = "hacker";
    (country.toView() as { soldiers: number }).soldiers = 999;
    expect(country.soldiers).toBe(9);
    expect(country.ownerId).toBe("p1");
    expect(country.toData()).toEqual(india);
  });

  it("does not share state with the data it was built from", () => {
    const source = { ...india };
    const country = Country.create(source);
    source.soldiers = 999;
    country.addSoldiers(1);
    expect(source.soldiers).toBe(999);
    expect(country.soldiers).toBe(10);
  });

  it("saves its fields in the same order as the old snapshot format", () => {
    expect(Object.keys(Country.create(india).toData())).toEqual(["code", "name", "soldierValue", "ownerId", "soldiers"]);
  });
});
