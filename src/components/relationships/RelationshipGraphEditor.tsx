"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { RelationshipMapPreview } from "@/components/relationships/RelationshipMapPreview";
import { Button } from "@/components/ui/Button";
import {
  DarkSelectField,
  type DropdownOption,
} from "@/components/ui/DarkSelectField";
import { getErrorMessage } from "@/lib/api/errors";
import { loadCharactersCatalog } from "@/lib/catalog/options";
import {
  createTieId,
  graphFingerprint,
} from "@/lib/relationships/storage";
import {
  relationshipService,
  type RelationshipMapRecord,
} from "@/services/relationships";
import type { Character } from "@/types/character";
import {
  LONG_DESCRIPTION_MAX,
  SHORT_DESCRIPTION_MAX,
  ALLIANCE_GENERATION,
  ALLIANCE_LABEL_SUGGESTIONS,
  RELATIONSHIP_LABEL_SUGGESTIONS,
  allianceSide,
  generationLabel,
  guessGenerationFromLabel,
  relationshipLabelHint,
  type AllianceSide,
  type CharacterRelationshipGraph,
  type CharacterRelationshipTie,
  type RelationshipCategory,
  type RelationshipFilter,
} from "@/types/relationship";

type DraftTie = {
  id: string | null;
  relatedCharacterId: string;
  label: string;
  category: RelationshipCategory;
  relativeToCharacterId: string;
  generation: number;
  /** Figma connector bend (−1…1). */
  curveBias: number;
  offsetX: number;
  offsetY: number;
  shortDescription: string;
  longDescription: string;
};

type FocusTextDraft = {
  shortDescription: string;
  longDescription: string;
};

const CUSTOM_LABEL_VALUE = "__custom__";
/** Stand-in id so a person who is not on the map yet can appear in the preview. */
const DRAFT_PREVIEW_ID = "draft-preview";

function graphFromRecord(
  record: RelationshipMapRecord
): CharacterRelationshipGraph {
  return {
    characterId: record.characterId,
    ties: record.ties,
    updatedAt: record.updatedAt,
    focusOffsetX: record.focusOffsetX,
    focusOffsetY: record.focusOffsetY,
    focusShortDescription: record.focusShortDescription,
    focusLongDescription: record.focusLongDescription,
  };
}

function draftMatchesTie(draft: DraftTie, tieId: string): boolean {
  return draft.id === tieId || (!draft.id && tieId === DRAFT_PREVIEW_ID);
}

const DEFAULT_ALLIANCE_LABEL: Record<AllianceSide, string> = {
  ally: "Ally",
  enemy: "Enemy",
};

const ALLIANCE_SIDE_OPTIONS: { value: AllianceSide; label: string }[] = [
  { value: "ally", label: "Ally" },
  { value: "enemy", label: "Enemy" },
];

function isPresetRelationshipLabel(
  label: string,
  presets: readonly string[] = RELATIONSHIP_LABEL_SUGGESTIONS
): boolean {
  return presets.includes(label);
}

const FAMILY_GROUPS: { maxGeneration: number; title: string }[] = [
  { maxGeneration: -2, title: "Grandparents" },
  { maxGeneration: -1, title: "Parents & elders" },
  { maxGeneration: 0, title: "Spouse & siblings" },
  { maxGeneration: 1, title: "Children" },
  { maxGeneration: Infinity, title: "Grandchildren" },
];

/** Relationship dropdown, grouped by map row so the list is easy to scan. */
function relationshipOptions(
  presets: readonly string[],
  side: AllianceSide | null
): DropdownOption[] {
  const custom: DropdownOption = {
    value: CUSTOM_LABEL_VALUE,
    label: "Custom…",
    group: "Other",
    hint: "Type your own",
  };
  if (side) {
    const group = side === "ally" ? "Allies" : "Enemies";
    return [...presets.map((label) => ({ value: label, label, group })), custom];
  }
  const withGeneration = presets.map((label) => ({
    label,
    generation: relationshipLabelHint(label)?.generation ?? 0,
  }));
  withGeneration.sort((a, b) => a.generation - b.generation);
  return [
    ...withGeneration.map(({ label, generation }) => ({
      value: label,
      label,
      group:
        FAMILY_GROUPS.find((group) => generation <= group.maxGeneration)
          ?.title ?? "Family",
      hint: generationLabel(generation),
    })),
    custom,
  ];
}

/**
 * Apply a new label. The group always comes from the active tab; a known
 * label only picks the row/generation within that group.
 */
function draftWithLabel(prev: DraftTie, label: string): DraftTie {
  const hint = relationshipLabelHint(label);
  const sameGroupHint = hint?.category === prev.category ? hint : null;
  if (prev.category === "allies") {
    return {
      ...prev,
      label,
      generation: sameGroupHint?.generation ?? prev.generation,
    };
  }
  const generation = sameGroupHint?.generation ?? prev.generation;
  return {
    ...prev,
    label,
    generation,
    ...(generation !== prev.generation ? { offsetX: 0, offsetY: 0 } : {}),
  };
}

/** Allies & Enemies always hang off the focus on a fixed board. */
function draftWithCategory(
  prev: DraftTie,
  category: RelationshipCategory,
  focusId: string
): DraftTie {
  if (category === "family") {
    return {
      ...prev,
      category,
      generation: guessGenerationFromLabel(prev.label) ?? 0,
      offsetX: 0,
      offsetY: 0,
    };
  }
  const hint = relationshipLabelHint(prev.label);
  const side: AllianceSide =
    hint?.category === "allies"
      ? allianceSide(hint)
      : prev.category === "allies"
        ? allianceSide(prev)
        : "ally";
  return {
    ...prev,
    category,
    relativeToCharacterId: focusId,
    generation: ALLIANCE_GENERATION[side],
    curveBias: 0,
    offsetX: 0,
    offsetY: 0,
  };
}

