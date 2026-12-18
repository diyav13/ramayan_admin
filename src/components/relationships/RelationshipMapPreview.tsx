"use client";

import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { AlliancesMap } from "@/components/relationships/AlliancesMap";
import { RelationshipGraphCanvas } from "@/components/relationships/RelationshipGraphCanvas";
import { RelationshipPortrait } from "@/components/relationships/RelationshipPortrait";
import { ALLIANCE_COLORS } from "@/lib/relationships/alliance-layout";
import {
  CONNECTOR_ANCHOR,
  CONNECTOR_STROKE,
  CONNECTOR_STROKE_ACTIVE,
  biasFromPerpendicularDrag,
  connectorBetweenNodes,
  portraitCenter,
} from "@/lib/relationships/connectors";
import {
  boardScale,
  clampCurveBias,
  clampOffset,
  roundCoord,
} from "@/lib/relationships/geometry";
import {
  layoutRelationshipGraph,
  type LaidOutNode,
  type LayoutPerson,
} from "@/lib/relationships/layout";
import { MAP_TYPE } from "@/lib/relationships/typography";
import type { Character } from "@/types/character";
import type {
  CharacterRelationshipTie,
  RelationshipCategory,
  RelationshipFilter,
} from "@/types/relationship";

type CharacterLookup = Pick<
  Character,
  "id" | "name" | "imageUrl" | "title" | "description"
>;

export type NodePositionPatch = {
  characterId: string;
  tieId: string | null;
  offsetX: number;
  offsetY: number;
};

type RelationshipMapPreviewProps = {
  focus: CharacterLookup;
  ties: CharacterRelationshipTie[];
  charactersById: Map<string, CharacterLookup>;
  filter: RelationshipFilter;
  onFilterChange: (filter: RelationshipFilter) => void;
  activeTieId?: string | null;
  focusOffsetX?: number;
  focusOffsetY?: number;
  /** Line under the main character's name on the map. */
  focusShortDescription?: string;
  onSelectTie?: (tieId: string) => void;
  onCurveBiasChange?: (tieId: string, curveBias: number) => void;
  /** Fired when the curve handle is released — persist here. */
  onCurveBiasCommit?: (tieId: string, curveBias: number) => void;
  onNodeMove?: (patch: NodePositionPatch) => void;
  onAddBranchFrom?: (characterId: string) => void;
  geometryStatus?: string | null;
};

const FILTERS: {
  value: Exclude<RelationshipFilter, "all">;
  label: string;
}[] = [
  { value: "family", label: "Family" },
  { value: "allies", label: "Allies & Enemies" },
];

type LiveDrag = {
  characterId: string;
  dx: number;
  dy: number;
};

/**
 * Rel2 branched relationship map — focus portrait + card nodes,
 * green anchors only on connected characters (never on the main/focus).
 */
