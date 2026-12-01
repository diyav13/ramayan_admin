"use client";

type RelationshipPortraitProps = {
  name: string;
  imageUrl: string | null | undefined;
  /** Focus (selected) person is slightly larger. */
  size?: "xs" | "sm" | "md" | "lg";
  selected?: boolean;
  className?: string;
};

const SIZE = {
  xs: { wrap: "size-12", img: "size-9", initial: "text-xs" },
  sm: { wrap: "size-14", img: "size-10", initial: "text-sm" },
  md: { wrap: "size-16", img: "size-12", initial: "text-base" },
  lg: { wrap: "size-[4.75rem]", img: "size-14", initial: "text-lg" },
} as const;

/**
 * Circular portrait with the Figma gold frame overlay.
 * Compact sizes keep the admin preview viewport-friendly.
 */
export function RelationshipPortrait({
  name,
  imageUrl,
  size = "md",
  selected = false,
  className = "",
}: RelationshipPortraitProps) {
  const dims = SIZE[size];
  const initial = name.trim().charAt(0).toUpperCase() || "?";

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
