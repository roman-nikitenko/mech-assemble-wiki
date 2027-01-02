import { describe, expect, it } from "vitest";
import { EXAMPLE_PILOT_JSON, PILOT_FORMAT, parsePilotFile, planPilotImport, type PilotImportContext } from "./pilotImport";

const file = (extra: Record<string, unknown> = {}) => ({ format: PILOT_FORMAT, name: "Akira", ...extra });
const plan = (extra: Record<string, unknown>) => {
  const result = parsePilotFile(file(extra));
  if (!result.ok) throw new Error(result.message);
  return planPilotImport(result.value, ctx);
};
const ctx: PilotImportContext = { mechs: [{ id: "m1", name: "Shadow Warrior" }], weapons: [{ id: "w1", name: "Gun" }] };

describe("pilot import", () => {
  it("accepts its own example", () => {
    expect(parsePilotFile(JSON.parse(EXAMPLE_PILOT_JSON)).ok).toBe(true);
  });

  it.each([
    ["another format", { format: "mech-assemble-mech", name: "x" }],
    ["5 level bonuses", file({ bonusPerLevel: Array(5).fill("x") })],
    ["a mech and a weapon at once", file({ mech: "a", weapon: "b" })],
  ])("rejects %s", (_label, json) => {
    expect(parsePilotFile(json).ok).toBe(false);
  });

  it("takes the icon and ignores an old background", () => {
    const parsed = parsePilotFile(file({ icon: "a.png", background: "b.png" }));
    if (!parsed.ok) throw new Error(parsed.message);
    expect(parsed.value).not.toHaveProperty("background");
    expect(EXAMPLE_PILOT_JSON).not.toContain('"background"');
  });

  it("fills text and pads the four level bonuses", () => {
    const p = plan({ unlockBoost: "ATK +10%", relationshipBonus: "r", bonusPerLevel: ["a"] });
    expect(p.patch).toEqual({ name: "Akira", unlockBoost: "ATK +10%", relationshipBonus: "r" });
    expect(p.bonuses).toEqual(["a", "", "", ""]);
  });

  it("links to a mech or a weapon, clearing the other", () => {
    expect(plan({ mech: "shadow warrior" }).patch).toMatchObject({ mechId: "m1", weaponId: null });
    expect(plan({ weapon: "gun" }).patch).toMatchObject({ weaponId: "w1", mechId: null });
  });

  it("touches neither link when the name is unknown", () => {
    const p = plan({ mech: "Nobody" });
    expect(p.patch).toEqual({ name: "Akira" });
    expect(p.warnings.join(" ")).toContain("Nobody");
  });
});
