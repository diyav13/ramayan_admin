"use client";

import { useMemo } from "react";
import { RelationshipGraphCanvas } from "@/components/relationships/RelationshipGraphCanvas";
import { RelationshipPortrait } from "@/components/relationships/RelationshipPortrait";
import {
  ALLIANCE_BOARD,
  ALLIANCE_COLORS,
  allianceBusPaths,
  layoutAlliances,
  type AllianceCard,
} from "@/lib/relationships/alliance-layout";
import type { LayoutPerson } from "@/lib/relationships/layout";
import { MAP_TYPE } from "@/lib/relationships/typography";
import type {
  AllianceSide,
  CharacterRelationshipTie,
} from "@/types/relationship";

type AlliancesMapProps = {
  focus: LayoutPerson;
  ties: CharacterRelationshipTie[];
  peopleById: Map<string, LayoutPerson>;
  activeTieId?: string | null;
  onSelectTie?: (tieId: string) => void;
};

/**
 * Rel2 "Allies & Enemies" board — focus on the left, allies hang from a
 * solid bus above, enemies rise from a dashed bus below. Pan + zoom canvas.
 */
export function AlliancesMap({
  focus,
  ties,
  peopleById,
  activeTieId = null,
  onSelectTie,
}: AlliancesMapProps) {
  const layout = useMemo(
    () => layoutAlliances({ ties, peopleById }),
    [peopleById, ties]
  );
  const alliesBus = allianceBusPaths(layout, "ally");
  const enemiesBus = allianceBusPaths(layout, "enemy");
  const canvasKey = `${layout.allies.length}|${layout.enemies.length}`;

  return (
    <RelationshipGraphCanvas
      key={canvasKey}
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
          {alliesBus ? (
            <g
              fill="none"
              stroke={ALLIANCE_COLORS.allyBus}
              strokeOpacity={0.55}
              strokeWidth={1.5}
              strokeLinecap="round"
            >
              <path d={alliesBus.bus} />
              {alliesBus.drops.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          ) : null}
          {enemiesBus ? (
            <g
              fill="none"
              stroke={ALLIANCE_COLORS.enemyBus}
              strokeOpacity={0.8}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeDasharray="4 4"
            >
              <path d={enemiesBus.bus} />
              {enemiesBus.drops.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          ) : null}
        </svg>

        <FocusNode focus={focus} />

        <RowLabel top={ALLIANCE_BOARD.allies.labelTop}>Allies</RowLabel>
        <RowLabel top={ALLIANCE_BOARD.enemies.labelTop}>Enemies</RowLabel>

        {[...layout.allies, ...layout.enemies].map((card) => (
          <AllianceCardView
            key={card.tieId}
            card={card}
            selected={card.tieId === activeTieId}
            onSelect={onSelectTie ? () => onSelectTie(card.tieId) : undefined}
          />
        ))}

        <svg
          className="pointer-events-none absolute inset-0"
          width={layout.width}
          height={layout.height}
          aria-hidden
        >
          {layout.allies.map((card) => (
            <circle
              key={card.tieId}
              cx={card.anchorX}
              cy={card.anchorY}
              r={4}
              fill={ALLIANCE_COLORS.allyAnchor}
            />
          ))}
          {layout.enemies.map((card) => (
            <circle
              key={card.tieId}
              cx={card.anchorX}
              cy={card.anchorY}
              r={4}
              fill={ALLIANCE_COLORS.enemyAnchor}
            />
          ))}
        </svg>
      </div>
    </RelationshipGraphCanvas>
  );
}

function FocusNode({ focus }: { focus: LayoutPerson }) {
  // Caller maps focus.title ← focusShortDescription (editor Short field only).
  const shortLine = focus.title?.trim() || "";
  return (
    <div
      className="absolute flex flex-col items-center gap-1"
      style={{
        left: ALLIANCE_BOARD.focus.left,
        top: ALLIANCE_BOARD.focus.top,
        width: ALLIANCE_BOARD.focus.width,
      }}
    >
      <RelationshipPortrait
        name={focus.name}
        imageUrl={focus.imageUrl}
        size="focus"
      />
      <p className={MAP_TYPE.focusName}>{focus.name || "Character"}</p>
      {shortLine ? <p className={MAP_TYPE.focusTitle}>{shortLine}</p> : null}
    </div>
  );
}

function RowLabel({ top, children }: { top: number; children: string }) {
  return (
    <p
      className={MAP_TYPE.rowLabel}
      style={{ left: ALLIANCE_BOARD.labelLeft, top }}
    >
      {children}
    </p>
  );
}

function tagColor(label: string, side: AllianceSide): string {
  const key = label.trim().toLowerCase();
  if (key === "ally") return "text-[#5cbd80]";
  if (key === "enemy") return "text-[#ff4848]";
  if (!key) return side === "ally" ? "text-[#5cbd80]" : "text-[#ff4848]";
  return "text-[#d4b27a]";
}

function AllianceCardView({
  card,
  selected,
  onSelect,
}: {
  card: AllianceCard;
  selected: boolean;
  onSelect?: () => void;
}) {
  const relation = card.label.trim().toUpperCase() || card.side.toUpperCase();
  const snippet = card.snippet?.trim() || "";

  return (
    <div
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      data-graph-node
      onClick={onSelect}
      onKeyDown={(event) => {
        if (!onSelect || event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      aria-pressed={onSelect ? selected : undefined}
      title={onSelect ? `Edit ${card.name}` : undefined}
      className={`absolute flex flex-col justify-center rounded-[18px] border px-3.5 py-3 text-left transition ${
        onSelect ? "cursor-pointer" : ""
      } ${
        selected
          ? "border-[#dd9c3f]/90 bg-gradient-to-b from-[#33291a] to-[#1f1b17] shadow-[0px_6px_11px_rgba(221,156,63,0.28)]"
          : "border-white/[0.07] bg-[#191a1b] hover:border-white/15"
      }`}
      style={{
        left: card.left,
        top: card.top,
        width: ALLIANCE_BOARD.card.width,
        minHeight: ALLIANCE_BOARD.card.height,
      }}
    >
      <div className="flex w-full items-center gap-2.5">
        <RelationshipPortrait
          name={card.name}
          imageUrl={card.imageUrl}
          size="card"
          ring={card.side}
        />
        <div className="min-w-0 flex-1">
          <p className={MAP_TYPE.cardName}>{card.name || "Unknown"}</p>
          <p
            className={`${MAP_TYPE.cardRelation} ${tagColor(card.label, card.side)}`}
          >
            {relation}
          </p>
          <p className={MAP_TYPE.cardSnippet}>{snippet}</p>
        </div>
      </div>
    </div>
  );
}
