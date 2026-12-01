"use client";

import { useId } from "react";
import { controlClass } from "@/components/ui/Field";
import {
  clampIntegerInput,
  normalizePuzzleWord,
  QUIZ_ATTEMPT_MAX,
  QUIZ_ATTEMPT_MIN,
  WORD_PUZZLE_MAX_LENGTH,
} from "@/lib/quizzes";

type QuizWordPuzzleFieldProps = {
  word: string;
  chances: number;
  onWordChange: (word: string) => void;
  onChancesChange: (chances: number) => void;
};

export function QuizWordPuzzleField({
  word,
  chances,
  onWordChange,
  onChancesChange,
}: QuizWordPuzzleFieldProps) {
  const wordId = useId();
  const chancesId = useId();

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_4.5rem]">
      <label htmlFor={wordId} className="min-w-0">
        <span className="label-text">Hidden word</span>
        <input
          id={wordId}
          type="text"
          value={word}
          maxLength={WORD_PUZZLE_MAX_LENGTH}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Enter the word"
          onChange={(event) =>
            onWordChange(normalizePuzzleWord(event.target.value))
          }
          className={`${controlClass} mt-1 h-14 px-4 uppercase tracking-[0.18em] placeholder:normal-case placeholder:tracking-normal`}
        />
        <p className="mt-1.5 text-xs leading-snug tracking-wide text-[var(--text-muted)]">
          2–12 letters. The app shuffles them for the player.
        </p>
      </label>
      <label htmlFor={chancesId} className="w-full">
        <span className="label-text">Chances</span>
        <input
          id={chancesId}
          type="number"
          min={QUIZ_ATTEMPT_MIN}
          max={QUIZ_ATTEMPT_MAX}
          inputMode="numeric"
          value={chances}
          onChange={(event) => {
            const next = clampIntegerInput(
              Number(event.target.value),
              QUIZ_ATTEMPT_MIN,
              QUIZ_ATTEMPT_MAX
            );
            if (next === null) return;
            onChancesChange(next);
          }}
          className={`${controlClass} mt-1 h-14 px-2 text-center`}
        />
      </label>
    </div>
  );
}
