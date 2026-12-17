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
  /**
   * Connector bend for the Figma-style S-curve (−1…1).
   * 0 = default auto curve; positive/negative skews the arc.
   */
  curveBias?: number;
  /** Fine position vs auto-layout (board px). */
  offsetX?: number;
  offsetY?: number;
  /** One-liner on the map card (required on save). */
  shortDescription?: string;
  /** Body of the info pop-up (required on save). */
  longDescription?: string;
  sortOrder: number;
}

export interface CharacterRelationshipGraph {
  characterId: string;
  ties: CharacterRelationshipTie[];
  updatedAt: string;
  /** Focus-node nudge vs auto-layout (board px). */
  focusOffsetX?: number;
  focusOffsetY?: number;
  /** Line under the main character's name (required on save). */
  focusShortDescription?: string;
  /** Main character's info pop-up body (required on save). */
  focusLongDescription?: string;
}

export const SHORT_DESCRIPTION_MAX = 120;
export const LONG_DESCRIPTION_MAX = 2000;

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
  { value: "allies", label: "Allies & Enemies" },
];

/**
 * Which row an `allies` tie sits on. Stored in `generation` so the API
 * shape is unchanged: negative = allies (top bus), positive = enemies
 * (bottom bus). 0 is legacy data and reads as an ally.
 */
export type AllianceSide = "ally" | "enemy";

export const ALLIANCE_GENERATION: Record<AllianceSide, number> = {
  ally: -1,
  enemy: 1,
};

export function allianceSide(
  tie: Pick<CharacterRelationshipTie, "generation">
): AllianceSide {
  return tie.generation > 0 ? "enemy" : "ally";
}

export const ALLIANCE_LABEL_SUGGESTIONS: Record<
  AllianceSide,
  readonly string[]
> = {
  ally: ["Ally", "Friend", "Companion", "Devotee", "Guru", "Mentor"],
  enemy: ["Enemy", "Adversary", "Rival", "Nemesis"],
};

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
  friend: { generation: -1, category: "allies" },
  ally: { generation: -1, category: "allies" },
  companion: { generation: -1, category: "allies" },
  devotee: { generation: -1, category: "allies" },
  guru: { generation: -1, category: "allies" },
  mentor: { generation: -1, category: "allies" },
  enemy: { generation: 1, category: "allies" },
  adversary: { generation: 1, category: "allies" },
  rival: { generation: 1, category: "allies" },
  nemesis: { generation: 1, category: "allies" },
  son: { generation: 1, category: "family" },
  daughter: { generation: 1, category: "family" },
  grandson: { generation: 2, category: "family" },
  granddaughter: { generation: 2, category: "family" },
};

/** Map position + group implied by a common label, if it is one. */
export function relationshipLabelHint(
  label: string
): { generation: number; category: RelationshipCategory } | null {
  return LABEL_HINTS[label.trim().toLowerCase()] ?? null;
}

/** Guess map position from a common relationship label. */
export function guessGenerationFromLabel(label: string): number | null {
  return relationshipLabelHint(label)?.generation ?? null;
}

export function guessCategoryFromLabel(label: string): RelationshipCategory {
  return relationshipLabelHint(label)?.category ?? "family";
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
] as const;
