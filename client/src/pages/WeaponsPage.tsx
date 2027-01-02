import { useState } from "react";
import { useTypes, useWeapons } from "../api/client";
import type { MechRank } from "../api/types";
import { FilterBar } from "../components/FilterBar";
import { ArtCard } from "../components/ArtCard";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { ErrorPanel } from "../components/ErrorPanel";
import { Seo } from "../components/Seo";
import { sortNewestFirst } from "../lib/sortNewestFirst";

export function WeaponsPage() {
  const { data, isPending, isError, refetch } = useWeapons();
  const types = useTypes();
  const [typeIds, setTypeIds] = useState<string[]>([]);
  const [tiers, setTiers] = useState<MechRank[]>([]);
  const [search, setSearch] = useState("");

  const toggle = <T,>(value: T, list: T[], set: (v: T[]) => void) =>
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const query = search.trim().toLowerCase();
  const visible = sortNewestFirst(data ?? []).filter((w) => {
    const typeOk = typeIds.length === 0 || (w.type != null && typeIds.includes(w.type.id));
    const tierOk = tiers.length === 0 || tiers.includes(w.tier);
    const searchOk =
      !query ||
      w.name.toLowerCase().includes(query) ||
      (w.description ?? "").toLowerCase().includes(query);
    return typeOk && tierOk && searchOk;
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      {/* The one page heading (the header logo is not an h1); visually hidden because the filters already head the page. */}
      <h1 className="sr-only">Weapons</h1>
      <Seo
        title="Weapons — Mech Assemble Wiki"
        description="Browse every weapon in Mech Assemble: Zombie Swarm — tiers, stats, skill trees, skins, and the mechs they belong to."
        path="/weapons"
      />
      <FilterBar
        types={types.data ?? []}
        selectedTypeIds={typeIds}
        selectedRanks={tiers}
        search={search}
        onToggleType={(id) => toggle(id, typeIds, setTypeIds)}
        onToggleRank={(t) => toggle(t, tiers, setTiers)}
        onSearchChange={setSearch}
        onClear={() => {
          setTypeIds([]);
          setTiers([]);
        }}
        rankGroupLabel="tier"
        searchPlaceholder="Search weapons..."
      />
      {isPending ? (
        <LoadingSkeleton variant="cards" />
      ) : isError ? (
        <ErrorPanel onRetry={() => refetch()} />
      ) : (data ?? []).length === 0 ? (
        <p className="mt-8 text-center text-ink-dim">No weapons recorded yet.</p>
      ) : visible.length === 0 ? (
        <p className="mt-8 text-center text-ink-dim">No weapons match.</p>
      ) : (
        <div className="mt-4 grid  gap-3 grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {visible.map((w) => (
            <ArtCard
              key={w.id}
              to={`/weapons/${w.slug ?? w.id}`}
              name={w.name}
              imageUrl={w.imageUrl}
              createdAt={w.createdAt}
              rank={w.tier}
              type={w.type}
              fallback="⚔️"
            />
          ))}
        </div>
      )}
    </main>
  );
}
