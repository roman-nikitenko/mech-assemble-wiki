import { useRef, useState } from "react";
import { uploadImage } from "../api/client";
import { imageKey } from "../lib/eventsImport";
import { count, type ParseResult } from "../lib/kitImport";

// FileReader rather than file.text(): jsdom (the tests) has no Blob.text().
function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

interface FileSummary {
  name: string;
}

const KINDS = { mech: "a mech", weapon: "a weapon", pilot: "a pilot", accessory: "an accessory", aircraft: "an aircraft" };

/** Import JSON for a mech, weapon, pilot, accessory or aircraft: choose the file (+ image files) ->
    preview -> Fill the form. Nothing is saved; only the images are uploaded. */
export function ImportKitDialog<F extends FileSummary, P extends { tierSkills: string[]; warnings: string[] }>({
  kind,
  example,
  hint,
  summary,
  parse,
  imageKeys,
  plan,
  ready,
  onFill,
  onClose,
}: {
  kind: keyof typeof KINDS;
  example: string;
  /** What is required and which names are matched, under the example. */
  hint: string;
  /** One line about the chosen file, e.g. "3 skills, 1 skin". */
  summary?: (file: F) => string;
  parse: (json: unknown) => ParseResult<F>;
  imageKeys: (file: F) => string[];
  plan: (file: F, urls?: Map<string, string>) => P;
  /** False while the catalogs load: names could not be matched yet. */
  ready: boolean;
  onFill: (plan: P) => void;
  onClose: () => void;
}) {
  const [parsed, setParsed] = useState<ParseResult<F> | null>(null);
  const [images, setImages] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [copyLabel, setCopyLabel] = useState("Copy example");
  // Already uploaded in this dialog, so a retry after a failure skips them.
  const uploaded = useRef(new Map<string, string>());

  const supplied = new Map(images.map((f) => [imageKey(f.name) ?? "", f]));
  const file = parsed?.ok ? parsed.value : null;
  const needed = file ? imageKeys(file) : [];
  const toUpload = needed.filter((k) => supplied.has(k));
  const missing = needed.filter((k) => !supplied.has(k));
  const preview = file && ready ? plan(file) : null;
  const busy = progress !== "";

  async function chooseJson(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0];
    if (!chosen) return;
    setUploadError("");
    try {
      setParsed(parse(JSON.parse(await readText(chosen))));
    } catch {
      setParsed({ ok: false, message: "That file is not valid JSON." });
    }
  }

  async function copyExample() {
    try {
      // Only available on https and localhost, and the browser may refuse.
      await navigator.clipboard.writeText(example);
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
      onFill(plan(file, uploaded.current));
      onClose();
    } catch (err) {
      setProgress("");
      setUploadError((err as Error).message);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={`Import ${kind}`} className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-edge bg-surface p-6">
        <h2 className="text-lg font-bold">Import {KINDS[kind]} from JSON</h2>
        <p className="mt-1 text-sm text-ink-dim">
          This only fills the form. Fields the file mentions are replaced (lists as a whole); the rest stay. Nothing is
          saved until you press the form's save button.
        </p>

        <details className="mt-3 rounded-lg border border-edge p-3 text-xs">
          <summary className="cursor-pointer font-semibold">Example of the expected JSON</summary>
          <p className="mt-2 text-ink-dim">
            {hint}
          </p>
          <button type="button" onClick={copyExample} className="mt-2 min-h-11 rounded-lg border border-edge px-4 hover:border-accent/60">
            {copyLabel}
          </button>
          <pre className="mt-2 max-h-64 overflow-auto rounded bg-bg p-2">{example}</pre>
        </details>

        <label className="mt-4 block text-sm font-semibold" htmlFor="import-json">{kind[0].toUpperCase() + kind.slice(1)} JSON file</label>
        <input id="import-json" type="file" accept=".json,application/json" onChange={chooseJson} disabled={busy} className="mt-1 block w-full text-sm" />

        <label className="mt-3 block text-sm font-semibold" htmlFor="import-images">Image files</label>
        <input
          id="import-images" type="file" accept="image/*" multiple disabled={busy}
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
              <b>{file.name}</b>
              {summary && `: ${summary(file)}`}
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
