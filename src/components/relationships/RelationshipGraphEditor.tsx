"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { ErrorBanner } from "@/components/ErrorBanner";
import { RelationshipMapPreview } from "@/components/relationships/RelationshipMapPreview";
import { Button } from "@/components/ui/Button";
import { DarkSelectField } from "@/components/ui/DarkSelectField";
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
  RELATIONSHIP_CATEGORY_OPTIONS,
  RELATIONSHIP_GENERATION_MAX,
  RELATIONSHIP_LABEL_SUGGESTIONS,
  generationLabel,
  guessCategoryFromLabel,
  guessGenerationFromLabel,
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
  };
}

const RELATIONSHIP_DROPDOWN_OPTIONS = [
  ...RELATIONSHIP_LABEL_SUGGESTIONS.map((label) => ({
    value: label,
    label,
  })),
  { value: CUSTOM_LABEL_VALUE, label: "Custom…" },
];

function isPresetRelationshipLabel(label: string): boolean {
  return (RELATIONSHIP_LABEL_SUGGESTIONS as readonly string[]).includes(label);
}

type PlaceSide = "above" | "beside" | "below";

const PLACE_CHOICES: { value: PlaceSide; label: string }[] = [
  { value: "above", label: "Above" },
  { value: "beside", label: "Beside" },
  { value: "below", label: "Below" },
];

function placeSide(generation: number): PlaceSide {
  if (generation < 0) return "above";
  if (generation > 0) return "below";
  return "beside";
}

function placeSentence(generation: number, name: string): string {
  if (generation === 0) return `Same row as ${name}`;
  const rows = Math.abs(generation);
  const where = generation < 0 ? "above" : "below";
  if (rows === 1) return `One row ${where} ${name}`;
  return `${rows} rows ${where} ${name}`;
}

/** Keep the current distance when staying on the same side. Switching sides starts at one row. */
function generationForPlace(current: number, side: PlaceSide): number {
  if (side === "beside") return 0;
  const sameSide =
    (side === "above" && current < 0) || (side === "below" && current > 0);
  const rows = sameSide ? Math.abs(current) : 1;
  return side === "above" ? -rows : rows;
}

