import { api } from "@/lib/api";
import { paths } from "@/lib/api/paths";
import {
  clampCurveBias,
  clampOffset,
} from "@/lib/relationships/geometry";
import { normalizeRelationshipGraph } from "@/lib/relationships/storage";
import type { CharacterRelationshipGraph } from "@/types/relationship";

export type RelationshipMapRecord = CharacterRelationshipGraph & {
  /** False when this character has never had a map saved. */
  exists: boolean;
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

function toPayload(graph: CharacterRelationshipGraph) {
  return {
    focusOffsetX: clampOffset(graph.focusOffsetX),
    focusOffsetY: clampOffset(graph.focusOffsetY),
    focusShortDescription: graph.focusShortDescription?.trim() ?? "",
    focusLongDescription: graph.focusLongDescription?.trim() ?? "",
    ties: graph.ties.map((tie, index) => {
      const isAlliance = tie.category === "allies";
      return {
        id: tie.id,
        relatedCharacterId: tie.relatedCharacterId,
        label: tie.label.trim(),
        category: tie.category,
        // Allies/enemies always hang off the focus on a fixed board.
        relativeToCharacterId: isAlliance
          ? graph.characterId
          : tie.relativeToCharacterId || graph.characterId,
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
        sortOrder: index,
      };
    }),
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

  /** Deletes the saved map. A later save creates it again. */
  reset: async (characterId: string): Promise<RelationshipMapRecord> => {
    const data = await api.delete<unknown>(
      paths.characters.relationships(characterId)
    );
    return toRecord(characterId, data);
  },
};
