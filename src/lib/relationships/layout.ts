import { clampOffset } from "@/lib/relationships/geometry";
import type {
  CharacterRelationshipTie,
  RelationshipCategory,
} from "@/types/relationship";

export type LayoutPerson = {
  id: string;
  name: string;
  imageUrl: string | null;
  title?: string | null;
  description?: string | null;
};

export type LaidOutNode = {
  characterId: string;
  tieId: string | null;
  label: string;
  name: string;
  imageUrl: string | null;
  /** Explore title / short role under the focus name. */
  title: string | null;
  /** Short bio snippet on Rel2 cards. */
  snippet: string | null;
  category: RelationshipCategory | null;
  isFocus: boolean;
  /**
   * Which side of the focus this card sits on (layout only).
   * Card chrome is always left-aligned per Figma Rel2 — do not mirror UI.
   */
  side: "left" | "right" | "center";
  /** Board coordinates — node center (after offsets + padding shift). */
  x: number;
  y: number;
  /** Stored free-position nudge (before board shift). */
  offsetX: number;
  offsetY: number;
};

export type LaidOutEdge = {
  fromCharacterId: string;
  toCharacterId: string;
  tieId: string | null;
  curveBias: number;
};

export type RelationshipLayout = {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
};

/** Rel2 card is 228×~84 (Figma 4249:4607); leave room between siblings. */
const CELL_W = 280;
const CELL_H = 140;
const PAD = 120;
const MIN_W = 720;
const MIN_H = 480;

export function snippetFromPerson(
  person: LayoutPerson | undefined
): string | null {
  const raw = person?.description?.trim() || person?.title?.trim() || "";
  if (!raw) return null;
  return raw.length > 72 ? `${raw.slice(0, 69).trimEnd()}…` : raw;
}

/**
 * Tree layout: every tie hangs off `relativeToCharacterId`.
 * Auto slots first, then optional offsetX/offsetY fine-tunes placement.
 */
