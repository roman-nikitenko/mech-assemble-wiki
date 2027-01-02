import type { MechSummary } from "../api/types";
import { ArtCard } from "./ArtCard";

export function MechCard({ mech, priority = false }: { mech: MechSummary; priority?: boolean }) {
  return (
    <ArtCard
      to={`/mechs/${mech.slug ?? mech.id}`}
      name={mech.name}
      imageUrl={mech.imageUrl}
      createdAt={mech.createdAt}
      rank={mech.rank}
      type={mech.type}
      fallback="🤖"
      priority={priority}
    />
  );
}
