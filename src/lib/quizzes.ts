import type { Chapter } from "@/types/chapter";
import type {
  Quiz,
  QuizImageSequenceItem,
  QuizListItem,
  QuizType,
} from "@/types/quiz";

/** Local form state — allows blob previews while uploading. */
export type QuizImageSequenceFormItem = {
  imageUrl: string;
  text: string;
};

/** One character in a memory-match question. `text` is the name on the card. */
export type QuizMemoryPairFormItem = {
  id: string;
  imageUrl: string;
  text: string;
};

/** Six characters, each dealt twice, so the learner board is always 12 cards. */
export const MEMORY_MATCH_PAIR_COUNT = 6;
export const MEMORY_MATCH_DEFAULT_TRIES = 8;
export const WORD_PUZZLE_DEFAULT_CHANCES = 3;
export const WORD_PUZZLE_MIN_LENGTH = 2;
export const WORD_PUZZLE_MAX_LENGTH = 12;
/** Shared range for memory-match tries and word-puzzle chances. */
export const QUIZ_ATTEMPT_MIN = 1;
export const QUIZ_ATTEMPT_MAX = 10;

const QUIZ_TYPE_LABELS: Record<QuizType, string> = {
  TRUE_FALSE: "True / False",
  MCQ: "MCQ",
  IMAGE_SEQUENCE: "Image sequence",
  MEMORY_MATCH: "Memory match",
  WORD_PUZZLE: "Word puzzle",
};

export const QUIZ_TYPE_OPTIONS: readonly { value: QuizType; label: string }[] =
  (Object.keys(QUIZ_TYPE_LABELS) as QuizType[]).map((value) => ({
    value,
    label: QUIZ_TYPE_LABELS[value],
  }));

/** Keep a typed number inside min/max. Returns null while the field is empty or invalid. */
export function clampIntegerInput(
  value: number,
  min: number,
  max: number
): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

const DEFAULT_CHAPTER_ACCENT = "#666";

function resolveQuizChapterId(
  quiz: QuizListItem,
  filterChapterId?: string
): string {
  return (
    quiz.chapterId ??
    quiz.episode?.chapterId ??
    quiz.chapter?.id ??
    quiz.episode?.chapter?.id ??
    filterChapterId ??
    ""
  );
}

export function quizTypeLabel(type: QuizType): string {
  return QUIZ_TYPE_LABELS[type] ?? type;
}

/** Reorder legacy image URLs into the correct answer sequence. */
export function imagesInCorrectOrder(
  images: string[] | undefined,
  answer: boolean | number | number[] | string | undefined
): string[] {
  if (!images?.length) return [];
  if (!Array.isArray(answer) || answer.length === 0) return [...images];

  const ordered = answer
    .map((index) => images[index])
    .filter((url): url is string => Boolean(url));

  return ordered.length === images.length ? ordered : [...images];
}

/** Normalize API quiz data into form-ready IMAGE_SEQUENCE items. */
export function quizItemsForForm(
  quiz:
    | Pick<Quiz, "items" | "images" | "answer" | "type">
    | Pick<QuizListItem, "items" | "images" | "answer" | "type">
    | null
    | undefined
): QuizImageSequenceFormItem[] {
  if (quiz?.items?.length) {
    return quiz.items.map((item) => ({
      imageUrl: item.imageUrl,
      text: item.text ?? "",
    }));
  }

  return imagesInCorrectOrder(quiz?.images, quiz?.answer).map((imageUrl) => ({
    imageUrl,
    text: "",
  }));
}

function memoryPairSlot(
  index: number,
  item?: { imageUrl: string; text: string }
): QuizMemoryPairFormItem {
  if (item && (item.imageUrl || item.text)) {
    return {
      id: `pair-saved-${index}`,
      imageUrl: item.imageUrl,
      text: item.text ?? "",
    };
  }
  return { id: `pair-draft-${index + 1}`, imageUrl: "", text: "" };
}

/** Always six character slots. The learner sees two cards for each one. */
export function emptyMemoryPairs(): QuizMemoryPairFormItem[] {
  return Array.from({ length: MEMORY_MATCH_PAIR_COUNT }, (_, index) =>
    memoryPairSlot(index)
  );
}

/** Saved characters padded to the six board slots. */
export function memoryPairsForForm(
  quiz:
    | Pick<Quiz, "items" | "images" | "answer" | "type">
    | Pick<QuizListItem, "items" | "images" | "answer" | "type">
    | null
    | undefined
): QuizMemoryPairFormItem[] {
  const items =
    quiz?.type === "MEMORY_MATCH"
      ? quizItemsForForm(quiz).slice(0, MEMORY_MATCH_PAIR_COUNT)
      : [];

  return Array.from({ length: MEMORY_MATCH_PAIR_COUNT }, (_, index) =>
    memoryPairSlot(index, items[index])
  );
}

export function memoryTriesForForm(
  quiz:
    | Pick<Quiz, "type" | "answer">
    | Pick<QuizListItem, "type" | "answer">
    | null
    | undefined
): number {
  if (
    quiz?.type === "MEMORY_MATCH" &&
    typeof quiz.answer === "number" &&
    Number.isInteger(quiz.answer) &&
    quiz.answer >= QUIZ_ATTEMPT_MIN &&
    quiz.answer <= QUIZ_ATTEMPT_MAX
  ) {
    return quiz.answer;
  }
  return MEMORY_MATCH_DEFAULT_TRIES;
}

