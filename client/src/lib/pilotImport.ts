// The pilot form's "Import JSON". Same two steps as mechImport.ts. Written by
// mech-lookup's gear_export.py, or by hand.

import type { PilotInput } from "../api/types";
import {
  check, findByName, imageKeys, imageUrl, isRecord, lines, pad, runParser, text,
  type Named, type ParseResult,
} from "./kitImport";

export const PILOT_FORMAT = "mech-assemble-pilot";
const LEVELS = 4;

const TEXT_FIELDS = ["unlockBoost", "relationshipBonus", "mech", "weapon", "icon", "background"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type ParsedPilotFile = { name: string } & Partial<Record<TextField, string>> & { bonusPerLevel?: string[] };

function parse(json: unknown): ParsedPilotFile {
  check(isRecord(json), "The file must be a JSON object.");
  check(json.format === PILOT_FORMAT, `This is not a pilot file: "format" must be "${PILOT_FORMAT}".`);
  const name = text(json.name, "name");
  check(name, "The file needs a pilot name.");
  const value: ParsedPilotFile = { name };
  for (const field of TEXT_FIELDS) {
    const v = text(json[field], field);
    if (v !== undefined) value[field] = v;
  }
  check(!value.mech || !value.weapon, "A pilot links to a mech OR a weapon, not both.");
  const bonuses = lines(json.bonusPerLevel, "bonusPerLevel", LEVELS);
  if (bonuses?.length) value.bonusPerLevel = bonuses;
  return value;
}

export const parsePilotFile = (json: unknown): ParseResult<ParsedPilotFile> => runParser(() => parse(json));

export const pilotImageKeys = (file: ParsedPilotFile) => imageKeys([file.icon, file.background]);

export interface PilotImportContext {
  /** S-tier mechs only — the others cannot carry a pilot. */
  mechs: Named[];
  weapons: Named[];
}

export interface PilotImportPlan {
  patch: Partial<PilotInput>;
  bonuses?: string[];
  tierSkills: string[];
  warnings: string[];
}

export function planPilotImport(
  file: ParsedPilotFile,
  ctx: PilotImportContext,
  urls: Map<string, string> = new Map(),
): PilotImportPlan {
  const warnings: string[] = [];
  const patch: Partial<PilotInput> = { name: file.name };
  if (file.unlockBoost) patch.unlockBoost = file.unlockBoost;
  if (file.relationshipBonus) patch.relationshipBonus = file.relationshipBonus;

  // Either/or, like the form's dropdowns: linking one side clears the other.
  if (file.mech) {
    const id = findByName(ctx.mechs, file.mech, "S-tier mech", warnings);
    if (id) Object.assign(patch, { mechId: id, weaponId: null });
  }
  if (file.weapon) {
    const id = findByName(ctx.weapons, file.weapon, "weapon", warnings);
    if (id) Object.assign(patch, { weaponId: id, mechId: null });
  }

  const icon = imageUrl(file.icon, urls);
  if (icon) patch.iconUrl = icon;
  const background = imageUrl(file.background, urls);
  if (background) patch.backgroundUrl = background;

  const plan: PilotImportPlan = { patch, tierSkills: [], warnings };
  if (file.bonusPerLevel) plan.bonuses = pad(file.bonusPerLevel, LEVELS);
  return plan;
}

export const EXAMPLE_PILOT_JSON = `{
  "format": "mech-assemble-pilot",
  "name": "Akira",
  "unlockBoost": "ATK +10%",
  "relationshipBonus": "Every 80 attacks, throw 5 large Shurikens around",
  "bonusPerLevel": ["DMG +30%", "Trigger frequency increased"],
  "mech": "Shadow Warrior",
  "icon": "akira-icon.png",
  "background": "akira-full.png"
}`;
