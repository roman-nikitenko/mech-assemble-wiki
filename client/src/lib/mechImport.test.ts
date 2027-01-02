import { describe, expect, it } from "vitest";
import type { SkillDraft } from "../admin/skilltree/skillTreeDrafts";
import {
  EXAMPLE_MECH_JSON,
  MECH_FORMAT,
  mechImageKeys,
  parseMechFile,
  planMechImport,
  type ImportContext,
} from "./mechImport";

const file = (extra: Record<string, unknown> = {}) => ({ format: MECH_FORMAT, name: "Shadow Warrior", ...extra });
const ok = (extra: Record<string, unknown> = {}) => {
  const result = parseMechFile(file(extra));
  if (!result.ok) throw new Error(result.message);
  return result.value;
};
const fail = (json: unknown) => {
  const result = parseMechFile(json);
  if (result.ok) throw new Error("expected the file to be rejected");
  return result.message;
};

const ctx: ImportContext = {
  types: [{ id: "t1", name: "Physical" }],
  pilots: [{ id: "p1", name: "Winnie" }],
  weapons: [{ id: "w1", name: "Ghost Dart" }],
  accessories: [{ id: "a1", name: "Bone Wings" }],
  drafts: [],
  skins: [],
};

const skill = (name: string, extra: Record<string, unknown> = {}) => ({ name, type: "Normal", ...extra });

describe("parseMechFile", () => {
  it("accepts its own example", () => {
    expect(parseMechFile(JSON.parse(EXAMPLE_MECH_JSON)).ok).toBe(true);
  });

  it.each([
    ["not an object", [1]],
    ["another format", { format: "mech-assemble-events", name: "x" }],
    ["no name", { format: MECH_FORMAT }],
    ["unknown rank", file({ rank: "SSS" })],
    ["8 rank-up lines", file({ rankUp: Array(8).fill("x") })],
    ["6 skin bonuses", file({ skins: [{ name: "a", bonuses: Array(6).fill("x") }] })],
    ["a skin without a name", file({ skins: [{ bonuses: [] }] })],
    ["a skill type that does not exist", file({ skills: [skill("a", { type: "Epic" })] })],
    ["a nameless Normal skill", file({ skills: [{ type: "Normal" }] })],
    ["appearance level 11", file({ skills: [skill("a", { appearanceLevel: 11 })] })],
    ["a parent that is not earlier", file({ skills: [skill("a", { parent: 0 })] })],
    ["an unknown tier", file({ skills: [skill("a", { initialAtTier: "Pink" })] })],
    ["a linked skill without a name", file({ linkedSkills: [{ weapon: "Ghost Dart" }] })],
    ["a non-text field", file({ lore: 5 })],
  ])("rejects %s", (_label, json) => {
    expect(fail(json)).not.toBe("");
  });
});

