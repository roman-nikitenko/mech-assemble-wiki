// The "JSON Import" page: one file (or several) creating and updating mechs,
// weapons, pilots, accessories, aircraft and drones. Each entry is read by the same
// parser as the single-record importers, and saved through the same
// record -> payload code as the forms.
//
// It runs in TWO PASSES: first every missing record is created bare, so that in
// the second pass anything can link to anything (a new mech to a new weapon).
// It is not a transaction: a failed record is reported and the rest carry on.
// Running the same file again is safe, because records are matched by name.

import type {
  AccessorySummary, Aircraft, AwakeningLevel, Drone, MechDetail, Pilot, WeaponSummary,
} from "../../api/types";
import { ACCESSORY_FORMAT, accessoryImageKeys, parseAccessoryFile, planAccessoryImport, type ParsedAccessoryFile } from "../../lib/accessoryImport";
import { AIRCRAFT_FORMAT, aircraftImageKeys, parseAircraftFile, planAircraftImport, type ParsedAircraftFile } from "../../lib/aircraftImport";
import { DRONE_FORMAT, droneImageKeys, parseDroneFile, planDroneImport, type ParsedDroneFile } from "../../lib/droneImport";
import { imageKey } from "../../lib/eventsImport";
import type { Named, ParseResult } from "../../lib/kitImport";
import { MECH_FORMAT, mechImageKeys, parseMechFile, planMechImport, type ParsedMechFile } from "../../lib/mechImport";
import { PILOT_FORMAT, parsePilotFile, pilotImageKeys, planPilotImport, type ParsedPilotFile } from "../../lib/pilotImport";
import { WEAPON_FORMAT, parseWeaponFile, planWeaponImport, weaponImageKeys, type ParsedWeaponFile } from "../../lib/weaponImport";
import { mergeLevels } from "../awakening/awakeningLevels";
import {
  accessoryPayload, accessoryState, aircraftPayload, aircraftState, dronePayload, droneState, mechPayload, mechState, pilotPayload, pilotState,
  weaponPayload, weaponState,
} from "../formRecords";

export const BULK_FORMAT = "mech-assemble-data";

export interface BulkData {
  mechs: ParsedMechFile[];
  weapons: ParsedWeaponFile[];
  pilots: ParsedPilotFile[];
  accessories: ParsedAccessoryFile[];
  aircraft: ParsedAircraftFile[];
  drones: ParsedDroneFile[];
}

export interface BulkApi {
  get<T>(path: string): Promise<T>;
  send<T>(path: string, method: "POST" | "PUT", body: unknown): Promise<T>;
  upload(file: File): Promise<string>;
}

type Kind = keyof BulkData;
// Order of work: the things others link to by tier/rank come first.
const KINDS: Kind[] = ["mechs", "weapons", "accessories", "pilots", "aircraft", "drones"];
export const KIND_LABEL: Record<Kind, string> = {
  mechs: "mech", weapons: "weapon", pilots: "pilot", accessories: "accessory", aircraft: "aircraft", drones: "drone",
};

