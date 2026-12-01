"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  listLoadFlags,
  useDebouncedValue,
} from "@/hooks/useDebouncedValue";
import { useEditorState } from "@/hooks/useEditorState";
import { useMutationState } from "@/hooks/useMutationState";
import { createInflightDedupe } from "@/lib/api/inflight";
import { createSessionCache } from "@/lib/api/session-cache";
import { getErrorMessage } from "@/lib/api/errors";
import {
  getCachedChapters,
  setCachedChapters,
} from "@/lib/cache/chapters";
import {
  computePageRange,
  DEFAULT_LIMIT,
  totalFromPagination,
} from "@/lib/pagination";
import {
  MEMORY_MATCH_DEFAULT_TRIES,
  quizItemsForForm,
  WORD_PUZZLE_DEFAULT_CHANCES,
} from "@/lib/quizzes";
import { quizService } from "@/services/quizzes";
import type { PaginationMeta } from "@/types/api";
import type { Chapter } from "@/types/chapter";
import type {
  AdminQuizListingResponse,
  CreateQuizInput,
  Quiz,
  QuizEpisodeOption,
  QuizListItem,
  QuizType,
  UpdateQuizInput,
} from "@/types/quiz";

type QuizPageCache = {
  items: QuizListItem[];
  pagination: PaginationMeta | null;
  chapters: Chapter[];
  episodes: QuizEpisodeOption[];
};

const fetchListingOnce = createInflightDedupe<AdminQuizListingResponse>();
const fetchQuizOnce = createInflightDedupe<Quiz>();
const quizzesListCache = createSessionCache<QuizPageCache>("quizzes");

/** Episodes by chapter — filled from the quiz listing, shared by filter and form. */
const episodesByChapterCache = new Map<string, QuizEpisodeOption[]>();
let episodeCatalogReady = false;

function replaceEpisodeCatalog(episodes: QuizEpisodeOption[]) {
  episodesByChapterCache.clear();
  for (const episode of episodes) {
    const list = episodesByChapterCache.get(episode.chapterId);
    if (list) list.push(episode);
    else episodesByChapterCache.set(episode.chapterId, [episode]);
  }
  episodeCatalogReady = true;
}

function episodesForChapter(chapterId: string): QuizEpisodeOption[] {
  if (!chapterId || !episodeCatalogReady) return [];
  return episodesByChapterCache.get(chapterId) ?? [];
}

/**
 * Full quiz payloads (list summaries omit answer/options/items).
 * Filled by getById / create / update so re-edit skips another GET.
 */
const quizDetailCache = new Map<string, Quiz>();

function resolveQuizChapterId(quiz: Pick<QuizListItem, "chapterId" | "episode">): string {
  return (
    quiz.chapterId ??
    quiz.episode?.chapterId ??
    quiz.episode?.chapter?.id ??
    ""
  );
}

function matchesListFilters(
  quiz: QuizListItem,
  chapterId: string,
  episodeId: string,
  typeFilter: QuizType | "",
  search: string
): boolean {
  const quizChapterId = resolveQuizChapterId(quiz);
  if (chapterId && quizChapterId !== chapterId) return false;
  if (episodeId && quiz.episodeId !== episodeId) return false;
  if (typeFilter && quiz.type !== typeFilter) return false;
  if (
    search &&
    !quiz.question.toLowerCase().includes(search.toLowerCase())
  ) {
    return false;
  }
  return true;
}

function toListItem(quiz: Quiz): QuizListItem {
  return {
    id: quiz.id,
    chapterId: quiz.chapterId ?? resolveQuizChapterId(quiz),
    episodeId: quiz.episodeId,
    type: quiz.type,
    question: quiz.question,
    description: quiz.description,
    answer: quiz.answer,
    options: quiz.options,
    letters: quiz.letters,
    chances: quiz.chances,
    items: quiz.items,
    images: quiz.images,
    isPublished: quiz.isPublished,
    episode: quiz.episode,
    chapter: quiz.chapter,
  };
}

