import { describe, expect, it } from "vitest";
import {
  EXAMPLE_WEAPON_JSON,
  WEAPON_FORMAT,
  parseWeaponFile,
  planWeaponImport,
  type WeaponImportContext,
} from "./weaponImport";

const file = (extra: Record<string, unknown> = {}) => ({ format: WEAPON_FORMAT, name: "Ninja Spikes Gun", ...extra });
const ok = (extra: Record<string, unknown> = {}) => {
  const result = parseWeaponFile(file(extra));
  if (!result.ok) throw new Error(result.message);
  return result.value;
};

const ctx: WeaponImportContext = {
  types: [{ id: "t1", name: "Physical" }],
  pilots: [{ id: "p1", name: "Akira" }],
  mechs: [{ id: "m1", name: "Shadow Warrior" }],
  drafts: [],
  skins: [],
};

describe("parseWeaponFile", () => {
  it("accepts its own example, linked skill included", () => {
    const result = parseWeaponFile(JSON.parse(EXAMPLE_WEAPON_JSON));
    expect(result.ok && result.value.linkedSkills?.length).toBe(1);
  });

  it.each([
    ["a mech file", { format: "mech-assemble-mech", name: "x" }],
    ["no name", { format: WEAPON_FORMAT }],
    ["an unknown tier", file({ tier: "SS" })],
    ["8 rank-up lines", file({ rankUp: Array(8).fill("x") })],
    ["a nameless Normal skill", file({ skills: [{ type: "Normal" }] })],
  ])("rejects %s", (_label, json) => {
    expect(parseWeaponFile(json).ok).toBe(false);
  });
});

describe("planWeaponImport", () => {
  it("fills the weapon's own fields and matches names", () => {
    const plan = planWeaponImport(
      ok({ tier: "S", type: "physical", pilot: "akira", mech: "shadow warrior", description: "d", linkedEffect: "e" }),
      ctx,
    );
    expect(plan.patch).toEqual({
      name: "Ninja Spikes Gun", tier: "S", typeId: "t1", pilotId: "p1", mechId: "m1",
      description: "d", linkedEffect: "e",
    });
    expect(plan.warnings).toEqual([]);
  });

  it("leaves unknown names and absent fields alone", () => {
    const plan = planWeaponImport(ok({ pilot: "Nobody" }), ctx);
    expect(plan.patch).toEqual({ name: "Ninja Spikes Gun" });
    expect(plan.rankUp).toBeUndefined();
    expect(plan.warnings.join(" ")).toContain("Nobody");
  });

  it("pairs linked skills with a mech, keeping rows it cannot pair", () => {
    const plan = planWeaponImport(
      ok({ linkedSkills: [{ name: "A", mech: "Shadow Warrior" }, { name: "B", mech: "Missing" }] }),
      ctx,
    );
    expect(plan.linkedSkills).toEqual([
      { name: "A", description: "", partnerId: "m1" },
      { name: "B", description: "", partnerId: "" },
    ]);
    expect(plan.warnings.join(" ")).toContain("Missing");
  });

  it("brings skills, tier grants, skins and images", () => {
    const plan = planWeaponImport(
      ok({
        rankUp: ["a"],
        image: "gun.png",
        skins: [{ name: "Ghost", bonuses: ["x"] }],
        skills: [{ name: "Trigger Lightning", type: "Premium", initialAtTier: "Turquoise" }],
      }),
      ctx,
      new Map([["gun", "/uploads/gun.webp"]]),
    );
    expect(plan.patch.imageUrl).toBe("/uploads/gun.webp");
    expect(plan.rankUp).toHaveLength(7);
    expect(plan.skins![0].bonuses).toHaveLength(5);
    expect(plan.tierSkills).toEqual(["Turquoise: Trigger Lightning"]);
  });
});
