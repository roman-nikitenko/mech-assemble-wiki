import { useRef, useState } from "react";
import { uploadImage } from "../../api/client";
import { imageKey } from "../../lib/eventsImport";
import {
  EXAMPLE_MECH_JSON,
  mechImageKeys,
  parseMechFile,
  planMechImport,
  type ImportContext,
  type MechImportPlan,
  type ParseMechResult,
} from "../../lib/mechImport";

// FileReader rather than file.text(): jsdom (the tests) has no Blob.text().
function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Import JSON: choose the file (+ image files) -> preview -> Fill the form.
    Nothing is saved to the mech; only the images are uploaded. */
export function ImportMechDialog({
  context,
  ready,
  onFill,
  onClose,
}: {
  context: ImportContext;
  /** False while the catalogs load: names could not be matched yet. */
  ready: boolean;
  onFill: (plan: MechImportPlan) => void;
  onClose: () => void;
}) {
  const [parsed, setParsed] = useState<ParseMechResult | null>(null);
  const [images, setImages] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [copyLabel, setCopyLabel] = useState("Copy example");
  // Already uploaded in this dialog, so a retry after a failure skips them.
  const uploaded = useRef(new Map<string, string>());

  const supplied = new Map(images.map((f) => [imageKey(f.name) ?? "", f]));
  const file = parsed?.ok ? parsed.value : null;
  const needed = file ? mechImageKeys(file) : [];
  const toUpload = needed.filter((k) => supplied.has(k));
  const missing = needed.filter((k) => !supplied.has(k));
  const preview = file && ready ? planMechImport(file, context) : null;
  const busy = progress !== "";

  async function chooseJson(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0];
    if (!chosen) return;
    setUploadError("");
    try {
      setParsed(parseMechFile(JSON.parse(await readText(chosen))));
    } catch {
      setParsed({ ok: false, message: "That file is not valid JSON." });
    }
  }

  async function copyExample() {
    try {
      // Only available on https and localhost, and the browser may refuse.
      await navigator.clipboard.writeText(EXAMPLE_MECH_JSON);
      setCopyLabel("Copied ✓");
    } catch {
      setCopyLabel("Copy failed — select the text");
    }
  }

  async function fill() {
    if (!file) return;
    setUploadError("");
    try {
      for (const [i, key] of toUpload.entries()) {
        setProgress(`Uploading images ${i + 1}/${toUpload.length}…`);
        if (!uploaded.current.has(key)) uploaded.current.set(key, await uploadImage(supplied.get(key)!));
      }
      onFill(planMechImport(file, context, uploaded.current));
      onClose();
    } catch (err) {
      setProgress("");
      setUploadError((err as Error).message);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Import mech" className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-edge bg-surface p-6">
        <h2 className="text-lg font-bold">Import a mech from JSON</h2>
        <p className="mt-1 text-sm text-ink-dim">
          This only fills the form. Fields the file mentions are replaced (skills, skins and linked skills as a whole);
          the rest stay. Nothing is saved until you press the form's save button.
        </p>

        <details className="mt-3 rounded-lg border border-edge p-3 text-xs">
          <summary className="cursor-pointer font-semibold">Example of the expected JSON</summary>
          <p className="mt-2 text-ink-dim">
            Only <code>name</code> is required. <code>parent</code> is the position (from 0) of an earlier skill. Type,
            pilot, weapon and accessory are matched by name.
          </p>
          <button type="button" onClick={copyExample} className="mt-2 min-h-11 rounded-lg border border-edge px-4 hover:border-accent/60">
            {copyLabel}
          </button>
          <pre className="mt-2 max-h-64 overflow-auto rounded bg-bg p-2">{EXAMPLE_MECH_JSON}</pre>
        </details>

        <label className="mt-4 block text-sm font-semibold" htmlFor="mech-json">Mech JSON file</label>
        <input id="mech-json" type="file" accept=".json,application/json" onChange={chooseJson} disabled={busy} className="mt-1 block w-full text-sm" />

        <label className="mt-3 block text-sm font-semibold" htmlFor="mech-images">Image files</label>
        <input
          id="mech-images" type="file" accept="image/*" multiple disabled={busy}
          onChange={(e) => setImages([...(e.target.files ?? [])])}
          className="mt-1 block w-full text-sm"
        />
        <p className="mt-1 text-xs text-ink-dim">
          Optional, matched by file name. They are uploaded to the media library when you fill the form.
        </p>

        {parsed && !parsed.ok && <p role="alert" className="mt-3 text-sm text-fire">{parsed.message}</p>}

        {preview && file && (
          <div className="mt-3 space-y-2 text-sm">
            <p>
              <b>{file.name}</b>: {count(file.skills?.length ?? 0, "skill")}, {count(file.skins?.length ?? 0, "skin")},{" "}
              {count(file.linkedSkills?.length ?? 0, "linked skill")}
            </p>
            {preview.tierSkills.length > 0 && <p>Given from a quality tier: {preview.tierSkills.join("; ")}</p>}
            {toUpload.length > 0 && <p>Will upload {count(toUpload.length, "image")}.</p>}
            {missing.length > 0 && (
              <p className="text-amber-400">
                Missing images ({missing.length}) — those stay as they are: {missing.join(", ")}
              </p>
            )}
            {preview.warnings.map((w) => <p key={w} className="text-amber-400">{w}</p>)}
          </div>
        )}

        {busy && <p role="status" className="mt-3 text-sm text-ink-dim">{progress}</p>}
        {uploadError && <p role="alert" className="mt-3 text-sm text-fire">{uploadError}</p>}

        <div className="mt-4 flex justify-end gap-2">
          {/* Disabled mid-upload: closing now would still fill the form afterwards. */}
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-lg border border-edge px-4 text-sm disabled:opacity-60">
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || busy}
            onClick={fill}
            className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-bg hover:brightness-110 disabled:opacity-60"
          >
            Fill the form
          </button>
        </div>
      </div>
    </div>
  );
}