function toEditableQuiz(quiz: Quiz | QuizListItem): Quiz {
  const chapterId = resolveQuizChapterId(quiz) || quiz.chapterId;
  return {
    id: quiz.id,
    chapterId,
    episodeId: quiz.episodeId,
    type: quiz.type,
    question: quiz.question,
    description: quiz.description,
    answer:
      quiz.answer ??
      (quiz.type === "TRUE_FALSE"
        ? false
        : quiz.type === "MEMORY_MATCH"
          ? MEMORY_MATCH_DEFAULT_TRIES
          : quiz.type === "WORD_PUZZLE"
            ? ""
            : 0),
    options: quiz.options,
    letters: quiz.letters,
    chances:
      quiz.chances ??
      (quiz.type === "WORD_PUZZLE" ? WORD_PUZZLE_DEFAULT_CHANCES : undefined),
    items: quizItemsForForm(quiz).map((item) => ({
      imageUrl: item.imageUrl,
      text: item.text,
    })),
    images: quiz.images,
    isPublished: quiz.isPublished ?? false,
    episode: quiz.episode,
    chapter: quiz.chapter,
    createdAt: "createdAt" in quiz ? quiz.createdAt : "",
    updatedAt: "updatedAt" in quiz ? quiz.updatedAt : "",
  };
}

function cacheQuizDetail(quiz: Quiz): Quiz {
  const editable = toEditableQuiz(quiz);
  quizDetailCache.set(quiz.id, editable);
  return editable;
}

