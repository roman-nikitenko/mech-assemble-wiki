// The aircraft form's "Import JSON". Same two steps as mechImport.ts. Written by
// mech-lookup's gear_export.py, or by hand.

import type { AircraftInput, MechRank } from "../api/types";
import { check, imageKeys, imageUrl, isRecord, lines, pad, runParser, text, type ParseResult } from "./kitImport";

export const AIRCRAFT_FORMAT = "mech-assemble-aircraft";
const RANKS = 5; // Orange -> Mythic

const TEXT_FIELDS = ["tier", "description", "hp", "atk", "def", "specialBonus", "image"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type ParsedAircraftFile = { name: string } & Partial<Record<TextField, string>> & { rankUp?: string[] };

function parse(json: unknown): ParsedAircraftFile {
  check(isRecord(json), "The file must be a JSON object.");
  check(json.format === AIRCRAFT_FORMAT, `This is not an aircraft file: "format" must be "${AIRCRAFT_FORMAT}".`);
  const name = text(json.name, "name");
  check(name, "The file needs an aircraft name.");
  const value: ParsedAircraftFile = { name };
  for (const field of TEXT_FIELDS) {
    const v = text(json[field], field);
    if (v !== undefined) value[field] = v;
  }
  check(!value.tier || value.tier === "Standard" || value.tier === "S", 'tier must be "Standard" or "S".');
  const rankUp = lines(json.rankUp, "rankUp", RANKS);
  if (rankUp?.length) value.rankUp = rankUp;
  return value;
}

export const parseAircraftFile = (json: unknown): ParseResult<ParsedAircraftFile> => runParser(() => parse(json));

export const aircraftImageKeys = (file: ParsedAircraftFile) => imageKeys([file.image]);

export interface AircraftImportPlan {
  patch: Partial<AircraftInput>;
  rankUp?: string[];
  tierSkills: string[];
  warnings: string[];
}

/** No names to match: an aircraft links to nothing else on the site. */
export function planAircraftImport(
  file: ParsedAircraftFile,
  urls: Map<string, string> = new Map(),
): AircraftImportPlan {
  const patch: Partial<AircraftInput> = { name: file.name };
  if (file.tier) patch.tier = file.tier as MechRank;
  for (const field of ["description", "hp", "atk", "def", "specialBonus"] as const) {
    if (file[field]) patch[field] = file[field];
  }
  const image = imageUrl(file.image, urls);
  if (image) patch.imageUrl = image;

  const plan: AircraftImportPlan = { patch, tierSkills: [], warnings: [] };
  if (file.rankUp) plan.rankUp = pad(file.rankUp, RANKS);
  return plan;
}

export const EXAMPLE_AIRCRAFT_JSON = `{
  "format": "mech-assemble-aircraft",
  "name": "Aegis Beetle",
  "tier": "S",
  "hp": "54.00k",
  "atk": "12.00k",
  "def": "3.00k",
  "specialBonus": "DEF +10%",
  "description": "Its shell channels energy into the shields",
  "rankUp": ["Every 8s, each allied Mech gains a shield", "Shield strength increases to 10%"],
  "image": "aegis-beetle.png"
}`;
