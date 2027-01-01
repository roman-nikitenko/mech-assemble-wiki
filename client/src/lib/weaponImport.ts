// The weapon form's "Import JSON" — the same two steps as mechImport.ts:
// parseWeaponFile (is the file well-formed?) and planWeaponImport (what would it
// change in this form?). Written by mech-lookup's weapon_export.py, or by hand.

import type { MechRank, WeaponInput } from "../api/types";
import type { SkillDraft } from "../admin/skilltree/skillTreeDrafts";
import {
  RANK_UP_SLOTS, check, findByName, imageKeys, imageUrl, isRecord, lines, pad, parseLinks,
  parseSkills, parseSkins, planLinks, planSkins, runParser, text, tierSkillsOf, toDrafts,
  type ImportLink, type ImportSkill, type ImportSkin, type LinkRow, type Named, type ParseResult,
  type SkinDraft,
} from "./kitImport";

export const WEAPON_FORMAT = "mech-assemble-weapon";

const TEXT_FIELDS = ["tier", "type", "description", "linkedEffect", "pilot", "mech", "image", "icon"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

/** A validated file. An absent field means "leave the form as it is". */
export type ParsedWeaponFile = { name: string } & Partial<Record<TextField, string>> & {
  rankUp?: string[];
  skins?: ImportSkin[];
  skills?: ImportSkill[];
  linkedSkills?: ImportLink[];
};

function parse(json: unknown): ParsedWeaponFile {
  check(isRecord(json), "The file must be a JSON object.");
  check(json.format === WEAPON_FORMAT, `This is not a weapon file: "format" must be "${WEAPON_FORMAT}".`);
  const name = text(json.name, "name");
  check(name, "The file needs a weapon name.");

  const value: ParsedWeaponFile = { name };
  for (const field of TEXT_FIELDS) {
    const v = text(json[field], field);
    if (v !== undefined) value[field] = v;
  }
  check(!value.tier || value.tier === "Standard" || value.tier === "S", 'tier must be "Standard" or "S".');

  const rankUp = lines(json.rankUp, "rankUp", RANK_UP_SLOTS);
  if (rankUp?.length) value.rankUp = rankUp;
  value.skins = parseSkins(json.skins);
  value.skills = parseSkills(json.skills);
  value.linkedSkills = parseLinks(json.linkedSkills, "mech");
  return value;
}

export const parseWeaponFile = (json: unknown): ParseResult<ParsedWeaponFile> => runParser(() => parse(json));

export function weaponImageKeys(file: ParsedWeaponFile): string[] {
  return imageKeys([file.image, file.icon, ...(file.skins ?? []).map((s) => s.image)]);
}

export interface WeaponImportContext {
  types: Named[];
  pilots: Named[];
  mechs: Named[];
  /** What the form holds now, so unchanged things keep their id / art. */
  drafts: SkillDraft[];
  skins: SkinDraft[];
}

export interface WeaponImportPlan {
  patch: Partial<WeaponInput>;
  rankUp?: string[];
  skins?: SkinDraft[];
  skillDrafts?: SkillDraft[];
  linkedSkills?: LinkRow[];
  tierSkills: string[];
  warnings: string[];
}

/** `urls` maps an image name to its uploaded url; empty while only previewing. */
export function planWeaponImport(
  file: ParsedWeaponFile,
  ctx: WeaponImportContext,
  urls: Map<string, string> = new Map(),
): WeaponImportPlan {
  const warnings: string[] = [];
  const patch: Partial<WeaponInput> = { name: file.name };

  if (file.tier) patch.tier = file.tier as MechRank;
  if (file.description) patch.description = file.description;
  if (file.linkedEffect) patch.linkedEffect = file.linkedEffect;

  const links = [
    ["type", "typeId", ctx.types],
    ["pilot", "pilotId", ctx.pilots],
    ["mech", "mechId", ctx.mechs],
  ] as const;
  for (const [field, key, items] of links) {
    const name = file[field];
    if (!name) continue;
    const id = findByName(items, name, field, warnings);
    if (id) patch[key] = id;
  }

  const image = imageUrl(file.image, urls);
  if (image) patch.imageUrl = image;
  const icon = imageUrl(file.icon, urls);
  if (icon) patch.iconUrl = icon;

  const plan: WeaponImportPlan = { patch, tierSkills: [], warnings };
  if (file.rankUp) plan.rankUp = pad(file.rankUp, RANK_UP_SLOTS);
  if (file.skins) plan.skins = planSkins(file.skins, ctx.skins, urls);
  if (file.skills) {
    plan.skillDrafts = toDrafts(file.skills, ctx.drafts);
    plan.tierSkills = tierSkillsOf(file.skills);
  }
  if (file.linkedSkills) plan.linkedSkills = planLinks(file.linkedSkills, ctx.mechs, "mech", warnings);
  return plan;
}

/** The hint shown in the dialog. */
export const EXAMPLE_WEAPON_JSON = `{
  "format": "mech-assemble-weapon",
  "name": "Ninja Spikes Gun",
  "tier": "S",
  "type": "Physical",
  "description": "Lay down spreading spikes on the ground",
  "mech": "Shadow Warrior",
  "linkedEffect": "Bonus shown while linked to that mech",
  "rankUp": ["Initial DMG +50%", "[Trigger Lightning] chance increased"],
  "image": "ninja-spikes-gun.png",
  "skins": [{ "name": "Ghost Hand Launcher", "bonuses": ["Initial DMG+25%"], "image": "ghost-hand.png" }],
  "skills": [
    { "name": "Trigger Lightning", "type": "Premium", "appearanceLevel": 5, "initialAtTier": "Turquoise" },
    { "name": "Lightning Paralysis", "type": "Normal", "parent": 0, "description": "Lightning paralyzes" }
  ],
  "linkedSkills": [{ "name": "Link - Spikes", "description": "Shuriken can spawn Spikes", "mech": "Shadow Warrior" }]
}`;
