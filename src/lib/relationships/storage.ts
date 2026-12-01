import type {
  CharacterRelationshipGraph,
  CharacterRelationshipTie,
} from "@/types/relationship";

function emptyGraph(characterId: string): CharacterRelationshipGraph {
  return {
    characterId,
    ties: [],
    updatedAt: new Date(0).toISOString(),
  };
}

function normalizeTie(
  raw: Record<string, unknown>,
  focusCharacterId: string
): CharacterRelationshipTie | null {
  if (
    typeof raw.id !== "string" ||
    typeof raw.relatedCharacterId !== "string" ||
    typeof raw.label !== "string" ||
    (raw.category !== "family" && raw.category !== "allies")
  ) {
    return null;
  }

  let generation: number;
  if (typeof raw.generation === "number" && Number.isFinite(raw.generation)) {
    generation = Math.trunc(raw.generation);
  } else if (raw.placement === "above") {
    generation = -1;
  } else if (raw.placement === "below") {
    generation = 1;
  } else {
    return null;
  }

  const relativeToCharacterId =
    typeof raw.relativeToCharacterId === "string" &&
    raw.relativeToCharacterId.trim()
      ? raw.relativeToCharacterId
      : focusCharacterId;

  return {
    id: raw.id,
    relatedCharacterId: raw.relatedCharacterId,
    label: raw.label,
    category: raw.category,
    relativeToCharacterId,
    generation,
    sortOrder: typeof raw.sortOrder === "number" ? raw.sortOrder : 0,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function normalizeRelationshipGraph(
  characterId: string,
  raw: unknown
): CharacterRelationshipGraph {
  if (!isRecord(raw)) return emptyGraph(characterId);
  const ties = Array.isArray(raw.ties)
    ? raw.ties
        .map((item) =>
          isRecord(item) ? normalizeTie(item, characterId) : null
        )
        .filter((tie): tie is CharacterRelationshipTie => Boolean(tie))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];
  return {
    characterId,
    ties,
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date(0).toISOString(),
  };
}

export function createTieId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `tie_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function graphFingerprint(graph: CharacterRelationshipGraph): string {
  return JSON.stringify({
    characterId: graph.characterId,
    ties: graph.ties.map((tie) => ({
      id: tie.id,
      relatedCharacterId: tie.relatedCharacterId,
      label: tie.label,
      category: tie.category,
      relativeToCharacterId: tie.relativeToCharacterId,
      generation: tie.generation,
      sortOrder: tie.sortOrder,
    })),
  });
}
