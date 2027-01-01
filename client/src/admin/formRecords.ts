// Saved record -> what the admin form holds -> what Save sends. The forms and the
// bulk JSON import both go through these, so an import can't save a record
// differently from pressing Save. Every PUT replaces the WHOLE record, which is
// why an update always starts from the current one.

import type {
  AccessoryAttribute, AccessoryInput, AccessorySummary, Aircraft, AircraftInput, Drone, DroneInput, MechDetail, MechInput,
  Pilot, PilotInput, WeaponInput, WeaponSummary,
} from "../api/types";
import type { LinkRow, SkinDraft } from "../lib/kitImport";
import { draftsFromNodes, serializeDrafts, type SkillDraft } from "./skilltree/skillTreeDrafts";

/** Pad (or cut) a stored list to the form's fixed number of slots. */
const slots = (items: string[], size: number) => [...items, ...Array<string>(size).fill("")].slice(0, size);

// Incomplete linked rows (no name or no partner) are not saved.
const linkPayload = (rows: LinkRow[]) =>
  rows
    .filter((l) => l.name.trim() !== "" && l.partnerId !== "")
    .map((l) => ({ name: l.name.trim(), description: l.description.trim() || null, partnerId: l.partnerId }));

// ---- mech ----------------------------------------------------------------

export interface MechState {
  form: MechInput;
  rankUp: string[]; // 7 positional slots
  skins: SkinDraft[];
  skillDrafts: SkillDraft[];
  linkedSkills: LinkRow[];
}

export function mechState(m: MechDetail): MechState {
  return {
    form: {
      name: m.name,
      slug: m.slug ?? "",
      epithet: m.epithet,
      typeId: m.type?.id ?? null,
      rank: m.rank,
      specialBonus: m.specialBonus,
      lore: m.lore,
      imageUrl: m.imageUrl,
      iconUrl: m.iconUrl,
      cardSkillIconUrl: m.cardSkillIconUrl,
      ssViewerUrl: m.ssViewerUrl,
      traitNames: m.traits.map((t) => t.trait.name),
      pilotId: m.pilot?.id ?? null,
      weaponId: m.weapon?.id ?? null,
      accessoryId: m.accessory?.id ?? null,
    },
    rankUp: slots(m.rankUpPreview, 7),
    // Stars are stored sparsely ({star, perk}) — spread into 5 positional slots.
    skins: m.skins.map((s) => {
      const bonuses = ["", "", "", "", ""];
      for (const st of s.stars) {
        if (st.star >= 1 && st.star <= 5) bonuses[st.star - 1] = st.perk;
      }
      return { name: s.name, bonuses, imageUrl: s.imageUrl };
    }),
    skillDrafts: draftsFromNodes(m.skillNodes),
    // Linked skills come back as gated nodes on the mech (linkedWeaponId set).
    linkedSkills: m.skillNodes
      .filter((n) => n.linkedWeaponId)
      .map((n) => ({ name: n.name ?? "", description: n.description ?? "", partnerId: n.linkedWeaponId! })),
  };
}

export function mechPayload(s: MechState): MechInput {
  return {
    ...s.form,
    // A non-S mech can't keep a pilot or 3D view — clear them if rank was switched.
    pilotId: s.form.rank === "S" ? s.form.pilotId : null,
    ssViewerUrl: s.form.rank === "S" ? s.form.ssViewerUrl : null,
    rankUpPreview: s.rankUp,
    // Bonuses go positionally (blanks included) — the server keeps ★ numbers by index.
    skins: s.skins.map((k) => ({ name: k.name.trim(), bonuses: k.bonuses, imageUrl: k.imageUrl })),
    skills: serializeDrafts(s.skillDrafts),
    linkedSkills: linkPayload(s.linkedSkills),
  };
}

// ---- weapon --------------------------------------------------------------

export interface WeaponState {
  form: WeaponInput;
  rankUp: string[];
  skins: SkinDraft[];
  skillDrafts: SkillDraft[];
  linkedSkills: LinkRow[];
}