const FORMATS: Record<Kind, string> = {
  mechs: MECH_FORMAT, weapons: WEAPON_FORMAT, pilots: PILOT_FORMAT,
  accessories: ACCESSORY_FORMAT, aircraft: AIRCRAFT_FORMAT, drones: DRONE_FORMAT,
};
const PARSERS: { [K in Kind]: (json: unknown) => ParseResult<BulkData[K][number]> } = {
  mechs: parseMechFile, weapons: parseWeaponFile, pilots: parsePilotFile,
  accessories: parseAccessoryFile, aircraft: parseAircraftFile, drones: parseDroneFile,
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const lower = (s: string) => s.trim().toLowerCase();

/** Each argument is one chosen file's JSON: a bulk file, or a single-record export. */
export function parseBulkFiles(files: unknown[]): ParseResult<BulkData> {
  const data: BulkData = { mechs: [], weapons: [], pilots: [], accessories: [], aircraft: [], drones: [] };

  const add = (kind: Kind, entry: unknown, label: string): string => {
    if (!isRecord(entry)) return `${label} must be an object.`;
    const parsed = PARSERS[kind]({ ...entry, format: FORMATS[kind] });
    if (!parsed.ok) return `${label}${typeof entry.name === "string" ? ` (${entry.name})` : ""}: ${parsed.message}`;
    const name = lower(parsed.value.name);
    if (data[kind].some((e) => lower(e.name) === name)) {
      return `The ${KIND_LABEL[kind]} "${parsed.value.name}" appears twice.`;
    }
    (data[kind] as { name: string }[]).push(parsed.value);
    return "";
  };

  for (const json of files) {
    if (!isRecord(json)) return { ok: false, message: "Each file must be a JSON object." };
    const single = KINDS.find((k) => FORMATS[k] === json.format);
    if (single) {
      const error = add(single, json, KIND_LABEL[single]);
      if (error) return { ok: false, message: error };
      continue;
    }
    if (json.format !== BULK_FORMAT) {
      return { ok: false, message: `"format" must be "${BULK_FORMAT}" (or a single mech, weapon, pilot, accessory, aircraft or drone file).` };
    }
    for (const kind of KINDS) {
      const entries = json[kind] ?? [];
      if (!Array.isArray(entries)) return { ok: false, message: `"${kind}" must be a list.` };
      for (const [i, entry] of entries.entries()) {
        const error = add(kind, entry, `${kind} #${i + 1}`);
        if (error) return { ok: false, message: error };
      }
    }
  }
  if (KINDS.every((k) => data[k].length === 0)) return { ok: false, message: "There is nothing to import in that file." };
  return { ok: true, value: data };
}

export function bulkImageKeys(data: BulkData): string[] {
  return [...new Set([
    ...data.mechs.flatMap(mechImageKeys),
    ...data.weapons.flatMap(weaponImageKeys),
    ...data.pilots.flatMap(pilotImageKeys),
    ...data.accessories.flatMap(accessoryImageKeys),
    ...data.aircraft.flatMap(aircraftImageKeys),
    ...data.drones.flatMap(droneImageKeys),
  ])];
}

// ------------------------------------------------------------- what exists ---

type Row = Named & { rank?: string };
type Catalogs = Record<Kind | "types" | "drone-types", Row[]>;

async function loadCatalogs(api: BulkApi): Promise<Catalogs> {
  const names = ["types", "drone-types", ...KINDS] as const;
  const lists = await Promise.all(names.map((n) => api.get<Row[]>(`/api/${n}`)));
  return Object.fromEntries(names.map((n, i) => [n, [...lists[i]]])) as Catalogs;
}

export interface PreviewRow {
  kind: Kind;
  name: string;
  action: "create" | "update" | "skip";
  warnings: string[];
}

function match(rows: Row[], name: string): Row[] {
  return rows.filter((r) => lower(r.name) === lower(name));
}

const tierOf = (entry: { name: string }, kind: Kind) =>
  kind === "mechs" ? ((entry as ParsedMechFile).rank ?? "Standard") : ((entry as ParsedWeaponFile).tier ?? "Standard");

const sMechs = (c: Catalogs) => c.mechs.filter((m) => m.rank === "S");
const mechContext = (c: Catalogs) => ({
  types: c.types, pilots: c.pilots, weapons: c.weapons, accessories: c.accessories,
});

/** Nothing is written: what WOULD happen, with each entry's warnings. */
export async function previewBulk(data: BulkData, api: BulkApi): Promise<PreviewRow[]> {
  const catalogs = await loadCatalogs(api);
  const rows: PreviewRow[] = [];
  for (const kind of KINDS) {
    for (const entry of data[kind]) {
      const found = match(catalogs[kind], entry.name);
      const action = found.length === 0 ? "create" : found.length === 1 ? "update" : "skip";
      rows.push({ kind, name: entry.name, action, warnings: [] });
      // Pretend it exists, so links between records of this file aren't reported.
      if (action === "create") catalogs[kind].push({ id: `new:${kind}:${entry.name}`, name: entry.name, rank: tierOf(entry, kind) });
    }
  }
  for (const row of rows) {
    if (row.action === "skip") {
      row.warnings.push("Several records have this name, so it is not clear which to update.");
      continue;
    }
    const entry = data[row.kind].find((e) => e.name === row.name)!;
    const existing = match(catalogs[row.kind], row.name)[0];
    const empty = { drafts: [], skins: [] };
    if (row.kind === "mechs") {
      const file = entry as ParsedMechFile;
      row.warnings = planMechImport(file, { ...mechContext(catalogs), ...empty, rank: existing.rank as "S" | "Standard" }).warnings;
    } else if (row.kind === "weapons") {
      row.warnings = planWeaponImport(entry as ParsedWeaponFile, {
        types: catalogs.types, pilots: catalogs.pilots, mechs: catalogs.mechs, ...empty,
      }).warnings;
    } else if (row.kind === "pilots") {
      row.warnings = planPilotImport(entry as ParsedPilotFile, { mechs: sMechs(catalogs), weapons: catalogs.weapons }).warnings;
    } else if (row.kind === "accessories") {
      const record = existing as Partial<AccessorySummary>;
      row.warnings = planAccessoryImport(entry as ParsedAccessoryFile, {
        mechs: sMechs(catalogs), tier: record.tier ?? (entry as ParsedAccessoryFile).tier as "S" ?? "Standard",
        mechId: record.mech?.id ?? null,
      }).warnings;
    } else if (row.kind === "drones") {
      row.warnings = planDroneImport(entry as ParsedDroneFile, { droneTypes: catalogs["drone-types"] }).warnings;
    }
  }
  return rows;
}

// ------------------------------------------------------------------ writing ---

/** The smallest body the server accepts; pass two fills the rest in. */
function bare(kind: Kind, entry: { name: string }) {
  const name = entry.name;
  if (kind === "mechs") return { name, rank: tierOf(entry, kind) };
  if (kind === "weapons" || kind === "accessories") return { name, tier: (entry as ParsedWeaponFile).tier ?? "Standard" };
  if (kind === "drones") return { name, tier: (entry as ParsedDroneFile).tier ?? "Standard", levelUpBonuses: [] };
  if (kind === "aircraft") return { name, tier: (entry as ParsedAircraftFile).tier ?? "Standard", rankUpPreview: [] };
  return { name };
}

/** Reads the record fresh, lays the file on top, saves the whole thing. */
async function update(kind: Kind, id: string, entry: { name: string }, api: BulkApi, c: Catalogs, urls: Map<string, string>) {
  const path = `/api/${kind}/${id}`;
  // Only mechs have a GET by id; the others come from their (fresh) list.
  const fromList = async <T extends { id: string }>() => {
    const record = (await api.get<T[]>(`/api/${kind}`)).find((r) => r.id === id);
    if (!record) throw new Error("The record disappeared during the import.");
    return record;
  };

  if (kind === "mechs") {
    const state = mechState(await api.get<MechDetail>(path));
    const file = entry as ParsedMechFile;
    const plan = planMechImport(
      file, { ...mechContext(c), rank: state.form.rank, drafts: state.skillDrafts, skins: state.skins }, urls,
    );
    await api.send(path, "PUT", mechPayload({
      form: { ...state.form, ...plan.patch },
      rankUp: plan.rankUp ?? state.rankUp,
      skins: plan.skins ?? state.skins,
      skillDrafts: plan.skillDrafts ?? state.skillDrafts,
      linkedSkills: plan.linkedSkills ?? state.linkedSkills,
    }));
    if (plan.awakening) {
      const awakeningPath = `/api/awakening/mechs/${id}`;
      const saved = await api.get<AwakeningLevel[]>(awakeningPath);
      await api.send(awakeningPath, "PUT", { levels: mergeLevels(saved, plan.awakening) });
    }
  } else if (kind === "weapons") {
    const state = weaponState(await fromList<WeaponSummary>());
    const plan = planWeaponImport(
      entry as ParsedWeaponFile,
      { types: c.types, pilots: c.pilots, mechs: c.mechs, drafts: state.skillDrafts, skins: state.skins },
      urls,
    );
    await api.send(path, "PUT", weaponPayload({
      form: { ...state.form, ...plan.patch },
      rankUp: plan.rankUp ?? state.rankUp,
      skins: plan.skins ?? state.skins,
      skillDrafts: plan.skillDrafts ?? state.skillDrafts,
      linkedSkills: plan.linkedSkills ?? state.linkedSkills,
    }));
  } else if (kind === "pilots") {
    const state = pilotState(await fromList<Pilot>());
    const plan = planPilotImport(entry as ParsedPilotFile, { mechs: sMechs(c), weapons: c.weapons }, urls);
    await api.send(path, "PUT", pilotPayload({ form: { ...state.form, ...plan.patch }, bonuses: plan.bonuses ?? state.bonuses }));
  } else if (kind === "accessories") {
    const state = accessoryState(await fromList<AccessorySummary>());
    const plan = planAccessoryImport(
      entry as ParsedAccessoryFile,
      { mechs: sMechs(c), tier: state.form.tier ?? "Standard", mechId: state.form.mechId ?? null },
      urls,
    );
    await api.send(path, "PUT", accessoryPayload({ form: { ...state.form, ...plan.patch }, attrs: plan.attributes ?? state.attrs }));
  } else if (kind === "drones") {
    const state = droneState(await fromList<Drone>());
    const plan = planDroneImport(entry as ParsedDroneFile, { droneTypes: c["drone-types"] }, urls);
    await api.send(path, "PUT", dronePayload({ form: { ...state.form, ...plan.patch }, bonuses: plan.bonuses ?? state.bonuses }));
  } else {
    const state = aircraftState(await fromList<Aircraft>());
    const plan = planAircraftImport(entry as ParsedAircraftFile, urls);
    await api.send(path, "PUT", aircraftPayload({ form: { ...state.form, ...plan.patch }, rankUp: plan.rankUp ?? state.rankUp }));
  }
}

export interface BulkResult {
  created: number;
  updated: number;
  /** "mech Name: why". */
  failed: string[];
}

export async function runBulk(
  data: BulkData,
  api: BulkApi,
  images: File[],
  onProgress: (message: string) => void = () => {},
): Promise<BulkResult> {
  const result: BulkResult = { created: 0, updated: 0, failed: [] };
  const catalogs = await loadCatalogs(api);

  const supplied = new Map(images.map((f) => [imageKey(f.name) ?? "", f]));
  const keys = bulkImageKeys(data).filter((k) => supplied.has(k));
  const urls = new Map<string, string>();
  for (const [i, key] of keys.entries()) {
    onProgress(`Uploading images ${i + 1}/${keys.length}…`);
    try {
      urls.set(key, await api.upload(supplied.get(key)!));
    } catch (err) {
      result.failed.push(`image ${key}: ${(err as Error).message}`);
    }
  }

  // Pass 1: create what is missing.
  const work: { kind: Kind; id: string; entry: { name: string }; isNew: boolean }[] = [];
  for (const kind of KINDS) {
    for (const entry of data[kind]) {
      const found = match(catalogs[kind], entry.name);
      if (found.length > 1) {
        result.failed.push(`${KIND_LABEL[kind]} ${entry.name}: several records have this name.`);
      } else if (found.length === 1) {
        work.push({ kind, id: found[0].id, entry, isNew: false });
      } else {
        onProgress(`Creating ${entry.name}…`);
        try {
          const { id } = await api.send<{ id: string }>(`/api/${kind}`, "POST", bare(kind, entry));
          catalogs[kind].push({ id, name: entry.name, rank: tierOf(entry, kind) });
          work.push({ kind, id, entry, isNew: true });
        } catch (err) {
          result.failed.push(`${KIND_LABEL[kind]} ${entry.name}: ${(err as Error).message}`);
        }
      }
    }
  }

  // A rank the file changes on an existing mech must be known before pilots link to it.
  for (const mech of data.mechs) {
    const row = match(catalogs.mechs, mech.name)[0];
    if (row && mech.rank) row.rank = mech.rank;
  }

  // Pass 2: fill in and link.
  for (const [i, item] of work.entries()) {
    onProgress(`Saving ${i + 1}/${work.length}: ${item.entry.name}…`);
    try {
      await update(item.kind, item.id, item.entry, api, catalogs, urls);
      if (item.isNew) result.created += 1;
      else result.updated += 1;
    } catch (err) {
      result.failed.push(`${KIND_LABEL[item.kind]} ${item.entry.name}: ${(err as Error).message}`);
    }
  }
  return result;
}

export const EXAMPLE_BULK_JSON = `{
  "format": "mech-assemble-data",
  "mechs": [
    {
      "name": "Shadow Warrior",
      "rank": "S",
      "type": "Physical",
      "weapon": "Ninja Spikes Gun",
      "specialBonus": "ATK +10%",
      "rankUp": ["Initial DMG +50%"],
      "skills": [
        { "name": "Big Shuriken", "type": "Premium", "appearanceLevel": 3, "initialAtTier": "Turquoise" },
        { "name": "Increased Size", "type": "Normal", "parent": 0 }
      ],
      "awakening": [
        { "n": 1, "live": true, "big": { "attr": ["HP +5%"] }, "nodes": [{ "mech": "HP +15%" }] }
      ]
    }
  ],
  "weapons": [
    { "name": "Ninja Spikes Gun", "tier": "S", "mech": "Shadow Warrior", "rankUp": ["Initial DMG +50%"] }
  ],
  "pilots": [
    { "name": "Akira", "unlockBoost": "ATK +10%", "mech": "Shadow Warrior" }
  ],
  "accessories": [
    { "name": "Shadow Mask", "tier": "S", "mech": "Shadow Warrior", "attributes": [{ "name": "HP", "value": "10%" }] }
  ],
  "aircraft": [
    { "name": "Aegis Beetle", "tier": "S", "specialBonus": "DEF +10%" }
  ],
  "drones": [
    { "name": "Rocket Drone", "tier": "S", "type": "Battle", "levelUpBonuses": ["Fire rockets"] }
  ]
}`;