function draftWithSide(prev: DraftTie, side: AllianceSide): DraftTie {
  const otherSide: AllianceSide = side === "ally" ? "enemy" : "ally";
  const keepLabel =
    prev.label.trim() &&
    !isPresetRelationshipLabel(prev.label, ALLIANCE_LABEL_SUGGESTIONS[otherSide]);
  return {
    ...prev,
    generation: ALLIANCE_GENERATION[side],
    label: keepLabel ? prev.label : DEFAULT_ALLIANCE_LABEL[side],
  };
}

/**
 * Map preview while the form is open. The saved graph is unchanged until
 * Update, and the API is unchanged until Save map.
 */
function overlayDraft(
  ties: CharacterRelationshipTie[],
  draft: DraftTie | null,
  focusId: string
): { ties: CharacterRelationshipTie[]; activeId: string | null } {
  if (!draft) return { ties, activeId: null };

  const relatedCharacterId = draft.relatedCharacterId.trim();
  if (!relatedCharacterId) return { ties, activeId: draft.id };

  const relativeToCharacterId =
    draft.relativeToCharacterId.trim() || focusId;
  if (relatedCharacterId === relativeToCharacterId) {
    return { ties, activeId: draft.id };
  }

  const id = draft.id ?? DRAFT_PREVIEW_ID;
  const current = ties.find((tie) => tie.id === id);
  const next: CharacterRelationshipTie = {
    id,
    relatedCharacterId,
    label: draft.label.trim() || "New",
    category: draft.category,
    relativeToCharacterId,
    generation: draft.generation,
    curveBias: draft.curveBias,
    offsetX: draft.offsetX,
    offsetY: draft.offsetY,
    shortDescription: draft.shortDescription.trim() || undefined,
    longDescription: draft.longDescription.trim() || undefined,
    sortOrder: current?.sortOrder ?? ties.length,
  };
  const without = ties.filter(
    (tie) => tie.id !== id && tie.relatedCharacterId !== relatedCharacterId
  );
  return { ties: [...without, next], activeId: id };
}

function isDraftChanged(
  ties: CharacterRelationshipTie[],
  draft: DraftTie | null,
  focusId: string
): boolean {
  if (!draft) return false;
  if (!draft.id) {
    return Boolean(draft.relatedCharacterId.trim() || draft.label.trim());
  }
  const existing = ties.find((tie) => tie.id === draft.id);
  if (!existing) return true;
  return (
    existing.relatedCharacterId !== draft.relatedCharacterId ||
    existing.label !== draft.label ||
    existing.category !== draft.category ||
    (existing.relativeToCharacterId || focusId) !==
      (draft.relativeToCharacterId || focusId) ||
    existing.generation !== draft.generation ||
    (existing.curveBias ?? 0) !== draft.curveBias ||
    (existing.offsetX ?? 0) !== draft.offsetX ||
    (existing.offsetY ?? 0) !== draft.offsetY ||
    (existing.shortDescription ?? "") !== draft.shortDescription.trim() ||
    (existing.longDescription ?? "") !== draft.longDescription.trim()
  );
}

type RelationshipGraphEditorProps = {
  character: Character;
  onBack: () => void;
  onMapExistsChange?: (exists: boolean) => void;
};

