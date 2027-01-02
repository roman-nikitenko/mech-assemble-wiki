import { Link } from "react-router-dom";
import type { MechRank, MechSummary } from "../api/types";
import { imageSrc, srcSet, CARD_SIZES } from "../api/client";
import { TypeBadge } from "./TypeBadge";
import { RankBadge } from "./RankBadge";
import { NewBadge } from "./NewBadge";
import cardBg from "../assets/mecha_story_bg.webp";

const CARD =
  "@container block w-full rounded-xl relative border border-edge bg-surface transition hover:border-accent/60 hover:bg-surface-2 bg-no-repeat bg-cover bg-center after:absolute after:inset-0 after:rounded-xl after:bg-black/30 after:z-0";

type Props = {
  name: string;
  imageUrl: string | null;
  createdAt: string;
  rank: MechRank;
  type: MechSummary["type"];
  /** Shown when there is no picture. */
  fallback: string;
  priority?: boolean;
} & ({ to: string; onClick?: never } | { onClick: () => void; to?: never });

/** The mech / weapon card: art on the hangar backdrop with a name bar. A link on
    the browse pages (`to`), a button in the build picker (`onClick`). */
export function ArtCard({ name, imageUrl, createdAt, rank, type, fallback, priority = false, to, onClick }: Props) {
  const content = (
    <>
      {imageUrl ? (
        <img
          src={imageSrc(imageUrl)}
          srcSet={srcSet(imageUrl)}
          sizes={CARD_SIZES}
          alt={name}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className="h-62 w-full rounded-lg object-contain z-10 relative"
        />
      ) : (
        <div
          // relative z-10 like the <img> branch: the card's ::after scrim is a
          // positioned pseudo-element, so a static placeholder paints UNDER it and
          // renders dimmed next to full-brightness neighbours.
          className="relative z-10 flex h-62 w-full items-center justify-center rounded-lg bg-surface-2 text-3xl"
          aria-hidden
        >
          {fallback}
        </div>
      )}
      <NewBadge createdAt={createdAt} />
      <div className="min-h-12.5 flex items-center overflow-hidden absolute min-w-full bottom-0 rounded-b-xl left-1/2 -translate-x-1/2 z-10 justify-center py-2 gap-2 backdrop-blur-sm bg-black/10">
        {rank !== "Standard" && <RankBadge rank={rank} />}
        <h2 className="font-bold text-[6cqw]">{name}</h2>
        {type && <TypeBadge type={type} />}
      </div>
    </>
  );

  return to !== undefined ? (
    <Link to={to} className={CARD} style={{ backgroundImage: `url(${cardBg})` }}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={CARD} style={{ backgroundImage: `url(${cardBg})` }}>
      {content}
    </button>
  );
}
