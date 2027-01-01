import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchJson, sendJson, uploadImage } from "../../api/client";
import { imageKey } from "../../lib/eventsImport";
import { count } from "../../lib/kitImport";
import { ExampleJson } from "../ExampleJson";
import { readText } from "../readText";
import {
  EXAMPLE_BULK_JSON, KIND_LABEL, bulkImageKeys, parseBulkFiles, previewBulk, runBulk,
  type BulkApi, type BulkData, type BulkResult, type PreviewRow,
} from "./bulkImport";

const API: BulkApi = { get: fetchJson, send: sendJson, upload: uploadImage };

const ACTION_STYLE = { create: "text-accent", update: "text-amber-400", skip: "text-fire" };

/** Admin -> JSON Import: choose files, read the preview, press Import. Unlike the
    form importers this one SAVES, so nothing happens before that last press. */
export function JsonImportPage() {
  const queryClient = useQueryClient();
  const [data, setData] = useState<BulkData | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [images, setImages] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<BulkResult | null>(null);

  const supplied = new Set(images.map((f) => imageKey(f.name)));
  const needed = data ? bulkImageKeys(data) : [];
  const missing = needed.filter((k) => !supplied.has(k));
  const writable = rows.filter((r) => r.action !== "skip").length;
  const updates = rows.filter((r) => r.action === "update").length;

  async function chooseJson(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    setData(null);
    setRows([]);
    setResult(null);
    setError("");
    if (files.length === 0) return;
    setBusy("Reading…");
    try {
      const contents = await Promise.all(files.map(async (f) => {
        try {
          return JSON.parse(await readText(f)) as unknown;
        } catch {
          throw new Error(`${f.name} is not valid JSON.`);
        }
      }));
      const parsed = parseBulkFiles(contents);
      if (!parsed.ok) throw new Error(parsed.message);
      setRows(await previewBulk(parsed.value, API));
      setData(parsed.value);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy("");
  }

  async function run() {
    if (!data) return;
    setError("");
    setBusy("Importing…");
    try {
      setResult(await runBulk(data, API, images, setBusy));
      // The preview is now out of date; a second press needs the file chosen again.
      setData(null);
      setRows([]);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy("");
    await queryClient.invalidateQueries();
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-black tracking-tight">JSON Import</h1>
      <p className="mt-1 text-sm text-ink-dim">
        Creates or updates mechs, weapons, pilots, accessories, aircraft and drones, matched by name. Updating keeps what the
        file does not mention; a list it does include (skills, skins…) replaces the whole list. Back up first
        (<code>npm run backup</code> in server/) — there is no undo.
      </p>

      <ExampleJson
        example={EXAMPLE_BULK_JSON}
        hint="Each entry uses the same fields as the form importers; only name is required. A single exported file (mech, weapon…) works too."
      />

      <label className="mt-4 block text-sm font-semibold" htmlFor="bulk-json">JSON files</label>
      <input
        id="bulk-json" type="file" accept=".json,application/json" multiple disabled={busy !== ""}
        onChange={chooseJson} className="mt-1 block w-full text-sm"
      />
      <label className="mt-3 block text-sm font-semibold" htmlFor="bulk-images">Image files</label>
      <input
        id="bulk-images" type="file" accept="image/*" multiple disabled={busy !== ""}
        onChange={(e) => setImages([...(e.target.files ?? [])])} className="mt-1 block w-full text-sm"
      />
      <p className="mt-1 text-xs text-ink-dim">Optional, matched by file name.</p>

      {error && <p role="alert" className="mt-3 text-sm text-fire">{error}</p>}
      {busy && <p role="status" className="mt-3 text-sm text-ink-dim">{busy}</p>}

      {rows.length > 0 && (
        <div className="mt-4 space-y-3 text-sm">
          <ul className="divide-y divide-edge rounded-lg border border-edge">
            {rows.map((row) => (
              <li key={`${row.kind}:${row.name}`} className="px-3 py-2">
                <span className={`mr-2 font-bold uppercase ${ACTION_STYLE[row.action]}`}>{row.action}</span>
                <span className="mr-2 text-ink-dim">{KIND_LABEL[row.kind]}</span>
                <b>{row.name}</b>
                {row.warnings.map((w) => <p key={w} className="text-amber-400">{w}</p>)}
              </li>
            ))}
          </ul>
          {missing.length > 0 && (
            <p className="text-amber-400">
              Missing images ({missing.length}) — those stay as they are: {missing.join(", ")}
            </p>
          )}
          {updates > 0 && <p>{count(updates, "existing record")} will be overwritten with the file's values.</p>}
          <button
            type="button" onClick={run} disabled={busy !== "" || writable === 0}
            className="min-h-11 rounded-lg bg-accent px-6 font-semibold text-bg hover:brightness-110 disabled:opacity-60"
          >
            Import {count(writable, "record")}
          </button>
        </div>
      )}

      {result && (
        <div className="mt-4 rounded-lg border border-edge p-3 text-sm">
          <p role="status">Done: {result.created} created, {result.updated} updated, {result.failed.length} failed.</p>
          {result.failed.map((f) => <p key={f} className="text-fire">{f}</p>)}
          {result.failed.length > 0 && (
            <p className="mt-2 text-ink-dim">Fix the file and run it again: records are matched by name.</p>
          )}
        </div>
      )}
    </div>
  );
}