export function RelationshipGraphEditor({
  character,
  onBack,
  onMapExistsChange,
}: RelationshipGraphEditorProps) {
  const [catalog, setCatalog] = useState<Character[]>([]);
  const [graph, setGraph] = useState<CharacterRelationshipGraph | null>(null);
  const [mapExists, setMapExists] = useState(false);
  const [savedFingerprint, setSavedFingerprint] = useState("");
  const [filter, setFilter] = useState<RelationshipFilter>("family");
  const [draft, setDraft] = useState<DraftTie | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [focusDraft, setFocusDraft] = useState<FocusTextDraft | null>(null);
  const [focusFormError, setFocusFormError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const graphRef = useRef(graph);
  graphRef.current = graph;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [people, existing] = await Promise.all([
          loadCharactersCatalog(),
          relationshipService.get(character.id),
        ]);
        if (cancelled) return;
        const loaded = graphFromRecord(existing);
        setCatalog(people);
        setGraph(loaded);
        setMapExists(existing.exists);
        setSavedFingerprint(graphFingerprint(loaded));
        if (
          !loaded.focusShortDescription?.trim() ||
          !loaded.focusLongDescription?.trim()
        ) {
          setFocusDraft({
            shortDescription: loaded.focusShortDescription ?? "",
            longDescription: loaded.focusLongDescription ?? "",
          });
        }
      } catch (err) {
        if (cancelled) return;
        setError(getErrorMessage(err, "Failed to load relationship map"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [character.id]);

  const charactersById = useMemo(() => {
    const map = new Map<
      string,
      Pick<Character, "id" | "name" | "imageUrl" | "title" | "description">
    >();
    for (const person of catalog) {
      map.set(person.id, {
        id: person.id,
        name: person.name,
        imageUrl: person.imageUrl,
        title: person.title,
        description: person.description,
      });
    }
    map.set(character.id, {
      id: character.id,
      name: character.name,
      imageUrl: character.imageUrl,
      title: character.title,
      description: character.description,
    });
    return map;
  }, [catalog, character]);

  const usedRelatedIds = useMemo(
    () =>
      new Set(
        (graph?.ties ?? [])
          .filter((tie) => tie.id !== draft?.id)
          .map((tie) => tie.relatedCharacterId)
      ),
    [graph?.ties, draft?.id]
  );

  const selectableOptions = useMemo(
    () =>
      catalog
        .filter((person) => person.id !== character.id)
        .filter(
          (person) =>
            !usedRelatedIds.has(person.id) ||
            person.id === draft?.relatedCharacterId
        )
        .map((person) => ({ value: person.id, label: person.name })),
    [catalog, character.id, usedRelatedIds, draft?.relatedCharacterId]
  );

  /** Who you can branch from: focus + everyone already on the map. */
  const branchFromOptions = useMemo(() => {
    const options = [
      {
        value: character.id,
        label: `${character.name} (main)`,
      },
    ];
    for (const tie of graph?.ties ?? []) {
      if (tie.relatedCharacterId === draft?.relatedCharacterId) continue;
      const person = charactersById.get(tie.relatedCharacterId);
      if (!person) continue;
      options.push({ value: person.id, label: person.name });
    }
    return options;
  }, [character, graph?.ties, charactersById, draft?.relatedCharacterId]);

  const activeTab: RelationshipCategory =
    filter === "allies" ? "allies" : "family";

  const sortedTies = useMemo(() => {
    const inTab = (graph?.ties ?? []).filter(
      (tie) => tie.category === activeTab
    );
    if (activeTab === "allies") {
      return inTab.sort((a, b) => {
        const aSide = allianceSide(a) === "ally" ? 0 : 1;
        const bSide = allianceSide(b) === "ally" ? 0 : 1;
        if (aSide !== bSide) return aSide - bSide;
        return a.sortOrder - b.sortOrder;
      });
    }
    return inTab.sort((a, b) => {
      const aMain = a.relativeToCharacterId === character.id ? 0 : 1;
      const bMain = b.relativeToCharacterId === character.id ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      if (a.generation !== b.generation) return a.generation - b.generation;
      return a.sortOrder - b.sortOrder;
    });
  }, [graph?.ties, character.id, activeTab]);

  const dirty =
    graph !== null && graphFingerprint(graph) !== savedFingerprint;

  const hasFocusText = Boolean(
    graph?.focusShortDescription?.trim() &&
      graph?.focusLongDescription?.trim()
  );

  const focusDraftChanged = Boolean(
    focusDraft &&
      graph &&
      (focusDraft.shortDescription !== (graph.focusShortDescription ?? "") ||
        focusDraft.longDescription !== (graph.focusLongDescription ?? ""))
  );

  const preview = useMemo(
    () => overlayDraft(graph?.ties ?? [], draft, character.id),
    [graph?.ties, draft, character.id]
  );

  const draftChanged = useMemo(
    () => isDraftChanged(graph?.ties ?? [], draft, character.id),
    [graph?.ties, draft, character.id]
  );

  const startAdd = (relativeToCharacterId = character.id) => {
    if (!hasFocusText) {
      setDraft(null);
      setConfirmDeleteId(null);
      setFocusFormError(
        "Add short and long descriptions for the main character first."
      );
      setFocusDraft({
        shortDescription: graph?.focusShortDescription ?? "",
        longDescription: graph?.focusLongDescription ?? "",
      });
      return;
    }
    setFocusDraft(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setFilter("family");
    setDraft({
      id: null,
      relatedCharacterId: "",
      label: "",
      category: "family",
      relativeToCharacterId,
      generation: relativeToCharacterId === character.id ? 0 : 1,
      curveBias: 0,
      offsetX: 0,
      offsetY: 0,
      shortDescription: "",
      longDescription: "",
    });
  };

  const startAddAlliance = () => {
    if (!hasFocusText) {
      setDraft(null);
      setConfirmDeleteId(null);
      setFocusFormError(
        "Add short and long descriptions for the main character first."
      );
      setFocusDraft({
        shortDescription: graph?.focusShortDescription ?? "",
        longDescription: graph?.focusLongDescription ?? "",
      });
      return;
    }
    const side: AllianceSide = "ally";
    setFocusDraft(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setFilter("allies");
    setDraft({
      id: null,
      relatedCharacterId: "",
      label: DEFAULT_ALLIANCE_LABEL[side],
      category: "allies",
      relativeToCharacterId: character.id,
      generation: ALLIANCE_GENERATION[side],
      curveBias: 0,
      offsetX: 0,
      offsetY: 0,
      shortDescription: "",
      longDescription: "",
    });
  };

  const startEdit = (tie: CharacterRelationshipTie) => {
    setFocusDraft(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setFilter(tie.category);
    setDraft({
      id: tie.id,
      relatedCharacterId: tie.relatedCharacterId,
      label: tie.label,
      category: tie.category,
      relativeToCharacterId: tie.relativeToCharacterId || character.id,
      generation: tie.generation,
      curveBias: tie.curveBias ?? 0,
      offsetX: tie.offsetX ?? 0,
      offsetY: tie.offsetY ?? 0,
      shortDescription: tie.shortDescription ?? "",
      longDescription: tie.longDescription ?? "",
    });
  };

  const startEditFocus = () => {
    if (!graph) return;
    setDraft(null);
    setConfirmDeleteId(null);
    setFocusFormError(null);
    setFocusDraft({
      shortDescription: graph.focusShortDescription ?? "",
      longDescription: graph.focusLongDescription ?? "",
    });
  };

  const saveFocusText = () => {
    if (!focusDraft) return;
    const shortDescription = focusDraft.shortDescription.trim();
    const longDescription = focusDraft.longDescription.trim();
    if (!shortDescription) {
      setFocusFormError("Short description is required.");
      return;
    }
    if (!longDescription) {
      setFocusFormError("Long description is required.");
      return;
    }
    setFocusFormError(null);
    setGraph((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        focusShortDescription: shortDescription,
        focusLongDescription: longDescription,
      };
      graphRef.current = next;
      return next;
    });
    setFocusDraft(null);
  };

  const cancelDraft = () => {
    setDraft(null);
    setFormError(null);
  };

  const applyLabel = (label: string) => {
    if (!draft) return;
    setDraft(draftWithLabel(draft, label));
  };

  /** The map tabs are the only group switch — an open form follows them. */
  const changeTab = (tab: RelationshipFilter) => {
    setFilter(tab);
    if (tab === "all") return;
    setFormError(null);
    setDraft((prev) =>
      prev && prev.category !== tab
        ? draftWithCategory(prev, tab, character.id)
        : prev
    );
  };

  const syncDraftGeometry = (
    tieId: string,
    geometry: Partial<Pick<DraftTie, "curveBias" | "offsetX" | "offsetY">>
  ) => {
    setDraft((prev) =>
      prev && draftMatchesTie(prev, tieId) ? { ...prev, ...geometry } : prev
    );
  };

  const applyCurveBias = (tieId: string, curveBias: number) => {
    syncDraftGeometry(tieId, { curveBias });
    if (tieId === DRAFT_PREVIEW_ID) return;
    setGraph((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        ties: prev.ties.map((tie) =>
          tie.id === tieId ? { ...tie, curveBias } : tie
        ),
      };
      graphRef.current = next;
      return next;
    });
  };

  const applyNodeMove = (patch: {
    characterId: string;
    tieId: string | null;
    offsetX: number;
    offsetY: number;
  }) => {
    if (patch.tieId === null) {
      setGraph((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          focusOffsetX: patch.offsetX,
          focusOffsetY: patch.offsetY,
        };
        graphRef.current = next;
        return next;
      });
      return;
    }

    syncDraftGeometry(patch.tieId, {
      offsetX: patch.offsetX,
      offsetY: patch.offsetY,
    });

    if (patch.tieId === DRAFT_PREVIEW_ID) return;

    setGraph((prev) => {
      if (!prev) return prev;
      const next = {
        ...prev,
        ties: prev.ties.map((tie) =>
          tie.id === patch.tieId
            ? { ...tie, offsetX: patch.offsetX, offsetY: patch.offsetY }
            : tie
        ),
      };
      graphRef.current = next;
      return next;
    });
  };

  const upsertDraft = () => {
    if (!graph || !draft) return;
    setFormError(null);

    if (
      !graph.focusShortDescription?.trim() ||
      !graph.focusLongDescription?.trim()
    ) {
      setFormError(
        "Add short and long descriptions for the main character first."
      );
      setDraft(null);
      setFocusFormError(
        !graph.focusShortDescription?.trim()
          ? "Short description is required."
          : "Long description is required."
      );
      setFocusDraft({
        shortDescription: graph.focusShortDescription ?? "",
        longDescription: graph.focusLongDescription ?? "",
      });
      return;
    }

    const isAlliance = draft.category === "allies";
    const relatedCharacterId = draft.relatedCharacterId.trim();
    const side = isAlliance ? allianceSide(draft) : null;
    const label = isAlliance
      ? DEFAULT_ALLIANCE_LABEL[side!]
      : draft.label.trim();
    const relativeToCharacterId = isAlliance
      ? character.id
      : draft.relativeToCharacterId.trim() || character.id;

    if (!relatedCharacterId) {
      setFormError("Choose who to add.");
      return;
    }
    if (!isAlliance && !label) {
      setFormError("Choose how they are related.");
      return;
    }
    if (relatedCharacterId === relativeToCharacterId) {
      setFormError("A person cannot branch from themselves.");
      return;
    }
    const shortDescription = draft.shortDescription.trim();
    const longDescription = draft.longDescription.trim();
    if (!shortDescription) {
      setFormError("Short description is required.");
      return;
    }
    if (!longDescription) {
      setFormError("Long description is required.");
      return;
    }

    const nextTie: CharacterRelationshipTie = {
      id: draft.id ?? createTieId(),
      relatedCharacterId,
      label,
      category: draft.category,
      relativeToCharacterId,
      generation: isAlliance
        ? ALLIANCE_GENERATION[allianceSide(draft)]
        : draft.generation,
      curveBias: isAlliance ? 0 : draft.curveBias,
      offsetX: isAlliance ? 0 : draft.offsetX,
      offsetY: isAlliance ? 0 : draft.offsetY,
      shortDescription,
      longDescription,
      sortOrder: 0,
    };

    setGraph((prev) => {
      if (!prev) return prev;
      const without = prev.ties.filter((tie) => tie.id !== nextTie.id);
      const ties = [...without, nextTie].map((tie, index) => ({
        ...tie,
        sortOrder: index,
      }));
      const next = { ...prev, ties };
      graphRef.current = next;
      return next;
    });

    setDraft(null);
  };

  const removeTie = (tieId: string) => {
    setGraph((prev) => {
      if (!prev) return prev;
      const removing = prev.ties.find((tie) => tie.id === tieId);
      if (!removing) return prev;

      // Drop the person and anyone whose branch depended only on them.
      const removedIds = new Set<string>([removing.relatedCharacterId]);
      let ties = prev.ties.filter((tie) => tie.id !== tieId);
      let changed = true;
      while (changed) {
        changed = false;
        const next = ties.filter((tie) => {
          if (removedIds.has(tie.relativeToCharacterId)) {
            removedIds.add(tie.relatedCharacterId);
            changed = true;
            return false;
          }
          return true;
        });
        ties = next;
      }

      return {
        ...prev,
        ties: ties.map((tie, index) => ({ ...tie, sortOrder: index })),
      };
    });
    setConfirmDeleteId(null);
    if (draft?.id === tieId) setDraft(null);
  };

  const handleSave = useCallback(async () => {
    if (!graph || resetting) return;
    const current = graphRef.current ?? graph;
    if (
      !current.focusShortDescription?.trim() ||
      !current.focusLongDescription?.trim()
    ) {
      setError(
        "Add short and long descriptions for the main character before saving."
      );
      setDraft(null);
      setConfirmDeleteId(null);
      setFocusFormError(
        !current.focusShortDescription?.trim()
          ? "Short description is required."
          : "Long description is required."
      );
      setFocusDraft({
        shortDescription: current.focusShortDescription ?? "",
        longDescription: current.focusLongDescription ?? "",
      });
      return;
    }
    const incomplete = current.ties.find(
      (tie) => !tie.shortDescription?.trim() || !tie.longDescription?.trim()
    );
    if (incomplete) {
      setError(
        "Every person on the map needs short and long descriptions before saving."
      );
      startEdit(incomplete);
      setFormError(
        !incomplete.shortDescription?.trim()
          ? "Short description is required."
          : "Long description is required."
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved = mapExists
        ? await relationshipService.update(current)
        : await relationshipService.create(current);
      const next = graphFromRecord(saved);
      graphRef.current = next;
      setGraph(next);
      setMapExists(true);
      const nextFp = graphFingerprint(next);
      setSavedFingerprint(nextFp);
      setDraft(null);
      onMapExistsChange?.(true);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save relationship map"));
    } finally {
      setSaving(false);
    }
  }, [graph, mapExists, onMapExistsChange, resetting]);

  const handleReset = useCallback(async () => {
    if (!graph || saving || resetting) return;

    setResetting(true);
    setError(null);
    try {
      const cleared = mapExists
        ? await relationshipService.reset(character.id)
        : {
            characterId: character.id,
            ties: [],
            updatedAt: new Date(0).toISOString(),
            exists: false,
          };
      const next = graphFromRecord(cleared);
      setGraph(next);
      setMapExists(false);
      setSavedFingerprint(graphFingerprint(next));
      setDraft(null);
      setConfirmDeleteId(null);
      setConfirmReset(false);
      setFormError(null);
      setFilter("all");
      onMapExistsChange?.(false);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to delete relationship map"));
    } finally {
      setResetting(false);
    }
  }, [character.id, graph, mapExists, onMapExistsChange, resetting, saving]);

  const handleBack = () => {
    if (
      (dirty || draftChanged || focusDraftChanged) &&
      !window.confirm("You have unsaved changes. Leave without saving?")
    ) {
      return;
    }
    onBack();
  };

  if (loading || !graph) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 inline-flex h-7 w-fit items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-muted)] transition hover:bg-white/5 hover:text-white"
        >
          <span aria-hidden className="text-sm leading-none">
            ←
          </span>
          Back
        </button>
        <div
          className="min-h-0 flex-1 animate-pulse rounded-lg border border-white/5 bg-[var(--surface-alt)]"
          role="status"
          aria-busy="true"
        >
          <span className="sr-only">Loading…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBack}
          className="-ml-1 inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-muted)] transition hover:bg-white/5 hover:text-white"
        >
          <span aria-hidden className="text-[13px] leading-none">
            ←
          </span>
          Back
        </button>
        {confirmReset ? (
          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-xs text-[var(--text-muted)]">
              Delete / Reset?
            </span>
            <button
              type="button"
              onClick={() => void handleReset()}
              disabled={resetting}
              className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-xs text-red-300 hover:bg-red-500/20 disabled:opacity-60"
            >
              {resetting ? "Deleting…" : "Yes"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              disabled={resetting}
              className="rounded border border-white/10 px-2 py-1 text-xs hover:bg-white/10"
            >
              No
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            disabled={
              saving || resetting || (!mapExists && graph.ties.length === 0)
            }
            title="Delete / Reset"
            className="ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-red-500/30 px-2.5 text-[11px] font-semibold text-red-300 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <DeleteIcon />
            Delete / Reset
          </button>
        )}
      </div>

      {error ? <ErrorBanner message={error} /> : null}

      <div className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-white/5 bg-[var(--surface-alt)]">
          {focusDraft ? (
            <FocusTextForm
              focus={character}
              draft={focusDraft}
              setDraft={setFocusDraft}
              formError={focusFormError}
              onCancel={() => {
                if (!hasFocusText) {
                  if (
                    focusDraftChanged &&
                    !window.confirm(
                      "Main character text is required. Discard what you typed?"
                    )
                  ) {
                    return;
                  }
                  // Stay on the required first step.
                  setFocusFormError(
                    "Add short and long descriptions before creating connections."
                  );
                  setFocusDraft({
                    shortDescription: graph.focusShortDescription ?? "",
                    longDescription: graph.focusLongDescription ?? "",
                  });
                  return;
                }
                if (
                  focusDraftChanged &&
                  !window.confirm("Discard unsaved text changes?")
                ) {
                  return;
                }
                setFocusDraft(null);
                setFocusFormError(null);
              }}
              requiredFirstStep={!hasFocusText}
              onSubmit={saveFocusText}
            />
          ) : draft ? (
            <BranchTieForm
              key={
                draft.category === "allies"
                  ? `${draft.id ?? "new"}:allies`
                  : `${draft.id ?? "new"}:family`
              }
              focusName={character.name}
              draft={draft}
              setDraft={setDraft}
              selectableOptions={selectableOptions}
              branchFromOptions={branchFromOptions}
              formError={formError}
              onPickLabel={applyLabel}
              personDescription={
                charactersById.get(draft.relatedCharacterId)?.description ?? ""
              }
              onCancel={cancelDraft}
              onSubmit={upsertDraft}
            />
          ) : (
            <PeopleList
              tab={activeTab}
              focusName={character.name}
              focusId={character.id}
              ties={sortedTies}
              charactersById={charactersById}
              confirmDeleteId={confirmDeleteId}
              onAdd={() => startAdd(character.id)}
              onAddAlliance={() => startAddAlliance()}
              onEdit={startEdit}
              onAskDelete={setConfirmDeleteId}
              onCancelDelete={() => setConfirmDeleteId(null)}
              onConfirmDelete={removeTie}
              focusShortDescription={graph.focusShortDescription ?? ""}
              focusLongDescription={graph.focusLongDescription ?? ""}
              canAddConnections={hasFocusText}
              onEditFocus={startEditFocus}
            />
          )}

          {!draft && !focusDraft ? (
            <div className="flex shrink-0 gap-2 border-t border-white/5 p-3">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSave()}
                disabled={saving || resetting || !dirty}
                className="!h-10 flex-1 !text-xs"
              >
                {saving ? "Saving…" : dirty ? "Save map" : "Saved"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleBack}
                disabled={saving || resetting}
                className="!h-10 !text-xs"
              >
                Cancel
              </Button>
            </div>
          ) : null}
        </aside>

        <div className="min-h-0 overflow-hidden">
          <RelationshipMapPreview
            focus={character}
            ties={preview.ties}
            charactersById={charactersById}
            filter={filter}
            onFilterChange={changeTab}
            activeTieId={preview.activeId}
            focusOffsetX={graph.focusOffsetX}
            focusOffsetY={graph.focusOffsetY}
            focusShortDescription={graph.focusShortDescription}
            onSelectTie={(tieId) => {
              if (!hasFocusText) {
                startEditFocus();
                return;
              }
              if (draft && tieId === preview.activeId) return;
              const tie = graph.ties.find((item) => item.id === tieId);
              if (tie) startEdit(tie);
            }}
            onCurveBiasChange={applyCurveBias}
            onCurveBiasCommit={applyCurveBias}
            onNodeMove={applyNodeMove}
            onAddBranchFrom={
              hasFocusText
                ? (characterId) => startAdd(characterId)
                : undefined
            }
            geometryStatus={
              dirty ? "Unsaved changes — press Save map when done" : null
            }
          />
        </div>
      </div>
    </div>
  );
}

