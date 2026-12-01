"use client";

import { useEffect, useRef, useState } from "react";
import {
  listLoadFlags,
  useDebouncedValue,
} from "@/hooks/useDebouncedValue";
import { useEditorState } from "@/hooks/useEditorState";
import { useMutationState } from "@/hooks/useMutationState";
import { createInflightDedupe } from "@/lib/api/inflight";
import {
  createSessionCache,
  type ListCachePayload,
} from "@/lib/api/session-cache";
import { getErrorMessage } from "@/lib/api/errors";
import {
  computePageRange,
  DEFAULT_LIMIT,
  totalFromPagination,
} from "@/lib/pagination";
import { avatarService } from "@/services/avatars";
import type { PaginatedResult, PaginationMeta } from "@/types/api";
import type {
  Avatar,
  CreateAvatarInput,
  UpdateAvatarInput,
} from "@/types/avatar";

const fetchAvatarsOnce = createInflightDedupe<PaginatedResult<Avatar>>();
const avatarsCache = createSessionCache<ListCachePayload<Avatar>>("avatars");

function matchesSearch(name: string, search: string): boolean {
  if (!search) return true;
  return name.toLowerCase().includes(search.toLowerCase());
}

function bumpPagination(
  current: PaginationMeta | null,
  delta: number
): PaginationMeta | null {
  if (!current) return current;
  const total = Math.max(0, current.total + delta);
  return {
    ...current,
    total,
    totalPages: Math.max(1, Math.ceil(total / current.limit)),
  };
}

const DEFAULT_AVATARS_KEY = "avatars:1:";

export function useAvatars() {
  const initial = avatarsCache.get(DEFAULT_AVATARS_KEY);
  const [items, setItems] = useState<Avatar[]>(
    () => initial?.data.items ?? []
  );
  const [pagination, setPagination] = useState<PaginationMeta | null>(
    () => initial?.data.pagination ?? null
  );
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(() => !initial);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(() => Boolean(initial));
  const [error, setError] = useState<string | null>(null);

  const editor = useEditorState<Avatar>();
  const mutation = useMutationState();
  const searchTerm = debouncedSearch.trim();
  const hasActiveFilters = Boolean(searchTerm);
  const filtersRef = useRef({ searchTerm: "" });
  const activeKeyRef = useRef("avatars:1:");

  useEffect(() => {
    let cancelled = false;

    const filtersChanged = filtersRef.current.searchTerm !== searchTerm;
    if (filtersChanged) {
      filtersRef.current = { searchTerm };
      if (page !== 1) {
        setPage(1);
        return;
      }
    }

    const pageToLoad = filtersChanged ? 1 : page;
    const fetchKey = `avatars:${pageToLoad}:${searchTerm}`;
    activeKeyRef.current = fetchKey;

    const cached = avatarsCache.get(fetchKey);
    if (cached) {
      setItems(cached.data.items);
      setPagination(cached.data.pagination);
      setHasLoadedOnce(true);
      setLoading(false);
      return;
    }

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchAvatarsOnce(
          () =>
            avatarService.list({
              search: searchTerm || undefined,
              page: pageToLoad,
              limit: DEFAULT_LIMIT,
            }),
          fetchKey
        );
        if (cancelled) return;
        const payload = {
          items: result.data,
          pagination: result.pagination ?? null,
        };
        avatarsCache.set(payload, fetchKey);
        setItems(payload.items);
        setPagination(payload.pagination);
      } catch (err) {
        if (cancelled) return;
        setError(getErrorMessage(err, "Failed to load avatars"));
      } finally {
        if (!cancelled) {
          setHasLoadedOnce(true);
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [searchTerm, page]);

  const startEdit = (id: string) => {
    mutation.clearError();
    const row = items.find((item) => item.id === id);
    if (!row) {
      mutation.setError("Avatar not found");
      return;
    }
    editor.startEdit(row);
  };

  const createAvatar = async (data: CreateAvatarInput) => {
    await mutation.run(
      async () => {
        const created = await avatarService.create(data);

        if (matchesSearch(created.name, searchTerm)) {
          if (page === 1) {
            setItems((prev) => [created, ...prev].slice(0, DEFAULT_LIMIT));
          }
          setPagination((prev) => bumpPagination(prev, 1));
        } else {
          setPagination((prev) => bumpPagination(prev, 1));
        }

        avatarsCache.clear();
        editor.closeEditor();
      },
      "Failed to create avatar",
      { rethrow: true }
    );
  };

  const updateAvatar = async (id: string, data: UpdateAvatarInput) => {
    await mutation.run(
      async () => {
        const updated = await avatarService.update(id, data);
        const visible = matchesSearch(updated.name, searchTerm);

        setItems((prev) => {
          const exists = prev.some((item) => item.id === id);
          if (!visible) {
            return prev.filter((item) => item.id !== id);
          }
          if (!exists) {
            return [updated, ...prev].slice(0, DEFAULT_LIMIT);
          }
          return prev.map((item) => (item.id === id ? updated : item));
        });

        avatarsCache.clear();
        editor.closeEditor();
      },
      "Failed to update avatar",
      { rethrow: true }
    );
  };

  const deleteAvatar = async (id: string) => {
    await mutation.run(async () => {
      await avatarService.remove(id);
      editor.cancelDelete();
      setItems((prev) => prev.filter((item) => item.id !== id));
      setPagination((prev) => bumpPagination(prev, -1));
      avatarsCache.clear();
    }, "Failed to delete avatar");
  };

  const totalCount = totalFromPagination(pagination, items.length);
  const pageRange = computePageRange(pagination, items.length);

  return {
    items,
    pagination,
    totalCount,
    pageRange,
    searchInput,
    setSearchInput,
    clearSearch: () => setSearchInput(""),
    hasActiveFilters,
    page,
    setPage,
    loading,
    ...listLoadFlags(loading, hasLoadedOnce, searchInput, searchTerm),
    saving: mutation.saving,
    error: error ?? mutation.error,
    editingItem: editor.editingItem,
    isEditing: editor.isEditing,
    creating: editor.creating,
    confirmDeleteId: editor.confirmDeleteId,
    startCreate: editor.startCreate,
    startEdit,
    closeEditor: editor.closeEditor,
    createAvatar,
    updateAvatar,
    deleteAvatar,
    askDelete: editor.askDelete,
    cancelDelete: editor.cancelDelete,
  };
}