export function weaponState(w: WeaponSummary): WeaponState {
  return {
    form: {
      name: w.name,
      slug: w.slug ?? "",
      description: w.description,
      linkedEffect: w.linkedEffect,
      tier: w.tier,
      typeId: w.type?.id ?? null,
      mechId: w.mech?.id ?? null,
      pilotId: w.pilot?.id ?? null,
      imageUrl: w.imageUrl,
      iconUrl: w.iconUrl,
    },
    rankUp: slots(w.rankUpPreview, 7),
    skins: w.weaponSkins.map((s) => ({ name: s.name, bonuses: slots(s.bonuses, 5), imageUrl: s.imageUrl })),
    skillDrafts: draftsFromNodes(w.skillNodes),
    linkedSkills: w.skillNodes
      .filter((n) => n.linkedMechId)
      .map((n) => ({ name: n.name ?? "", description: n.description ?? "", partnerId: n.linkedMechId! })),
  };
}

export function weaponPayload(s: WeaponState): WeaponInput {
  return {
    ...s.form,
    rankUpPreview: s.rankUp.filter((r) => r.trim() !== ""),
    skins: s.skins.map((k) => ({
      name: k.name.trim(),
      bonuses: k.bonuses.filter((b) => b.trim() !== ""),
      imageUrl: k.imageUrl,
    })),
    skills: serializeDrafts(s.skillDrafts),
    linkedSkills: linkPayload(s.linkedSkills),
  };
}

// ---- pilot, accessory, aircraft -------------------------------------------

export interface PilotState {
  form: PilotInput;
  bonuses: string[];
}

export function pilotState(p: Pilot): PilotState {
  return {
    form: {
      name: p.name,
      unlockBoost: p.unlockBoost,
      relationshipBonus: p.relationshipBonus,
      iconUrl: p.iconUrl,
      backgroundUrl: p.backgroundUrl,
      mechId: p.mech?.id ?? null,
      weaponId: p.weapon?.id ?? null,
    },
    bonuses: slots(p.bonusPerLevel, 4),
  };
}

export const pilotPayload = (s: PilotState): PilotInput => ({
  ...s.form,
  bonusPerLevel: s.bonuses.filter((b) => b.trim() !== ""),
});

export interface AccessoryState {
  form: AccessoryInput;
  attrs: AccessoryAttribute[]; // always two row-drafts
}

export function accessoryState(a: AccessorySummary): AccessoryState {
  return {
    form: {
      name: a.name,
      tier: a.tier,
      mechId: a.mech?.id ?? null,
      exclusiveEffect: a.exclusiveEffect,
      imageUrl: a.imageUrl,
      iconUrl: a.iconUrl,
    },
    attrs: [a.attributes[0] ?? { name: "", value: "" }, a.attributes[1] ?? { name: "", value: "" }],
  };
}

export const accessoryPayload = (s: AccessoryState): AccessoryInput => ({
  ...s.form,
  // only the visible rows travel; the API drops blank-name rows
  attributes: s.attrs.slice(0, s.form.tier === "S" ? 2 : 1),
});

export interface AircraftState {
  form: AircraftInput;
  rankUp: string[];
}

export function aircraftState(a: Aircraft): AircraftState {
  return {
    form: {
      name: a.name,
      description: a.description,
      imageUrl: a.imageUrl,
      tier: a.tier,
      hp: a.hp,
      atk: a.atk,
      def: a.def,
      specialBonus: a.specialBonus,
      rankUpPreview: a.rankUpPreview,
    },
    rankUp: slots(a.rankUpPreview, 5),
  };
}

export const aircraftPayload = (s: AircraftState): AircraftInput => ({ ...s.form, rankUpPreview: s.rankUp });

export interface DroneState {
  form: DroneInput;
  bonuses: string[]; // 4 rows; the server drops the blank ones
}

export function droneState(d: Drone): DroneState {
  return {
    form: {
      name: d.name,
      iconUrl: d.iconUrl,
      tier: d.tier,
      droneTypeId: d.droneTypeId,
      inheritAttack: d.inheritAttack,
      atk: d.atk,
      hp: d.hp,
      def: d.def,
      previewVideoUrl: d.previewVideoUrl,
      levelUpBonuses: d.levelUpBonuses,
    },
    bonuses: slots(d.levelUpBonuses, 4),
  };
}

export const dronePayload = (s: DroneState): DroneInput => ({ ...s.form, levelUpBonuses: s.bonuses });
