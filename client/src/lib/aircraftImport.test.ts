import { describe, expect, it } from "vitest";
import { AIRCRAFT_FORMAT, EXAMPLE_AIRCRAFT_JSON, parseAircraftFile, planAircraftImport } from "./aircraftImport";

const file = (extra: Record<string, unknown> = {}) => ({ format: AIRCRAFT_FORMAT, name: "Aegis Beetle", ...extra });
const plan = (extra: Record<string, unknown>) => {
  const result = parseAircraftFile(file(extra));
  if (!result.ok) throw new Error(result.message);
  return planAircraftImport(result.value);
};

describe("aircraft import", () => {
  it("accepts its own example", () => {
    expect(parseAircraftFile(JSON.parse(EXAMPLE_AIRCRAFT_JSON)).ok).toBe(true);
  });

  it.each([
    ["another format", { format: "mech-assemble-pilot", name: "x" }],
    ["6 rank-up lines", file({ rankUp: Array(6).fill("x") })],
    ["an unknown tier", file({ tier: "SS" })],
  ])("rejects %s", (_label, json) => {
    expect(parseAircraftFile(json).ok).toBe(false);
  });

  it("fills only what the file mentions", () => {
    const p = plan({ tier: "S", atk: "54.00k", specialBonus: "DEF +10%" });
    expect(p.patch).toEqual({ name: "Aegis Beetle", tier: "S", atk: "54.00k", specialBonus: "DEF +10%" });
    expect(p.rankUp).toBeUndefined();
  });

  it("keeps rank positions, blanks included", () => {
    expect(plan({ rankUp: ["", "b"] }).rankUp).toEqual(["", "b", "", "", ""]);
  });
});
