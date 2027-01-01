// Reading a mech JSON file (the mech form's "Import JSON"). Two pure steps:
//   parseMechFile  — is the file well-formed? (same limits the server applies)
//   planMechImport — what would it change in THIS form? (names -> ids, skills -> editor rows)
// Nothing here talks to the server: the import only fills the form, and the
// admin still presses Save. The file is written by the mech-lookup skill's
// mech_export.py, or by hand. Shared pieces live in kitImport.ts.

import type { MechInput, MechRank } from "../api/types";
import type { SkillDraft } from "../admin/skilltree/skillTreeDrafts";
import { importCodexMech, type ImportedLevel } from "../admin/awakening/awakeningImport";
import {
  RANK_UP_SLOTS, check, findByName, imageKeys, imageUrl, isRecord, lines, list, pad, parseLinks,
  parseSkills, parseSkins, planLinks, planSkins, runParser, text, tierSkillsOf, toDrafts,
  type ImportLink, type ImportSkill, type ImportSkin, type LinkRow, type Named, type ParseResult,
  type SkinDraft,
} from "./kitImport";

export const MECH_FORMAT = "mech-assemble-mech";

const TEXT_FIELDS = [
  "rank", "type", "epithet", "specialBonus", "lore",
  "pilot", "weapon", "accessory", "image", "icon", "cardSkillIcon",
] as const;
type TextField = (typeof TEXT_FIELDS)[number];

/** A validated file. An absent field means "leave the form as it is". */
export type ParsedMechFile = { name: string } & Partial<Record<TextField, string>> & {
  traits?: string[];
  rankUp?: string[];
  skins?: ImportSkin[];
  skills?: ImportSkill[];
  linkedSkills?: ImportLink[];
  awakening?: ImportedLevel[];
};

/** Awakening levels in the same shape the awakening page imports: the exporter's
    {"lv": [...]} object, or just the list. Checked here, then mapped by the
    page's own importer so the two can't read a file differently. */
function parseAwakening(raw: unknown): ImportedLevel[] | undefined {
  const levels = list(isRecord(raw) ? raw.lv : raw, "awakening");
  if (!levels?.length) return undefined;
  const seen = new Set<unknown>();
  for (const level of levels) {
    check(isRecord(level), "Every awakening level must be an object.");
    check(!seen.has(level.n), `Awakening level ${String(level.n)} appears twice.`);
    seen.add(level.n);
    const nodes = list(level.nodes, "awakening nodes") ?? [];
    check(nodes.length <= 5 && nodes.every(isRecord), "An awakening level has at most 5 nodes, each an object.");
  }
  const mapped = importCodexMech({ lv: levels });
  check(mapped.ok, mapped.ok ? "" : mapped.message);
  return mapped.levels;
}

function parse(json: unknown): ParsedMechFile {
  check(isRecord(json), "The file must be a JSON object.");
  check(json.format === MECH_FORMAT, `This is not a mech file: "format" must be "${MECH_FORMAT}".`);
  const name = text(json.name, "name");
  check(name, "The file needs a mech name.");

  const value: ParsedMechFile = { name };
  for (const field of TEXT_FIELDS) {
    const v = text(json[field], field);
    if (v !== undefined) value[field] = v;
  }
  check(!value.rank || value.rank === "Standard" || value.rank === "S", 'rank must be "Standard" or "S".');

  const traits = list(json.traits, "traits");
  // An empty list is treated as "not given", so it never wipes typed traits.
  if (traits?.length) value.traits = traits.map((t) => text(t, "traits") ?? "").filter(Boolean);

  const rankUp = lines(json.rankUp, "rankUp", RANK_UP_SLOTS);
  if (rankUp?.length) value.rankUp = rankUp;

  value.skins = parseSkins(json.skins);
  value.skills = parseSkills(json.skills);
  value.linkedSkills = parseLinks(json.linkedSkills, "weapon");
  value.awakening = parseAwakening(json.awakening);
  return value;
}

export const parseMechFile = (json: unknown): ParseResult<ParsedMechFile> => runParser(() => parse(json));

// ---------------------------------------------------------------- planning ---

/** The image names the file refers to (a finished /uploads/ url needs no file). */
export function mechImageKeys(file: ParsedMechFile): string[] {
  return imageKeys([file.image, file.icon, file.cardSkillIcon, ...(file.skins ?? []).map((s) => s.image)]);
}

