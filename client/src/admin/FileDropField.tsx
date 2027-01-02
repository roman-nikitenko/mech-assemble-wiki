import { useEffect, useId, useState } from "react";

const KINDS = {
  json: {
    accept: ".json,application/json",
    // By name too: some systems give a dropped .json no type at all.
    allows: (f: File) => f.type === "application/json" || f.name.toLowerCase().endsWith(".json"),
    one: "a JSON file",
    many: "JSON files",
  },
  image: { accept: "image/*", allows: (f: File) => f.type.startsWith("image/"), one: "an image", many: "images" },
};

/** A file field you can drop onto or click — the look of the media uploader,
    but it only hands the files back; the caller decides what to do with them. */
export function FileDropField({
  label,
  kind,
  multiple = false,
  disabled = false,
  hint,
  onFiles,
}: {
  label: string;
  kind: keyof typeof KINDS;
  multiple?: boolean;
  disabled?: boolean;
  hint?: string;
  onFiles: (files: File[]) => void;
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [names, setNames] = useState("");
  const [rejected, setRejected] = useState("");
  const { accept, allows, one, many } = KINDS[kind];

  // A drop that misses the box would make the browser open the file and throw
  // away whatever is filled in on the page.
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);

  function take(list: FileList | File[] | null) {
    const all = Array.from(list ?? []);
    if (disabled || all.length === 0) return;
    // `accept` only limits the file picker, so dropped files are checked here.
    const good = all.filter(allows).slice(0, multiple ? undefined : 1);
    const bad = all.filter((f) => !allows(f));
    setRejected(bad.length > 0 ? `Not ${one}: ${bad.map((f) => f.name).join(", ")}` : "");
    if (good.length === 0) return;
    setNames(good.map((f) => f.name).join(", "));
    onFiles(good);
  }

  return (
    <div className="mt-3">
      <p className="text-sm font-semibold">{label}</p>
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files);
        }}
        className={`mt-1 flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-4 text-center focus-within:border-accent ${
          disabled ? "cursor-default opacity-60" : "cursor-pointer"
        } ${dragging ? "border-accent bg-surface-2" : "border-edge bg-surface hover:border-accent/60"}`}
      >
        <span className="text-sm font-semibold">
          Drop {multiple ? many : one} here, or click to choose
        </span>
        {hint && <span className="text-xs text-ink-dim">{hint}</span>}
        {names && <span className="max-h-20 overflow-y-auto break-all text-sm text-accent">{names}</span>}
        <input
          id={inputId}
          type="file"
          aria-label={label}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            take(e.target.files);
            // reset so choosing the same file again still fires onChange
            e.target.value = "";
          }}
        />
      </label>
      {rejected && <p role="alert" className="mt-1 text-sm text-fire">{rejected}</p>}
    </div>
  );
}
