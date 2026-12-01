import { api } from "@/lib/api";
import { paths } from "@/lib/api/paths";
import { normalizeRelationshipGraph } from "@/lib/relationships/storage";
import type {
  CharacterRelationshipGraph,
  CharacterRelationshipTie,
} from "@/types/relationship";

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

function toPayload(graph: CharacterRelationshipGraph): {
  ties: CharacterRelationshipTie[];
} {
  return {
    ties: graph.ties.map((tie, index) => ({
      id: tie.id,
      relatedCharacterId: tie.relatedCharacterId,
      label: tie.label.trim(),
      category: tie.category,
      relativeToCharacterId: tie.relativeToCharacterId || graph.characterId,
      generation: tie.generation,
      sortOrder: index,
    })),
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
