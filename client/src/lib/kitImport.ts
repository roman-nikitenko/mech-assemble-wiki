// What the mech and weapon JSON importers have in common: field checks, skins,
// skills -> editor rows, linked skills and image names. Pure functions only.

import type { QualityTier, SkillNodeType } from "../api/types";
import { QUALITY_TIERS } from "../api/types";
import type { SkillDraft } from "../admin/skilltree/skillTreeDrafts";
import { imageKey } from "./eventsImport";

export const RANK_UP_SLOTS = 7;
export const STAR_SLOTS = 5;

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

export interface ImportLink {
  name: string;
  description: string;
  /** Name of the mech (on a weapon) or weapon (on a mech) it is paired with. */
  partner: string | null;
}

export type Named = { id: string; name: string };
export type SkinDraft = { name: string; bonuses: string[]; imageUrl: string | null };
export type LinkRow = { name: string; description: string; partnerId: string };

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

// Thrown inside the parsers only, so each check can stay a single line.
class Invalid extends Error {}
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Invalid(message);
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Optional text: absent, null and blank all mean "not given". */
export function text(v: unknown, label: string): string | undefined {
  if (v === undefined || v === null) return undefined;
  check(typeof v === "string", `${label} must be text.`);
  return v.trim() || undefined;
}

export function list(v: unknown, label: string): unknown[] | undefined {
  if (v === undefined || v === null) return undefined;
  check(Array.isArray(v), `${label} must be a list.`);
  return v;
}

/** A list of lines where POSITION matters, so blanks are kept. */
export function lines(v: unknown, label: string, max: number): string[] | undefined {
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

export function parseSkins(raw: unknown): ImportSkin[] | undefined {
  const skins = list(raw, "skins");
  if (!skins?.length) return undefined;
  return skins.map((item, i) => {
    check(isRecord(item), `Skin #${i + 1} must be an object.`);
    const name = text(item.name, `Skin #${i + 1} name`);
    check(name, `Skin #${i + 1} needs a name.`);
    return {
      name,
      bonuses: lines(item.bonuses, `Skin #${i + 1} bonuses`, STAR_SLOTS) ?? [],
      image: text(item.image, `Skin #${i + 1} image`) ?? null,
    };
  });
}

export function parseSkills(raw: unknown): ImportSkill[] | undefined {
  const skills = list(raw, "skills");
  return skills?.length ? skills.map(parseSkill) : undefined;
}

/** `partnerKey` is the field naming the partner: "weapon" or "mech". */
export function parseLinks(raw: unknown, partnerKey: "weapon" | "mech"): ImportLink[] | undefined {
  const linked = list(raw, "linkedSkills");
  if (!linked?.length) return undefined;
  return linked.map((item, i) => {
    const label = `Linked skill #${i + 1}`;
    check(isRecord(item), `${label} must be an object.`);
    const name = text(item.name, `${label} name`);
    check(name, `${label} needs a name.`);
    return {
      name,
      description: text(item.description, `${label} description`) ?? "",
      partner: text(item[partnerKey], `${label} ${partnerKey}`) ?? null,
    };
  });
}

/** Runs a parser and turns its failed checks into a message. */
export function runParser<T>(parse: () => T): ParseResult<T> {
  try {
    return { ok: true, value: parse() };
  } catch (err) {
    if (err instanceof Invalid) return { ok: false, message: err.message };
    throw err;
  }
}

// ---------------------------------------------------------------- planning ---

const isUploadUrl = (ref: string) => ref.startsWith("/uploads/");

/** The names of the image files a list of references needs. */
export function imageKeys(refs: (string | null | undefined)[]): string[] {
  const keys = refs.map((r) => (r && !isUploadUrl(r) ? imageKey(r) : null));
  return [...new Set(keys.filter((k): k is string => k !== null))];
}

/** The url for a reference, or null while its file has not been uploaded. */
export function imageUrl(ref: string | null | undefined, urls: Map<string, string>): string | null {
  if (!ref) return null;
  return isUploadUrl(ref) ? ref : (urls.get(imageKey(ref) ?? "") ?? null);
}

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const pad = (items: string[], size: number) => [...items, ...Array<string>(size).fill("")].slice(0, size);
const signature = (s: { type: SkillNodeType; name: string; description: string }) =>
  JSON.stringify([s.type, s.name.trim(), s.description.trim()]);

/** The skill editor requires depth-first order (a row's children follow it). */
export function toDrafts(skills: ImportSkill[], existing: SkillDraft[]): SkillDraft[] {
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


// Names only ever match existing records — an import never creates one.
export function findByName(items: Named[], name: string, kind: string, warnings: string[]): string | undefined {
  const hit = items.find((item) => same(item.name, name));
  if (!hit) warnings.push(`No ${kind} called "${name}" on the site yet — not filled in.`);
  return hit?.id;
}

export function planSkins(skins: ImportSkin[], current: SkinDraft[], urls: Map<string, string>): SkinDraft[] {
  return skins.map((skin) => ({
    name: skin.name,
    bonuses: pad(skin.bonuses, STAR_SLOTS),
    // No new file: a skin of the same name keeps the art it already has.
    imageUrl: imageUrl(skin.image, urls) ?? current.find((s) => same(s.name, skin.name))?.imageUrl ?? null,
  }));
}

// A row is kept even without a usable partner, so its text isn't lost. The
// form only saves rows that have one, hence the warning.
export function planLinks(links: ImportLink[], partners: Named[], kind: string, warnings: string[]): LinkRow[] {
  return links.map((l) => {
    const partnerId = partners.find((p) => l.partner && same(p.name, l.partner))?.id ?? "";
    if (!partnerId) {
      const why = l.partner ? `needs "${l.partner}", which is not on the site yet` : `has no ${kind}`;
      warnings.push(`Linked skill "${l.name}" ${why}. Pick a ${kind} before saving, or it is not saved.`);
    }
    return { name: l.name, description: l.description, partnerId };
  });
}

export const tierSkillsOf = (skills: ImportSkill[]) =>
  skills.filter((s) => s.initialAtTier).map((s) => `${s.initialAtTier}: ${s.name || s.description}`);

export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** The dialog's one-line description of a mech or weapon file. */
export const kitSummary = (f: { skills?: unknown[]; skins?: unknown[]; linkedSkills?: unknown[]; awakening?: unknown[] }) =>
  [
    count(f.skills?.length ?? 0, "skill"),
    count(f.skins?.length ?? 0, "skin"),
    count(f.linkedSkills?.length ?? 0, "linked skill"),
    ...(f.awakening ? [count(f.awakening.length, "awakening level")] : []),
  ].join(", ");
