import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { JsonImportPage } from "./JsonImportPage";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

const file = (body: unknown) => new File([JSON.stringify(body)], "f.json", { type: "application/json" });

function setup() {
  const writes: string[] = [];
  const rows: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    if (init?.method) {
      writes.push(`${init.method} ${url.slice(url.indexOf("/api/"))}`);
      rows.push({ id: "a1", name: "Aegis", tier: "S", rankUpPreview: [] });
      return Promise.resolve(json({ id: "a1" }));
    }
    return Promise.resolve(json(url.includes("/api/aircraft") ? rows : []));
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <JsonImportPage />
    </QueryClientProvider>,
  );
  return { writes, user: userEvent.setup() };
}

afterEach(() => vi.restoreAllMocks());

describe("JSON Import page", () => {
  it("previews without writing, then imports on request", async () => {
    const { writes, user } = setup();
    await user.upload(
      screen.getByLabelText("JSON files"),
      file({ format: "mech-assemble-data", aircraft: [{ name: "Aegis", tier: "S" }] }),
    );
    expect(await screen.findByText("Aegis")).toBeInTheDocument();
    expect(screen.getByText("create")).toBeInTheDocument();
    expect(writes).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Import 1 record" }));
    expect(await screen.findByText(/1 created, 0 updated/)).toBeInTheDocument();
    expect(writes).toEqual(["POST /api/aircraft", "PUT /api/aircraft/a1"]);
  });

  it("explains a bad file and offers nothing to import", async () => {
    const { user } = setup();
    await user.upload(screen.getByLabelText("JSON files"), file({ format: "nope" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("mech-assemble-data");
    expect(screen.queryByRole("button", { name: /^Import \d/ })).not.toBeInTheDocument();
  });
});