function nudgeGeneration(current: number, delta: number): number {
  if (current === 0) return current;
  const sign = current < 0 ? -1 : 1;
  const rows = Math.min(
    RELATIONSHIP_GENERATION_MAX,
    Math.max(1, Math.abs(current) + delta)
  );
  return sign * rows;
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
  const activeId = draft.id;
  if (!relatedCharacterId) return { ties, activeId };

  const relativeToCharacterId =
    draft.relativeToCharacterId.trim() || focusId;
  if (relatedCharacterId === relativeToCharacterId) {
    return { ties, activeId };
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
    existing.generation !== draft.generation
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
  const [filter, setFilter] = useState<RelationshipFilter>("all");
  const [draft, setDraft] = useState<DraftTie | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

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
    const map = new Map<string, Pick<Character, "id" | "name" | "imageUrl">>();
    for (const person of catalog) map.set(person.id, person);
    map.set(character.id, character);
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

  const sortedTies = useMemo(() => {
    return [...(graph?.ties ?? [])].sort((a, b) => {
      const aMain = a.relativeToCharacterId === character.id ? 0 : 1;
      const bMain = b.relativeToCharacterId === character.id ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      if (a.generation !== b.generation) return a.generation - b.generation;
      return a.sortOrder - b.sortOrder;
    });
  }, [graph?.ties, character.id]);

  const dirty =
    graph !== null && graphFingerprint(graph) !== savedFingerprint;

  const preview = useMemo(
    () => overlayDraft(graph?.ties ?? [], draft, character.id),
    [graph?.ties, draft, character.id]
  );

  const draftChanged = useMemo(
    () => isDraftChanged(graph?.ties ?? [], draft, character.id),
    [graph?.ties, draft, character.id]
  );

  const startAdd = (relativeToCharacterId = character.id) => {
    setConfirmDeleteId(null);
    setFormError(null);
    setDraft({
      id: null,
      relatedCharacterId: "",
      label: "",
      category: "family",
      relativeToCharacterId,
      generation: relativeToCharacterId === character.id ? 0 : 1,
    });
  };

  const startEdit = (tie: CharacterRelationshipTie) => {
    setConfirmDeleteId(null);
    setFormError(null);
    setDraft({
      id: tie.id,
      relatedCharacterId: tie.relatedCharacterId,
      label: tie.label,
      category: tie.category,
      relativeToCharacterId: tie.relativeToCharacterId || character.id,
      generation: tie.generation,
    });
  };

  const cancelDraft = () => {
    setDraft(null);
    setFormError(null);
  };

  const applyLabel = (label: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const guessedGen = guessGenerationFromLabel(label);
      return {
        ...prev,
        label,
        category: guessCategoryFromLabel(label),
        generation: guessedGen ?? prev.generation,
      };
    });
  };

  const upsertDraft = () => {
    if (!graph || !draft) return;
    setFormError(null);

    const relatedCharacterId = draft.relatedCharacterId.trim();
    const label = draft.label.trim();
    const relativeToCharacterId =
      draft.relativeToCharacterId.trim() || character.id;

    if (!relatedCharacterId) {
      setFormError("Choose who to add.");
      return;
    }
    if (!label) {
      setFormError("Choose how they are related.");
      return;
    }
    if (relatedCharacterId === relativeToCharacterId) {
      setFormError("A person cannot branch from themselves.");
      return;
    }

    const nextTie: CharacterRelationshipTie = {
      id: draft.id ?? createTieId(),
      relatedCharacterId,
      label,
      category: draft.category,
      relativeToCharacterId,
      generation: draft.generation,
      sortOrder: 0,
    };

    setGraph((prev) => {
      if (!prev) return prev;
      const without = prev.ties.filter((tie) => tie.id !== nextTie.id);
      const ties = [...without, nextTie].map((tie, index) => ({
        ...tie,
        sortOrder: index,
      }));
      return { ...prev, ties };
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
    setSaving(true);
    setError(null);
    try {
      const saved = mapExists
        ? await relationshipService.update(graph)
        : await relationshipService.create(graph);
      const next = graphFromRecord(saved);
      setGraph(next);
      setMapExists(true);
      setSavedFingerprint(graphFingerprint(next));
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
    if ((dirty || draftChanged) && !window.confirm("Discard unsaved changes?")) {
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

  const branchFromName =
    charactersById.get(draft?.relativeToCharacterId ?? "")?.name ??
    character.name;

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
          {draft ? (
            <BranchTieForm
              focusName={character.name}
              branchFromName={branchFromName}
              draft={draft}
              setDraft={setDraft}
              selectableOptions={selectableOptions}
              branchFromOptions={branchFromOptions}
              formError={formError}
              onPickLabel={applyLabel}
              onCancel={cancelDraft}
              onSubmit={upsertDraft}
            />
          ) : (
            <PeopleList
              focusName={character.name}
              focusId={character.id}
              ties={sortedTies}
              charactersById={charactersById}
              confirmDeleteId={confirmDeleteId}
              onAdd={() => startAdd(character.id)}
              onEdit={startEdit}
              onAskDelete={setConfirmDeleteId}
              onCancelDelete={() => setConfirmDeleteId(null)}
              onConfirmDelete={removeTie}
            />
          )}

          {!draft ? (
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
            onFilterChange={setFilter}
            activeTieId={preview.activeId}
            onSelectTie={(tieId) => {
              if (draft && tieId === preview.activeId) return;
              const tie = graph.ties.find((item) => item.id === tieId);
              if (tie) startEdit(tie);
            }}
            onAddBranchFrom={(characterId) => startAdd(characterId)}
          />
        </div>
      </div>
    </div>
  );
}

function PeopleList({
  focusName,
  focusId,
  ties,
  charactersById,
  confirmDeleteId,
  onAdd,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  focusName: string;
  focusId: string;
  ties: CharacterRelationshipTie[];
  charactersById: Map<string, Pick<Character, "id" | "name" | "imageUrl">>;
  confirmDeleteId: string | null;
  onAdd: () => void;
  onEdit: (tie: CharacterRelationshipTie) => void;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (id: string) => void;
}) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/5 px-3 py-2.5">
        <div>
          <p className="text-sm font-semibold text-white">People</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            People connected to {focusName}
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="rounded bg-[var(--gold)] px-3 py-1.5 text-xs font-semibold text-black hover:brightness-110"
        >
          + Add person
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain p-2.5">
        <div className="rounded-lg border border-[var(--gold)]/30 bg-[var(--gold)]/10 px-3 py-2.5">
          <p className="text-sm font-semibold text-[var(--gold)]">{focusName}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Main character
          </p>
        </div>

        {ties.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 px-3 py-6 text-center">
            <p className="text-sm text-white">No one linked yet</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Add a parent, partner, or child of {focusName}.
            </p>
          </div>
        ) : (
          ties.map((tie) => {
            const person = charactersById.get(tie.relatedCharacterId);
            const anchor = charactersById.get(
              tie.relativeToCharacterId || focusId
            );
            const confirming = confirmDeleteId === tie.id;
            const isSideBranch =
              (tie.relativeToCharacterId || focusId) !== focusId;

            return (
              <div
                key={tie.id}
                className="rounded-lg border border-white/8 bg-black/20 px-3 py-2.5 transition hover:border-white/15"
              >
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
                      <span className="text-white/20"> · </span>
                      {generationLabel(tie.generation)}
                      {isSideBranch ? (
                        <>
                          <span className="text-white/20"> · </span>
                          <span className="text-[var(--gold)]/90">
                            via {anchor?.name ?? "branch"}
                          </span>
                        </>
                      ) : null}
                    </p>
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
          })
        )}
      </div>
    </>
  );
}

function BranchTieForm({
  focusName,
  branchFromName,
  draft,
  setDraft,
  selectableOptions,
  branchFromOptions,
  formError,
  onPickLabel,
  onCancel,
  onSubmit,
}: {
  focusName: string;
  branchFromName: string;
  draft: DraftTie;
  setDraft: Dispatch<SetStateAction<DraftTie | null>>;
  selectableOptions: { value: string; label: string }[];
  branchFromOptions: { value: string; label: string }[];
  formError: string | null;
  onPickLabel: (label: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const [useCustomLabel, setUseCustomLabel] = useState(
    () => Boolean(draft.label) && !isPresetRelationshipLabel(draft.label)
  );

  useEffect(() => {
    setUseCustomLabel(
      Boolean(draft.label) && !isPresetRelationshipLabel(draft.label)
    );
  }, [draft.id]);

  const relationshipSelectValue = useCustomLabel
    ? CUSTOM_LABEL_VALUE
    : isPresetRelationshipLabel(draft.label)
      ? draft.label
      : "";

  function handleRelationshipSelect(value: string) {
    if (value === CUSTOM_LABEL_VALUE) {
      setUseCustomLabel(true);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              label: isPresetRelationshipLabel(prev.label) ? "" : prev.label,
            }
          : prev
      );
      return;
    }
    setUseCustomLabel(false);
    onPickLabel(value);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/5 px-3 py-2.5">
        <p className="text-sm font-semibold text-white">
          {draft.id ? "Edit person" : "Add person"}
        </p>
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

        <section className="space-y-2">
          <StepTitle n={1} title="Connected to" />
          <p className="text-[11px] text-[var(--text-muted)]">
            Usually {focusName}. Pick someone else already on the map to attach
            them there instead.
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

        <section className="space-y-2">
          <StepTitle n={2} title="Who to add?" />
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

        <section className="space-y-2">
          <StepTitle n={3} title="Relationship" />
          <DarkSelectField
            label="Relationship"
            options={RELATIONSHIP_DROPDOWN_OPTIONS}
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
                onChange={(event) => {
                  const label = event.target.value;
                  setDraft((prev) => {
                    if (!prev) return prev;
                    const guessed = guessGenerationFromLabel(label);
                    return {
                      ...prev,
                      label,
                      category: guessCategoryFromLabel(label),
                      generation: guessed ?? prev.generation,
                    };
                  });
                }}
                maxLength={80}
                placeholder="e.g. Mentor, Rival, Guide…"
                className="h-12 w-full rounded bg-[var(--surface)] px-4 text-sm text-white outline-none placeholder:text-[var(--text-muted)] focus:ring-1 focus:ring-[var(--gold)]"
              />
            </div>
          ) : null}
        </section>

        <section className="space-y-2">
          <StepTitle n={4} title="Place" />
          <p className="text-[11px] text-[var(--text-muted)]">
            {placeSentence(draft.generation, branchFromName)}. The map shows
            this now, and it is saved only when you save the map.
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {PLACE_CHOICES.map((choice) => {
              const active = placeSide(draft.generation) === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) =>
                      prev
                        ? { ...prev, generation: generationForPlace(prev.generation, choice.value) }
                        : prev
                    )
                  }
                  className={`rounded-lg border px-2 py-2.5 text-center text-sm font-semibold transition ${
                    active
                      ? "border-[var(--gold)] bg-[var(--gold)]/15 text-white"
                      : "border-white/8 bg-black/20 text-white/80 hover:border-white/15"
                  }`}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
          {draft.generation !== 0 ? (
            <div className="flex items-center justify-between rounded-lg border border-white/8 bg-black/20 px-3 py-2">
              <span className="text-[11px] text-[var(--text-muted)]">
                How far
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Math.abs(draft.generation) <= 1}
                  onClick={() =>
                    setDraft((prev) =>
                      prev
                        ? { ...prev, generation: nudgeGeneration(prev.generation, -1) }
                        : prev
                    )
                  }
                  className="size-7 rounded border border-white/10 text-sm text-white hover:bg-white/10 disabled:opacity-40"
                  aria-label="Closer"
                >
                  −
                </button>
                <span className="min-w-[3.25rem] text-center text-xs font-semibold text-white">
                  {Math.abs(draft.generation) === 1
                    ? "1 row"
                    : `${Math.abs(draft.generation)} rows`}
                </span>
                <button
                  type="button"
                  disabled={Math.abs(draft.generation) >= RELATIONSHIP_GENERATION_MAX}
                  onClick={() =>
                    setDraft((prev) =>
                      prev
                        ? { ...prev, generation: nudgeGeneration(prev.generation, 1) }
                        : prev
                    )
                  }
                  className="size-7 rounded border border-white/10 text-sm text-white hover:bg-white/10 disabled:opacity-40"
                  aria-label="Farther"
                >
                  +
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="space-y-2">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Group
          </p>
          <div className="flex rounded-lg bg-black/30 p-0.5">
            {RELATIONSHIP_CATEGORY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() =>
                  setDraft((prev) =>
                    prev ? { ...prev, category: option.value } : prev
                  )
                }
                className={`h-9 flex-1 rounded-md text-xs font-semibold transition ${
                  draft.category === option.value
                    ? "bg-[var(--gold)] text-black"
                    : "text-[var(--text-muted)] hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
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
