import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PublicLayout } from "./PublicLayout";

// Auth now derives from GET /api/me: logged in = 200 with a user, guest = 401.
const authState = vi.hoisted(() => ({ loggedIn: false }));
// What GET /api/latest answers; each test sets what it needs.
const latest = vi.hoisted(() => ({ value: {} as Record<string, string | null> }));

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<p>mechs grid here</p>} />
            {/* dummy child — BuildsPage has its own test file */}
            <Route path="/builds" element={<p>builds here</p>} />
            <Route path="/weapons" element={<p>weapons here</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  authState.loggedIn = false;
  latest.value = {};
  localStorage.clear();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request).url;
    if (url.includes("/api/me")) {
      return authState.loggedIn
        ? new Response(
            JSON.stringify({ id: "u1", name: null, nickname: "BanzaiFun", server: "EU-7", isNew: false }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          )
        : new Response(JSON.stringify({ error: "Login required" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
    }
    if (url.includes("/api/latest")) {
      return new Response(JSON.stringify(latest.value), { headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/api/auth/logout")) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
});

afterEach(() => vi.restoreAllMocks());

describe("PublicLayout", () => {
  it("shows all five section tabs with Mechs active on the home page", () => {
    renderAt("/");
    const nav = screen.getByRole("navigation", { name: "Site sections" });
    for (const label of ["Mechs", "Builds", "Weapons", "Accessories", "Pilots"]) {
      expect(nav).toHaveTextContent(label);
    }
    // Scope to the section-tabs nav — the footer repeats these links too.
    expect(within(nav).getByRole("link", { name: "Mechs" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Builds" })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("mechs grid here")).toBeInTheDocument();
  });

  it("marks the Builds tab active on /builds", () => {
    renderAt("/builds");
    expect(screen.getByText("builds here")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Site sections" });
    expect(within(nav).getByRole("link", { name: "Builds" })).toHaveAttribute("aria-current", "page");
  });

  it("has a Support link in the header and footer but not in the menu tabs", () => {
    renderAt("/");
    const links = screen.getAllByRole("link", { name: /Support/ });
    expect(links).toHaveLength(2);
    for (const l of links) expect(l).toHaveAttribute("href", "/support");
    expect(within(screen.getByRole("navigation", { name: "Footer" })).getByRole("link", { name: /Support/ })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Site sections" })).queryByRole("link", { name: /Support/ })).toBeNull();
  });

  it("has no h1 of its own: each page owns the single h1", () => {
    renderAt("/");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("shows a Log in link to /login when logged out", () => {
    renderAt("/");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });

  it("shows the profile link when logged in; Log out lives on the profile page", async () => {
    authState.loggedIn = true;
    renderAt("/");
    expect(await screen.findByRole("link", { name: "BanzaiFun" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log out" })).toBeNull();
  });

  const tabs = () => within(screen.getByRole("navigation", { name: "Site sections" }));

  it("marks a tab with something new until it is visited", async () => {
    latest.value = { weapons: new Date().toISOString(), builds: null, pilots: "2020-01-01T00:00:00Z" };
    renderAt("/builds");
    expect(await tabs().findByRole("link", { name: "Weapons new items" })).toBeInTheDocument();
    // added long ago: no mark
    expect(tabs().getByRole("link", { name: "Pilots" })).toBeInTheDocument();

    await userEvent.click(tabs().getByRole("link", { name: "Weapons new items" }));
    expect(tabs().getByRole("link", { name: "Weapons" })).toBeInTheDocument();
    await userEvent.click(tabs().getByRole("link", { name: "Builds" }));
    expect(tabs().getByRole("link", { name: "Weapons" })).toBeInTheDocument();
  });

  it("marks it again when something newer is added after the visit", async () => {
    localStorage.setItem("seen-sections", JSON.stringify({ mechs: new Date(Date.now() - 60_000).toISOString() }));
    latest.value = { mechs: new Date().toISOString() };
    renderAt("/builds");
    expect(await tabs().findByRole("link", { name: "Mechs new items" })).toBeInTheDocument();
  });
});
