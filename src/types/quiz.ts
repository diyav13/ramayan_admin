import type { PaginationMeta } from "@/types/api";
import type { Chapter } from "@/types/chapter";

export type QuizType =
  | "TRUE_FALSE"
  | "MCQ"
  | "IMAGE_SEQUENCE"
  | "MEMORY_MATCH"
  | "WORD_PUZZLE";

/**
 * IMAGE_SEQUENCE: one frame in the correct order.
 * MEMORY_MATCH: one character. The learner sees two copies of this card.
 * `text` is the character name shown on the face.
 */
export interface QuizImageSequenceItem {
  imageUrl: string;
  text?: string;
}

export interface Quiz {
  id: string;
  chapterId?: string;
  episodeId: string;
  type: QuizType;
  question: string;
  description: string | null;
  /**
   * TRUE_FALSE: boolean
   * MCQ: correct option index
   * IMAGE_SEQUENCE: correct order of image indices (0..n-1)
   * MEMORY_MATCH: tries allowed. Each miss costs one.
   * WORD_PUZZLE: the hidden word
   */
  answer: boolean | number | number[] | string;
  /** MCQ options. */
  options?: string[];
  /** Older records may include a tray. The app shuffles; admin does not set it. */
  letters?: string[];
  /** WORD_PUZZLE wrong checks allowed before reveal. */
  chances?: number;
  /** IMAGE_SEQUENCE frames, or MEMORY_MATCH characters (portrait + name). */
  items?: QuizImageSequenceItem[];
  /** @deprecated Legacy — use `items`. */
  images?: string[];
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
  episode?: {
    id: string;
    title: string;
    chapterId: string;
    chapter?: { id: string; title: string };
  };
  chapter?: {
    id: string;
    title: string;
  };
}

export interface QuizListItem {
  id: string;
  chapterId?: string;
  episodeId: string;
  type: QuizType;
  question: string;
  description: string | null;
  /** Omitted on list summaries — present after getById / create / update. */
  answer?: boolean | number | number[] | string;
  options?: string[];
  letters?: string[];
  chances?: number;
  items?: QuizImageSequenceItem[];
  /** @deprecated Legacy — use `items`. */
  images?: string[];
  isPublished?: boolean;
  episode?: {
    id: string;
    title: string;
    chapterId: string;
    chapter?: { id: string; title: string };
  };
  chapter?: {
    id: string;
    title: string;
  };
}

/** Episode row used by quiz filters and the question form. */
export interface QuizEpisodeOption {
  id: string;
  chapterId: string;
  title: string;
  orderIndex: number;
  maxQuizQuestions: number;
  quizQuestionCount: number;
}

export interface QuizListParams {
  chapterId?: string;
  episodeId?: string;
  type?: QuizType;
  isPublished?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateQuizInput {
  episodeId: string;
  type: QuizType;
  question: string;
  description?: string;
  /**
   * TRUE_FALSE / MCQ: the correct answer.
   * MEMORY_MATCH: tries allowed.
   * WORD_PUZZLE: the hidden word.
   * Omitted for IMAGE_SEQUENCE (order is in `items`).
   */
  answer?: boolean | number | number[] | string;
  options?: string[];
  /** WORD_PUZZLE tray. A shuffle of the hidden word. */
  letters?: string[];
  /** WORD_PUZZLE wrong checks allowed. */
  chances?: number;
  items?: QuizImageSequenceItem[];
  isPublished?: boolean;
}

export type UpdateQuizInput = Partial<CreateQuizInput>;

/** One-call admin bootstrap: quiz page + catalogs. */
export interface AdminQuizListingResponse {
  quizzes: QuizListItem[];
  pagination?: PaginationMeta | null;
  chapters: Chapter[];
  episodes: QuizEpisodeOption[];
}

export interface QuizImageUploadUrlInput {
  chapterId: string;
  episodeId: string;
  sequenceIndex: number;
  fileName: string;
  contentType: string;
  /** Existing quiz activity id when editing. */
  questionId?: string;
  /** Reuse across pre-create uploads in the same draft session. */
  draftId?: string;
}

export interface QuizImageUploadUrlResponse {
  uploadUrl: string;
  publicUrl: string;
  draftId?: string;
  headers?: Record<string, string>;
}

export interface QuizImageUploadOptions {
  chapterId: string;
  episodeId: string;
  sequenceIndex: number;
  questionId?: string;
  draftId?: string;
}
