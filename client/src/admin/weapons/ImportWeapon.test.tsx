import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EXAMPLE_WEAPON_JSON, WEAPON_FORMAT } from "../../lib/weaponImport";
import { WeaponFormPage } from "./WeaponFormPage";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

function renderForm() {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) =>
    Promise.resolve(json(String(input).includes("/api/mechs") ? [{ id: "m1", name: "Shadow Warrior" }] : [])),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <WeaponFormPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => vi.restoreAllMocks());

describe("Weapon JSON import", () => {
  it("fills the form and saves nothing", async () => {
    const user = userEvent.setup();
    const fetchMock = renderForm();
    await user.click(await screen.findByRole("button", { name: "Import JSON" }));
    const body = {
      format: WEAPON_FORMAT,
      name: "Ninja Spikes Gun",
      tier: "S",
      description: "Spikes",
      rankUp: ["Initial DMG +50%"],
      skills: [{ name: "DMG Boost", type: "Normal" }],
      linkedSkills: [{ name: "Link", mech: "Shadow Warrior" }],
    };
    await user.upload(screen.getByLabelText("Weapon JSON file"), new File([JSON.stringify(body)], "w.json", { type: "application/json" }));
    expect(await screen.findByText(/1 skill, 0 skins, 1 linked skill/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fill the form" }));

    expect(screen.getByLabelText("Name *")).toHaveValue("Ninja Spikes Gun");
    expect(screen.getByLabelText("Description")).toHaveValue("Spikes");
    expect(screen.getByLabelText("Rank 1 preview")).toHaveValue("Initial DMG +50%");
    expect(screen.getByLabelText("Linked skill 1 mech")).toHaveValue("m1");
    expect(screen.getByRole("button", { name: "Tier S" })).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  });

  it("copies the weapon example", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(await screen.findByRole("button", { name: "Import JSON" }));
    await user.click(screen.getByRole("button", { name: "Copy example" }));
    expect(await navigator.clipboard.readText()).toBe(EXAMPLE_WEAPON_JSON);
  });
});
