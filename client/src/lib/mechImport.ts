// Reading a mech JSON file (the mech form's "Import JSON"). Two pure steps:
//   parseMechFile  — is the file well-formed? (same limits the server applies)
//   planMechImport — what would it change in THIS form? (names -> ids, skills -> editor rows)
// Nothing here talks to the server: the import only fills the form, and the
// admin still presses Save. The file is written by the mech-lookup skill's
// mech_export.py, or by hand.

import type { MechInput, MechRank, QualityTier, SkillNodeType } from "../api/types";
import { QUALITY_TIERS } from "../api/types";
import type { SkillDraft } from "../admin/skilltree/skillTreeDrafts";
import { imageKey } from "./eventsImport";

export const MECH_FORMAT = "mech-assemble-mech";

const RANK_UP_SLOTS = 7;
const STAR_SLOTS = 5;

const TEXT_FIELDS = [
  "rank", "type", "epithet", "specialBonus", "lore",
  "pilot", "weapon", "accessory", "image", "icon", "cardSkillIcon",
] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export interface ImportSkill {
  name: string;
  description: string;
  type: SkillNodeType;
  appearanceLevel: number;
  /** Index of an EARLIER skill in the list; null = root. */
  parent: number | null;
  repeatable: boolean;
  initialAtTier: QualityTier | null;
}

export interface ImportSkin {
  name: string;
  bonuses: string[];
  image: string | null;
}

/** A validated file. An absent field means "leave the form as it is". */
export type ParsedMechFile = { name: string } & Partial<Record<TextField, string>> & {
  traits?: string[];
  rankUp?: string[];
  skins?: ImportSkin[];
  skills?: ImportSkill[];
  linkedSkills?: { name: string; description: string; weapon: string | null }[];
};

export type ParseMechResult = { ok: true; value: ParsedMechFile } | { ok: false; message: string };

// Thrown inside the parser only, so each check can stay a single line.
class Invalid extends Error {}
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Invalid(message);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Optional text: absent, null and blank all mean "not given". */
function text(v: unknown, label: string): string | undefined {
  if (v === undefined || v === null) return undefined;
  check(typeof v === "string", `${label} must be text.`);
  return v.trim() || undefined;
}

function list(v: unknown, label: string): unknown[] | undefined {
  if (v === undefined || v === null) return undefined;
  check(Array.isArray(v), `${label} must be a list.`);
  return v;
}

/** A list of lines where POSITION matters, so blanks are kept. */
function lines(v: unknown, label: string, max: number): string[] | undefined {
  const items = list(v, label);
  if (!items) return undefined;
  check(items.length <= max, `${label} takes at most ${max} lines.`);
  return items.map((item) => text(item, label) ?? "");
}

function parseSkill(raw: unknown, i: number): ImportSkill {
  const label = `Skill #${i + 1}`;
  check(isRecord(raw), `${label} must be an object.`);
  const type = raw.type as SkillNodeType;
  check(["Normal", "Premium", "Core"].includes(type), `${label}: type must be Normal, Premium or Core.`);
  const name = type === "Core" ? "" : (text(raw.name, `${label} name`) ?? "");
  check(type === "Core" || name, `${label} needs a name.`);
  const level = raw.appearanceLevel ?? 1;
  check(
    typeof level === "number" && Number.isInteger(level) && level >= 1 && level <= 10,
    `${label}: appearanceLevel must be a whole number from 1 to 10.`,
  );
  const parent = raw.parent ?? null;
  check(
    parent === null || (typeof parent === "number" && Number.isInteger(parent) && parent >= 0 && parent < i),
    `${label}: parent must be the index of an earlier skill.`,
  );
  const tier = raw.initialAtTier ?? null;
  check(
    tier === null || QUALITY_TIERS.includes(tier as QualityTier),
    `${label}: initialAtTier must be one of ${QUALITY_TIERS.join(", ")}.`,
  );
  return {
    name,
    description: text(raw.description, `${label} description`) ?? "",
    type,
    appearanceLevel: level,
    parent,
    repeatable: type === "Normal" && raw.repeatable === true,
    initialAtTier: tier as QualityTier | null,
  };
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

  const skins = list(json.skins, "skins");
  if (skins?.length) {
    value.skins = skins.map((raw, i) => {
      check(isRecord(raw), `Skin #${i + 1} must be an object.`);
      const skinName = text(raw.name, `Skin #${i + 1} name`);
      check(skinName, `Skin #${i + 1} needs a name.`);
      return {
        name: skinName,
        bonuses: lines(raw.bonuses, `Skin #${i + 1} bonuses`, STAR_SLOTS) ?? [],
        image: text(raw.image, `Skin #${i + 1} image`) ?? null,
      };
    });
  }

  const skills = list(json.skills, "skills");
  if (skills?.length) value.skills = skills.map(parseSkill);

  const linked = list(json.linkedSkills, "linkedSkills");
  if (linked?.length) {
    value.linkedSkills = linked.map((raw, i) => {
      const label = `Linked skill #${i + 1}`;
      check(isRecord(raw), `${label} must be an object.`);
      const skillName = text(raw.name, `${label} name`);
      const weapon = text(raw.weapon, `${label} weapon`) ?? null;
      check(skillName, `${label} needs a name.`);
      return { name: skillName, description: text(raw.description, `${label} description`) ?? "", weapon };
    });
  }
  return value;
}

