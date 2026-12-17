"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Field, controlClass } from "@/components/ui/Field";
import { stopNestedScroll } from "@/lib/utils";

export type DropdownOption = {
  value: string;
  label: string;
  /** Consecutive options with the same group render under one heading. */
  group?: string;
  /** Small muted text on the right, e.g. "Above". */
  hint?: string;
};

type DarkSelectFieldProps = {
  label: string;
  name?: string;
  options: readonly DropdownOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /**
   * `overlay` — floating menu (default).
   * `inline` — expands in the form flow (better inside scroll panels).
   */
  menuMode?: "overlay" | "inline";
  /** Show a search box when there are many options (default: auto for 8+). */
  searchable?: boolean;
  searchPlaceholder?: string;
};

const MENU_GAP = 4;
const VIEWPORT_MARGIN = 12;
const MENU_MAX_HEIGHT = 340;
/** Prefer opening downward unless less than this fits below. */
const MIN_SPACE_BELOW = 240;
const SEARCH_HEIGHT = 57;

type MenuPlacement = {
  style: CSSProperties;
  listMaxHeight: number;
};

/**
 * Overlay menus render in a fixed layer on `document.body` so scroll panels
 * (`overflow: auto/hidden`) can never clip them; they flip upward when the
 * trigger is near the bottom of the screen.
 */
function measurePlacement(
  trigger: HTMLElement,
  withSearch: boolean
): MenuPlacement {
  const rect = trigger.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - MENU_GAP - VIEWPORT_MARGIN;
  const above = rect.top - MENU_GAP - VIEWPORT_MARGIN;
  const openUp = below < MIN_SPACE_BELOW && above > below;
  const space = Math.min(MENU_MAX_HEIGHT, openUp ? above : below);
  const listMaxHeight = Math.max(
    120,
    space - (withSearch ? SEARCH_HEIGHT : 0) - 2
  );
  return {
    listMaxHeight,
    style: {
      position: "fixed",
      left: rect.left,
      width: rect.width,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + MENU_GAP }
        : { top: rect.bottom + MENU_GAP }),
    },
  };
}

/** Form select with a dark dropdown panel and white option text. */
export function DarkSelectField({
  label,
  name,
  options,
  value,
  defaultValue = "",
  onChange,
  required = false,
  disabled = false,
  placeholder = "Select…",
  menuMode = "overlay",
  searchable,
  searchPlaceholder = "Search…",
}: DarkSelectFieldProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = isControlled ? value : internalValue;
  const inline = menuMode === "inline";
  const showSearch = searchable ?? options.length >= 8;

  const selected = options.find((option) => option.value === currentValue);

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(query) ||
        option.group?.toLowerCase().includes(query)
    );
  }, [options, search]);

  const close = useCallback(() => {
    setOpen(false);
    setSearch("");
  }, []);

  const reposition = useCallback(() => {
    if (inline || !triggerRef.current) return;
    setPlacement(measurePlacement(triggerRef.current, showSearch));
  }, [inline, showSearch]);

  function openMenu() {
    if (disabled) return;
    reposition();
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        close();
      }
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") close();
    }

    function handleScroll(event: Event) {
      if (menuRef.current?.contains(event.target as Node)) return;
      reposition();
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [close, open, reposition]);

  useEffect(() => {
    if (!open) return;
    if (inline) {
      rootRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    if (showSearch) {
      const id = window.setTimeout(() => searchRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [inline, open, showSearch]);

  // Keep the selected option in view when the menu opens.
  useEffect(() => {
    if (!open) return;
    menuRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [open]);

  function selectOption(optionValue: string) {
    if (!isControlled) {
      setInternalValue(optionValue);
    }
    onChange?.(optionValue);
    close();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
      event.preventDefault();
      openMenu();
    }
  }

  const menu =
    open && !disabled ? (
      <div
        ref={menuRef}
        role="listbox"
        aria-label={label}
        style={inline ? undefined : placement?.style}
        className={
          inline
            ? "mt-2 overflow-hidden rounded-lg border border-white/10 bg-[var(--surface-dark)]"
            : "z-[100] overflow-hidden rounded-lg border border-white/10 bg-[var(--surface-dark)] shadow-2xl shadow-black/60"
        }
      >
        {showSearch ? (
          <div className="border-b border-white/5 p-2">
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={searchPlaceholder}
              className="h-10 w-full rounded bg-[var(--surface-alt)] px-3 text-sm text-white outline-none placeholder:text-[var(--text-muted)] focus:ring-1 focus:ring-[var(--gold)]"
            />
          </div>
        ) : null}
        <div
          className={`${inline ? "max-h-56" : ""} overflow-y-auto overscroll-contain p-1`}
          style={
            inline || !placement
              ? undefined
              : { maxHeight: placement.listMaxHeight }
          }
          onWheel={stopNestedScroll}
        >
          {filteredOptions.length === 0 ? (
            <p className="px-3 py-4 text-sm text-[var(--text-muted)]">
              No matches
            </p>
          ) : (
            filteredOptions.map((option, index) => {
              const isSelected = option.value === currentValue;
              const showGroup =
                option.group &&
                option.group !== filteredOptions[index - 1]?.group;
              return (
                <div key={option.value || "__empty__"}>
                  {showGroup ? (
                    <p
                      className={`px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--gold)]/80 ${
                        index === 0 ? "pt-1.5" : "mt-1 border-t border-white/5 pt-2.5"
                      }`}
                    >
                      {option.group}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => selectOption(option.value)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm text-white transition hover:bg-white/10 ${
                      isSelected ? "bg-white/10 font-medium" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {option.label}
                    </span>
                    {option.hint ? (
                      <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                        {option.hint}
                      </span>
                    ) : null}
                    {isSelected ? (
                      <span className="shrink-0 text-[var(--gold)]">
                        <CheckIcon />
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    ) : null;

  return (
    <Field label={label} htmlFor={listId}>
      <div ref={rootRef} className={inline ? "" : "relative"}>
        {name ? (
          <input
            type="hidden"
            name={name}
            value={currentValue}
            required={required}
          />
        ) : null}
        <button
          ref={triggerRef}
          id={listId}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => (open ? close() : openMenu())}
          onKeyDown={handleTriggerKeyDown}
          className={`${controlClass} relative flex h-12 w-full items-center justify-between gap-2 px-4 pr-9 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
            open ? "ring-1 ring-[var(--gold)]/50" : ""
          }`}
        >
          <span
            className={`min-w-0 flex-1 truncate ${
              selected ? "text-white" : "text-[var(--text-muted)]"
            }`}
          >
            {selected?.label ?? placeholder}
          </span>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
            <ChevronIcon open={open} />
          </span>
        </button>

        {inline ? menu : menu ? createPortal(menu, document.body) : null}
      </div>
    </Field>
  );
}

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`transition ${open ? "rotate-180" : ""}`}
      aria-hidden
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
