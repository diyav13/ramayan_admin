import type { CharacterRelationshipTie } from "@/types/relationship";

export type LayoutPerson = {
  id: string;
  name: string;
  imageUrl: string | null;
};

export type LaidOutNode = {
  characterId: string;
  tieId: string | null;
  label: string;
  name: string;
  imageUrl: string | null;
  isFocus: boolean;
  /** Board coordinates — node center. */
  x: number;
  y: number;
};

export type LaidOutEdge = {
  fromCharacterId: string;
  toCharacterId: string;
};

export type RelationshipLayout = {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
};

const CELL_W = 140;
const CELL_H = 168;
const PAD = 96;

/**
 * Tree layout: every tie hangs off `relativeToCharacterId`.
 * Focus is the root; anyone on the map can grow their own branch.
 */
export function layoutRelationshipGraph(args: {
  focus: LayoutPerson;
  ties: CharacterRelationshipTie[];
  peopleById: Map<string, LayoutPerson>;
}): RelationshipLayout {
  const { focus, ties, peopleById } = args;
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
    isFocus: true,
    x: 0,
    y: 0,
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
        // Still draw an edge if both ends exist.
        edges.push({
          fromCharacterId: anchorId,
          toCharacterId: tie.relatedCharacterId,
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
        const { x, y } = positionForChild({
          anchorX: anchor.x,
          anchorY: anchor.y,
          generation,
          index,
          count,
        });

        // Nudge if overlapping an existing node.
        let finalX = x;
        let finalY = y;
        for (let attempt = 0; attempt < 8; attempt += 1) {
          if (!collides(placed, finalX, finalY)) break;
          finalX += CELL_W * 0.85;
        }

        placed.set(tie.relatedCharacterId, {
          characterId: tie.relatedCharacterId,
          tieId: tie.id,
          label: tie.label,
          name: person?.name ?? "Unknown",
          imageUrl: person?.imageUrl ?? null,
          isFocus: false,
          x: finalX,
          y: finalY,
        });

        edges.push({
          fromCharacterId: anchorId,
          toCharacterId: tie.relatedCharacterId,
        });

        queue.push(tie.relatedCharacterId);
      }
    }
  }

  const nodes = [...placed.values()];
  if (nodes.length === 0) {
    return { nodes: [], edges: [], width: 560, height: 420 };
  }

  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  // Shift so everything sits in positive board space with padding.
  const shiftX = PAD - minX + CELL_W / 2;
  const shiftY = PAD - minY + CELL_H / 2;

  const shifted = nodes.map((node) => ({
    ...node,
    x: node.x + shiftX,
    y: node.y + shiftY,
  }));

  const width = Math.max(560, maxX - minX + CELL_W + PAD * 2);
  const height = Math.max(420, maxY - minY + CELL_H + PAD * 2);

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
    // Beside — grow to the right of the anchor.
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