export interface ImportContext {
  types: Named[];
  pilots: Named[];
  weapons: Named[];
  accessories: Named[];
  /** The rank the form has now — awakening exists only for S. */
  rank?: MechRank;
  /** What the form holds now, so unchanged things keep their id / art. */
  drafts: SkillDraft[];
  skins: SkinDraft[];
}

export interface MechImportPlan {
  patch: Partial<MechInput>;
  rankUp?: string[];
  skins?: SkinDraft[];
  skillDrafts?: SkillDraft[];
  linkedSkills?: LinkRow[];
  /** Saved separately from the mech, through the awakening endpoint. */
  awakening?: ImportedLevel[];
  /** "Turquoise: Focused Shot" — shown so the admin can check them. */
  tierSkills: string[];
  warnings: string[];
}

/** `urls` maps an image name to its uploaded url; empty while only previewing. */
export function planMechImport(
  file: ParsedMechFile,
  ctx: ImportContext,
  urls: Map<string, string> = new Map(),
): MechImportPlan {
  const warnings: string[] = [];
  const patch: Partial<MechInput> = { name: file.name };

  if (file.rank) patch.rank = file.rank as MechRank;
  if (file.epithet) patch.epithet = file.epithet;
  if (file.specialBonus) patch.specialBonus = file.specialBonus;
  if (file.lore) patch.lore = file.lore;
  if (file.traits) patch.traitNames = file.traits;

  const links = [
    ["type", "typeId", ctx.types],
    ["pilot", "pilotId", ctx.pilots],
    ["weapon", "weaponId", ctx.weapons],
    ["accessory", "accessoryId", ctx.accessories],
  ] as const;
  for (const [field, key, items] of links) {
    const name = file[field];
    if (!name) continue;
    const id = findByName(items, name, field, warnings);
    if (id) patch[key] = id;
  }

  const images = [
    ["image", "imageUrl"],
    ["icon", "iconUrl"],
    ["cardSkillIcon", "cardSkillIconUrl"],
  ] as const;
  for (const [field, key] of images) {
    const found = imageUrl(file[field], urls);
    if (found) patch[key] = found;
  }

  const plan: MechImportPlan = { patch, tierSkills: [], warnings };
  if (file.rankUp) plan.rankUp = pad(file.rankUp, RANK_UP_SLOTS);
  if (file.skins) plan.skins = planSkins(file.skins, ctx.skins, urls);
  if (file.skills) {
    plan.skillDrafts = toDrafts(file.skills, ctx.drafts);
    plan.tierSkills = tierSkillsOf(file.skills);
  }
  if (file.linkedSkills) plan.linkedSkills = planLinks(file.linkedSkills, ctx.weapons, "weapon", warnings);
  if (file.awakening) {
    if ((patch.rank ?? ctx.rank ?? "Standard") === "S") plan.awakening = file.awakening;
    else warnings.push("Awakening is only for S mechs — it was left out.");
  }
  return plan;
}

/** The hint shown in the dialog. */
export const EXAMPLE_MECH_JSON = `{
  "format": "mech-assemble-mech",
  "name": "Shadow Warrior",
  "rank": "S",
  "type": "Physical",
  "specialBonus": "ATK +10%",
  "weapon": "Ghost Shadow Dart",
  "rankUp": ["Initial DMG +50%", "[Multiple Splits] quantity increased"],
  "image": "shadow-warrior.png",
  "skins": [{ "name": "Oni Samurai", "bonuses": ["Initial DMG +25%"], "image": "oni-samurai.png" }],
  "skills": [
    { "name": "Big Shuriken", "type": "Premium", "appearanceLevel": 3, "initialAtTier": "Turquoise" },
    { "name": "Increased Size", "type": "Normal", "parent": 0, "description": "Size +50%" },
    { "type": "Core", "parent": 0, "description": "Evolve into large Spiral Shuriken" }
  ],
  "linkedSkills": [
    { "name": "Link - Spikes", "description": "Shuriken can spawn Spikes on hit", "weapon": "Ghost Shadow Dart" }
  ],
  "awakening": [
    {
      "n": 1,
      "live": true,
      "big": { "attr": ["HP +5%"], "skill": "Shadow Blessing" },
      "nodes": [{ "icon": "UI_Attr_hp", "mech": "HP +15%" }]
    }
  ]
}`;