export function parseMechFile(json: unknown): ParseMechResult {
  try {
    return { ok: true, value: parse(json) };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, message: err.message };
    throw err;
  }
}

// ---------------------------------------------------------------- planning ---

const isUploadUrl = (ref: string) => ref.startsWith("/uploads/");

/** The image names the file refers to (a finished /uploads/ url needs no file). */
export function mechImageKeys(file: ParsedMechFile): string[] {
  const refs = [file.image, file.icon, file.cardSkillIcon, ...(file.skins ?? []).map((s) => s.image)];
  const keys = refs.map((r) => (r && !isUploadUrl(r) ? imageKey(r) : null));
  return [...new Set(keys.filter((k): k is string => k !== null))];
}

type Named = { id: string; name: string };
export type SkinDraft = { name: string; bonuses: string[]; imageUrl: string | null };

export interface ImportContext {
  types: Named[];
  pilots: Named[];
  weapons: Named[];
  accessories: Named[];
  /** What the form holds now, so unchanged things keep their id / art. */
  drafts: SkillDraft[];
  skins: SkinDraft[];
}

export interface MechImportPlan {
  patch: Partial<MechInput>;
  rankUp?: string[];
  skins?: SkinDraft[];
  skillDrafts?: SkillDraft[];
  linkedSkills?: { name: string; description: string; partnerId: string }[];
  /** "Turquoise: Focused Shot" — shown so the admin can check them. */
  tierSkills: string[];
  warnings: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const pad = (items: string[], size: number) => [...items, ...Array<string>(size).fill("")].slice(0, size);
const signature = (s: { type: SkillNodeType; name: string; description: string }) =>
  JSON.stringify([s.type, s.name.trim(), s.description.trim()]);

/** The skill editor requires depth-first order (a row's children follow it). */
function toDrafts(skills: ImportSkill[], existing: SkillDraft[]): SkillDraft[] {
  // Builds point at skill ids, so an unchanged skill must keep its old one.
  const oldKeys = new Map<string, string[]>();
  for (const d of existing) {
    oldKeys.set(signature(d), [...(oldKeys.get(signature(d)) ?? []), d.key]);
  }

  const out: SkillDraft[] = [];
  const walk = (parent: number | null, parentKey: string | null) => {
    skills.forEach((skill, i) => {
      if (skill.parent !== parent) return;
      const { parent: _parent, ...fields } = skill;
      const key = oldKeys.get(signature(skill))?.shift() ?? crypto.randomUUID();
      out.push({ ...fields, key, parentKey, expanded: false });
      walk(i, key);
    });
  };
  walk(null, null);
  return out;
}

/** `urls` maps an image name to its uploaded url; empty while only previewing. */
export function planMechImport(
  file: ParsedMechFile,
  ctx: ImportContext,
  urls: Map<string, string> = new Map(),
): MechImportPlan {
  const warnings: string[] = [];
  const patch: Partial<MechInput> = { name: file.name };

  // Names only ever match existing records — an import never creates one.
  const find = (items: Named[], name: string, kind: string) => {
    const hit = items.find((item) => same(item.name, name));
    if (!hit) warnings.push(`No ${kind} called "${name}" on the site yet — not filled in.`);
    return hit?.id;
  };
  const url = (ref: string | null | undefined) => {
    if (!ref) return null;
    return isUploadUrl(ref) ? ref : (urls.get(imageKey(ref) ?? "") ?? null);
  };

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
    const id = find(items, name, field);
    if (id) patch[key] = id;
  }

  const images = [
    ["image", "imageUrl"],
    ["icon", "iconUrl"],
    ["cardSkillIcon", "cardSkillIconUrl"],
  ] as const;
  for (const [field, key] of images) {
    const found = url(file[field]);
    if (found) patch[key] = found;
  }

  const plan: MechImportPlan = { patch, tierSkills: [], warnings };
  if (file.rankUp) plan.rankUp = pad(file.rankUp, RANK_UP_SLOTS);
  if (file.skins) {
    plan.skins = file.skins.map((skin) => ({
      name: skin.name,
      bonuses: pad(skin.bonuses, STAR_SLOTS),
      imageUrl: url(skin.image) ?? ctx.skins.find((s) => same(s.name, skin.name))?.imageUrl ?? null,
    }));
  }
  if (file.skills) {
    plan.skillDrafts = toDrafts(file.skills, ctx.drafts);
    plan.tierSkills = file.skills
      .filter((s) => s.initialAtTier)
      .map((s) => `${s.initialAtTier}: ${s.name || s.description}`);
  }
  if (file.linkedSkills) {
    // The row is kept even without a usable weapon, so its text isn't lost. The
    // form only saves rows that have one, hence the warning.
    plan.linkedSkills = file.linkedSkills.map((l) => {
      const partnerId = ctx.weapons.find((w) => l.weapon && same(w.name, l.weapon))?.id ?? "";
      if (!partnerId) {
        const why = l.weapon ? `needs "${l.weapon}", which is not on the site yet` : "has no weapon";
        warnings.push(`Linked skill "${l.name}" ${why}. Pick a weapon before saving, or it is not saved.`);
      }
      return { name: l.name, description: l.description, partnerId };
    });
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
  ]
}`;
