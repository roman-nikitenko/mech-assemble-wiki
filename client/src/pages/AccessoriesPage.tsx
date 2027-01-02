import { useState } from "react";
import { Link } from "react-router-dom";
import { imageSrc, srcSet, CARD_SIZES, useAccessories } from "../api/client";
import type { MechRank } from "../api/types";
import { FilterBar } from "../components/FilterBar";
import { RankBadge } from "../components/RankBadge";
import { NewBadge } from "../components/NewBadge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { ErrorPanel } from "../components/ErrorPanel";
import { Seo } from "../components/Seo";
import { sortNewestFirst } from "../lib/sortNewestFirst";
import { Tabs } from "../components/Tabs";
import { AccessorySetsTab } from "./sections/AccessorySetsTab";
import cardBg from "../assets/acessery-card-bg.webp";

const TABS = ["Accessories", "Accessory sets"];

export function AccessoriesPage() {
  const { data, isPending, isError, refetch } = useAccessories();

  const [tab, setTab] = useState(TABS[0]);
  const [tiers, setTiers] = useState<MechRank[]>([]);
  const [attrs, setAttrs] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  const toggleTier = (t: MechRank) =>
    setTiers((list) => (list.includes(t) ? list.filter((v) => v !== t) : [...list, t]));
  const toggleAttr = (name: string) =>
    setAttrs((list) => (list.includes(name) ? list.filter((v) => v !== name) : [...list, name]));

  const attrNames = [
    ...new Set((data ?? []).flatMap((a) => a.attributes.map((at) => at.name))),
  ].sort();

  const query = search.trim().toLowerCase();
  const visible = sortNewestFirst(data ?? []).filter((a) => {
    const tierOk = tiers.length === 0 || tiers.includes(a.tier);
    const attrOk = attrs.length === 0 || a.attributes.some((at) => attrs.includes(at.name));
    const searchOk =
      !query ||
      a.name.toLowerCase().includes(query) ||
      (a.mech?.name ?? "").toLowerCase().includes(query);
    return tierOk && attrOk && searchOk;
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      {/* The one page heading (the header logo is not an h1); visually hidden because the filters already head the page. */}
      <h1 className="sr-only">Accessories</h1>
      <Seo
        title="Accessories — Mech Assemble Wiki"
        description="Every accessory in Mech Assemble: Zombie Swarm — attributes and the exclusive effects unlocked when bound to a mech."
        path="/accessories"
      />
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {tab === "Accessory sets" ? (
        <AccessorySetsTab />
      ) : (
        <>
          <FilterBar
            types={[]}
            selectedTypeIds={[]}
            selectedRanks={tiers}
            search={search}
            onToggleType={() => {}}
            onToggleRank={toggleTier}
            onSearchChange={setSearch}
            onClear={() => {
              setTiers([]);
              setAttrs([]);
            }}
            rankGroupLabel="tier"
            searchPlaceholder="Search accessories or mech..."
            showAttributes
            attributes={attrNames}
            selectedAttributes={attrs}
            onToggleAttribute={toggleAttr}
          />
          {isPending ? (
            <LoadingSkeleton variant="cards" />
          ) : isError ? (
            <ErrorPanel onRetry={() => refetch()} />
          ) : (data ?? []).length === 0 ? (
            <p className="mt-8 text-center text-ink-dim">No accessories recorded yet.</p>
          ) : visible.length === 0 ? (
            <p className="mt-8 text-center text-ink-dim">No accessories match.</p>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visible.map((a) => (
            <div
              key={a.id}
              className=" rounded-xl bg-surface border border-edge"
            >
              <div
                className="aspect-2/1 rounded-t-xl flex items-center justify-center bg-no-repeat bg-center bg-cover relative after:absolute after:rounded-t-2xl after:inset-0 after:bg-black/30 after:z-0" 
                style={{ backgroundImage: `url(${cardBg})` }}
              >
                <NewBadge createdAt={a.createdAt} />
                {a.imageUrl && (
                  <img
                    src={imageSrc(a.imageUrl)}
                    srcSet={srcSet(a.imageUrl)}
                    sizes={CARD_SIZES}
                    alt={a.name}
                    loading="lazy"
                    className="h-24 object-cover z-10"
                  />
                )}
              </div>
              <div className="p-4">

              <div className="flex items-center justify-center gap-2">
                <RankBadge rank={a.tier} />
                <p className="font-bold">{a.name}</p>
              </div>

              {a.attributes.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm [&>li+li]:border-t [&>li+li]:pt-1  [&>li+li]:border-edge">
                  {a.attributes.map((attr, i) => (
                    <li key={i} className="flex justify-between gap-2 ">
                      <span className="text-ink-dim">{attr.name}</span>
                      <span className="font-black">{attr.value}</span>
                    </li>
                  ))}
                </ul>
              )}

              {a.exclusiveEffect && a.mech && (
                <div className="mt-2 flex items-start gap-2">
                  <Link
                    to={`/mechs/${a.mech.slug ?? a.mech.id}`}
                    title={a.mech.name}
                    className="shrink-0 transition hover:brightness-110"
                  >
                    {a.mech.imageUrl ? (
                      <img
                        src={imageSrc(a.mech.imageUrl)}
                        srcSet={srcSet(a.mech.imageUrl)}
                        sizes="40px"
                        alt={a.mech.name}
                        loading="lazy"
                        className="h-10 w-10 rounded-full border border-edge object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-edge text-xs text-accent">
                        {a.mech.name.slice(0, 2)}
                      </span>
                    )}
                  </Link>
                  <p className="min-w-0 text-sm">
                    {a.exclusiveEffect}
                  </p>
                </div>
              )}
              </div>
            </div>
          ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
