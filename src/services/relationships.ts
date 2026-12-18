import { api } from "@/lib/api";
import { paths } from "@/lib/api/paths";
import {
  clampCurveBias,
  clampOffset,
} from "@/lib/relationships/geometry";
import { normalizeRelationshipGraph } from "@/lib/relationships/storage";
import type {
  CharacterRelationshipGraph,
  CharacterRelationshipTie,
  RelationshipCategory,
} from "@/types/relationship";

export type RelationshipMapRecord = CharacterRelationshipGraph & {
  /** False when this character has never had a map saved. */
  exists: boolean;
};

export type RelationshipTiePayload = {
  id?: string;
  relatedCharacterId: string;
  label: string;
  category: RelationshipCategory;
  relativeToCharacterId: string;
  generation: number;
  curveBias?: number;
  offsetX?: number;
  offsetY?: number;
  shortDescription: string;
  longDescription: string;
};

export type RelationshipLayoutPatch = {
  focusOffsetX?: number;
  focusOffsetY?: number;
  tie?: {
    id: string;
    offsetX?: number;
    offsetY?: number;
    curveBias?: number;
  };
};

function toRecord(characterId: string, raw: unknown): RelationshipMapRecord {
  const graph = normalizeRelationshipGraph(characterId, raw);
  const exists =
    Boolean(raw) &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    (raw as { exists?: unknown }).exists === true;
  return { ...graph, exists };
}

function serializeTie(
  focusCharacterId: string,
  tie: Pick<
    CharacterRelationshipTie,
    | "relatedCharacterId"
    | "label"
    | "category"
    | "relativeToCharacterId"
    | "generation"
    | "curveBias"
    | "offsetX"
    | "offsetY"
    | "shortDescription"
    | "longDescription"
  > & { id?: string; sortOrder?: number }
) {
  const isAlliance = tie.category === "allies";
  return {
    ...(tie.id ? { id: tie.id } : {}),
    relatedCharacterId: tie.relatedCharacterId,
    label: tie.label.trim(),
    category: tie.category,
    // Allies/enemies always hang off the focus on a fixed board.
    relativeToCharacterId: isAlliance
      ? focusCharacterId
      : tie.relativeToCharacterId || focusCharacterId,
    generation: isAlliance
      ? tie.generation > 0
        ? 1
        : -1
      : tie.generation,
    curveBias: isAlliance ? 0 : clampCurveBias(tie.curveBias),
    offsetX: isAlliance ? 0 : clampOffset(tie.offsetX),
    offsetY: isAlliance ? 0 : clampOffset(tie.offsetY),
    shortDescription: tie.shortDescription?.trim() ?? "",
    longDescription: tie.longDescription?.trim() ?? "",
    ...(tie.sortOrder !== undefined ? { sortOrder: tie.sortOrder } : {}),
  };
}

function toPayload(graph: CharacterRelationshipGraph) {
  return {
    focusOffsetX: clampOffset(graph.focusOffsetX),
    focusOffsetY: clampOffset(graph.focusOffsetY),
    focusShortDescription: graph.focusShortDescription?.trim() ?? "",
    focusLongDescription: graph.focusLongDescription?.trim() ?? "",
    ties: graph.ties.map((tie, index) =>
      serializeTie(graph.characterId, { ...tie, sortOrder: index })
    ),
  };
}

export const relationshipService = {
  get: async (characterId: string): Promise<RelationshipMapRecord> => {
    const data = await api.get<unknown>(
      paths.characters.relationships(characterId)
    );
    return toRecord(characterId, data);
  },

  create: async (
    graph: CharacterRelationshipGraph
  ): Promise<RelationshipMapRecord> => {
    const data = await api.post<unknown>(
      paths.characters.relationships(graph.characterId),
      toPayload(graph)
    );
    return toRecord(graph.characterId, data);
  },

  update: async (
    graph: CharacterRelationshipGraph
  ): Promise<RelationshipMapRecord> => {
    const data = await api.put<unknown>(
      paths.characters.relationships(graph.characterId),
      toPayload(graph)
    );
    return toRecord(graph.characterId, data);
  },

  /** Persists only main character's short/long descriptions. */
  saveFocus: async (
    characterId: string,
    payload: { focusShortDescription: string; focusLongDescription: string }
  ): Promise<RelationshipMapRecord> => {
    const data = await api.patch<unknown>(
      paths.characters.relationshipFocus(characterId),
      {
        focusShortDescription: payload.focusShortDescription.trim(),
        focusLongDescription: payload.focusLongDescription.trim(),
      }
    );
    return toRecord(characterId, data);
  },

  /** Adds a single character connection to the map. */
  addTie: async (
    characterId: string,
    payload: RelationshipTiePayload
  ): Promise<RelationshipMapRecord> => {
    const data = await api.post<unknown>(
      paths.characters.relationshipTies(characterId),
      serializeTie(characterId, payload)
    );
    return toRecord(characterId, data);
  },

  /** Updates a single character connection on the map. */
  updateTie: async (
    characterId: string,
    tieId: string,
    payload: Omit<RelationshipTiePayload, "id">
  ): Promise<RelationshipMapRecord> => {
    const data = await api.patch<unknown>(
      paths.characters.relationshipTieById(characterId, tieId),
      serializeTie(characterId, payload)
    );
    return toRecord(characterId, data);
  },

  /** Deletes a single character connection (and dependent branches). */
  deleteTie: async (
    characterId: string,
    tieId: string
  ): Promise<RelationshipMapRecord> => {
    const data = await api.delete<unknown>(
      paths.characters.relationshipTieById(characterId, tieId)
    );
    return toRecord(characterId, data);
  },

  /** Persists node positions (focus or tie) and/or arrow curveBias. */
  updateLayout: async (
    characterId: string,
    patch: RelationshipLayoutPatch
  ): Promise<RelationshipMapRecord> => {
    const body: RelationshipLayoutPatch = {};
    if (patch.focusOffsetX !== undefined) {
      body.focusOffsetX = clampOffset(patch.focusOffsetX);
    }
    if (patch.focusOffsetY !== undefined) {
      body.focusOffsetY = clampOffset(patch.focusOffsetY);
    }
    if (patch.tie) {
      body.tie = {
        id: patch.tie.id,
        ...(patch.tie.offsetX !== undefined
          ? { offsetX: clampOffset(patch.tie.offsetX) }
          : {}),
        ...(patch.tie.offsetY !== undefined
          ? { offsetY: clampOffset(patch.tie.offsetY) }
          : {}),
        ...(patch.tie.curveBias !== undefined
          ? { curveBias: clampCurveBias(patch.tie.curveBias) }
          : {}),
      };
    }
    const data = await api.patch<unknown>(
      paths.characters.relationshipLayout(characterId),
      body
    );
    return toRecord(characterId, data);
  },

  /** Deletes the saved map. A later save creates it again. */
  reset: async (characterId: string): Promise<RelationshipMapRecord> => {
    const data = await api.delete<unknown>(
      paths.characters.relationships(characterId)
    );
    return toRecord(characterId, data);
  },
};
