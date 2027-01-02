import { describe, expect, it } from "vitest";
import {
  ACCESSORY_FORMAT, EXAMPLE_ACCESSORY_JSON, parseAccessoryFile, planAccessoryImport, type AccessoryImportContext,
} from "./accessoryImport";

const file = (extra: Record<string, unknown> = {}) => ({ format: ACCESSORY_FORMAT, name: "Shadow Mask", ...extra });
const ctx: AccessoryImportContext = { mechs: [{ id: "m1", name: "Shadow Warrior" }], tier: "Standard", mechId: null };
const plan = (extra: Record<string, unknown>, over: Partial<AccessoryImportContext> = {}) => {
  const result = parseAccessoryFile(file(extra));
  if (!result.ok) throw new Error(result.message);
  return planAccessoryImport(result.value, { ...ctx, ...over });
};
const rows = [{ name: "HP", value: "10%" }, { name: "HP", value: "2600" }];

describe("accessory import", () => {
  it("accepts its own example", () => {
    expect(parseAccessoryFile(JSON.parse(EXAMPLE_ACCESSORY_JSON)).ok).toBe(true);
  });

  it.each([
    ["3 attributes", file({ attributes: [...rows, rows[0]] })],
    ["an attribute without a name", file({ attributes: [{ value: "1" }] })],
    ["an unknown tier", file({ tier: "SS" })],
  ])("rejects %s", (_label, json) => {
    expect(parseAccessoryFile(json).ok).toBe(false);
  });

  it("fills an S accessory with its mech and effect", () => {
    const p = plan({ tier: "S", mech: "shadow warrior", exclusiveEffect: "e", attributes: rows });
    expect(p.patch).toEqual({ name: "Shadow Mask", tier: "S", mechId: "m1", exclusiveEffect: "e" });
    expect(p.attributes).toEqual(rows);
    expect(p.warnings).toEqual([]);
  });

  it("applies the form's rules to a Standard accessory", () => {
    const p = plan({ tier: "Standard", mech: "Shadow Warrior", exclusiveEffect: "e", attributes: rows });
    expect(p.patch).toEqual({ name: "Shadow Mask", tier: "Standard", mechId: null, exclusiveEffect: null });
    expect(p.warnings.join(" ")).toMatch(/Standard/);
    expect(p.warnings.join(" ")).toContain("one attribute");
  });

  it("takes the one picture and ignores an old icon", () => {
    const parsed = parseAccessoryFile(file({ image: "a.png", icon: "b.png" }));
    if (!parsed.ok) throw new Error(parsed.message);
    expect(parsed.value).not.toHaveProperty("icon");
    expect(EXAMPLE_ACCESSORY_JSON).not.toContain('"icon"');
  });

  it("keeps the effect but warns when no mech can be linked yet", () => {
    const p = plan({ tier: "S", mech: "Nobody", exclusiveEffect: "e" });
    expect(p.patch.exclusiveEffect).toBe("e");
    expect(p.patch).not.toHaveProperty("mechId");
    expect(p.warnings.join(" ")).toContain("until you pick a mech");
  });
});