export function validateMemoryMatch(
  pairs: QuizMemoryPairFormItem[],
  tries: number
): string | null {
  if (pairs.some((pair) => pair.imageUrl.startsWith("blob:"))) {
    return "Please wait for image uploads to finish.";
  }

  if (
    pairs.length !== MEMORY_MATCH_PAIR_COUNT ||
    pairs.some((pair) => !pair.imageUrl || !pair.text.trim())
  ) {
    return "Add all 6 characters. Each one needs a portrait and a name.";
  }

  const names = pairs.map((pair) => pair.text.trim().toLowerCase());
  if (new Set(names).size !== names.length) {
    return "Each character needs a different name.";
  }

  if (
    !Number.isInteger(tries) ||
    tries < QUIZ_ATTEMPT_MIN ||
    tries > QUIZ_ATTEMPT_MAX
  ) {
    return `Tries must be between ${QUIZ_ATTEMPT_MIN} and ${QUIZ_ATTEMPT_MAX}`;
  }

  return null;
}

export function normalizePuzzleWord(value: string): string {
  return value
    .replace(/[^A-Za-z]/g, "")
    .slice(0, WORD_PUZZLE_MAX_LENGTH)
    .toUpperCase();
}

export function wordForForm(
  quiz: Pick<Quiz, "type" | "answer"> | Pick<QuizListItem, "type" | "answer"> | null | undefined
): string {
  if (quiz?.type === "WORD_PUZZLE" && typeof quiz.answer === "string") {
    return normalizePuzzleWord(quiz.answer);
  }
  return "";
}

export function chancesForForm(
  quiz:
    | Pick<Quiz, "type" | "chances">
    | Pick<QuizListItem, "type" | "chances">
    | null
    | undefined
): number {
  if (
    quiz?.type === "WORD_PUZZLE" &&
    typeof quiz.chances === "number" &&
    Number.isInteger(quiz.chances) &&
    quiz.chances >= QUIZ_ATTEMPT_MIN &&
    quiz.chances <= QUIZ_ATTEMPT_MAX
  ) {
    return quiz.chances;
  }
  return WORD_PUZZLE_DEFAULT_CHANCES;
}

/** Tray letters for save. Always an anagram of the hidden word. */
export function puzzleLettersForSave(word: string): string[] {
  const letters = normalizePuzzleWord(word).split("");
  if (letters.length < 2 || new Set(letters).size < 2) return letters;

  const next = [...letters];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [next[index], next[swap]] = [next[swap], next[index]];
  }
  if (next.join("") === letters.join("")) {
    [next[0], next[1]] = [next[1], next[0]];
  }
  return next;
}

export function validateWordPuzzle(
  word: string,
  chances: number
): string | null {
  const normalized = normalizePuzzleWord(word);
  if (
    normalized.length < WORD_PUZZLE_MIN_LENGTH ||
    normalized.length > WORD_PUZZLE_MAX_LENGTH
  ) {
    return "Enter a hidden word of 2–12 letters.";
  }
  if (
    !Number.isInteger(chances) ||
    chances < QUIZ_ATTEMPT_MIN ||
    chances > QUIZ_ATTEMPT_MAX
  ) {
    return `Chances must be between ${QUIZ_ATTEMPT_MIN} and ${QUIZ_ATTEMPT_MAX}.`;
  }
  return null;
}

/** Persisted characters — drops in-flight blob previews. */
export function resolveMemoryPairsForSave(
  pairs: QuizMemoryPairFormItem[]
): QuizImageSequenceItem[] {
  return pairs
    .filter((pair) => pair.imageUrl && !pair.imageUrl.startsWith("blob:"))
    .map((pair) => ({
      imageUrl: pair.imageUrl,
      text: pair.text.trim(),
    }));
}

/** Persisted items for create/update — drops in-flight blob previews. */
export function resolveItemsForSave(
  items: QuizImageSequenceFormItem[]
): QuizImageSequenceItem[] {
  return items
    .filter((item) => item.imageUrl && !item.imageUrl.startsWith("blob:"))
    .map((item) => ({
      imageUrl: item.imageUrl,
      text: item.text.trim(),
    }));
}

export function resolveQuizChapterTitle(
  quiz: QuizListItem,
  chapters: Chapter[],
  filterChapterId?: string
): string {
  if (quiz.chapter?.title) return quiz.chapter.title;
  if (quiz.episode?.chapter?.title) return quiz.episode.chapter.title;
  const chapterId = resolveQuizChapterId(quiz, filterChapterId);
  return chapters.find((chapter) => chapter.id === chapterId)?.title ?? "—";
}

/** Quiz list row colors follow the parent chapter theme. */
export function resolveQuizChapterAccentColor(
  quiz: QuizListItem,
  chapters: Chapter[],
  filterChapterId?: string
): string {
  const chapterId = resolveQuizChapterId(quiz, filterChapterId);
  const chapter = chapters.find((item) => item.id === chapterId);
  return chapter?.accentColor ?? DEFAULT_CHAPTER_ACCENT;
}

export function resolveQuizEpisodeTitle(
  quiz: QuizListItem,
  episodes: { id: string; title: string }[],
  filterEpisodeId?: string
): string {
  if (quiz.episode?.title) return quiz.episode.title;
  if (filterEpisodeId) {
    const filtered = episodes.find((episode) => episode.id === filterEpisodeId);
    if (filtered) return filtered.title;
  }
  return (
    episodes.find((episode) => episode.id === quiz.episodeId)?.title ?? "—"
  );
}
