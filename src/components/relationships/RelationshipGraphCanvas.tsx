"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

const ZOOM_MIN = 0.4;
const ZOOM_MAX = 2.25;
const ZOOM_STEP = 0.12;

type RelationshipGraphCanvasProps = {
  /** Wider boards for larger graphs. */
  boardWidth: number;
  boardHeight: number;
  children: ReactNode;
  className?: string;
};

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
}

/**
 * Figma/Canva-style pan + zoom viewport for the relationship graph.
 * Drag empty space to pan · scroll/pinch-wheel to zoom · toolbar to fit.
 */
export function RelationshipGraphCanvas({
  boardWidth,
  boardHeight,
  children,
  className = "",
}: RelationshipGraphCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  zoomRef.current = zoom;
  panRef.current = pan;

  const fitToView = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const pad = 48;
    const availW = Math.max(1, vp.clientWidth - pad);
    const availH = Math.max(1, vp.clientHeight - pad);
    const nextZoom = clampZoom(
      Math.min(availW / boardWidth, availH / boardHeight, 1)
    );
    setZoom(nextZoom);
    setPan({
      x: (vp.clientWidth - boardWidth * nextZoom) / 2,
      y: (vp.clientHeight - boardHeight * nextZoom) / 2,
    });
  }, [boardWidth, boardHeight]);

  // Fit when the board size changes (new/removed people) or on first mount.
  useEffect(() => {
    fitToView();
  }, [fitToView]);

  const zoomAtPoint = useCallback(
    (nextZoomRaw: number, clientX: number, clientY: number) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const z0 = zoomRef.current;
      const z1 = clampZoom(nextZoomRaw);
      if (z1 === z0) return;

      const worldX = (mx - panRef.current.x) / z0;
      const worldY = (my - panRef.current.y) / z0;
      setZoom(z1);
      setPan({
        x: mx - worldX * z1,
        y: my - worldY * z1,
      });
    },
    []
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const direction = event.deltaY > 0 ? -1 : 1;
      const step = Math.abs(event.deltaY) < 8 ? ZOOM_STEP / 2 : ZOOM_STEP;
      zoomAtPoint(zoomRef.current + direction * step, event.clientX, event.clientY);
    }

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAtPoint]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // Let clicks on nodes/buttons work; only pan from empty canvas.
    if ((event.target as HTMLElement).closest("[data-graph-node]")) return;
    const vp = viewportRef.current;
    if (!vp) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: panRef.current.x,
      originY: panRef.current.y,
      moved: false,
    };
    vp.setPointerCapture(event.pointerId);
    setPanning(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    setPan({
      x: drag.originX + dx,
      y: drag.originY + dy,
    });
  };

  const endPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved) suppressClickRef.current = true;
    dragRef.current = null;
    setPanning(false);
    const vp = viewportRef.current;
    if (vp?.hasPointerCapture(event.pointerId)) {
      vp.releasePointerCapture(event.pointerId);
    }
  };

  const zoomPercent = useMemo(() => Math.round(zoom * 100), [zoom]);

  return (
    <div className={`relative flex min-h-0 flex-1 flex-col ${className}`}>
      <div
        ref={viewportRef}
        className={`relative min-h-0 flex-1 overflow-hidden bg-transparent ${
          panning ? "cursor-grabbing" : "cursor-grab"
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onClickCapture={(event) => {
          if (!suppressClickRef.current) return;
          suppressClickRef.current = false;
          event.stopPropagation();
          event.preventDefault();
        }}
      >
        {/* Dot grid backdrop */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.08) 1px, transparent 0)",
            backgroundSize: "20px 20px",
          }}
          aria-hidden
        />

        <div
          className="absolute left-0 top-0 origin-top-left will-change-transform"
          style={{
            width: boardWidth,
            height: boardHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {children}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-white/10 bg-black/70 p-1 shadow-lg backdrop-blur-sm">
        <CanvasBtn
          label="Zoom out"
          onClick={() => {
            const vp = viewportRef.current;
            if (!vp) return;
            const rect = vp.getBoundingClientRect();
            zoomAtPoint(
              zoomRef.current - ZOOM_STEP,
              rect.left + rect.width / 2,
              rect.top + rect.height / 2
            );
          }}
        >
          −
        </CanvasBtn>
        <span className="min-w-[3rem] text-center text-[11px] font-medium text-white/80">
          {zoomPercent}%
        </span>
        <CanvasBtn
          label="Zoom in"
          onClick={() => {
            const vp = viewportRef.current;
            if (!vp) return;
            const rect = vp.getBoundingClientRect();
            zoomAtPoint(
              zoomRef.current + ZOOM_STEP,
              rect.left + rect.width / 2,
              rect.top + rect.height / 2
            );
          }}
        >
          +
        </CanvasBtn>
        <CanvasBtn label="Fit to view" onClick={fitToView}>
          Fit
        </CanvasBtn>
      </div>

      <p className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-md bg-black/55 px-2 py-1 text-[10px] text-white/55 backdrop-blur-sm">
        Drag to pan · Scroll to zoom
      </p>
    </div>
  );
}

function CanvasBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="pointer-events-auto inline-flex h-7 min-w-7 items-center justify-center rounded-md px-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  );
}