type PeopleLookup = Map<
  string,
  Pick<Character, "id" | "name" | "imageUrl" | "title" | "description">
>;

function PeopleList({
  tab,
  focusName,
  focusId,
  ties,
  charactersById,
  confirmDeleteId,
  onAdd,
  onAddAlliance,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
  focusShortDescription,
  focusLongDescription,
  canAddConnections,
  onEditFocus,
}: {
  tab: RelationshipCategory;
  focusName: string;
  focusId: string;
  ties: CharacterRelationshipTie[];
  charactersById: PeopleLookup;
  confirmDeleteId: string | null;
  onAdd: () => void;
  onAddAlliance: () => void;
  onEdit: (tie: CharacterRelationshipTie) => void;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (id: string) => void;
  focusShortDescription: string;
  focusLongDescription: string;
  canAddConnections: boolean;
  onEditFocus: () => void;
}) {
  const [descriptionsExpanded, setDescriptionsExpanded] = useState(false);
  const rowProps = {
    focusId,
    charactersById,
    confirmDeleteId,
    onEdit,
    onAskDelete,
    onCancelDelete,
    onConfirmDelete,
  };
  const isAlliances = tab === "allies";

  return (
    <>
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-white/5 px-3 py-2.5">
        <div className="min-w-0 flex-1 pr-1">
          <p className="text-sm font-semibold text-white">
            {isAlliances ? "Allies & Enemies" : "Family"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
            {isAlliances
              ? `Who stands with or against ${focusName}`
              : `People connected to ${focusName}`}
          </p>
        </div>
        <button
          type="button"
          onClick={isAlliances ? onAddAlliance : onAdd}
          disabled={!canAddConnections}
          title={
            canAddConnections ? undefined : "Add main character text first"
          }
          className="shrink-0 rounded bg-[var(--gold)] px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isAlliances ? "+ Add" : "+ Add person"}
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-2.5">
        <div className="overflow-hidden rounded-lg border border-[var(--gold)]/25 bg-gradient-to-b from-[var(--gold)]/12 to-black/10">
          <div
            className={`flex items-center justify-between gap-2 px-3 py-2 ${
              descriptionsExpanded && canAddConnections
                ? "border-b border-[var(--gold)]/15"
                : ""
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {focusName}
              </p>
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--gold)]/80">
                Main character
              </p>
            </div>
            {canAddConnections ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {descriptionsExpanded ? (
                  <button
                    type="button"
                    onClick={onEditFocus}
                    className="rounded border border-[var(--gold)]/30 bg-[var(--gold)]/10 px-2.5 py-1 text-[11px] font-medium text-[var(--gold)] hover:bg-[var(--gold)]/20"
                  >
                    Edit
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setDescriptionsExpanded((open) => !open)}
                  aria-expanded={descriptionsExpanded}
                  aria-label={
                    descriptionsExpanded
                      ? "Collapse descriptions"
                      : "Expand descriptions"
                  }
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--gold)] transition hover:bg-[var(--gold)]/15"
                >
                  <ChevronIcon direction={descriptionsExpanded ? "up" : "down"} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onEditFocus}
                className="shrink-0 rounded border border-[var(--gold)]/30 bg-[var(--gold)]/10 px-2.5 py-1 text-[11px] font-medium text-[var(--gold)] hover:bg-[var(--gold)]/20"
              >
                Add text
              </button>
            )}
          </div>

          {canAddConnections ? (
            descriptionsExpanded ? (
              <div className="space-y-0 divide-y divide-white/5">
                <div className="px-3 py-2.5">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--gold)]">
                      Short
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      On the map
                    </p>
                  </div>
                  <p className="text-[13px] font-medium leading-snug text-white">
                    {focusShortDescription}
                  </p>
                </div>
                <div className="px-3 py-2.5">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--gold)]">
                      Long
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      Info screen
                    </p>
                  </div>
                  <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-[#c4c0b8]">
                    {focusLongDescription}
                  </p>
                </div>
              </div>
            ) : null
          ) : (
            <p className="border-t border-[var(--gold)]/15 px-3 py-3 text-[11px] leading-snug text-[#f2c675]">
              Add short and long descriptions first — then you can create
              family or ally connections.
            </p>
          )}
        </div>

        {isAlliances ? (
          (["ally", "enemy"] as const).map((side) => {
            const sideTies = ties.filter((tie) => allianceSide(tie) === side);
            return (
              <section key={side} className="space-y-1.5 pt-2">
                <p
                  className={`px-0.5 text-[11px] font-medium uppercase tracking-[0.14em] ${
                    side === "ally" ? "text-[#5cbd80]" : "text-[#ff6b63]"
                  }`}
                >
                  {side === "ally" ? "Allies" : "Enemies"}
                  <span className="text-[#807d78]"> · {sideTies.length}</span>
                </p>
                {sideTies.length === 0 ? (
                  <p className="px-3 py-3 text-center text-xs text-[var(--text-muted)]">
                    None yet
                  </p>
                ) : (
                  sideTies.map((tie) => (
                    <PersonRow key={tie.id} tie={tie} {...rowProps} />
                  ))
                )}
              </section>
            );
          })
        ) : ties.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 px-3 py-6 text-center">
            <p className="text-sm text-white">No one linked yet</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Add a parent, partner, or child of {focusName}.
            </p>
          </div>
        ) : (
          ties.map((tie) => <PersonRow key={tie.id} tie={tie} {...rowProps} />)
        )}
      </div>
    </>
  );
}

function PersonRow({
  tie,
  focusId,
  charactersById,
  confirmDeleteId,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  tie: CharacterRelationshipTie;
  focusId: string;
  charactersById: PeopleLookup;
  confirmDeleteId: string | null;
  onEdit: (tie: CharacterRelationshipTie) => void;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (id: string) => void;
}) {
  const person = charactersById.get(tie.relatedCharacterId);
  const anchor = charactersById.get(tie.relativeToCharacterId || focusId);
  const confirming = confirmDeleteId === tie.id;
  const isAlliance = tie.category === "allies";
  const isSideBranch =
    !isAlliance && (tie.relativeToCharacterId || focusId) !== focusId;

  return (
    <div className="rounded-lg border border-white/8 bg-black/20 px-3 py-2.5 transition hover:border-white/15">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => onEdit(tie)}
          className="min-w-0 flex-1 text-left"
        >
          <p className="truncate text-sm font-semibold text-white">
            {person?.name ?? "Unknown"}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {tie.label}
            {isSideBranch ? (
              <>
                <span className="text-white/20"> · </span>
                <span className="text-[var(--gold)]/90">
                  via {anchor?.name ?? "branch"}
                </span>
              </>
            ) : null}
          </p>
          {tie.shortDescription?.trim() ? (
            <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-[#b3b0a9]">
              {tie.shortDescription.trim()}
            </p>
          ) : null}
        </button>

        {!confirming ? (
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => onEdit(tie)}
              className="rounded border border-white/10 px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-white/10 hover:text-white"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onAskDelete(tie.id)}
              className="rounded border border-red-500/30 px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10"
            >
              Remove
            </button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-1">
            <span className="text-[10px] text-[var(--text-muted)]">
              Remove?
            </span>
            <button
              type="button"
              onClick={() => onConfirmDelete(tie.id)}
              className="rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-400"
            >
              Yes
            </button>
            <button
              type="button"
              onClick={onCancelDelete}
              className="rounded border border-white/10 px-2 py-1 text-[11px]"
            >
              No
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function BranchTieForm({
  focusName,
  draft,
  setDraft,
  selectableOptions,
  branchFromOptions,
  formError,
  onPickLabel,
  personDescription,
  onCancel,
  onSubmit,
}: {
  focusName: string;
  draft: DraftTie;
  setDraft: Dispatch<SetStateAction<DraftTie | null>>;
  selectableOptions: { value: string; label: string }[];
  branchFromOptions: { value: string; label: string }[];
  formError: string | null;
  onPickLabel: (label: string) => void;
  /** Character bio — placeholder hint only; never shown as the map short line. */
  personDescription: string;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const isAlliance = draft.category === "allies";
  const side = allianceSide(draft);
  const presets = RELATIONSHIP_LABEL_SUGGESTIONS;
  const labelOptions = useMemo(
    () => relationshipOptions(presets, null),
    [presets]
  );

  // Parent remounts this form (via `key`) when the person or board changes.
  const [useCustomLabel, setUseCustomLabel] = useState(
    () =>
      !isAlliance &&
      Boolean(draft.label) &&
      !isPresetRelationshipLabel(draft.label, presets)
  );

  const relationshipSelectValue = useCustomLabel
    ? CUSTOM_LABEL_VALUE
    : isPresetRelationshipLabel(draft.label, presets)
      ? draft.label
      : "";

  function handleRelationshipSelect(value: string) {
    if (value === CUSTOM_LABEL_VALUE) {
      setUseCustomLabel(true);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              label: isPresetRelationshipLabel(prev.label, presets)
                ? ""
                : prev.label,
            }
          : prev
      );
      return;
    }
    setUseCustomLabel(false);
    onPickLabel(value);
  }

  const title = isAlliance
    ? draft.id
      ? "Edit connection"
      : "Add connection"
    : draft.id
      ? "Edit family member"
      : "Add family member";

  let step = 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/5 px-3 py-2.5">
        <p className="text-sm font-semibold capitalize text-white">{title}</p>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-muted)] transition hover:bg-white/5 hover:text-white"
        >
          <span aria-hidden className="text-[13px] leading-none">
            ←
          </span>
          Back to List
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
        {formError ? (
          <p className="rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-300">
            {formError}
          </p>
        ) : null}

        {isAlliance ? null : (
          <section className="space-y-2">
            <StepTitle n={++step} title="Connected to" />
            <p className="text-[11px] text-[var(--text-muted)]">
              Usually {focusName}. Pick someone else already on the map to
              attach them there instead.
            </p>
            <DarkSelectField
              label="Person"
              options={branchFromOptions}
              value={draft.relativeToCharacterId}
              onChange={(value) =>
                setDraft((prev) =>
                  prev ? { ...prev, relativeToCharacterId: value } : prev
                )
              }
              placeholder="Choose person…"
              menuMode="overlay"
              searchable
            />
          </section>
        )}

        <section className="space-y-2">
          <StepTitle n={++step} title="Who to add?" />
          <DarkSelectField
            label="Character"
            options={selectableOptions}
            value={draft.relatedCharacterId}
            onChange={(value) =>
              setDraft((prev) =>
                prev ? { ...prev, relatedCharacterId: value } : prev
              )
            }
            placeholder="Search a character…"
            menuMode="overlay"
            searchable
          />
        </section>

        {isAlliance ? (
          <section className="space-y-2">
            <StepTitle n={++step} title="Side" />
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              Allies hang from the top line, enemies from the dashed line
              below {focusName}.
            </p>
            <div className="flex rounded-lg bg-black/30 p-0.5">
              {ALLIANCE_SIDE_OPTIONS.map((option) => {
                const active = side === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? draftWithSide(prev, option.value) : prev
                      )
                    }
                    className={`h-9 flex-1 rounded-md text-xs font-semibold transition ${
                      active
                        ? option.value === "ally"
                          ? "bg-[#5cbd80] text-black"
                          : "bg-[#e5534b] text-white"
                        : "text-[var(--text-muted)] hover:text-white"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="space-y-2">
            <StepTitle n={++step} title="Relationship" />
            <DarkSelectField
              label="Relationship"
              options={labelOptions}
              value={relationshipSelectValue}
              onChange={handleRelationshipSelect}
              placeholder="Choose relationship…"
              menuMode="overlay"
              searchable
              searchPlaceholder="Search Father, Wife, Ally…"
            />
            {useCustomLabel ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Custom label
                </p>
                <input
                  value={draft.label}
                  autoFocus
                  onChange={(event) => onPickLabel(event.target.value)}
                  maxLength={80}
                  placeholder="e.g. Mentor, Rival, Guide…"
                  className="h-12 w-full rounded bg-[var(--surface)] px-4 text-sm text-white outline-none placeholder:text-[var(--text-muted)] focus:ring-1 focus:ring-[var(--gold)]"
                />
              </div>
            ) : null}
          </section>
        )}

        <section className="space-y-2">
          <StepTitle n={++step} title="Descriptions" />
          <DescriptionFields
            shortValue={draft.shortDescription}
            longValue={draft.longDescription}
            required
            shortPlaceholder={
              snippetPlaceholder(personDescription) ||
              (isAlliance
                ? "e.g. Finds Sita in Lanka."
                : "e.g. Eldest son of Dasharatha.")
            }
            onShortChange={(shortDescription) =>
              setDraft((prev) => (prev ? { ...prev, shortDescription } : prev))
            }
            onLongChange={(longDescription) =>
              setDraft((prev) => (prev ? { ...prev, longDescription } : prev))
            }
          />
        </section>
      </div>

      <div className="flex shrink-0 gap-2 border-t border-white/5 p-3">
        <Button
          type="button"
          size="sm"
          onClick={onSubmit}
          className="!h-10 flex-1 !text-xs"
        >
          {draft.id ? "Update" : "Add to map"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onCancel}
          className="!h-10 !text-xs"
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}

function snippetPlaceholder(description: string): string {
  const raw = description.trim();
  if (!raw) return "";
  return raw.length > 72 ? `${raw.slice(0, 69).trimEnd()}…` : raw;
}

function DescriptionFields({
  shortValue,
  longValue,
  shortPlaceholder,
  longPlaceholder = "A few sentences for the character info screen…",
  required = false,
  helperText,
  onShortChange,
  onLongChange,
}: {
  shortValue: string;
  longValue: string;
  shortPlaceholder: string;
  longPlaceholder?: string;
  required?: boolean;
  helperText?: React.ReactNode;
  onShortChange: (value: string) => void;
  onLongChange: (value: string) => void;
}) {
  return (
    <div className="space-y-3">
      <label className="block space-y-1.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Short · on the map
            {required ? <span className="text-[var(--gold)]"> *</span> : null}
          </span>
          <span className="text-[10px] text-white/35">
            {shortValue.length}/{SHORT_DESCRIPTION_MAX}
          </span>
        </span>
        <input
          value={shortValue}
          onChange={(event) => onShortChange(event.target.value)}
          maxLength={SHORT_DESCRIPTION_MAX}
          placeholder={shortPlaceholder}
          required={required}
          className="h-11 w-full rounded bg-[var(--surface)] px-3.5 text-sm text-white outline-none placeholder:text-white/30 focus:ring-1 focus:ring-[var(--gold)]"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Long · in the info pop-up
            {required ? <span className="text-[var(--gold)]"> *</span> : null}
          </span>
          <span className="text-[10px] text-white/35">
            {longValue.length}/{LONG_DESCRIPTION_MAX}
          </span>
        </span>
        <textarea
          value={longValue}
          onChange={(event) => onLongChange(event.target.value)}
          maxLength={LONG_DESCRIPTION_MAX}
          rows={5}
          placeholder={longPlaceholder}
          required={required}
          className="w-full resize-y rounded bg-[var(--surface)] px-3.5 py-2.5 text-sm leading-relaxed text-white outline-none placeholder:text-white/30 focus:ring-1 focus:ring-[var(--gold)]"
        />
      </label>
      <p className="text-[11px] leading-snug text-white/40">
        {helperText ??
          "Both fields are required. Short shows on the map card; long is for the app info screen."}
      </p>
    </div>
  );
}

function FocusTextForm({
  focus,
  draft,
  setDraft,
  formError,
  requiredFirstStep = false,
  onCancel,
  onSubmit,
}: {
  focus: Character;
  draft: FocusTextDraft;
  setDraft: Dispatch<SetStateAction<FocusTextDraft | null>>;
  formError: string | null;
  requiredFirstStep?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/5 px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">
            {focus.name}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {requiredFirstStep
              ? "Step 1 · required before connections"
              : "Map text for the main character"}
          </p>
        </div>
        {requiredFirstStep ? null : (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-muted)] transition hover:bg-white/5 hover:text-white"
          >
            <span aria-hidden className="text-[13px] leading-none">
              ←
            </span>
            Back to List
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">
        {formError ? (
          <p className="rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-300">
            {formError}
          </p>
        ) : null}
        <DescriptionFields
          shortValue={draft.shortDescription}
          longValue={draft.longDescription}
          required
          shortPlaceholder="e.g. Prince of Ayodhya"
          helperText="Both fields are required. This is only for the relationship map — not the Title field on the character form."
          onShortChange={(shortDescription) =>
            setDraft((prev) => (prev ? { ...prev, shortDescription } : prev))
          }
          onLongChange={(longDescription) =>
            setDraft((prev) => (prev ? { ...prev, longDescription } : prev))
          }
        />
      </div>

      <div className="flex shrink-0 gap-2 border-t border-white/5 p-3">
        <Button
          type="button"
          size="sm"
          onClick={onSubmit}
          className="!h-10 flex-1 !text-xs"
        >
          {requiredFirstStep ? "Save & continue" : "Save text"}
        </Button>
        {requiredFirstStep ? null : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCancel}
            className="!h-10 !text-xs"
          >
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

function ChevronIcon({ direction }: { direction: "up" | "down" }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={direction === "up" ? "rotate-180" : undefined}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function StepTitle({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-5 items-center justify-center rounded-full bg-[var(--gold)]/20 text-[10px] font-bold text-[var(--gold)]">
        {n}
      </span>
      <p className="text-sm font-semibold text-white">{title}</p>
    </div>
  );
}