function bumpEpisodeQuizCount(episodeId: string, delta: number) {
  for (const [chapterId, episodes] of episodesByChapterCache.entries()) {
    const index = episodes.findIndex((episode) => episode.id === episodeId);
    if (index < 0) continue;
    const next = [...episodes];
    next[index] = {
      ...next[index],
      quizQuestionCount: Math.max(
        0,
        (next[index].quizQuestionCount ?? 0) + delta
      ),
    };
    episodesByChapterCache.set(chapterId, next);
    return next[index];
  }
  return null;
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

export function useQuizzes(
  initialChapterId = "",
  initialEpisodeId = ""
) {
  const defaultQuizKey = [
    "quizzes",
    initialChapterId,
    initialEpisodeId,
    "",
    "",
    !initialChapterId && !initialEpisodeId ? 1 : "all",
  ].join(":");
  const initialQuizzes = quizzesListCache.get(defaultQuizKey);
  if (!episodeCatalogReady && initialQuizzes?.data.episodes) {
    replaceEpisodeCatalog(initialQuizzes.data.episodes);
  }
  const cachedChapters =
    getCachedChapters() ?? initialQuizzes?.data.chapters ?? null;

  const [chapters, setChapters] = useState<Chapter[]>(
    () => cachedChapters ?? []
  );
  const [episodes, setEpisodes] = useState<QuizEpisodeOption[]>(() =>
    initialChapterId ? episodesForChapter(initialChapterId) : []
  );
  const [formEpisodes, setFormEpisodes] = useState<QuizEpisodeOption[]>([]);
  const [items, setItems] = useState<QuizListItem[]>(
    () => initialQuizzes?.data.items ?? []
  );
  const [pagination, setPagination] = useState<PaginationMeta | null>(
    () => initialQuizzes?.data.pagination ?? null
  );
  const [chapterId, setChapterId] = useState(initialChapterId);
  const [episodeId, setEpisodeId] = useState(initialEpisodeId);
  const [typeFilter, setTypeFilter] = useState<QuizType | "">("");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(() => !initialQuizzes);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(() =>
    Boolean(initialQuizzes)
  );
  const [error, setError] = useState<string | null>(null);

  const editor = useEditorState<Quiz>();
  const mutation = useMutationState();

  const isPaginated = !chapterId && !episodeId;
  const searchTerm = debouncedSearch.trim();
  const hasActiveFilters = Boolean(
    chapterId || episodeId || typeFilter || searchTerm
  );
  const filtersRef = useRef({
    chapterId: "",
    episodeId: "",
    typeFilter: "" as QuizType | "",
    searchTerm: "",
  });

  const applyCatalogs = useCallback(
    (chapterList: Chapter[], episodeList: QuizEpisodeOption[]) => {
      setCachedChapters(chapterList);
      setChapters(chapterList);
      replaceEpisodeCatalog(episodeList);
    },
    []
  );

  const loadEpisodesForChapter = useCallback(
    async (
      selectedChapterId: string,
      target: "filter" | "form"
    ): Promise<QuizEpisodeOption[]> => {
      const setList = target === "filter" ? setEpisodes : setFormEpisodes;
      if (!selectedChapterId) {
        setList([]);
        return [];
      }

      const list = episodesForChapter(selectedChapterId);
      setList(list);
      return list;
    },
    []
  );

  useEffect(() => {
    setChapterId(initialChapterId);
    setEpisodeId(initialEpisodeId);
  }, [initialChapterId, initialEpisodeId]);

  useEffect(() => {
    let cancelled = false;

    const filtersChanged =
      filtersRef.current.chapterId !== chapterId ||
      filtersRef.current.episodeId !== episodeId ||
      filtersRef.current.typeFilter !== typeFilter ||
      filtersRef.current.searchTerm !== searchTerm;

    if (filtersChanged) {
      filtersRef.current = {
        chapterId,
        episodeId,
        typeFilter,
        searchTerm,
      };
      if (page !== 1) {
        setPage(1);
        return;
      }
    }

    const pageToLoad = filtersChanged ? 1 : page;
    const paginated = !chapterId && !episodeId;

    const quizKey = [
      "quizzes",
      chapterId,
      episodeId,
      typeFilter,
      searchTerm,
      paginated ? pageToLoad : "all",
    ].join(":");

    const cachedList = quizzesListCache.get(quizKey);
    if (cachedList?.data.chapters && cachedList.data.episodes) {
      applyCatalogs(cachedList.data.chapters, cachedList.data.episodes);
      setEpisodes(chapterId ? episodesForChapter(chapterId) : []);
      setItems(cachedList.data.items);
      setPagination(cachedList.data.pagination);
      setHasLoadedOnce(true);
      setLoading(false);
      return;
    }

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const quizParams = {
          chapterId: chapterId || undefined,
          episodeId: episodeId || undefined,
          type: typeFilter || undefined,
          search: searchTerm || undefined,
          page: paginated ? pageToLoad : undefined,
          limit: paginated ? DEFAULT_LIMIT : undefined,
        };

        const result = await fetchListingOnce(
          () => quizService.adminListing(quizParams),
          quizKey
        );
        if (cancelled) return;

        const payload: QuizPageCache = {
          items: result.quizzes,
          pagination: result.pagination ?? null,
          chapters: result.chapters,
          episodes: result.episodes,
        };
        quizzesListCache.set(payload, quizKey);
        applyCatalogs(payload.chapters, payload.episodes);
        setEpisodes(chapterId ? episodesForChapter(chapterId) : []);
        setItems(payload.items);
        setPagination(payload.pagination);
      } catch (err) {
        if (cancelled) return;
        setError(getErrorMessage(err, "Failed to load quizzes"));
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
  }, [chapterId, episodeId, typeFilter, searchTerm, page, applyCatalogs]);

  const setChapterFilter = useCallback((id: string) => {
    setChapterId(id);
    setEpisodeId("");
  }, []);

  const loadFormEpisodes = useCallback(
    async (selectedChapterId: string) => {
      return loadEpisodesForChapter(selectedChapterId, "form");
    },
    [loadEpisodesForChapter]
  );

  const startEdit = async (id: string) => {
    mutation.clearError();
    const row = items.find((item) => item.id === id);

    try {
      // List summaries omit answer/options/items — need detail (cached after first open).
      let detail = quizDetailCache.get(id);
      if (!detail) {
        detail = cacheQuizDetail(
          await fetchQuizOnce(() => quizService.getById(id), id)
        );
      }

      const editChapterId = resolveQuizChapterId(detail);
      if (editChapterId) await loadFormEpisodes(editChapterId);
      editor.startEdit(detail);
    } catch {
      if (!row) {
        mutation.setError("Quiz question not found");
        return;
      }
      const editChapterId = resolveQuizChapterId(row);
      if (editChapterId) await loadFormEpisodes(editChapterId);
      editor.startEdit(toEditableQuiz(row));
    }
  };

  const startCreate = () => {
    setFormEpisodes([]);
    editor.startCreate();
  };

  const createQuiz = async (data: CreateQuizInput) => {
    await mutation.run(
      async () => {
        const created = cacheQuizDetail(await quizService.create(data));
        const listItem = toListItem(created);
        const updatedEpisode = bumpEpisodeQuizCount(data.episodeId, 1);
        if (updatedEpisode) {
          setFormEpisodes((prev) =>
            prev.map((episode) =>
              episode.id === data.episodeId ? updatedEpisode : episode
            )
          );
          setEpisodes((prev) =>
            prev.map((episode) =>
              episode.id === data.episodeId ? updatedEpisode : episode
            )
          );
        }

        if (
          matchesListFilters(
            listItem,
            chapterId,
            episodeId,
            typeFilter,
            searchTerm
          )
        ) {
          if (isPaginated) {
            if (page === 1) {
              setItems((prev) => [listItem, ...prev].slice(0, DEFAULT_LIMIT));
            }
            setPagination((prev) => bumpPagination(prev, 1));
          } else {
            setItems((prev) => [listItem, ...prev]);
          }
        } else if (isPaginated) {
          setPagination((prev) => bumpPagination(prev, 1));
        }

        editor.closeEditor();
      },
      "Failed to create quiz question",
      { rethrow: true }
    );
  };

  const updateQuiz = async (id: string, data: UpdateQuizInput) => {
    await mutation.run(
      async () => {
        const updated = cacheQuizDetail(await quizService.update(id, data));
        const listItem = toListItem(updated);
        const visible = matchesListFilters(
          listItem,
          chapterId,
          episodeId,
          typeFilter,
          searchTerm
        );

        setItems((prev) => {
          const exists = prev.some((item) => item.id === id);
          if (!visible) {
            return prev.filter((item) => item.id !== id);
          }
          if (!exists) {
            return isPaginated
              ? [listItem, ...prev].slice(0, DEFAULT_LIMIT)
              : [listItem, ...prev];
          }
          return prev.map((item) => (item.id === id ? listItem : item));
        });

        editor.closeEditor();
      },
      "Failed to update quiz question",
      { rethrow: true }
    );
  };

  const deletingRef = useRef(false);
  const deleteQuiz = async (id: string) => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    const removed = items.find((item) => item.id === id);
    try {
      await mutation.run(async () => {
        await quizService.remove(id);
        quizDetailCache.delete(id);
        editor.cancelDelete();
        setItems((prev) => prev.filter((item) => item.id !== id));
        if (removed?.episodeId) {
          const updatedEpisode = bumpEpisodeQuizCount(removed.episodeId, -1);
          if (updatedEpisode) {
            setFormEpisodes((prev) =>
              prev.map((episode) =>
                episode.id === removed.episodeId ? updatedEpisode : episode
              )
            );
            setEpisodes((prev) =>
              prev.map((episode) =>
                episode.id === removed.episodeId ? updatedEpisode : episode
              )
            );
          }
        }
        if (isPaginated) {
          setPagination((prev) => bumpPagination(prev, -1));
        }
      }, "Failed to delete quiz question");
    } finally {
      deletingRef.current = false;
    }
  };

  const totalCount = totalFromPagination(pagination, items.length);
  const pageRange = computePageRange(pagination, items.length, isPaginated);

  return {
    chapters,
    episodes,
    formEpisodes,
    formEpisodesLoading: false,
    episodesLoading: false,
    items,
    pagination,
    totalCount,
    pageRange,
    chapterId,
    setChapterId: setChapterFilter,
    episodeId,
    setEpisodeId,
    typeFilter,
    setTypeFilter,
    searchInput,
    setSearchInput,
    clearFilters: () => {
      setChapterId("");
      setEpisodeId("");
      setTypeFilter("");
      setSearchInput("");
      setPage(1);
    },
    clearSearch: () => setSearchInput(""),
    hasActiveFilters,
    page,
    setPage,
    isPaginated,
    loading,
    ...listLoadFlags(loading, hasLoadedOnce, searchInput, searchTerm),
    saving: mutation.saving,
    error: error ?? mutation.error,
    editingItem: editor.editingItem,
    isEditing: editor.isEditing,
    creating: editor.creating,
    confirmDeleteId: editor.confirmDeleteId,
    startCreate,
    startEdit,
    closeEditor: editor.closeEditor,
    loadFormEpisodes,
    createQuiz,
    updateQuiz,
    deleteQuiz,
    askDelete: editor.askDelete,
    cancelDelete: editor.cancelDelete,
  };
}
