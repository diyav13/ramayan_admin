"use client";

import { SearchInput } from "@/components/ui/SearchInput";

export function UserFiltersBar({
  search,
  onSearchChange,
  onSearchClear,
  disabled = false,
  loading = false,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  onSearchClear: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <SearchInput
      value={search}
      onChange={(e) => onSearchChange(e.target.value)}
      onClear={onSearchClear}
      placeholder="Search name, email, or phone…"
      disabled={disabled}
      loading={loading}
    />
  );
}
