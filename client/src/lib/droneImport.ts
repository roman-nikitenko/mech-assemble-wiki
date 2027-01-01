// The drone form's "Import JSON". Same two steps as mechImport.ts. Written by
// mech-lookup's gear_export.py, or by hand.

import type { DroneInput, MechRank } from "../api/types";
import {
  check, findByName, imageKeys, imageUrl, isRecord, lines, pad, runParser, text, type Named, type ParseResult,
} from "./kitImport";

export const DRONE_FORMAT = "mech-assemble-drone";
const BONUS_ROWS = 4;

const TEXT_FIELDS = ["tier", "type", "inheritAttack", "atk", "hp", "def", "icon"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type ParsedDroneFile = { name: string } & Partial<Record<TextField, string>> & { levelUpBonuses?: string[] };

function parse(json: unknown): ParsedDroneFile {
  check(isRecord(json), "The file must be a JSON object.");
  check(json.format === DRONE_FORMAT, `This is not a drone file: "format" must be "${DRONE_FORMAT}".`);
  const name = text(json.name, "name");
  check(name, "The file needs a drone name.");
  const value: ParsedDroneFile = { name };
  for (const field of TEXT_FIELDS) {
    const v = text(json[field], field);
    if (v !== undefined) value[field] = v;
  }
  check(!value.tier || value.tier === "Standard" || value.tier === "S", 'tier must be "Standard" or "S".');
  const bonuses = lines(json.levelUpBonuses, "levelUpBonuses", BONUS_ROWS);
  if (bonuses?.length) value.levelUpBonuses = bonuses;
  return value;
}

export const parseDroneFile = (json: unknown): ParseResult<ParsedDroneFile> => runParser(() => parse(json));

export const droneImageKeys = (file: ParsedDroneFile) => imageKeys([file.icon]);

export interface DroneImportPlan {
  patch: Partial<DroneInput>;
  bonuses?: string[];
  tierSkills: string[];
  warnings: string[];
}

export function planDroneImport(
  file: ParsedDroneFile,
  ctx: { droneTypes: Named[] },
  urls: Map<string, string> = new Map(),
): DroneImportPlan {
  const warnings: string[] = [];
  const patch: Partial<DroneInput> = { name: file.name };
  if (file.tier) patch.tier = file.tier as MechRank;
  if (file.type) {
    const id = findByName(ctx.droneTypes, file.type, "drone type", warnings);
    if (id) patch.droneTypeId = id;
  }
  for (const field of ["inheritAttack", "atk", "hp", "def"] as const) {
    if (file[field]) patch[field] = file[field];
  }
  const icon = imageUrl(file.icon, urls);
  if (icon) patch.iconUrl = icon;

  const plan: DroneImportPlan = { patch, tierSkills: [], warnings };
  if (file.levelUpBonuses) plan.bonuses = pad(file.levelUpBonuses, BONUS_ROWS);
  return plan;
}

export const EXAMPLE_DRONE_JSON = `{
  "format": "mech-assemble-drone",
  "name": "Rocket Drone",
  "tier": "S",
  "type": "Battle",
  "inheritAttack": "82%",
  "atk": "2100",
  "hp": "10.50k",
  "def": "1050",
  "levelUpBonuses": [
    "Fire rockets, prioritizing minions",
    "At the start, fire 2 additional Burst Shots",
    "Instantly kill minions with low HP",
    "DMG +50%"
  ],
  "icon": "rocket-drone.png"
}`;
