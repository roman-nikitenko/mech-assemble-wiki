// The accessory form's "Import JSON". Same two steps as mechImport.ts. Written
// by mech-lookup's gear_export.py, or by hand.

import type { AccessoryAttribute, AccessoryInput, MechRank } from "../api/types";
import {
  check, findByName, imageKeys, imageUrl, isRecord, list, runParser, text,
  type Named, type ParseResult,
} from "./kitImport";

export const ACCESSORY_FORMAT = "mech-assemble-accessory";

const TEXT_FIELDS = ["tier", "mech", "exclusiveEffect", "image", "icon"] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type ParsedAccessoryFile = { name: string } & Partial<Record<TextField, string>> & {
  attributes?: AccessoryAttribute[];
};

function parse(json: unknown): ParsedAccessoryFile {
  check(isRecord(json), "The file must be a JSON object.");
  check(json.format === ACCESSORY_FORMAT, `This is not an accessory file: "format" must be "${ACCESSORY_FORMAT}".`);
  const name = text(json.name, "name");
  check(name, "The file needs an accessory name.");
  const value: ParsedAccessoryFile = { name };
  for (const field of TEXT_FIELDS) {
    const v = text(json[field], field);
    if (v !== undefined) value[field] = v;
  }
  check(!value.tier || value.tier === "Standard" || value.tier === "S", 'tier must be "Standard" or "S".');

  const attributes = list(json.attributes, "attributes");
  if (attributes?.length) {
    check(attributes.length <= 2, "An accessory has at most 2 attributes.");
    value.attributes = attributes.map((raw, i) => {
      check(isRecord(raw), `Attribute #${i + 1} must be an object.`);
      const attrName = text(raw.name, `Attribute #${i + 1} name`);
      check(attrName, `Attribute #${i + 1} needs a name.`);
      return { name: attrName, value: text(raw.value, `Attribute #${i + 1} value`) ?? "" };
    });
  }
  return value;
}

export const parseAccessoryFile = (json: unknown): ParseResult<ParsedAccessoryFile> => runParser(() => parse(json));

export const accessoryImageKeys = (file: ParsedAccessoryFile) => imageKeys([file.image, file.icon]);

export interface AccessoryImportContext {
  mechs: Named[];
  /** What the form holds now: the rules depend on the resulting tier and mech. */
  tier: MechRank;
  mechId: string | null;
}

export interface AccessoryImportPlan {
  patch: Partial<AccessoryInput>;
  attributes?: AccessoryAttribute[];
  tierSkills: string[];
  warnings: string[];
}

export function planAccessoryImport(
  file: ParsedAccessoryFile,
  ctx: AccessoryImportContext,
  urls: Map<string, string> = new Map(),
): AccessoryImportPlan {
  const warnings: string[] = [];
  const patch: Partial<AccessoryInput> = { name: file.name };
  const tier = (file.tier as MechRank | undefined) ?? ctx.tier;
  if (file.tier) patch.tier = tier;

  if (tier !== "S") {
    // The same rule the tier buttons apply.
    Object.assign(patch, { mechId: null, exclusiveEffect: null });
    if (file.mech || file.exclusiveEffect) {
      warnings.push("A Standard accessory has no mech or exclusive effect — both were left out.");
    }
  } else {
    const mechId = file.mech ? findByName(ctx.mechs, file.mech, "S-tier mech", warnings) : undefined;
    if (mechId) patch.mechId = mechId;
    if (file.exclusiveEffect) {
      patch.exclusiveEffect = file.exclusiveEffect;
      if (!mechId && !ctx.mechId) {
        warnings.push("The exclusive effect stays hidden, and is not saved, until you pick a mech.");
      }
    }
  }

  const image = imageUrl(file.image, urls);
  if (image) patch.imageUrl = image;
  const icon = imageUrl(file.icon, urls);
  if (icon) patch.iconUrl = icon;

  const plan: AccessoryImportPlan = { patch, tierSkills: [], warnings };
  if (file.attributes) {
    if (tier !== "S" && file.attributes.length > 1) {
      warnings.push("A Standard accessory has one attribute — only the first is saved.");
    }
    // The form always holds two rows; the second only shows on S.
    plan.attributes = [0, 1].map((i) => file.attributes![i] ?? { name: "", value: "" });
  }
  return plan;
}

export const EXAMPLE_ACCESSORY_JSON = `{
  "format": "mech-assemble-accessory",
  "name": "Shadow Mask",
  "tier": "S",
  "mech": "Shadow Warrior",
  "attributes": [
    { "name": "HP", "value": "10%" },
    { "name": "HP", "value": "32.00k" }
  ],
  "exclusiveEffect": "In guild battles, the spiral sword is released every 10 seconds",
  "image": "shadow-mask.png",
  "icon": "shadow-mask-icon.png"
}`;