export function layoutRelationshipGraph(args: {
  focus: LayoutPerson;
  ties: CharacterRelationshipTie[];
  peopleById: Map<string, LayoutPerson>;
  focusOffsetX?: number;
  focusOffsetY?: number;
}): RelationshipLayout {
  const { focus, ties, peopleById } = args;
  const focusOffsetX = clampOffset(args.focusOffsetX);
  const focusOffsetY = clampOffset(args.focusOffsetY);
  const byAnchor = new Map<string, CharacterRelationshipTie[]>();

  for (const tie of ties) {
    const anchor = tie.relativeToCharacterId || focus.id;
    const list = byAnchor.get(anchor) ?? [];
    list.push(tie);
    byAnchor.set(anchor, list);
  }

  const placed = new Map<string, LaidOutNode>();
  const edges: LaidOutEdge[] = [];

  placed.set(focus.id, {
    characterId: focus.id,
    tieId: null,
    label: "Selected",
    name: focus.name,
    imageUrl: focus.imageUrl,
    title: focus.title?.trim() || null,
    snippet: null,
    category: null,
    isFocus: true,
    side: "center",
    x: focusOffsetX,
    y: focusOffsetY,
    offsetX: focusOffsetX,
    offsetY: focusOffsetY,
  });

  const queue: string[] = [focus.id];
  const seenAnchors = new Set<string>();

  while (queue.length > 0) {
    const anchorId = queue.shift()!;
    if (seenAnchors.has(anchorId)) continue;
    seenAnchors.add(anchorId);

    const anchor = placed.get(anchorId);
    if (!anchor) continue;

    const attached = [...(byAnchor.get(anchorId) ?? [])].sort((a, b) => {
      if (a.generation !== b.generation) return a.generation - b.generation;
      return a.sortOrder - b.sortOrder;
    });

    const byGen = new Map<number, CharacterRelationshipTie[]>();
    for (const tie of attached) {
      if (placed.has(tie.relatedCharacterId)) {
        edges.push({
          fromCharacterId: anchorId,
          toCharacterId: tie.relatedCharacterId,
          tieId: tie.id,
          curveBias: tie.curveBias ?? 0,
        });
        continue;
      }
      const list = byGen.get(tie.generation) ?? [];
      list.push(tie);
      byGen.set(tie.generation, list);
    }

    const generations = [...byGen.keys()].sort((a, b) => a - b);

    for (const generation of generations) {
      const group = byGen.get(generation) ?? [];
      const count = group.length;
      if (count === 0) continue;

      for (let index = 0; index < count; index += 1) {
        const tie = group[index]!;
        const person = peopleById.get(tie.relatedCharacterId);
        const slot = positionForChild({
          // Slots hang off the anchor’s current position so dragged parents
          // carry their branches with them.
          anchorX: anchor.x,
          anchorY: anchor.y,
          generation,
          index,
          count,
        });

        const offsetX = clampOffset(tie.offsetX);
        const offsetY = clampOffset(tie.offsetY);

        let finalX = slot.x + offsetX;
        let finalY = slot.y + offsetY;

        // Only auto-nudge when the person has no manual offset yet.
        if (offsetX === 0 && offsetY === 0) {
          for (let attempt = 0; attempt < 8; attempt += 1) {
            if (!collides(placed, finalX, finalY)) break;
            finalX += CELL_W * 0.85;
          }
        }

        placed.set(tie.relatedCharacterId, {
          characterId: tie.relatedCharacterId,
          tieId: tie.id,
          label: tie.label,
          name: person?.name ?? "Unknown",
          imageUrl: person?.imageUrl ?? null,
          title: person?.title?.trim() || null,
          snippet: tie.shortDescription?.trim() || snippetFromPerson(person),
          category: tie.category,
          isFocus: false,
          // Provisional — recomputed vs focus after board shift.
          side: finalX < focusOffsetX ? "left" : "right",
          x: finalX,
          y: finalY,
          offsetX,
          offsetY,
        });

        edges.push({
          fromCharacterId: anchorId,
          toCharacterId: tie.relatedCharacterId,
          tieId: tie.id,
          curveBias: tie.curveBias ?? 0,
        });

        queue.push(tie.relatedCharacterId);
      }
    }
  }

  const nodes = [...placed.values()];
  if (nodes.length === 0) {
    return { nodes: [], edges: [], width: MIN_W, height: MIN_H };
  }

  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const shiftX = PAD - minX + CELL_W / 2;
  const shiftY = PAD - minY + CELL_H / 2;

  const focusX = (placed.get(focus.id)?.x ?? 0) + shiftX;
  const shifted = nodes.map((node) => {
    const x = node.x + shiftX;
    const y = node.y + shiftY;
    return {
      ...node,
      x,
      y,
      side: node.isFocus
        ? ("center" as const)
        : x < focusX
          ? ("left" as const)
          : ("right" as const),
    };
  });

  const width = Math.max(MIN_W, maxX - minX + CELL_W + PAD * 2);
  const height = Math.max(MIN_H, maxY - minY + CELL_H + PAD * 2);

  return { nodes: shifted, edges, width, height };
}

function positionForChild(args: {
  anchorX: number;
  anchorY: number;
  generation: number;
  index: number;
  count: number;
}): { x: number; y: number } {
  const { anchorX, anchorY, generation, index, count } = args;

  if (generation === 0) {
    return {
      x: anchorX + (index + 1) * CELL_W,
      y: anchorY,
    };
  }

  const y = anchorY + generation * CELL_H;
  const span = (count - 1) * CELL_W;
  const x = anchorX - span / 2 + index * CELL_W;
  return { x, y };
}

function collides(
  placed: Map<string, LaidOutNode>,
  x: number,
  y: number
): boolean {
  const thresh = CELL_W * 0.7;
  for (const node of placed.values()) {
    if (Math.hypot(node.x - x, node.y - y) < thresh) return true;
  }
  return false;
}