export function RelationshipMapPreview({
  focus,
  ties,
  charactersById,
  filter,
  onFilterChange,
  activeTieId = null,
  focusOffsetX = 0,
  focusOffsetY = 0,
  focusShortDescription,
  onSelectTie,
  onCurveBiasChange,
  onCurveBiasCommit,
  onNodeMove,
  onAddBranchFrom,
  geometryStatus = null,
}: RelationshipMapPreviewProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [liveDrag, setLiveDrag] = useState<LiveDrag | null>(null);

  const categoryCounts = useMemo(() => {
    const counts = { family: 0, allies: 0 };
    for (const tie of ties) {
      if (tie.category === "family") counts.family += 1;
      else if (tie.category === "allies") counts.allies += 1;
    }
    return counts;
  }, [ties]);

  const visibleTies = useMemo(() => {
    if (filter === "all") return ties;
    return ties.filter(
      (tie) => tie.category === filter || tie.id === activeTieId
    );
  }, [activeTieId, filter, ties]);

  const peopleById = useMemo(
    () =>
      new Map<string, LayoutPerson>(
        [...charactersById.entries()].map(([id, person]) => [
          id,
          {
            id: person.id,
            name: person.name,
            imageUrl: person.imageUrl,
            title: person.title,
            description: person.description,
          },
        ])
      ),
    [charactersById]
  );

  const focusPerson = useMemo<LayoutPerson>(
    () => ({
      id: focus.id,
      name: focus.name,
      imageUrl: focus.imageUrl,
      // Map short line only — never the character form's Title field.
      title: focusShortDescription?.trim() || null,
      description: focus.description,
    }),
    [focus, focusShortDescription]
  );


  const layout = useMemo(
    () =>
      layoutRelationshipGraph({
        focus: focusPerson,
        ties: visibleTies,
        peopleById,
        focusOffsetX,
        focusOffsetY,
      }),
    [focusOffsetX, focusOffsetY, focusPerson, peopleById, visibleTies]
  );

  /** While dragging, move the node and everyone branching from it. */
  const liveMoveIds = useMemo(() => {
    if (!liveDrag) return null;
    const ids = new Set<string>([liveDrag.characterId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const edge of layout.edges) {
        if (ids.has(edge.fromCharacterId) && !ids.has(edge.toCharacterId)) {
          ids.add(edge.toCharacterId);
          grew = true;
        }
      }
    }
    return ids;
  }, [layout.edges, liveDrag]);

  const nodes = useMemo(() => {
    if (!liveDrag || !liveMoveIds) return layout.nodes;
    return layout.nodes.map((node) =>
      liveMoveIds.has(node.characterId)
        ? { ...node, x: node.x + liveDrag.dx, y: node.y + liveDrag.dy }
        : node
    );
  }, [layout.nodes, liveDrag, liveMoveIds]);

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.characterId, node])),
    [nodes]
  );

  const connectors = useMemo(() => {
    return layout.edges.flatMap((edge) => {
      const from = nodeById.get(edge.fromCharacterId);
      const to = nodeById.get(edge.toCharacterId);
      if (!from || !to) return [];
      const connector = connectorBetweenNodes({
        from,
        to,
        bias: edge.curveBias,
      });
      return [
        {
          key: `${edge.fromCharacterId}->${edge.toCharacterId}`,
          tieId: edge.tieId,
          from: portraitCenter(from),
          to: portraitCenter(to),
          active: Boolean(
            edge.tieId && activeTieId && edge.tieId === activeTieId
          ),
          // Green dots only on related characters — never on the main/focus.
          showStartDot: !from.isFocus,
          showEndDot: !to.isFocus,
          ...connector,
        },
      ];
    });
  }, [activeTieId, layout.edges, nodeById]);

  const canvasKey = `${visibleTies.map((t) => t.id).join(",")}|${layout.nodes.length}`;

  // Default tab highlight: Family when filter is all/family.
  const activeFilterTab: Exclude<RelationshipFilter, "all"> =
    filter === "allies" ? "allies" : "family";

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[#494033]/40 bg-gradient-to-b from-[#161616] to-[#040404]">
      <header className="flex shrink-0 flex-col gap-3 border-b border-white/5 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 className={MAP_TYPE.panelTitle}>
            {focus.name.trim() || "Character"}
          </h3>
        </div>

        <div
          className="flex h-[42px] gap-1 overflow-hidden rounded-xl border border-white/[0.05] bg-[#1c1d1e] p-1"
          role="tablist"
          aria-label="Filter ties"
        >
          {FILTERS.map((chip) => {
            const active = activeFilterTab === chip.value;
            const count = categoryCounts[chip.value];
            return (
              <button
                key={chip.value}
                type="button"
                role="tab"
                aria-selected={active}
                data-graph-node
                onClick={() => onFilterChange(chip.value)}
                className={`flex h-full flex-1 items-center justify-center gap-2 rounded-[9px] px-2 text-[12px] font-semibold tracking-[0.08em] transition sm:text-[13px] ${
                  active
                    ? "bg-[#2e2f30] text-[#f2c675] shadow-[0px_2px_6px_0px_rgba(0,0,0,0.35)]"
                    : "text-[#807d78] hover:text-white/80"
                }`}
              >
                <span className="uppercase">{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 py-px text-[11px] font-semibold ${
                    active
                      ? "bg-[#dd9c3f]/18 text-[#f2c675]"
                      : "bg-white/[0.06] text-[#807d78]"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="relative flex flex-1 min-h-0 flex-col">
        {/* Figma 4251:4795 / 4251:5200 — warm golden ambient glow behind both Family & Allies/Enemies maps */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 56% at 56% 44%, rgba(222, 153, 64, 0.16) 0%, rgba(222, 153, 64, 0.07) 55%, rgba(222, 153, 64, 0) 100%)",
          }}
          aria-hidden
        />
        {activeFilterTab === "allies" ? (
          <AlliancesMap
            focus={focusPerson}
            ties={visibleTies}
            peopleById={peopleById}
            activeTieId={activeTieId}
            onSelectTie={onSelectTie}
          />
        ) : (
          <RelationshipGraphCanvas
            key={canvasKey}
            boardWidth={layout.width}
            boardHeight={layout.height}
          >
          <div
            ref={boardRef}
            className="relative"
            style={{ width: layout.width, height: layout.height }}
          >
            <ConnectorLayer connectors={connectors} />

            {connectors.map((edge) => {
              if (!edge.tieId || !onCurveBiasChange) return null;
              return (
                <CurveBiasHandle
                  key={`handle-${edge.tieId}`}
                  boardRef={boardRef}
                  boardWidth={layout.width}
                  x={edge.handle.x}
                  y={edge.handle.y}
                  from={edge.start}
                  to={edge.end}
                  bias={edge.bias}
                  active={edge.active}
                  onChange={(next) => onCurveBiasChange(edge.tieId!, next)}
                  onCommit={(next) => {
                    if (onCurveBiasCommit) onCurveBiasCommit(edge.tieId!, next);
                    else onCurveBiasChange(edge.tieId!, next);
                  }}
                />
              );
            })}

            {nodes.map((node) => (
              <MapNode
                key={node.characterId}
                node={node}
                selected={Boolean(
                  node.tieId && activeTieId && node.tieId === activeTieId
                )}
                boardRef={boardRef}
                boardWidth={layout.width}
                canDrag={Boolean(onNodeMove)}
                onSelect={() => {
                  if (node.tieId) onSelectTie?.(node.tieId);
                }}
                onDragLive={(dx, dy) =>
                  setLiveDrag({ characterId: node.characterId, dx, dy })
                }
                onDragEnd={(dx, dy) => {
                  setLiveDrag(null);
                  if (!onNodeMove || (dx === 0 && dy === 0)) return;
                  onNodeMove({
                    characterId: node.characterId,
                    tieId: node.tieId,
                    offsetX: clampOffset(node.offsetX + dx),
                    offsetY: clampOffset(node.offsetY + dy),
                  });
                }}
                onAddBranch={
                  onAddBranchFrom
                    ? () => onAddBranchFrom(node.characterId)
                    : undefined
                }
              />
            ))}
          </div>
        </RelationshipGraphCanvas>
        )}
      </div>

      <footer className="flex h-6 shrink-0 items-center gap-2 border-t border-white/5 bg-[#212324]/80 px-2.5 text-[10px] text-[#b3b0a9]">
        <span
          className="inline-flex size-1.5 rounded-full"
          style={{ background: CONNECTOR_STROKE_ACTIVE }}
        />
        Selected
        {activeFilterTab === "allies" ? (
          <>
            <span
              className="ml-1 inline-flex size-1.5 rounded-full"
              style={{ background: ALLIANCE_COLORS.allyAnchor }}
            />
            Ally
            <span
              className="ml-1 inline-flex size-1.5 rounded-full"
              style={{ background: ALLIANCE_COLORS.enemyAnchor }}
            />
            Enemy
          </>
        ) : (
          <>
            <span
              className="ml-1 inline-flex size-1.5 rounded-full"
              style={{ background: CONNECTOR_ANCHOR }}
            />
            Connected
          </>
        )}
        <span className="ml-auto font-medium text-[#f2c675]">
          {geometryStatus ??
            (activeFilterTab === "allies"
              ? "Click a card to edit"
              : "Drag people · drag gold dots to bend lines")}
        </span>
      </footer>
    </div>
  );
}

type ConnectorView = {
  key: string;
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  active: boolean;
  showStartDot: boolean;
  showEndDot: boolean;
};

function ConnectorLayer({ connectors }: { connectors: ConnectorView[] }) {
  return (
    <svg
      className="pointer-events-none absolute inset-0 overflow-visible"
      width="100%"
      height="100%"
      aria-hidden
    >
      {connectors.map((edge) => {
        const stroke = edge.active
          ? CONNECTOR_STROKE_ACTIVE
          : CONNECTOR_STROKE;
        return (
          <g key={edge.key}>
            {/* Soft outer halo so long S-curves read against the dark board */}
            <path
              d={edge.d}
              fill="none"
              stroke={stroke}
              strokeOpacity={edge.active ? 0.22 : 0.14}
              strokeWidth={edge.active ? 6 : 5}
              strokeLinecap="round"
            />
            {/* Rel2 line: #DD9C3F @ ~0.4 */}
            <path
              d={edge.d}
              fill="none"
              stroke={stroke}
              strokeOpacity={edge.active ? 0.85 : 0.42}
              strokeWidth={edge.active ? 1.75 : 1.25}
              strokeLinecap="round"
            />
            {edge.showStartDot ? (
              <circle
                cx={edge.start.x}
                cy={edge.start.y}
                r={4}
                fill={CONNECTOR_ANCHOR}
              />
            ) : null}
            {edge.showEndDot ? (
              <circle
                cx={edge.end.x}
                cy={edge.end.y}
                r={4}
                fill={CONNECTOR_ANCHOR}
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function ringForCategory(
  category: RelationshipCategory | null
): "gold" | "ally" {
  return category === "allies" ? "ally" : "gold";
}

function MapNode({
  node,
  selected,
  boardRef,
  boardWidth,
  canDrag,
  onSelect,
  onDragLive,
  onDragEnd,
  onAddBranch,
}: {
  node: LaidOutNode;
  selected: boolean;
  boardRef: RefObject<HTMLDivElement | null>;
  boardWidth: number;
  canDrag: boolean;
  onSelect: () => void;
  onDragLive: (dx: number, dy: number) => void;
  onDragEnd: (dx: number, dy: number) => void;
  onAddBranch?: () => void;
}) {
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scale: number;
    moved: boolean;
    dx: number;
    dy: number;
  } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!canDrag || event.button !== 0) return;
    event.stopPropagation();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scale: boardScale(boardRef.current, boardWidth),
      moved: false,
      dx: 0,
      dy: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.stopPropagation();
    const dx = roundCoord((event.clientX - drag.startX) / drag.scale);
    const dy = roundCoord((event.clientY - drag.startY) / drag.scale);
    if (!drag.moved && Math.hypot(dx, dy) > 2) drag.moved = true;
    if (!drag.moved) return;
    drag.dx = dx;
    drag.dy = dy;
    onDragLive(dx, dy);
  };

  const endPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag.moved) {
      onDragEnd(drag.dx, drag.dy);
      return;
    }
    onSelect();
  };

  if (node.isFocus) {
    return (
      <div
        className="absolute flex w-[190px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
        style={{ left: node.x, top: node.y }}
      >
        <button
          type="button"
          data-graph-node
          aria-label={
            canDrag ? `Drag to move ${node.name}` : `Select ${node.name}`
          }
          title={canDrag ? "Drag to reposition" : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          className="flex cursor-grab flex-col items-center active:cursor-grabbing"
        >
          <RelationshipPortrait
            name={node.name}
            imageUrl={node.imageUrl}
            size="focus"
          />
          <p className={`mt-1 ${MAP_TYPE.focusName}`}>
            {node.name || "Character"}
          </p>
          {node.title?.trim() ? (
            <p className={MAP_TYPE.focusTitle}>{node.title}</p>
          ) : null}
        </button>

        {onAddBranch ? (
          <button
            type="button"
            data-graph-node
            title={`Add someone connected to ${node.name}`}
            onClick={(event) => {
              event.stopPropagation();
              onAddBranch();
            }}
            className="mt-1 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-[var(--gold)] backdrop-blur-sm transition hover:border-[var(--gold)]/40 hover:bg-[var(--gold)]/10"
          >
            + Add
          </button>
        ) : null}
      </div>
    );
  }

  const relation = node.label.trim().toUpperCase() || "RELATED";
  const snippet = node.snippet?.trim() || "—";

  // Figma Rel2: same card layout everywhere — avatar left, text always left-aligned.
  return (
    <div
      className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
      style={{ left: node.x, top: node.y }}
    >
      <button
        type="button"
        data-graph-node
        aria-label={
          canDrag ? `Drag to move ${node.name}` : `Select ${node.name}`
        }
        title={canDrag ? "Drag to reposition" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        className={`flex w-[228px] cursor-grab flex-col items-start rounded-[18px] border px-[14px] py-3 text-left transition active:cursor-grabbing ${
          selected
            ? "border-[1.5px] border-[#dd9c3f]/90 bg-gradient-to-b from-[#33291a] to-[#1f1b17] shadow-[0px_6px_11px_rgba(221,156,63,0.28)]"
            : "border border-[#ffffff12] bg-[#191a1b] hover:border-white/15"
        }`}
      >
        <div className="flex w-full flex-row items-center gap-3">
          <RelationshipPortrait
            name={node.name}
            imageUrl={node.imageUrl}
            size="card"
            ring={ringForCategory(node.category)}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-left">
            <div className="flex items-center gap-2">
              <p className={MAP_TYPE.cardName}>{node.name || "Unknown"}</p>
            </div>
            <p className={`${MAP_TYPE.cardRelation} text-[#d4b27a]`}>
              {relation}
            </p>
            <p className={MAP_TYPE.cardSnippet}>{snippet}</p>
          </div>
        </div>
      </button>

      {onAddBranch ? (
        <button
          type="button"
          data-graph-node
          title={`Add someone connected to ${node.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onAddBranch();
          }}
          className="mt-1 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-[var(--gold)] backdrop-blur-sm transition hover:border-[var(--gold)]/40 hover:bg-[var(--gold)]/10"
        >
          + Add
        </button>
      ) : null}
    </div>
  );
}

function CurveBiasHandle({
  boardRef,
  boardWidth,
  x,
  y,
  from,
  to,
  bias,
  active,
  onChange,
  onCommit,
}: {
  boardRef: RefObject<HTMLDivElement | null>;
  boardWidth: number;
  x: number;
  y: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  bias: number;
  active: boolean;
  onChange: (bias: number) => void;
  onCommit: (bias: number) => void;
}) {
  const dragRef = useRef<{
    pointerId: number;
    originBias: number;
    startClientX: number;
    startClientY: number;
    scale: number;
    lastBias: number;
  } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.preventDefault();
    dragRef.current = {
      pointerId: event.pointerId,
      originBias: bias,
      startClientX: event.clientX,
      startClientY: event.clientY,
      scale: boardScale(boardRef.current, boardWidth),
      lastBias: bias,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.stopPropagation();
    const boardDx = (event.clientX - drag.startClientX) / drag.scale;
    const boardDy = (event.clientY - drag.startClientY) / drag.scale;
    const next = clampCurveBias(
      biasFromPerpendicularDrag({
        from,
        to,
        originBias: drag.originBias,
        boardDx,
        boardDy,
      })
    );
    drag.lastBias = next;
    onChange(next);
  };

  const endPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onCommit(drag.lastBias);
  };

  return (
    <button
      type="button"
      data-graph-node
      aria-label="Bend connector"
      title="Drag to bend — both halves stay equally curvy (S ↔ inverted S)"
      className={`absolute z-20 flex size-7 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full active:cursor-grabbing ${
        active ? "opacity-100" : "opacity-80 hover:opacity-100"
      }`}
      style={{ left: x, top: y }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
    >
      <span
        className={`pointer-events-none block rounded-full border-2 border-[#101010] bg-[#e8a333] shadow-[0_0_0_3px_rgba(232,163,51,0.28)] ${
          active ? "size-4" : "size-3.5"
        }`}
      />
    </button>
  );
}
