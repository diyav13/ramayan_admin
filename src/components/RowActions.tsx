"use client";

// Per-row action buttons with an inline delete confirmation (no modal).

type RowActionsProps = {
  confirming: boolean;
  /** True while this row's delete request is in flight. */
  deleting?: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onEpisodes?: () => void;
  onQuizzes?: () => void;
  onRelationships?: () => void;
};

const iconButtonClass =
  "inline-flex size-7 shrink-0 items-center justify-center rounded border transition sm:size-8";

export function RowActions({
  confirming,
  deleting = false,
  onEdit,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
  onEpisodes,
  onQuizzes,
  onRelationships,
}: RowActionsProps) {
  if (confirming) {
    return (
      <div className="flex w-full flex-col items-end gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] leading-none text-[var(--text-muted)]">
          {deleting ? <ActionSpinner /> : null}
          {deleting ? "Deleting…" : "Delete?"}
        </span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onConfirmDelete}
            disabled={deleting}
            className="rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[11px] text-red-400 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Yes
          </button>
          <button
            type="button"
            onClick={onCancelDelete}
            disabled={deleting}
            className="rounded border border-white/10 px-1.5 py-0.5 text-[11px] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            No
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-nowrap justify-end gap-1 sm:gap-1.5">
      {onQuizzes ? (
        <button
          type="button"
          onClick={onQuizzes}
          aria-label="View quizzes"
          title="Quizzes"
          className={`${iconButtonClass} border-[var(--gold)]/30 text-[var(--gold)] hover:bg-[var(--gold)]/10`}
        >
          <QuizzesIcon />
        </button>
      ) : null}
      {onEpisodes ? (
        <button
          type="button"
          onClick={onEpisodes}
          aria-label="View episodes"
          title="Episodes"
          className={`${iconButtonClass} border-[var(--gold)]/30 text-[var(--gold)] hover:bg-[var(--gold)]/10`}
        >
          <EpisodesIcon />
        </button>
      ) : null}
      {onRelationships ? (
        <button
          type="button"
          onClick={onRelationships}
          aria-label="Relationship map"
          title="Relationship map"
          className={`${iconButtonClass} border-[var(--gold)]/30 text-[var(--gold)] hover:bg-[var(--gold)]/10`}
        >
          <RelationshipsIcon />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onEdit}
        aria-label="Edit"
        title="Edit"
        className={`${iconButtonClass} border-white/10 text-[var(--text-muted)] hover:bg-white/10 hover:text-white`}
      >
        <EditIcon />
      </button>
      <button
        type="button"
        onClick={onAskDelete}
        aria-label="Delete"
        title="Delete"
        className={`${iconButtonClass} border-red-500/30 text-red-400 hover:bg-red-500/10`}
      >
        <DeleteIcon />
      </button>
    </div>
  );
}

function ActionSpinner() {
  return (
    <span
      className="inline-block size-2.5 animate-spin rounded-full border border-current border-t-transparent"
      aria-hidden
    />
  );
}

function EditIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function DeleteIcon() {
  return (
    <svg
      width="15"
      height="15"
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

function QuizzesIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function EpisodesIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </svg>
  );
}

function RelationshipsIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="7" r="3" />
      <circle cx="5.5" cy="18" r="2.5" />
      <circle cx="18.5" cy="18" r="2.5" />
      <path d="M12 10v3" />
      <path d="M12 13 7 16" />
      <path d="m12 13 5 3" />
    </svg>
  );
}
