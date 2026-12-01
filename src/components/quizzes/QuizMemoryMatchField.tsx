"use client";

import { ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { controlClass } from "@/components/ui/Field";
import { getErrorMessage } from "@/lib/api/errors";
import { validateQuizImageFile } from "@/lib/api/quiz-image-upload";
import {
  clampIntegerInput,
  MEMORY_MATCH_PAIR_COUNT,
  emptyMemoryPairs,
  QUIZ_ATTEMPT_MAX,
  QUIZ_ATTEMPT_MIN,
  type QuizMemoryPairFormItem,
} from "@/lib/quizzes";
import { uploadService } from "@/services/uploads";

type QuizMemoryMatchFieldProps = {
  pairs: QuizMemoryPairFormItem[];
  tries: number;
  onPairsChange: (pairs: QuizMemoryPairFormItem[]) => void;
  onTriesChange: (tries: number) => void;
  chapterId: string;
  episodeId: string;
  questionId?: string;
  onUploadingChange?: (uploading: boolean) => void;
};

export function QuizMemoryMatchField({
  pairs,
  tries,
  onPairsChange,
  onTriesChange,
  chapterId,
  episodeId,
  questionId,
  onUploadingChange,
}: QuizMemoryMatchFieldProps) {
  const triesId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const draftIdRef = useRef<string | undefined>(undefined);
  const pairsRef = useRef(pairs);
  const pickIndexRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);

  const canUpload = Boolean(chapterId && episodeId);
  const isUploading = uploadingIndex !== null;
  pairsRef.current = pairs;

  useEffect(() => {
    if (pairs.length === MEMORY_MATCH_PAIR_COUNT) return;
    const current = pairsRef.current;
    onPairsChange(
      emptyMemoryPairs().map((slot, index) => current[index] ?? slot)
    );
  }, [pairs.length, onPairsChange]);

  useEffect(() => {
    onUploadingChange?.(isUploading);
  }, [isUploading, onUploadingChange]);

  useEffect(() => {
    return () => onUploadingChange?.(false);
  }, [onUploadingChange]);

  useEffect(() => {
    draftIdRef.current = undefined;
  }, [chapterId, episodeId, questionId]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  function revokeBlobUrl(url: string) {
    if (url.startsWith("blob:") && objectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      objectUrlsRef.current.delete(url);
    }
  }

  function openPicker(index: number) {
    if (!canUpload || isUploading) return;
    pickIndexRef.current = index;
    inputRef.current?.click();
  }

  async function uploadAt(index: number, file: File) {
    const invalid = validateQuizImageFile(file);
    if (invalid) {
      setError(invalid);
      return;
    }

    const current = pairsRef.current[index];
    if (!current) return;

    const localUrl = URL.createObjectURL(file);
    objectUrlsRef.current.add(localUrl);
    const previousUrl = current.imageUrl;

    const withPreview = [...pairsRef.current];
    withPreview[index] = { ...current, imageUrl: localUrl };
    onPairsChange(withPreview);
    setUploadingIndex(index);
    setError(null);

    try {
      const result = await uploadService.quizImage(file, {
        chapterId,
        episodeId,
        sequenceIndex: index,
        questionId,
        draftId: draftIdRef.current,
      });
      if (result.draftId) draftIdRef.current = result.draftId;

      const latest = pairsRef.current;
      const row = latest[index];
      if (!row || row.imageUrl !== localUrl) {
        revokeBlobUrl(localUrl);
        return;
      }

      revokeBlobUrl(previousUrl);
      revokeBlobUrl(localUrl);
      const next = [...latest];
      next[index] = { ...row, imageUrl: result.publicUrl };
      onPairsChange(next);
    } catch (uploadError) {
      revokeBlobUrl(localUrl);
      const latest = pairsRef.current;
      const next = [...latest];
      if (next[index]?.imageUrl === localUrl) {
        next[index] = { ...next[index], imageUrl: previousUrl };
        onPairsChange(next);
      }
      setError(getErrorMessage(uploadError, "Image upload failed"));
    } finally {
      setUploadingIndex((currentIndex) =>
        currentIndex === index ? null : currentIndex
      );
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const index = pickIndexRef.current;
    event.target.value = "";
    pickIndexRef.current = null;
    if (!file || index === null) return;
    void uploadAt(index, file);
  }

  function updateName(index: number, text: string) {
    const next = [...pairs];
    next[index] = { ...next[index], text };
    onPairsChange(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-text">Characters</p>
          <p className="mt-1 text-xs leading-snug tracking-wide text-[var(--text-muted)]">
            6 portraits, each shown twice (12 cards). Click a portrait to
            replace it, then type that character&apos;s name underneath.
          </p>
        </div>
        <label htmlFor={triesId} className="w-16 shrink-0">
          <span className="label-text">Tries</span>
          <input
            id={triesId}
            type="number"
            min={QUIZ_ATTEMPT_MIN}
            max={QUIZ_ATTEMPT_MAX}
            inputMode="numeric"
            value={tries}
            onChange={(event) => {
              const next = clampIntegerInput(
                Number(event.target.value),
                QUIZ_ATTEMPT_MIN,
                QUIZ_ATTEMPT_MAX
              );
              if (next === null) return;
              onTriesChange(next);
            }}
            className={`${controlClass} mt-1 h-10 px-2 text-center`}
          />
        </label>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={handleFileChange}
      />

      {!canUpload ? (
        <p className="text-xs text-[var(--text-muted)]">
          Select chapter and episode before adding portraits.
        </p>
      ) : null}

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {pairs.map((pair, index) => {
          const isRowUploading = uploadingIndex === index;
          const hasImage = Boolean(pair.imageUrl);

          return (
            <li
              key={pair.id}
              className="overflow-hidden rounded-md border border-white/10 bg-[var(--surface)]"
            >
              <button
                type="button"
                onClick={() => openPicker(index)}
                disabled={!canUpload || isUploading}
                aria-label={
                  hasImage
                    ? `Replace portrait for character ${index + 1}`
                    : `Add portrait for character ${index + 1}`
                }
                className={`relative flex aspect-[5/4] w-full items-center justify-center overflow-hidden bg-[#202324] outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-60 ${
                  hasImage
                    ? "border-b-2 border-[#e89820]"
                    : "border-b border-dashed border-white/20"
                }`}
              >
                {hasImage ? (
                  <img
                    src={pair.imageUrl}
                    alt=""
                    className={`absolute inset-0 h-full w-full object-cover ${
                      isRowUploading ? "opacity-60" : ""
                    }`}
                  />
                ) : (
                  <span className="px-2 text-center text-[11px] leading-tight text-[#c8c8c8]">
                    {index + 1}. Add portrait
                  </span>
                )}
                {isRowUploading ? (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[10px] text-white">
                    Uploading…
                  </span>
                ) : null}
              </button>
              <label
                htmlFor={`memory-pair-name-${index}`}
                className="flex flex-col gap-1 border-t border-white/10 p-2"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
              >
                <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Name
                </span>
                <input
                  id={`memory-pair-name-${index}`}
                  type="text"
                  value={pair.text}
                  onChange={(event) => updateName(index, event.target.value)}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                  placeholder="Enter name"
                  autoComplete="off"
                  aria-label={`Name for character ${index + 1}`}
                  disabled={isRowUploading}
                  className={`${controlClass} h-9 border border-white/15 px-2 text-sm focus:ring-inset disabled:opacity-60`}
                />
              </label>
            </li>
          );
        })}
      </ul>
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
    </div>
  );
}
