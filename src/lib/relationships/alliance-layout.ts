import type { LayoutPerson } from "@/lib/relationships/layout";
import {
  allianceSide,
  type AllianceSide,
  type CharacterRelationshipTie,
} from "@/types/relationship";

/** Rel2 "Allies & Enemies" board, in Figma px. */
export const ALLIANCE_BOARD = {
  height: 520,
  minWidth: 700,
  /** X coordinate where the static left focus/curve pane meets the scrollable right pane. */
  splitX: 200,
  /** Bus runs past the last card, ending this far from the board edge. */
  busEndInset: 12,
  focus: { left: 8, top: 139, width: 190 },
  /** Wider cards + smaller avatars so name/snippet stay readable. */
  card: { width: 248, height: 108, firstLeft: 214, step: 264 },
  /** Avatar centre inside a card — where drops/risers meet it. */
  anchorDx: 36,
  allies: { busY: 26, cardTop: 44, labelTop: 4 },
  enemies: { busY: 494, cardTop: 357, labelTop: 502 },
  labelLeft: 214,
  /** Where each bus leaves the focus gold ring. */
  alliesStart: "M149 167C177 107 172 26 200 26",
  enemiesStart: "M149 277C170 340 174 494 200 494",
} as const;

export const ALLIANCE_COLORS = {
  allyBus: "#c99a4b",
  enemyBus: "#e5534b",
  allyAnchor: "#5cbd80",
  enemyAnchor: "#e5534b",
} as const;

export type AllianceCard = {
  tieId: string;
  characterId: string;
  side: AllianceSide;
  label: string;
  name: string;
  imageUrl: string | null;
  snippet: string | null;
  /** Board px, card top-left. */
  left: number;
  top: number;
  anchorX: number;
  anchorY: number;
};

export type AllianceLayout = {
  allies: AllianceCard[];
  enemies: AllianceCard[];
  width: number;
  height: number;
};

function columnLeft(index: number): number {
  return ALLIANCE_BOARD.card.firstLeft + index * ALLIANCE_BOARD.card.step;
}

function cardTop(side: AllianceSide): number {
  return side === "ally"
    ? ALLIANCE_BOARD.allies.cardTop
    : ALLIANCE_BOARD.enemies.cardTop;
}

export function layoutAlliances(args: {
  ties: CharacterRelationshipTie[];
  peopleById: Map<string, LayoutPerson>;
}): AllianceLayout {
  const { ties, peopleById } = args;
  const sorted = [...ties]
    .filter((tie) => tie.category === "allies")
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const rows: Record<AllianceSide, AllianceCard[]> = { ally: [], enemy: [] };
  const seen = new Set<string>();
  for (const tie of sorted) {
    if (seen.has(tie.relatedCharacterId)) continue;
    seen.add(tie.relatedCharacterId);
    const side = allianceSide(tie);
    const row = rows[side];
    const person = peopleById.get(tie.relatedCharacterId);
    const left = columnLeft(row.length);
    const top = cardTop(side);
    row.push({
      tieId: tie.id,
      characterId: tie.relatedCharacterId,
      side,
      label: tie.label,
      name: person?.name?.trim() || "Unknown",
      imageUrl: person?.imageUrl ?? null,
      // Allies & enemies: map line is only the Short field the editor saves —
      // never character title / bio.
      snippet: tie.shortDescription?.trim() || null,
      left,
      top,
      anchorX: left + ALLIANCE_BOARD.anchorDx,
      anchorY: side === "ally" ? top : top + ALLIANCE_BOARD.card.height,
    });
  }

  const filled = Math.max(rows.ally.length, rows.enemy.length);
  const width = Math.max(ALLIANCE_BOARD.minWidth, columnLeft(filled) + 80);

  return {
    allies: rows.ally,
    enemies: rows.enemy,
    width,
    height: ALLIANCE_BOARD.height,
  };
}

/** Shared bus from the focus ring plus one short drop/riser per card. */
export function allianceBusPaths(
  layout: AllianceLayout,
  side: AllianceSide
): { bus: string; drops: string[] } | null {
  const cards = side === "ally" ? layout.allies : layout.enemies;
  if (cards.length === 0) return null;
  const busEnd = layout.width - ALLIANCE_BOARD.busEndInset;
  const busY =
    side === "ally"
      ? ALLIANCE_BOARD.allies.busY
      : ALLIANCE_BOARD.enemies.busY;
  const start =
    side === "ally"
      ? ALLIANCE_BOARD.alliesStart
      : ALLIANCE_BOARD.enemiesStart;
  return {
    bus: `${start}H${busEnd}`,
    drops: cards.map(
      (card) => `M${card.anchorX} ${busY}V${card.anchorY}`
    ),
  };
}
