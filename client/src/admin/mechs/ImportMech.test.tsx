import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EXAMPLE_MECH_JSON, MECH_FORMAT } from "../../lib/mechImport";
import { MechFormPage } from "./MechFormPage";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function renderForm({ uploadFails = false } = {}) {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = String(input);
    if (url.endsWith("/api/uploads")) {
      return Promise.resolve(uploadFails ? json({ error: "Disk full" }, 500) : json({ url: "/uploads/a.webp" }));
    }
    if (url.includes("/api/types")) return Promise.resolve(json([{ id: "t1", name: "Physical", iconUrl: null }]));
    return Promise.resolve(json([]));
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <MechFormPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetchMock;
}

async function chooseJson(body: unknown) {
  await userEvent.click(await screen.findByRole("button", { name: "Import JSON" }));
  const text = typeof body === "string" ? body : JSON.stringify(body);
  await userEvent.upload(screen.getByLabelText("Mech JSON file"), new File([text], "mech.json", { type: "application/json" }));
}

const mech = {
  format: MECH_FORMAT,
  name: "Shadow Warrior",
  rank: "S",
  type: "Physical",
  weapon: "Nope",
  rankUp: ["Initial DMG +50%"],
  image: "shadow.png",
  skins: [{ name: "Oni", bonuses: ["x"] }],
  skills: [{ name: "Big Shuriken", type: "Premium", initialAtTier: "Turquoise" }],
};

const fill = () => screen.findByRole("button", { name: "Fill the form" });

afterEach(() => vi.restoreAllMocks());

describe("Mech JSON import", () => {
  it("previews, fills the form and saves nothing", async () => {
    const fetchMock = renderForm();
    await chooseJson(mech);

    expect(await screen.findByText(/1 skill, 1 skin/)).toBeInTheDocument();
    expect(screen.getByText(/No weapon called "Nope"/)).toBeInTheDocument();
    expect(screen.getByText(/Turquoise: Big Shuriken/)).toBeInTheDocument();
    expect(screen.getByText(/Missing images.*shadow/)).toBeInTheDocument();

    await userEvent.click(await fill());

    expect(screen.getByLabelText("Name *")).toHaveValue("Shadow Warrior");
    expect(screen.getByLabelText("Rank 1 preview")).toHaveValue("Initial DMG +50%");
    expect(screen.getByLabelText("Skin 1 name")).toHaveValue("Oni");
    expect(screen.getByRole("button", { name: "Rank S" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Type Physical" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  });

  it("uploads the supplied images when filling", async () => {
    const fetchMock = renderForm();
    await chooseJson(mech);
    await userEvent.upload(screen.getByLabelText("Image files"), new File(["x"], "shadow.webp", { type: "image/webp" }));
    await userEvent.click(await fill());

    expect(await screen.findByLabelText("Name *")).toHaveValue("Shadow Warrior");
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/uploads"))).toHaveLength(1);
  });

  it("keeps the dialog open and the form untouched when an upload fails", async () => {
    renderForm({ uploadFails: true });
    await chooseJson(mech);
    await userEvent.upload(screen.getByLabelText("Image files"), new File(["x"], "shadow.png", { type: "image/png" }));
    await userEvent.click(await fill());

    expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
    expect(screen.getByLabelText("Name *")).toHaveValue("");
  });

  it("copies the example JSON to the clipboard", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(await screen.findByRole("button", { name: "Import JSON" }));
    await user.click(screen.getByRole("button", { name: "Copy example" }));

    expect(await screen.findByRole("button", { name: "Copied ✓" })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(EXAMPLE_MECH_JSON);
  });

  it("says so when the browser refuses to copy", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(await screen.findByRole("button", { name: "Import JSON" }));
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    await user.click(screen.getByRole("button", { name: "Copy example" }));

    expect(await screen.findByRole("button", { name: "Copy failed — select the text" })).toBeInTheDocument();
  });

  it("reports a file that is not JSON", async () => {
    renderForm();
    await chooseJson("{ nope");
    expect(await screen.findByRole("alert")).toHaveTextContent("not valid JSON");
    expect(await fill()).toBeDisabled();
  });
});

describe("Mech JSON import: awakening", () => {
  it("is saved only after the mech is, as a full six-level tree", async () => {
    const fetchMock = renderForm();
    fetchMock.mockImplementation((input, init) =>
      Promise.resolve(json(init?.method === "POST" && String(input).endsWith("/api/mechs") ? { id: "m9", name: "A" } : [])),
    );
    const puts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");

    await chooseJson({ format: MECH_FORMAT, name: "A", rank: "S", awakening: [{ n: 1, live: true }] });
    await userEvent.click(await fill());
    expect(screen.getByText(/Awakening from the JSON \(1 level\)/)).toBeInTheDocument();
    expect(puts()).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: /create mech/i }));
    await vi.waitFor(() => expect(puts()).toHaveLength(1));
    expect(String(puts()[0][0])).toContain("/api/awakening/mechs/m9");
    expect(JSON.parse(String(puts()[0][1]?.body)).levels).toHaveLength(6);
  });
});
