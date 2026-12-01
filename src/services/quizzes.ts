import { api } from "@/lib/api";
import { paths } from "@/lib/api/paths";
import { buildQuery } from "@/lib/api/query";
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  normalizePaginatedResult,
} from "@/lib/pagination";
import type {
  AdminQuizListingResponse,
  CreateQuizInput,
  Quiz,
  QuizListParams,
  UpdateQuizInput,
} from "@/types/quiz";

function toListQuery(params: QuizListParams): string {
  const usePagination = !params.chapterId && !params.episodeId;

  return buildQuery({
    chapterId: params.chapterId,
    episodeId: params.episodeId,
    type: params.type,
    isPublished: params.isPublished,
    search: params.search,
    page: usePagination ? (params.page ?? DEFAULT_PAGE) : undefined,
    limit: usePagination ? (params.limit ?? DEFAULT_LIMIT) : undefined,
  });
}

export const quizService = {
  /**
   * One call for the quiz page: questions plus chapter and episode catalogs.
   */
  adminListing: (
    params: QuizListParams = {}
  ): Promise<AdminQuizListingResponse> =>
    api
      .get<AdminQuizListingResponse>(
        `${paths.quizzes.adminListing}${toListQuery(params)}`
      )
      .then((result) => {
        const usePagination = !params.chapterId && !params.episodeId;
        const paged = normalizePaginatedResult(
          {
            data: result.quizzes ?? [],
            pagination: result.pagination ?? undefined,
          },
          usePagination
            ? {
                page: params.page ?? DEFAULT_PAGE,
                limit: params.limit ?? DEFAULT_LIMIT,
              }
            : undefined
        );

        return {
          ...result,
          quizzes: paged.data,
          pagination: paged.pagination ?? result.pagination ?? null,
          chapters: result.chapters ?? [],
          episodes: result.episodes ?? [],
        };
      }),

  getById: (id: string) => api.get<Quiz>(paths.quizzes.byId(id)),

  create: (data: CreateQuizInput) =>
    api.post<Quiz>(paths.quizzes.root, data),

  update: (id: string, data: UpdateQuizInput) =>
    api.patch<Quiz>(paths.quizzes.byId(id), data),

  remove: (id: string) => api.delete<null>(paths.quizzes.byId(id)),
};
