// Turning the server's awakening rows into what the editor (and the JSON
// imports) PUT back: always six levels, without ids.

import type { AwakeningLevel, AwakeningNode } from "../../api/types";
import type { ImportedLevel, ImportedNode } from "./awakeningImport";

const LEVELS = [1, 2, 3, 4, 5, 6];

/** A blank level, so all six panels exist even before anything is entered. */
export function emptyLevel(level: number): ImportedLevel {
  return {
    level, isLive: level <= 3, coreAttr: [], coreSkill: null, coreInfo: null,
    coreCd: [], corePower: null, coreLuckyId: null, coreReward: null, coreSkin: null,
    nodes: [],
  };
}

// Strips the server-assigned `id` from a node/level (the PUT body has no ids —
// the server recreates rows on save). Explicit field lists rather than a
// `{ id: _id, ...rest }` destructure: this project lints with oxlint, and
// listing fields keeps every field named ImportedNode/ImportedLevel actually
// expects rather than trusting `...rest` to shed exactly one key.
function nodeFromServer(n: AwakeningNode): ImportedNode {
  return {
    position: n.position,
    icon: n.icon,
    mechStat: n.mechStat,
    enhText: n.enhText,
    enhModes: n.enhModes,
    condEntry: n.condEntry,
    condTargetId: n.condTargetId,
    condThreshold: n.condThreshold,
    condText: n.condText,
    condRaw: n.condRaw,
  };
}

function levelFromServer(row: AwakeningLevel): ImportedLevel {
  return {
    level: row.level,
    isLive: row.isLive,
    coreAttr: row.coreAttr,
    coreSkill: row.coreSkill,
    coreInfo: row.coreInfo,
    coreCd: row.coreCd,
    corePower: row.corePower,
    coreLuckyId: row.coreLuckyId,
    coreReward: row.coreReward,
    coreSkin: row.coreSkin,
    nodes: row.nodes.map(nodeFromServer),
  };
}

export function fromServer(rows: AwakeningLevel[]): ImportedLevel[] {
  return LEVELS.map((n) => {
    const row = rows.find((r) => r.level === n);
    return row ? levelFromServer(row) : emptyLevel(n);
  });
}

/** The saved tree with the imported levels laid over it — a file with only some
    levels must not blank the others. */
export function mergeLevels(saved: AwakeningLevel[], imported: ImportedLevel[]): ImportedLevel[] {
  return fromServer(saved).map((level) => imported.find((i) => i.level === level.level) ?? level);
}
