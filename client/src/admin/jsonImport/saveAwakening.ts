import { fetchJson, sendJson } from "../../api/client";
import type { AwakeningLevel } from "../../api/types";
import type { ImportedLevel } from "../awakening/awakeningImport";
import { mergeLevels } from "../awakening/awakeningLevels";

/** Lays imported levels over the saved tree and stores all six. */
export async function saveAwakening(mechId: string, imported: ImportedLevel[]): Promise<void> {
  const path = `/api/awakening/mechs/${mechId}`;
  const saved = await fetchJson<AwakeningLevel[]>(path);
  await sendJson(path, "PUT", { levels: mergeLevels(saved, imported) });
}
