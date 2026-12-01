"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { FormActions } from "@/components/FormActions";
import { ChapterSelectField } from "@/components/chapters/ChapterSelectField";
import type { ChapterSelectOption } from "@/components/chapters/ChapterSelectField";
import { QuizImageSequenceField } from "@/components/quizzes/QuizImageSequenceField";
import { QuizMcqOptionsField } from "@/components/quizzes/QuizMcqOptionsField";
import { QuizMemoryMatchField } from "@/components/quizzes/QuizMemoryMatchField";
import { QuizWordPuzzleField } from "@/components/quizzes/QuizWordPuzzleField";
import { Checkbox } from "@/components/ui/Checkbox";
import { DarkSelectField } from "@/components/ui/DarkSelectField";
import { Textarea } from "@/components/ui/Textarea";
import {
  chancesForForm,
  memoryPairsForForm,
  memoryTriesForForm,
  QUIZ_TYPE_OPTIONS,
  puzzleLettersForSave,
  quizItemsForForm,
  resolveItemsForSave,
  resolveMemoryPairsForSave,
  validateMemoryMatch,
  validateWordPuzzle,
  wordForForm,
  type QuizImageSequenceFormItem,
  type QuizMemoryPairFormItem,
} from "@/lib/quizzes";
import { optionalField, readCheckbox, readText } from "@/lib/utils";
import type {
  CreateQuizInput,
  Quiz,
  QuizType,
  UpdateQuizInput,
} from "@/types/quiz";

const TRUE_FALSE_OPTIONS = [
  { value: "true", label: "True" },
  { value: "false", label: "False" },
];

function mcqAnswerText(quiz: Quiz | null): string {
  if (!quiz || quiz.type !== "MCQ" || !quiz.options) return "";
  if (typeof quiz.answer === "number") {
    return quiz.options[quiz.answer] ?? "";
  }
  return typeof quiz.answer === "string" ? quiz.answer : "";
}

function trueFalseDefault(quiz: Quiz | null): string {
  if (!quiz || quiz.type !== "TRUE_FALSE") return "true";
  if (typeof quiz.answer === "boolean") return quiz.answer ? "true" : "false";
  return String(quiz.answer);
}

function buildQuizPayload(
  form: FormData,
  type: QuizType,
  mcqOptions: string[],
  mcqAnswer: string,
  sequenceItems: QuizImageSequenceFormItem[],
  memoryPairs: QuizMemoryPairFormItem[],
  memoryTries: number,
  puzzleWord: string,
  puzzleChances: number
): CreateQuizInput | UpdateQuizInput {
  const base = {
    episodeId: readText(form, "episodeId"),
    type,
    question: readText(form, "question"),
    description: optionalField(readText(form, "description")),
    isPublished: readCheckbox(form, "isPublished"),
  };

  if (type === "TRUE_FALSE") {
    return {
      ...base,
      answer: readText(form, "answer") === "true",
    };
  }

  if (type === "MCQ") {
    const options = mcqOptions.map((opt) => opt.trim()).filter(Boolean);
    const answerIndex = options.findIndex((opt) => opt === mcqAnswer.trim());
    return {
      ...base,
      options,
      answer: answerIndex >= 0 ? answerIndex : 0,
    };
  }

  if (type === "MEMORY_MATCH") {
    return {
      episodeId: base.episodeId,
      type,
      question: base.question,
      isPublished: base.isPublished,
      items: resolveMemoryPairsForSave(memoryPairs),
      answer: memoryTries,
    };
  }

  if (type === "WORD_PUZZLE") {
    const answer = puzzleWord;
    return {
      episodeId: base.episodeId,
      type,
      question: base.question,
      description: base.description,
      isPublished: base.isPublished,
      answer,
      letters: puzzleLettersForSave(answer),
      chances: puzzleChances,
    };
  }

  return {
    ...base,
    items: resolveItemsForSave(sequenceItems),
  };
}

