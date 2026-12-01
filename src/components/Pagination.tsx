import { Button } from "@/components/ui/Button";
import type { PaginationMeta } from "@/types/api";

export function Pagination({
  pagination,
  page,
  onPageChange,
  loading = false,
  summary,
  persist = false,
}: {
  pagination: PaginationMeta;
  page: number;
  onPageChange: (page: number) => void;
  loading?: boolean;
  summary?: string;
  /** Keep the range and controls visible when the list fits on one page. */
  persist?: boolean;
}) {
  const singlePage =
    pagination.totalPages <= 1 ||
    (pagination.limit > 0 && pagination.total <= pagination.limit);

  if (singlePage && !persist) return null;

  const atStart = page <= 1 || loading;
  const atEnd = page >= pagination.totalPages || loading || singlePage;

  return (
    <div className="flex flex-col gap-3 border-t border-white/5 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
      <p className="subtitle-text">
        {summary ?? `Page ${pagination.page} of ${pagination.totalPages}`}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={atStart}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <span className="min-w-[4.5rem] text-center text-xs font-medium tabular-nums tracking-wide text-[var(--text-muted)]">
          {page} / {Math.max(1, pagination.totalPages)}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={atEnd}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
