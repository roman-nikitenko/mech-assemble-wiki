import { describe, expect, it } from "vitest";
import { DRONE_FORMAT, EXAMPLE_DRONE_JSON, parseDroneFile, planDroneImport } from "./droneImport";

const file = (extra: Record<string, unknown> = {}) => ({ format: DRONE_FORMAT, name: "Rocket Drone", ...extra });
const plan = (extra: Record<string, unknown>) => {
  const result = parseDroneFile(file(extra));
  if (!result.ok) throw new Error(result.message);
  return planDroneImport(result.value, { droneTypes: [{ id: "d1", name: "Battle" }] });
};

describe("drone import", () => {
  it("accepts its own example", () => {
    expect(parseDroneFile(JSON.parse(EXAMPLE_DRONE_JSON)).ok).toBe(true);
  });

  it.each([
    ["another format", { format: "mech-assemble-pilot", name: "x" }],
    ["5 bonuses", file({ levelUpBonuses: Array(5).fill("x") })],
    ["an unknown tier", file({ tier: "SS" })],
  ])("rejects %s", (_label, json) => {
    expect(parseDroneFile(json).ok).toBe(false);
  });

  it("fills only what the file mentions, matching the type by name", () => {
    const p = plan({ tier: "S", type: "battle", atk: "2100", inheritAttack: "82%" });
    expect(p.patch).toEqual({ name: "Rocket Drone", tier: "S", droneTypeId: "d1", atk: "2100", inheritAttack: "82%" });
    expect(p.bonuses).toBeUndefined();
  });

  it("warns about an unknown drone type and leaves it alone", () => {
    const p = plan({ type: "Nope" });
    expect(p.patch.droneTypeId).toBeUndefined();
    expect(p.warnings.join(" ")).toContain("Nope");
  });

  it("pads the bonuses to the form's four rows", () => {
    expect(plan({ levelUpBonuses: ["a", "b"] }).bonuses).toEqual(["a", "b", "", ""]);
  });
});