describe("planMechImport", () => {
  it("leaves out what the file does not mention", () => {
    const plan = planMechImport(ok({ epithet: null }), ctx);
    expect(plan.patch).toEqual({ name: "Shadow Warrior" });
    expect(plan.rankUp).toBeUndefined();
    expect(plan.skins).toBeUndefined();
    expect(plan.skillDrafts).toBeUndefined();
    expect(plan.linkedSkills).toBeUndefined();
  });

  it("matches catalog names case-insensitively", () => {
    const plan = planMechImport(
      ok({ rank: "S", type: "physical", pilot: "WINNIE", weapon: "ghost dart", accessory: "bone wings" }),
      ctx,
    );
    expect(plan.patch).toMatchObject({ rank: "S", typeId: "t1", pilotId: "p1", weaponId: "w1", accessoryId: "a1" });
    expect(plan.warnings).toEqual([]);
  });

  it("warns about unknown names and leaves those fields alone", () => {
    const plan = planMechImport(ok({ type: "Plasma", weapon: "Nope" }), ctx);
    expect(plan.patch).not.toHaveProperty("typeId");
    expect(plan.patch).not.toHaveProperty("weaponId");
    expect(plan.warnings.join(" ")).toContain("Plasma");
    expect(plan.warnings.join(" ")).toContain("Nope");
  });

  it("pads rank-up lines and skin bonuses to their fixed slots", () => {
    const plan = planMechImport(ok({ rankUp: ["a"], skins: [{ name: "Oni", bonuses: ["x"] }] }), ctx);
    expect(plan.rankUp).toEqual(["a", "", "", "", "", "", ""]);
    expect(plan.skins).toEqual([{ name: "Oni", bonuses: ["x", "", "", "", ""], imageUrl: null }]);
  });

  it("orders skills depth-first and links parents", () => {
    const plan = planMechImport(
      ok({ skills: [skill("A"), skill("B"), skill("A child", { parent: 0 })] }),
      ctx,
    );
    const drafts = plan.skillDrafts!;
    expect(drafts.map((d) => d.name)).toEqual(["A", "A child", "B"]);
    expect(drafts[1].parentKey).toBe(drafts[0].key);
    expect(drafts[2].parentKey).toBeNull();
  });

  it("forces Core names blank and repeatable off outside Normal", () => {
    const plan = planMechImport(
      ok({
        skills: [
          { name: "ignored", type: "Core", description: "d" },
          skill("P", { type: "Premium", repeatable: true }),
        ],
      }),
      ctx,
    );
    expect(plan.skillDrafts![0].name).toBe("");
    expect(plan.skillDrafts![1].repeatable).toBe(false);
  });

  it("lists the skills given from a tier", () => {
    const plan = planMechImport(ok({ skills: [skill("Focused Shot", { initialAtTier: "Turquoise" })] }), ctx);
    expect(plan.skillDrafts![0].initialAtTier).toBe("Turquoise");
    expect(plan.tierSkills).toEqual(["Turquoise: Focused Shot"]);
  });

  it("keeps the id of a skill that did not change, each id only once", () => {
    const existing: SkillDraft = {
      key: "old-id",
      parentKey: null,
      name: "DMG Boost",
      description: "DMG +60%",
      appearanceLevel: 1,
      type: "Normal",
      expanded: false,
      repeatable: true,
      initialAtTier: null,
    };
    const same = skill("DMG Boost", { description: "DMG +60%" });
    const plan = planMechImport(ok({ skills: [same, same, skill("New")] }), { ...ctx, drafts: [existing] });
    const keys = plan.skillDrafts!.map((d) => d.key);
    expect(keys[0]).toBe("old-id");
    expect(new Set(keys).size).toBe(3);
  });

  it("maps linked skills to weapon ids and warns about unknown weapons", () => {
    const plan = planMechImport(
      ok({
        linkedSkills: [
          { name: "Link A", weapon: "Ghost Dart" },
          { name: "Link B", weapon: "Missing" },
        ],
      }),
      ctx,
    );
    // An unknown weapon keeps the row, so the admin only has to pick one.
    expect(plan.linkedSkills).toEqual([
      { name: "Link A", description: "", partnerId: "w1" },
      { name: "Link B", description: "", partnerId: "" },
    ]);
    expect(plan.warnings.join(" ")).toContain("Link B");
  });

  it("fills a linked skill that names no weapon, and says it needs one", () => {
    const plan = planMechImport(ok({ linkedSkills: [{ name: "Link C", description: "d" }] }), ctx);
    expect(plan.linkedSkills).toEqual([{ name: "Link C", description: "d", partnerId: "" }]);
    expect(plan.warnings.join(" ")).toContain('"Link C" has no weapon');
  });

  it("shows a linked skill in the example", () => {
    const result = parseMechFile(JSON.parse(EXAMPLE_MECH_JSON));
    expect(result.ok && result.value.linkedSkills?.length).toBe(1);
  });

  it("uses uploaded urls for images and keeps a skin's old art when none is supplied", () => {
    const parsed = ok({
      image: "art/shadow.png",
      // Retired keys from older files: ignored, not an error.
      icon: "old-icon.png",
      cardSkillIcon: "old-card.png",
      skins: [{ name: "Oni" }, { name: "New", image: "new.png" }],
    });
    expect(mechImageKeys(parsed)).toEqual(["shadow", "new"]);

    const plan = planMechImport(
      parsed,
      { ...ctx, skins: [{ name: "Oni", bonuses: [], imageUrl: "/uploads/oni.webp" }] },
      new Map([["shadow", "/uploads/shadow.webp"]]),
    );
    expect(plan.patch.imageUrl).toBe("/uploads/shadow.webp");
    expect(plan.patch).not.toHaveProperty("iconUrl");
    expect(plan.skins!.map((s) => s.imageUrl)).toEqual(["/uploads/oni.webp", null]);
  });
});

describe("awakening in a mech file", () => {
  const levels = [{ n: 1, live: true, big: { attr: ["HP +5%"], skill: "Blessing" }, nodes: [{ icon: "UI_Attr_hp", mech: "HP +15%" }] }];

  it("reads the same levels the awakening page imports", () => {
    const plan = planMechImport(ok({ rank: "S", awakening: levels }), ctx);
    expect(plan.awakening).toHaveLength(1);
    expect(plan.awakening![0]).toMatchObject({ level: 1, isLive: true, coreAttr: ["HP +5%"], coreSkill: "Blessing" });
    expect(plan.awakening![0].nodes[0]).toMatchObject({ position: 1, mechStat: "HP +15%" });
  });

  it("also takes the exporter's whole {lv} object", () => {
    expect(ok({ awakening: { name: "x", lv: levels } }).awakening).toHaveLength(1);
  });

  it.each([
    ["level 7", [{ n: 7, nodes: [] }]],
    ["six nodes", [{ n: 1, nodes: Array(6).fill({}) }]],
    ["a level twice", [{ n: 1 }, { n: 1 }]],
    ["a node that is not an object", [{ n: 1, nodes: [null] }]],
  ])("rejects %s", (_label, awakening) => {
    expect(fail(file({ awakening }))).not.toBe("");
  });

  it("is left out, with a warning, for a Standard mech", () => {
    const plan = planMechImport(ok({ awakening: levels }), { ...ctx, rank: "Standard" });
    expect(plan.awakening).toBeUndefined();
    expect(plan.warnings.join(" ")).toContain("S mechs");
  });
});