export function QuizForm({
  quiz,
  chapterOptions,
  episodeOptions,
  episodesLoading,
  saving,
  creating,
  onChapterChange,
  onSave,
  onCancel,
}: {
  quiz: Quiz | null;
  chapterOptions: ChapterSelectOption[];
  episodeOptions: {
    value: string;
    label: string;
    maxQuizQuestions?: number;
    quizQuestionCount?: number;
  }[];
  episodesLoading?: boolean;
  saving: boolean;
  creating: boolean;
  onChapterChange: (chapterId: string) => void;
  onSave: (payload: CreateQuizInput | UpdateQuizInput) => Promise<void>;
  onCancel: () => void;
}) {
  const initialChapterId =
    quiz?.chapterId ??
    quiz?.episode?.chapterId ??
    quiz?.episode?.chapter?.id ??
    "";

  const [chapterId, setChapterId] = useState(initialChapterId);
  const [episodeId, setEpisodeId] = useState(quiz?.episodeId ?? "");
  const [type, setType] = useState<QuizType | "">(quiz?.type ?? "");
  const [mcqOptions, setMcqOptions] = useState<string[]>(
    quiz?.options && quiz.options.length >= 2 ? quiz.options : ["", ""]
  );
  const [mcqAnswer, setMcqAnswer] = useState(mcqAnswerText(quiz));
  const [sequenceItems, setSequenceItems] = useState<QuizImageSequenceFormItem[]>(
    () => quizItemsForForm(quiz)
  );
  const [memoryPairs, setMemoryPairs] = useState<QuizMemoryPairFormItem[]>(() =>
    memoryPairsForForm(quiz)
  );
  const [memoryTries, setMemoryTries] = useState(() => memoryTriesForForm(quiz));
  const [puzzleWord, setPuzzleWord] = useState(() => wordForForm(quiz));
  const [puzzleChances, setPuzzleChances] = useState(() => chancesForForm(quiz));
  const [question, setQuestion] = useState(quiz?.question ?? "");
  const [imageUploading, setImageUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const didInitChapterRef = useRef(false);

  const episodeSelectOptions = episodesLoading ? [] : episodeOptions;

  const selectedEpisode = episodeSelectOptions.find(
    (option) => option.value === episodeId
  );
  const maxQuizQuestions = selectedEpisode?.maxQuizQuestions ?? 5;
  const quizQuestionCount = selectedEpisode?.quizQuestionCount ?? 0;
  const quizAtLimit = creating && quizQuestionCount >= maxQuizQuestions;

  const episodePlaceholder = episodesLoading
    ? "Loading episodes…"
    : chapterId
      ? "Choose an episode"
      : "Choose a chapter first";

  useEffect(() => {
    if (didInitChapterRef.current) return;
    didInitChapterRef.current = true;
    if (chapterId) {
      onChapterChange(chapterId);
    }
  }, [chapterId, onChapterChange]);

  useEffect(() => {
    if (!creating && quiz) {
      const nextChapter =
        quiz.chapterId ??
        quiz.episode?.chapterId ??
        quiz.episode?.chapter?.id ??
        "";
      if (nextChapter) setChapterId(nextChapter);
      setEpisodeId(quiz.episodeId);
      setType(quiz.type);
      setMcqOptions(
        quiz.options && quiz.options.length >= 2 ? quiz.options : ["", ""]
      );
      setMcqAnswer(mcqAnswerText(quiz));
      setSequenceItems(quizItemsForForm(quiz));
      setMemoryPairs(memoryPairsForForm(quiz));
      setMemoryTries(memoryTriesForForm(quiz));
      setPuzzleWord(wordForForm(quiz));
      setPuzzleChances(chancesForForm(quiz));
      setQuestion(quiz.question ?? "");
    }
  }, [creating, quiz]);

  useEffect(() => {
    if (episodesLoading) return;
    if (
      episodeId &&
      episodeOptions.length > 0 &&
      !episodeOptions.some((opt) => opt.value === episodeId)
    ) {
      setEpisodeId("");
    }
  }, [episodeOptions, episodeId, episodesLoading]);

  function handleChapterChange(nextChapterId: string) {
    setChapterId(nextChapterId);
    setEpisodeId("");
    onChapterChange(nextChapterId);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!chapterId) {
      setFormError("Please select a chapter.");
      return;
    }
    if (!episodeId) {
      setFormError("Please select an episode.");
      return;
    }
    if (!type) {
      setFormError("Please choose a question type.");
      return;
    }

    if (creating && quizQuestionCount >= maxQuizQuestions) {
      setFormError(
        `This episode already has the maximum of ${maxQuizQuestions} quiz questions.`
      );
      return;
    }

    if (type === "MCQ") {
      const filled = mcqOptions.map((opt) => opt.trim()).filter(Boolean);
      if (filled.length < 2) {
        setFormError("MCQ questions need at least two options.");
        return;
      }
      if (!mcqAnswer.trim() || !filled.includes(mcqAnswer.trim())) {
        setFormError("Please select a valid correct answer.");
        return;
      }
    }

    if (type === "IMAGE_SEQUENCE") {
      if (imageUploading) {
        setFormError("Please wait for image uploads to finish.");
        return;
      }
      const persisted = resolveItemsForSave(sequenceItems);
      if (persisted.length < 2) {
        setFormError("Image sequence needs at least two images.");
        return;
      }
    }

    if (type === "MEMORY_MATCH") {
      if (imageUploading) {
        setFormError("Please wait for portrait uploads to finish.");
        return;
      }
      const memoryError = validateMemoryMatch(memoryPairs, memoryTries);
      if (memoryError) {
        setFormError(memoryError);
        return;
      }
    }

    if (type === "WORD_PUZZLE") {
      const puzzleError = validateWordPuzzle(puzzleWord, puzzleChances);
      if (puzzleError) {
        setFormError(puzzleError);
        return;
      }
    }

    const form = new FormData(event.currentTarget);
    await onSave(
      buildQuizPayload(
        form,
        type,
        mcqOptions,
        mcqAnswer,
        sequenceItems,
        memoryPairs,
        memoryTries,
        puzzleWord,
        puzzleChances
      )
    );
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="w-full max-w-3xl space-y-4 text-left"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <ChapterSelectField
          label="Chapter"
          name="chapterId"
          options={chapterOptions}
          value={chapterId}
          onChange={handleChapterChange}
          required
          placeholder="Choose a chapter"
        />
        <div>
          <DarkSelectField
            label="Episode"
            name="episodeId"
            options={episodeSelectOptions}
            value={episodeId}
            onChange={setEpisodeId}
            placeholder={episodePlaceholder}
            required
            disabled={!chapterId || episodesLoading}
          />
          {creating && episodeId ? (
            <p
              className={`mt-1.5 text-xs ${
                quizAtLimit ? "text-red-400" : "text-[var(--text-muted)]"
              }`}
            >
              {quizQuestionCount} / {maxQuizQuestions} questions used
              {quizAtLimit ? " — limit reached" : ""}
            </p>
          ) : null}
        </div>
      </div>

      <DarkSelectField
        label="Question type"
        name="type"
        options={QUIZ_TYPE_OPTIONS}
        value={type}
        onChange={(nextType) => setType(nextType as QuizType)}
        placeholder="Choose a question type"
      />

      {type ? (
        <Textarea
          label="Question"
          name="question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          required
          rows={3}
          placeholder="Enter quiz question"
        />
      ) : null}

      {type === "TRUE_FALSE" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <DarkSelectField
            label="Correct answer"
            name="answer"
            options={TRUE_FALSE_OPTIONS}
            defaultValue={trueFalseDefault(quiz)}
            required
          />
        </div>
      )}

      {type === "MCQ" && (
        <QuizMcqOptionsField
          options={mcqOptions}
          answer={mcqAnswer}
          onOptionsChange={setMcqOptions}
          onAnswerChange={setMcqAnswer}
        />
      )}

      {type === "IMAGE_SEQUENCE" && (
        <QuizImageSequenceField
          items={sequenceItems}
          onChange={setSequenceItems}
          chapterId={chapterId}
          episodeId={episodeId}
          questionId={quiz?.id}
          onUploadingChange={setImageUploading}
        />
      )}

      {type === "MEMORY_MATCH" && (
        <QuizMemoryMatchField
          pairs={memoryPairs}
          tries={memoryTries}
          onPairsChange={setMemoryPairs}
          onTriesChange={setMemoryTries}
          chapterId={chapterId}
          episodeId={episodeId}
          questionId={quiz?.id}
          onUploadingChange={setImageUploading}
        />
      )}

      {type === "WORD_PUZZLE" && (
        <QuizWordPuzzleField
          word={puzzleWord}
          chances={puzzleChances}
          onWordChange={setPuzzleWord}
          onChancesChange={setPuzzleChances}
        />
      )}

      {type && type !== "MEMORY_MATCH" && type !== "WORD_PUZZLE" ? (
        <Textarea
          label="Description"
          name="description"
          defaultValue={quiz?.description ?? ""}
          rows={2}
          placeholder="Enter optional explanation shown after answering"
        />
      ) : null}

      {type ? (
        <div className="pb-1">
          <Checkbox
            label="Published"
            name="isPublished"
            defaultChecked={quiz?.isPublished ?? false}
          />
        </div>
      ) : null}

      {formError ? <p className="text-sm text-red-400">{formError}</p> : null}

      <FormActions
        submitLabel={
          saving
            ? "Saving…"
            : creating
              ? "Create Question"
              : "Save Changes"
        }
        onCancel={onCancel}
        submitDisabled={saving || imageUploading || quizAtLimit}
      />
    </form>
  );
}
