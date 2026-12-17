"use client";

type RelationshipPortraitProps = {
  name: string;
  imageUrl: string | null | undefined;
  /**
   * Focus = Rel2 large gold-ring portrait with glow.
   * Card = compact avatar with coloured ring on map nodes.
   */
  size?: "xs" | "sm" | "md" | "lg" | "focus" | "card";
  /** Card avatar ring: family/gold, allies/green, enemies/red. */
  ring?: "gold" | "ally" | "enemy";
  selected?: boolean;
  className?: string;
};

/** Figma Rel2/Avatar — 60 outer ring, portrait inset ~8.33% (50). */
export const CARD_PORTRAIT_PX = 60;

const SIZE = {
  xs: { wrap: "size-12", img: "size-9", initial: "text-xs" },
  sm: { wrap: "size-14", img: "size-10", initial: "text-sm" },
  md: { wrap: "size-16", img: "size-12", initial: "text-base" },
  lg: { wrap: "size-[4.75rem]", img: "size-14", initial: "text-lg" },
} as const;

const RING_SRC = {
  gold: "/relationships/avatar-ring-gold.svg",
  ally: "/relationships/avatar-ring-ally.svg",
  enemy: "/relationships/avatar-ring-enemy.svg",
} as const;

/**
 * Circular portrait — Rel2 focus (glow + gold frame) or Rel2 card avatar.
 */
export function RelationshipPortrait({
  name,
  imageUrl,
  size = "md",
  ring = "gold",
  selected = false,
  className = "",
}: RelationshipPortraitProps) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  if (size === "focus") {
    return (
      <div
        className={`relative size-[170px] shrink-0 ${className}`}
        title={name}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/relationships/focus-glow.svg"
          alt=""
          width={170}
          height={170}
          className="pointer-events-none absolute inset-0 size-full"
          draggable={false}
        />
        <div className="absolute left-[31px] top-[29px] size-[108px] overflow-hidden rounded-full">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt=""
              className="size-full object-cover"
              draggable={false}
            />
          ) : (
            <div
              className="flex size-full items-center justify-center bg-[var(--surface)] text-3xl font-semibold text-[var(--gold)]"
              aria-hidden
            >
              {initial}
            </div>
          )}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/relationships/gold-frame.png"
          alt=""
          width={400}
          height={400}
          className="pointer-events-none absolute left-[10px] top-[8px] size-[150px] object-contain"
          draggable={false}
        />
      </div>
    );
  }

  if (size === "card") {
    return (
      <div
        className={`relative size-[60px] shrink-0 ${className}`}
        title={name}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={RING_SRC[ring]}
          alt=""
          width={CARD_PORTRAIT_PX}
          height={CARD_PORTRAIT_PX}
          className="pointer-events-none absolute inset-0 size-full"
          draggable={false}
        />
        <div className="absolute inset-[8.33%] overflow-hidden rounded-full">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt=""
              className="size-full object-cover"
              draggable={false}
            />
          ) : (
            <div
              className="flex size-full items-center justify-center bg-[#33291a] text-[15px] font-semibold text-[#e8a333]"
              aria-hidden
            >
              {initial}
            </div>
          )}
        </div>
      </div>
    );
  }

  const dims = SIZE[size];

  return (
    <div
      className={`relative shrink-0 ${dims.wrap} ${className}`}
      title={name}
    >
      <div
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full ${dims.img} ${
          selected
            ? "ring-2 ring-[#dd9c3f]/ring-offset-1 ring-offset-[#141414]"
            : "ring-1 ring-[#243d36]/ring-offset-1 ring-offset-[#141414]"
        }`}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt=""
            className="size-full object-cover"
            draggable={false}
          />
        ) : (
          <div
            className={`flex size-full items-center justify-center bg-[var(--surface)] font-semibold text-[var(--gold)] ${dims.initial}`}
            aria-hidden
          >
            {initial}
          </div>
        )}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/relationships/gold-frame.png"
        alt=""
        width={400}
        height={400}
        className="pointer-events-none absolute inset-0 size-full object-contain"
        draggable={false}
      />
    </div>
  );
}
