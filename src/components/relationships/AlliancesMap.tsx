"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { RelationshipPortrait } from "@/components/relationships/RelationshipPortrait";
import {
  ALLIANCE_BOARD,
  ALLIANCE_COLORS,
  layoutAlliances,
  type AllianceCard,
} from "@/lib/relationships/alliance-layout";
import type { LayoutPerson } from "@/lib/relationships/layout";
import { MAP_TYPE } from "@/lib/relationships/typography";
import type {
  AllianceSide,
  CharacterRelationshipTie,
} from "@/types/relationship";

type AlliancesMapProps = {
  focus: LayoutPerson;
  ties: CharacterRelationshipTie[];
  peopleById: Map<string, LayoutPerson>;
  activeTieId?: string | null;
  onSelectTie?: (tieId: string) => void;
};

const MIN_SCALE = 0.72;
const MAX_SCALE = 1;
const DRAG_THRESHOLD_PX = 5;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Rel2 "Allies & Enemies" board — static focus + curved connectors on the left,
 * horizontally scrollable allies (top) and enemies (bottom) on the right.
 * Cards clip cleanly behind the static curved connector boundary when scrolled.
 */
export function AlliancesMap({
  focus,
  ties,
  peopleById,
  activeTieId = null,
  onSelectTie,
}: AlliancesMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [scrollState, setScrollState] = useState({
    canScrollLeft: false,
    canScrollRight: false,
    ratio: 0,
    scrollable: false,
  });

  const layout = useMemo(
    () => layoutAlliances({ ties, peopleById }),
    [peopleById, ties]
  );

  // Measure container so board scales cleanly to available height/width without zoom controls.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setViewport((prev) =>
        Math.abs(prev.width - rect.width) < 1 &&
        Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = useMemo(() => {
    if (viewport.width <= 0 || viewport.height <= 0) return 1;
    const byHeight = (viewport.height - 20) / ALLIANCE_BOARD.height;
    const byWidth = viewport.width / 520;
    return clamp(Math.min(byHeight, byWidth, MAX_SCALE), MIN_SCALE, MAX_SCALE);
  }, [viewport.height, viewport.width]);

  const splitX = ALLIANCE_BOARD.splitX;
  const boardHeight = ALLIANCE_BOARD.height;
  const scaledHeight = Math.round(boardHeight * scale);
  const scaledSplitX = Math.round(splitX * scale);

  // Available width for the right scrollable pane in unscaled board coordinates.
  const rightPaneBoardWidth = useMemo(() => {
    if (viewport.width <= 0) return ALLIANCE_BOARD.minWidth - splitX;
    return Math.max(260, (viewport.width - scaledSplitX) / scale);
  }, [scale, scaledSplitX, splitX, viewport.width]);

  const scrollContentBoardWidth = useMemo(() => {
    const filled = Math.max(layout.allies.length, layout.enemies.length);
    const firstPad = ALLIANCE_BOARD.card.firstLeft - splitX;
    const cardsSpan =
      filled > 0
        ? firstPad +
          (filled - 1) * ALLIANCE_BOARD.card.step +
          ALLIANCE_BOARD.card.width +
          32
        : 0;
    return Math.max(rightPaneBoardWidth, cardsSpan);
  }, [layout.allies.length, layout.enemies.length, rightPaneBoardWidth, splitX]);

  const scaledScrollWidth = Math.round(scrollContentBoardWidth * scale);

  const syncScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const left = el.scrollLeft;
    setScrollState({
      scrollable: maxScroll > 2,
      canScrollLeft: left > 2,
      canScrollRight: left < maxScroll - 2,
      ratio: maxScroll > 0 ? clamp(left / maxScroll, 0, 1) : 0,
    });
  }, []);

  useEffect(() => {
    syncScrollState();
  }, [scaledScrollWidth, syncScrollState, viewport.width]);

  // Convert vertical mouse wheel into smooth horizontal scroll when hovering the cards pane.
  const handleWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      el.scrollLeft += event.deltaY;
      event.preventDefault();
    }
  }, []);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const el = scrollRef.current;
      if (!el || el.scrollWidth <= el.clientWidth) return;
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startScrollLeft: el.scrollLeft,
        moved: false,
      };
      suppressClickRef.current = false;
    },
    []
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const el = scrollRef.current;
      if (!drag || !el || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      if (!drag.moved && Math.abs(dx) > DRAG_THRESHOLD_PX) {
        drag.moved = true;
        suppressClickRef.current = true;
        el.setPointerCapture(event.pointerId);
      }
      if (drag.moved) {
        el.scrollLeft = drag.startScrollLeft - dx;
      }
    },
    []
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const el = scrollRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      if (el && el.hasPointerCapture(event.pointerId)) {
        el.releasePointerCapture(event.pointerId);
      }
      if (drag.moved) {
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    },
    []
  );

  const busEnd = scrollContentBoardWidth - ALLIANCE_BOARD.busEndInset;
  const labelLeftBoard = ALLIANCE_BOARD.labelLeft - splitX;

  // Fade only the scrolled items at the left/right edges via alpha mask so the
  // static warm yellow glow behind the board stays seamless with no dark seam.
  const scrollMask = useMemo(() => {
    if (!scrollState.canScrollLeft && !scrollState.canScrollRight) {
      return undefined;
    }
    const leftStop = scrollState.canScrollLeft
      ? "transparent 0px, black 28px"
      : "black 0px";
    const rightStop = scrollState.canScrollRight
      ? "black calc(100% - 28px), transparent 100%"
      : "black 100%";
    return `linear-gradient(to right, ${leftStop}, ${rightStop})`;
  }, [scrollState.canScrollLeft, scrollState.canScrollRight]);

  return (
    <div
      ref={containerRef}
      className="relative flex flex-1 min-h-0 w-full flex-col items-center justify-center overflow-hidden select-none"
    >
      <div
        className="relative flex w-full items-center overflow-hidden"
        style={{ height: scaledHeight }}
      >
        {/* Static left pane: Focus character + curved vertical connector lines */}
        <div
          className="relative z-10 shrink-0"
          style={{ width: scaledSplitX, height: scaledHeight }}
        >
          <div
            className="relative origin-top-left"
            style={{
              width: splitX,
              height: boardHeight,
              transform: `scale(${scale})`,
            }}
          >
            <svg
              className="pointer-events-none absolute inset-0"
              width={splitX}
              height={boardHeight}
              aria-hidden
            >
              {layout.allies.length > 0 ? (
                <path
                  d={ALLIANCE_BOARD.alliesStart}
                  fill="none"
                  stroke={ALLIANCE_COLORS.allyBus}
                  strokeOpacity={0.55}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              ) : null}
              {layout.enemies.length > 0 ? (
                <path
                  d={ALLIANCE_BOARD.enemiesStart}
                  fill="none"
                  stroke={ALLIANCE_COLORS.enemyBus}
                  strokeOpacity={0.8}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeDasharray="4 4"
                />
              ) : null}
            </svg>

            <FocusNode focus={focus} />
          </div>
        </div>

        {/* Right pane: clipped at the static curved connector line, horizontally scrollable */}
        <div
          className="relative flex-1 min-w-0 overflow-hidden"
          style={{ height: scaledHeight }}
        >
          {/* Static row labels */}
          <p
            className={`${MAP_TYPE.rowLabel} pointer-events-none z-20`}
            style={{
              left: Math.round(labelLeftBoard * scale),
              top: Math.round(ALLIANCE_BOARD.allies.labelTop * scale),
              fontSize: Math.max(9.5, 11 * scale),
            }}
          >
            Allies
          </p>
          <p
            className={`${MAP_TYPE.rowLabel} pointer-events-none z-20`}
            style={{
              left: Math.round(labelLeftBoard * scale),
              top: Math.round(ALLIANCE_BOARD.enemies.labelTop * scale),
              fontSize: Math.max(9.5, 11 * scale),
            }}
          >
            Enemies
          </p>

          <div
            ref={scrollRef}
            onScroll={syncScrollState}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={
              scrollMask
                ? { maskImage: scrollMask, WebkitMaskImage: scrollMask }
                : undefined
            }
            className={`h-full w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              scrollState.scrollable ? "cursor-grab active:cursor-grabbing" : ""
            }`}
          >
            <div
              className="relative"
              style={{ width: scaledScrollWidth, height: scaledHeight }}
            >
              <div
                className="relative origin-top-left"
                style={{
                  width: scrollContentBoardWidth,
                  height: boardHeight,
                  transform: `scale(${scale})`,
                }}
              >
                {/* Horizontal bus + card drops/risers */}
                <svg
                  className="pointer-events-none absolute inset-0"
                  width={scrollContentBoardWidth}
                  height={boardHeight}
                  aria-hidden
                >
                  {layout.allies.length > 0 ? (
                    <g
                      fill="none"
                      stroke={ALLIANCE_COLORS.allyBus}
                      strokeOpacity={0.55}
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    >
                      <path
                        d={`M0 ${ALLIANCE_BOARD.allies.busY}H${busEnd}`}
                      />
                      {layout.allies.map((card) => (
                        <path
                          key={card.tieId}
                          d={`M${card.anchorX - splitX} ${ALLIANCE_BOARD.allies.busY}V${card.anchorY}`}
                        />
                      ))}
                    </g>
                  ) : null}
                  {layout.enemies.length > 0 ? (
                    <g
                      fill="none"
                      stroke={ALLIANCE_COLORS.enemyBus}
                      strokeOpacity={0.8}
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      strokeDasharray="4 4"
                    >
                      <path
                        d={`M0 ${ALLIANCE_BOARD.enemies.busY}H${busEnd}`}
                      />
                      {layout.enemies.map((card) => (
                        <path
                          key={card.tieId}
                          d={`M${card.anchorX - splitX} ${ALLIANCE_BOARD.enemies.busY}V${card.anchorY}`}
                        />
                      ))}
                    </g>
                  ) : null}
                </svg>

                {[...layout.allies, ...layout.enemies].map((card) => (
                  <AllianceCardView
                    key={card.tieId}
                    card={card}
                    left={card.left - splitX}
                    selected={card.tieId === activeTieId}
                    onSelect={
                      onSelectTie
                        ? () => {
                            if (suppressClickRef.current) return;
                            onSelectTie(card.tieId);
                          }
                        : undefined
                    }
                  />
                ))}

                {/* Anchor dots */}
                <svg
                  className="pointer-events-none absolute inset-0"
                  width={scrollContentBoardWidth}
                  height={boardHeight}
                  aria-hidden
                >
                  {layout.allies.map((card) => (
                    <circle
                      key={card.tieId}
                      cx={card.anchorX - splitX}
                      cy={card.anchorY}
                      r={4}
                      fill={ALLIANCE_COLORS.allyAnchor}
                    />
                  ))}
                  {layout.enemies.map((card) => (
                    <circle
                      key={card.tieId}
                      cx={card.anchorX - splitX}
                      cy={card.anchorY}
                      r={4}
                      fill={ALLIANCE_COLORS.enemyAnchor}
                    />
                  ))}
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle horizontal scroll indicator */}
      {scrollState.scrollable ? (
        <div
          className="pointer-events-none absolute bottom-2 left-1/2 h-[3px] w-28 -translate-x-1/2 rounded-full bg-white/10"
          aria-hidden
        >
          <div
            className="absolute top-0 h-full rounded-full bg-[#e8a333]"
            style={{
              width: "40%",
              left: `${scrollState.ratio * 60}%`,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function FocusNode({ focus }: { focus: LayoutPerson }) {
  // Caller maps focus.title ← focusShortDescription (editor Short field only).
  const shortLine = focus.title?.trim() || "";
  return (
    <div
      className="absolute flex flex-col items-center gap-1"
      style={{
        left: ALLIANCE_BOARD.focus.left,
        top: ALLIANCE_BOARD.focus.top,
        width: ALLIANCE_BOARD.focus.width,
      }}
    >
      <RelationshipPortrait
        name={focus.name}
        imageUrl={focus.imageUrl}
        size="focus"
      />
      <p className={MAP_TYPE.focusName}>{focus.name || "Character"}</p>
      {shortLine ? <p className={MAP_TYPE.focusTitle}>{shortLine}</p> : null}
    </div>
  );
}

function tagColor(label: string, side: AllianceSide): string {
  const key = label.trim().toLowerCase();
  if (key === "ally") return "text-[#5cbd80]";
  if (key === "enemy") return "text-[#ff4848]";
  if (!key) return side === "ally" ? "text-[#5cbd80]" : "text-[#ff4848]";
  return "text-[#d4b27a]";
}

function AllianceCardView({
  card,
  left,
  selected,
  onSelect,
}: {
  card: AllianceCard;
  left: number;
  selected: boolean;
  onSelect?: () => void;
}) {
  const relation = card.label.trim().toUpperCase() || card.side.toUpperCase();
  const snippet = card.snippet?.trim() || "";

  return (
    <div
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      data-graph-node
      onClick={onSelect}
      onKeyDown={(event) => {
        if (!onSelect || event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      aria-pressed={onSelect ? selected : undefined}
      title={onSelect ? `Edit ${card.name}` : undefined}
      className={`absolute flex flex-col justify-center rounded-[18px] border px-3.5 py-3 text-left transition ${
        onSelect ? "cursor-pointer" : ""
      } ${
        selected
          ? "border-[#dd9c3f]/90 bg-gradient-to-b from-[#33291a] to-[#1f1b17] shadow-[0px_6px_11px_rgba(221,156,63,0.28)]"
          : "border-white/[0.07] bg-[#191a1b] hover:border-white/15"
      }`}
      style={{
        left,
        top: card.top,
        width: ALLIANCE_BOARD.card.width,
        minHeight: ALLIANCE_BOARD.card.height,
      }}
    >
      <div className="flex w-full items-center gap-2.5">
        <RelationshipPortrait
          name={card.name}
          imageUrl={card.imageUrl}
          size="card"
          ring={card.side}
        />
        <div className="min-w-0 flex-1">
          <p className={MAP_TYPE.cardName}>{card.name || "Unknown"}</p>
          <p
            className={`${MAP_TYPE.cardRelation} ${tagColor(card.label, card.side)}`}
          >
            {relation}
          </p>
          <p className={MAP_TYPE.cardSnippet}>{snippet}</p>
        </div>
      </div>
    </div>
  );
}
