import { useState } from "react";

/** The collapsible "what the file looks like" box, with a copy button. */
export function ExampleJson({ example, hint }: { example: string; hint: string }) {
  const [copyLabel, setCopyLabel] = useState("Copy example");

  async function copy() {
    try {
      // Only available on https and localhost, and the browser may refuse.
      await navigator.clipboard.writeText(example);
      setCopyLabel("Copied ✓");
    } catch {
      setCopyLabel("Copy failed — select the text");
    }
  }

  return (
    <details className="mt-3 rounded-lg border border-edge p-3 text-xs">
      <summary className="cursor-pointer font-semibold">Example of the expected JSON</summary>
      <p className="mt-2 text-ink-dim">{hint}</p>
      <button type="button" onClick={copy} className="mt-2 min-h-11 rounded-lg border border-edge px-4 hover:border-accent/60">
        {copyLabel}
      </button>
      <pre className="mt-2 max-h-64 overflow-auto rounded bg-bg p-2">{example}</pre>
    </details>
  );
}
