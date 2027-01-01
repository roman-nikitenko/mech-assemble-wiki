import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DroneFormPage } from "./drones/DroneFormPage";
import { AircraftFormPage } from "./aircraft/AircraftFormPage";
import { AccessoryFormPage } from "./accessories/AccessoryFormPage";
import { PilotFormPage } from "./pilots/PilotFormPage";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

async function importInto(page: React.ReactElement, label: string, body: unknown) {
  vi.spyOn(globalThis, "fetch").mockImplementation((input) =>
    Promise.resolve(json(String(input).includes("/api/mechs") ? [{ id: "m1", name: "Shadow Warrior" }] : [])),
  );
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole("button", { name: "Import JSON" }));
  await user.upload(screen.getByLabelText(label), new File([JSON.stringify(body)], "f.json", { type: "application/json" }));
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Fill the form" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Fill the form" }));
}

afterEach(() => vi.restoreAllMocks());

describe("Pilot and accessory JSON import", () => {
  it("fills the pilot form", async () => {
    await importInto(<PilotFormPage />, "Pilot JSON file", {
      format: "mech-assemble-pilot", name: "Akira", unlockBoost: "ATK +10%", bonusPerLevel: ["DMG +30%"], mech: "Shadow Warrior",
    });
    expect(screen.getByLabelText("Name *")).toHaveValue("Akira");
    expect(screen.getByLabelText("Unlock boost")).toHaveValue("ATK +10%");
    expect(screen.getByLabelText("Level 1 bonus")).toHaveValue("DMG +30%");
    expect(screen.getByRole("button", { name: "Linked S-tier mech" })).toHaveTextContent("Shadow Warrior");
  });

  it("fills the aircraft form", async () => {
    await importInto(<AircraftFormPage />, "Aircraft JSON file", {
      format: "mech-assemble-aircraft", name: "Aegis Beetle", tier: "S", hp: "54.00k", rankUp: ["Shield"],
    });
    expect(screen.getByLabelText("Name *")).toHaveValue("Aegis Beetle");
    expect(screen.getByLabelText("HP")).toHaveValue("54.00k");
    expect(screen.getByLabelText("Rank 1 preview")).toHaveValue("Shield");
    expect(screen.getByRole("button", { name: "Tier S" })).toHaveAttribute("aria-pressed", "true");
  });

  it("fills the drone form", async () => {
    await importInto(<DroneFormPage />, "Drone JSON file", {
      format: "mech-assemble-drone", name: "Rocket Drone", tier: "S", atk: "2100", levelUpBonuses: ["Fire rockets"],
    });
    expect(screen.getByLabelText("Name *")).toHaveValue("Rocket Drone");
    expect(screen.getByLabelText("ATK")).toHaveValue("2100");
    expect(screen.getByLabelText("Level 1 bonus")).toHaveValue("Fire rockets");
    expect(screen.getByRole("button", { name: "Tier S" })).toHaveAttribute("aria-pressed", "true");
  });

  it("fills the accessory form", async () => {
    await importInto(<AccessoryFormPage />, "Accessory JSON file", {
      format: "mech-assemble-accessory", name: "Shadow Mask", tier: "S", mech: "Shadow Warrior",
      exclusiveEffect: "Spiral sword", attributes: [{ name: "HP", value: "10%" }, { name: "HP", value: "2600" }],
    });
    expect(screen.getByLabelText("Name *")).toHaveValue("Shadow Mask");
    expect(screen.getByLabelText("Attribute 2 value")).toHaveValue("2600");
    expect(screen.getByLabelText("Exclusive effect")).toHaveValue("Spiral sword");
  });
});
