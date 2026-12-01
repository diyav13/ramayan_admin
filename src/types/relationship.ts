/**
 * Per-character relationship graph.
 *
 * Each person is attached to someone already on the map (usually the focus
 * character). That lets you branch from anyone — e.g. Bharata → his wife —
 * not only expand above/below the main character.
 */

export type RelationshipCategory = "family" | "allies";

export type RelationshipFilter = "all" | RelationshipCategory;

/** Relative generation vs the person they branch from. 0 = beside them. */
export type RelationshipGeneration = number;

export interface CharacterRelationshipTie {
  id: string;
  /** Person being placed on the map. */
  relatedCharacterId: string;
  /** Short role label, e.g. Father, Wife — relative to `relativeToCharacterId`. */
  label: string;
  category: RelationshipCategory;
  /**
   * Who this person branches from.
   * Defaults to the map’s focus character when missing (legacy data).
   */
  relativeToCharacterId: string;
  /**
   * Generation relative to `relativeToCharacterId`.
   * Negative = above, 0 = beside, positive = below.
   */
  generation: RelationshipGeneration;
  sortOrder: number;
}

export interface CharacterRelationshipGraph {
  characterId: string;
  ties: CharacterRelationshipTie[];
  updatedAt: string;
}

export type CharacterRelationshipTieInput = Omit<
  CharacterRelationshipTie,
  "id" | "sortOrder"
> & {
  id?: string;
  sortOrder?: number;
};

export const RELATIONSHIP_CATEGORY_OPTIONS: {
  value: RelationshipCategory;
  label: string;
}[] = [
  { value: "family", label: "Family" },
  { value: "allies", label: "Allies" },
];

export const RELATIONSHIP_GENERATION_MIN = -4;
export const RELATIONSHIP_GENERATION_MAX = 4;

export function generationLabel(generation: number): string {
  if (generation === 0) return "Beside";
  if (generation === -1) return "Above";
  if (generation === 1) return "Below";
  const rows = Math.abs(generation);
  return generation < 0 ? `${rows} above` : `${rows} below`;
}

const LABEL_HINTS: Record<
  string,
  { generation: number; category: RelationshipCategory }
> = {
  grandfather: { generation: -2, category: "family" },
  grandmother: { generation: -2, category: "family" },
  father: { generation: -1, category: "family" },
  mother: { generation: -1, category: "family" },
  "father-in-law": { generation: -1, category: "family" },
  "mother-in-law": { generation: -1, category: "family" },
  uncle: { generation: -1, category: "family" },
  aunt: { generation: -1, category: "family" },
  wife: { generation: 0, category: "family" },
  husband: { generation: 0, category: "family" },
  brother: { generation: 0, category: "family" },
  sister: { generation: 0, category: "family" },
  friend: { generation: 0, category: "allies" },
  ally: { generation: 0, category: "allies" },
  companion: { generation: 0, category: "allies" },
  guru: { generation: 0, category: "allies" },
  mentor: { generation: 0, category: "allies" },
  son: { generation: 1, category: "family" },
  daughter: { generation: 1, category: "family" },
  grandson: { generation: 2, category: "family" },
  granddaughter: { generation: 2, category: "family" },
};

function labelHint(label: string) {
  return LABEL_HINTS[label.trim().toLowerCase()];
}

/** Guess map position from a common relationship label. */
export function guessGenerationFromLabel(label: string): number | null {
  return labelHint(label)?.generation ?? null;
}

export function guessCategoryFromLabel(label: string): RelationshipCategory {
  return labelHint(label)?.category ?? "family";
}

export const RELATIONSHIP_LABEL_SUGGESTIONS = [
  "Father",
  "Mother",
  "Grandfather",
  "Grandmother",
  "Uncle",
  "Aunt",
  "Wife",
  "Husband",
  "Brother",
  "Sister",
  "Son",
  "Daughter",
  "Grandson",
  "Granddaughter",
  "Father-in-law",
  "Mother-in-law",
  "Guru",
  "Friend",
  "Ally",
  "Companion",
  "Mentor",
] as const;
