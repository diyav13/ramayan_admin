import {
  clampCurveBias,
  clampOffset,
} from "@/lib/relationships/geometry";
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

function optionalOffset(
  raw: Record<string, unknown>,
  key: "offsetX" | "offsetY" | "focusOffsetX" | "focusOffsetY"
): number | undefined {
  const value = raw[key];
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const clamped = clampOffset(value);
  return clamped === 0 ? undefined : clamped;
}

function optionalText(
  raw: Record<string, unknown>,
  key:
    | "shortDescription"
    | "longDescription"
    | "focusShortDescription"
    | "focusLongDescription"
): string | undefined {
  const value = raw[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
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

  // Allies category: negative = ally row, positive = enemy row (0 → ally).
  if (raw.category === "allies") {
    generation = generation > 0 ? 1 : -1;
  }

  const relativeToCharacterId =
    raw.category === "allies"
      ? focusCharacterId
      : typeof raw.relativeToCharacterId === "string" &&
          raw.relativeToCharacterId.trim()
        ? raw.relativeToCharacterId
        : focusCharacterId;

  const isAlliance = raw.category === "allies";
  const curveBias = isAlliance
    ? 0
    : clampCurveBias(
        typeof raw.curveBias === "number" ? raw.curveBias : undefined
      );
  const offsetX = isAlliance ? undefined : optionalOffset(raw, "offsetX");
  const offsetY = isAlliance ? undefined : optionalOffset(raw, "offsetY");
  const shortDescription = optionalText(raw, "shortDescription");
  const longDescription = optionalText(raw, "longDescription");

  return {
    id: raw.id,
    relatedCharacterId: raw.relatedCharacterId,
    label: raw.label,
    category: raw.category,
    relativeToCharacterId,
    generation,
    ...(curveBias !== 0 ? { curveBias } : {}),
    ...(offsetX !== undefined ? { offsetX } : {}),
    ...(offsetY !== undefined ? { offsetY } : {}),
    ...(shortDescription ? { shortDescription } : {}),
    ...(longDescription ? { longDescription } : {}),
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

  const focusOffsetX = optionalOffset(raw, "focusOffsetX");
  const focusOffsetY = optionalOffset(raw, "focusOffsetY");
  const focusShortDescription = optionalText(raw, "focusShortDescription");
  const focusLongDescription = optionalText(raw, "focusLongDescription");

  return {
    characterId,
    ties,
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date(0).toISOString(),
    ...(focusOffsetX !== undefined ? { focusOffsetX } : {}),
    ...(focusOffsetY !== undefined ? { focusOffsetY } : {}),
    ...(focusShortDescription ? { focusShortDescription } : {}),
    ...(focusLongDescription ? { focusLongDescription } : {}),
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
    focusOffsetX: graph.focusOffsetX ?? 0,
    focusOffsetY: graph.focusOffsetY ?? 0,
    focusShortDescription: graph.focusShortDescription ?? "",
    focusLongDescription: graph.focusLongDescription ?? "",
    ties: graph.ties.map((tie) => ({
      id: tie.id,
      relatedCharacterId: tie.relatedCharacterId,
      label: tie.label,
      category: tie.category,
      relativeToCharacterId: tie.relativeToCharacterId,
      generation: tie.generation,
      curveBias: tie.curveBias ?? 0,
      offsetX: tie.offsetX ?? 0,
      offsetY: tie.offsetY ?? 0,
      shortDescription: tie.shortDescription ?? "",
      longDescription: tie.longDescription ?? "",
      sortOrder: tie.sortOrder,
    })),
  });
}
