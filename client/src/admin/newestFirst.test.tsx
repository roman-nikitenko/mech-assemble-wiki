import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminAccessoriesPage } from "./accessories/AdminAccessoriesPage";
import { AccessorySetsTab } from "./accessories/AccessorySetsTab";
import { AdminAircraftPage } from "./aircraft/AdminAircraftPage";
import { AdminChipsPage } from "./chips/AdminChipsPage";
import { AdminDronesPage } from "./drones/AdminDronesPage";
import { AdminEventsPage } from "./events/AdminEventsPage";
import { AchievementsTab } from "./finalRaid/AchievementsTab";
import { ArsenalSetsTab } from "./finalRaid/ArsenalSetsTab";
import { ArsenalTab } from "./finalRaid/ArsenalTab";
import { AdminMechsPage } from "./mechs/AdminMechsPage";
import { AdminModuleQualitiesPage } from "./moduleQualities/AdminModuleQualitiesPage";
import { AdminModulesPage } from "./modules/AdminModulesPage";
import { AdminPilotsPage } from "./pilots/AdminPilotsPage";
import { DroneTypesTab } from "./types/DroneTypesTab";
import { TypesTab } from "./types/TypesTab";
import { AdminWeaponsPage } from "./weapons/AdminWeaponsPage";

// Every field any of the lists reads, so one fixture serves them all.
const row = (id: string, name: string, createdAt: string) => ({
  id, name, createdAt, slug: null, iconUrl: null, imageUrl: null, backgroundUrl: null, tier: "S", rank: "S",
  type: null, traits: [], rankUpPreview: [], skillNodes: [], weaponSkins: [], mech: null, weapon: null, pilot: null,
  attributes: [], bonusPerLevel: [], levelUpBonuses: [], qualities: [], category: "draw", rewards: [],
  otherBackgrounds: [], startDate: id === "old" ? "2030-01-01" : "2020-01-01", endDate: "2030-01-02",
  slot: "Belt", qualityMin: 1, qualityMax: 2, set: null, pieceCount: 0, sortOrder: id === "old" ? 0 : 9,
  accessories: [], bonus: null, effect2Target: "weapon", effect3Target: "weapon", bonuses: [], hp: "1", atk: "1", def: "1",
  featuring: null, minServerDay: null, gameId: null, description: "", exclusiveEffect: null,
});

const PAGES = {
  mechs: AdminMechsPage, weapons: AdminWeaponsPage, accessories: AdminAccessoriesPage, "accessory sets": AccessorySetsTab,
  pilots: AdminPilotsPage, types: TypesTab, "drone types": DroneTypesTab, drones: AdminDronesPage,
  aircraft: AdminAircraftPage, chips: AdminChipsPage, events: AdminEventsPage, modules: AdminModulesPage,
  "module qualities": AdminModuleQualitiesPage, arsenal: ArsenalTab, "arsenal sets": ArsenalSetsTab,
  achievements: AchievementsTab,
};

afterEach(() => vi.restoreAllMocks());

describe("admin lists show the newest first", () => {
  it.each(Object.entries(PAGES))("%s", async (_label, Page) => {
    // The server answers oldest/alphabetical first, so the page has to re-sort.
    const rows = [row("old", "Aaa Older", "2026-01-01T00:00:00Z"), row("new", "Zzz Newer", "2027-01-01T00:00:00Z")];
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(rows), { headers: { "Content-Type": "application/json" } })),
    );
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <Page />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // Only the table: filter dropdowns list names too. The sets editor has no
    // table, and its names sit in inputs.
    await vi.waitFor(() => {
      const names =
        container.querySelector("tbody")?.textContent ??
        [...container.querySelectorAll("input")].map((i) => i.value).join();
      expect(names).toMatch(/Zzz Newer[\s\S]*Aaa Older/);
    });
  });
});
