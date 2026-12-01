"use client";

import { useMemo } from "react";
import { RelationshipGraphCanvas } from "@/components/relationships/RelationshipGraphCanvas";
import { RelationshipPortrait } from "@/components/relationships/RelationshipPortrait";
import { layoutRelationshipGraph } from "@/lib/relationships/layout";
import type { Character } from "@/types/character";
import type {
  CharacterRelationshipTie,
  RelationshipFilter,
} from "@/types/relationship";

type CharacterLookup = Pick<Character, "id" | "name" | "imageUrl">;

type RelationshipMapPreviewProps = {
  focus: CharacterLookup;
  ties: CharacterRelationshipTie[];
  charactersById: Map<string, CharacterLookup>;
  filter: RelationshipFilter;
  onFilterChange: (filter: RelationshipFilter) => void;
  activeTieId?: string | null;
  onSelectTie?: (tieId: string) => void;
  /** Start adding a branch from this character (opens form in parent). */
  onAddBranchFrom?: (characterId: string) => void;
};

const FILTERS: { value: RelationshipFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "family", label: "Family" },
  { value: "allies", label: "Allies" },
];

/**
 * Branched relationship map — people can hang off the focus character
 * or off any other person already on the map.
 */
export function RelationshipMapPreview({
  focus,
  ties,
  charactersById,
  filter,
  onFilterChange,
  activeTieId = null,
  onSelectTie,
  onAddBranchFrom,
}: RelationshipMapPreviewProps) {
  const visibleTies = useMemo(() => {
    if (filter === "all") return ties;
    return ties.filter(
      (tie) => tie.category === filter || tie.id === activeTieId
    );
  }, [activeTieId, filter, ties]);

  const layout = useMemo(() => {
    const peopleById = new Map(
      [...charactersById.entries()].map(([id, person]) => [
        id,
        {
          id: person.id,
          name: person.name,
          imageUrl: person.imageUrl,
        },
      ])
    );
    return layoutRelationshipGraph({
      focus: {
        id: focus.id,
        name: focus.name,
        imageUrl: focus.imageUrl,
      },
      ties: visibleTies,
      peopleById,
    });
  }, [charactersById, focus, visibleTies]);

  const nodeById = useMemo(() => {
    const map = new Map(layout.nodes.map((node) => [node.characterId, node]));
    return map;
  }, [layout.nodes]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[#494033]/40 bg-gradient-to-b from-[#161616] to-[#040404]">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/5 px-3 py-2 sm:px-4">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#f2c675]">
            Relationship map
          </p>
          <h3 className="truncate text-sm font-semibold text-white">
            {focus.name.trim() || "Character"}’s connections
          </h3>
        </div>

        <div
          className="flex shrink-0 gap-1 rounded-full bg-[#212324] p-0.5"
          role="tablist"
          aria-label="Filter ties"
        >
          {FILTERS.map((chip) => {
            const active = filter === chip.value;
            return (
              <button
                key={chip.value}
                type="button"
                role="tab"
                aria-selected={active}
                data-graph-node
                onClick={() => onFilterChange(chip.value)}
                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition sm:px-3 ${
                  active
                    ? "bg-[#dd9c3f] text-[#101010]"
                    : "text-white/80 hover:text-white"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      <RelationshipGraphCanvas
        key={`${layout.width}x${layout.height}-${layout.nodes.length}-${visibleTies.map((t) => t.id).join(",")}`}
        boardWidth={layout.width}
        boardHeight={layout.height}
      >
        <div
          className="relative"
          style={{ width: layout.width, height: layout.height }}
        >
          <svg
            className="pointer-events-none absolute inset-0"
            width={layout.width}
            height={layout.height}
            aria-hidden
          >
            {layout.edges.map((edge) => {
              const from = nodeById.get(edge.fromCharacterId);
              const to = nodeById.get(edge.toCharacterId);
              if (!from || !to) return null;
              return (
                <path
                  key={`${edge.fromCharacterId}->${edge.toCharacterId}`}
                  d={elbowPath(from.x, from.y, to.x, to.y)}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1.5"
                />
              );
            })}
          </svg>

          {layout.nodes.map((node) => {
            const selected = Boolean(
              node.tieId && activeTieId && node.tieId === activeTieId
            );
            return (
              <div
                key={node.characterId}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
                style={{ left: node.x, top: node.y }}
              >
                <button
                  type="button"
                  data-graph-node
                  onClick={() => {
                    if (node.tieId) onSelectTie?.(node.tieId);
                  }}
                  className={`flex w-[7rem] flex-col items-center rounded-xl p-1.5 transition ${
                    selected
                      ? "bg-[var(--gold)]/10 ring-1 ring-[var(--gold)]/50"
                      : "hover:bg-white/[0.04]"
                  }`}
                >
                  <RelationshipPortrait
                    name={node.name}
                    imageUrl={node.imageUrl}
                    size={node.isFocus ? "lg" : "md"}
                    selected={node.isFocus}
                  />
                  <div className="mt-1.5 w-[6.5rem] text-center">
                    <p className="truncate text-xs font-semibold leading-tight text-white">
                      {node.name}
                    </p>
                    <p className="truncate text-[11px] leading-tight text-white/55">
                      ({node.label})
                    </p>
                  </div>
                </button>

                {onAddBranchFrom ? (
                  <button
                    type="button"
                    data-graph-node
                    title={`Add someone connected to ${node.name}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onAddBranchFrom(node.characterId);
                    }}
                    className="mt-1 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-[var(--gold)] backdrop-blur-sm transition hover:border-[var(--gold)]/40 hover:bg-[var(--gold)]/10"
                  >
                    + Add
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </RelationshipGraphCanvas>

      <div className="flex h-6 shrink-0 items-center gap-2 border-t border-white/5 bg-[#212324]/80 px-2.5 text-[10px] text-[#b3b0a9]">
        <span className="inline-flex size-1.5 rounded-full bg-[#dd9c3f]" />
        Selected
        <span className="ml-1 inline-flex size-1.5 rounded-full bg-[#243d36]" />
        Connected
        <span className="ml-auto font-medium text-[#f2c675]">
          + Add on any person
        </span>
      </div>
    </div>
  );
}

/** Orthogonal connector between two node centers. */
function elbowPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  if (Math.abs(x1 - x2) < 4) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  if (Math.abs(y1 - y2) < 4) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const midY = (y1 + y2) / 2;
  return `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
}
