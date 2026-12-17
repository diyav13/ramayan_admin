/**
 * Figma Rel2 relationship connectors — true S-curves.
 *
 * A single cubic with equal-and-opposite control offsets:
 *   C1 pulled one way, C2 the other → classic "S" / inverted "S".
 * Bias ∈ [-1, 1] sets direction and strength (same on left & right).
 * Green anchors only on related ends — never on the focus/main character.
 */

import { clamp } from "@/lib/relationships/geometry";

export type ConnectorPoint = { x: number; y: number };

export type CurvedConnector = {
  d: string;
  start: ConnectorPoint;
  end: ConnectorPoint;
  handle: ConnectorPoint;
  /** Effective bias after resolving "auto" (0); use as drag origin. */
  bias: number;
};

export const CONNECTOR_STROKE = "#dd9c3f";
export const CONNECTOR_STROKE_ACTIVE = "#e8a333";
/** Green connection anchor (Rel2) — never on the focus/main character. */
export const CONNECTOR_ANCHOR = "#7dcea0";

/**
 * Layout nodes are centered on the whole stack (portrait/card + labels).
 * Focus: large Rel2 portrait. Related: Rel2 node cards.
 */
export const NODE_ANCHOR = {
  focus: { offsetY: -28, radius: 72 },
  /** Figma Rel2/Node card 228×~84 — connectors meet the side facing the parent. */
  card: { halfWidth: 114, halfHeight: 42 },
} as const;

/** @deprecated Prefer NODE_ANCHOR — kept for call-site compatibility. */
export const PORTRAIT_ANCHOR = {
  focus: NODE_ANCHOR.focus,
  related: { offsetY: 0, radius: NODE_ANCHOR.card.halfWidth },
} as const;

/** @deprecated Prefer NODE_ANCHOR — kept for call-site compatibility. */
export const NODE_PAD = {
  focus: NODE_ANCHOR.focus.radius,
  related: NODE_ANCHOR.card.halfWidth,
} as const;

/** Default S strength at bias=0 so level endpoints still read as an S. */
const DEFAULT_S = 0.55;
const AUTO_EPS = 1e-3;
/** Curve parameter where the gold handle sits (first hump). */
const HANDLE_T = 0.25;
/** Hump offset at HANDLE_T per unit of control offset: 3(1−t)²t − 3(1−t)t². */
const HUMP_GAIN =
  3 * (1 - HANDLE_T) ** 2 * HANDLE_T - 3 * (1 - HANDLE_T) * HANDLE_T ** 2;

type AnchorNode = {
  x: number;
  y: number;
  isFocus: boolean;
};

export function portraitCenter(node: AnchorNode): ConnectorPoint {
  if (node.isFocus) {
    return { x: node.x, y: node.y + NODE_ANCHOR.focus.offsetY };
  }
  return { x: node.x, y: node.y };
}

/**
 * Point on the focus portrait ring facing `toward`.
 * Rel2 exits almost horizontally from the left/right of the gold ring.
 */
export function portraitEdgePoint(
  node: AnchorNode,
  toward: ConnectorPoint
): ConnectorPoint {
  const center = portraitCenter(node);
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const radius = NODE_ANCHOR.focus.radius;

  if (Math.abs(dx) > 4) {
    return {
      x: center.x + Math.sign(dx) * radius,
      y: center.y + clamp(dy * 0.1, -radius * 0.28, radius * 0.28),
    };
  }

  const len = Math.hypot(dx, dy) || 1;
  return {
    x: center.x + (dx / len) * radius * 0.2,
    y: center.y + Math.sign(dy || 1) * radius,
  };
}

/**
 * Side of a Rel2 card facing `toward`.
 * Card content stays left-aligned; only the connector docks on the near edge.
 */
export function cardEdgePoint(
  node: AnchorNode,
  toward: ConnectorPoint
): ConnectorPoint {
  const center = portraitCenter(node);
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const { halfWidth, halfHeight } = NODE_ANCHOR.card;

  if (Math.abs(dx) >= Math.abs(dy) * 0.25) {
    return {
      x: center.x + Math.sign(dx || 1) * halfWidth,
      y: center.y + clamp(dy * 0.12, -halfHeight * 0.4, halfHeight * 0.4),
    };
  }

  return {
    x: center.x + clamp(dx * 0.2, -halfWidth * 0.35, halfWidth * 0.35),
    y: center.y + Math.sign(dy || 1) * halfHeight,
  };
}

export function nodeEdgePoint(
  node: AnchorNode,
  toward: ConnectorPoint
): ConnectorPoint {
  return node.isFocus
    ? portraitEdgePoint(node, toward)
    : cardEdgePoint(node, toward);
}

/**
 * Build a Rel2 connector between two laid-out nodes.
 */
export function connectorBetweenNodes(args: {
  from: AnchorNode;
  to: AnchorNode;
  bias?: number;
  stretch?: number;
}): CurvedConnector {
  const fromCenter = portraitCenter(args.from);
  const toCenter = portraitCenter(args.to);
  const start = nodeEdgePoint(args.from, toCenter);
  const end = nodeEdgePoint(args.to, fromCenter);
  return curvedConnector({
    from: start,
    to: end,
    bias: args.bias,
    stretch: args.stretch,
  });
}

/**
 * True S-curve cubic: controls sit on the chord, then get equal-and-opposite
 * offsets, so bias b and −b produce mirror-image curves of equal depth.
 *
 *   bias > 0  →  S          (first hump down / second up in screen Y)
 *   bias = 0  →  auto: natural Rel2 sweep direction at default strength
 *   bias < 0  →  inverted S
 *
 * @param stretch scales how far along the chord the controls sit.
 */
export function curvedConnector(args: {
  from: ConnectorPoint;
  to: ConnectorPoint;
  padStart?: number;
  padEnd?: number;
  bias?: number;
  stretch?: number;
}): CurvedConnector {
  const padStart = args.padStart ?? 0;
  const padEnd = args.padEnd ?? 0;
  const bias = clamp(args.bias ?? 0, -1, 1);
  const stretch = clamp(args.stretch ?? 1, 0.35, 1.6);

  const rawDx = args.to.x - args.from.x;
  const rawDy = args.to.y - args.from.y;
  const dist = Math.hypot(rawDx, rawDy) || 1;
  const ux = rawDx / dist;
  const uy = rawDy / dist;

  const start = {
    x: args.from.x + ux * padStart,
    y: args.from.y + uy * padStart,
  };
  const end = {
    x: args.to.x - ux * padEnd,
    y: args.to.y - uy * padEnd,
  };

  const spanX = end.x - start.x;
  const spanY = end.y - start.y;
  const absX = Math.abs(spanX);
  const absY = Math.abs(spanY);

  const horizontalRoute = isHorizontalRoute(absX, absY);
  const resolved = resolveCurveBias(bias, spanX, spanY);
  const amp = resolved * sAmplitude(absX, absY);

  // Controls sit on the straight chord, then get equal-and-opposite offsets,
  // so +bias and −bias mirror each other about the chord.
  const along = clamp(0.32 * stretch, 0.18, 0.45);
  const c1 = lerp(start, end, along);
  const c2 = lerp(start, end, 1 - along);

  if (horizontalRoute) {
    c1.y += amp;
    c2.y -= amp;
  } else {
    c1.x += amp;
    c2.x -= amp;
  }

  const d = `M ${round(start.x)} ${round(start.y)} C ${round(c1.x)} ${round(c1.y)}, ${round(c2.x)} ${round(c2.y)}, ${round(end.x)} ${round(end.y)}`;

  // Handle rides the first hump so it follows the pointer while dragging.
  const handle = cubicAt(start, c1, c2, end, HANDLE_T);

  return { d, start, end, handle, bias: resolved };
}

/**
 * Drag the gold handle to morph S ↔ inverted S.
 * Down → stronger / positive S; up → inverted S. Same on both sides.
 */
export function biasFromPerpendicularDrag(args: {
  from: ConnectorPoint;
  to: ConnectorPoint;
  originBias: number;
  boardDx: number;
  boardDy: number;
}): number {
  const dx = args.to.x - args.from.x;
  const dy = args.to.y - args.from.y;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  const projected = isHorizontalRoute(absX, absY) ? args.boardDy : args.boardDx;
  const origin = resolveCurveBias(args.originBias, dx, dy);
  // Hump moves HUMP_GAIN × amplitude, so this keeps the handle under the pointer.
  const delta = projected / (HUMP_GAIN * sAmplitude(absX, absY));
  const next = clamp(origin + delta, -1, 1);
  // Exactly 0 means "auto" — nudge so a dragged-to-straight line stays straight.
  return Math.abs(next) < AUTO_EPS ? AUTO_EPS * 2 : next;
}

function isHorizontalRoute(absX: number, absY: number): boolean {
  return absX >= absY * 0.3;
}

function sAmplitude(absX: number, absY: number): number {
  return Math.max(absX * 0.7, absY * 0.5, 80);
}

/**
 * Stored 0 = never adjusted → follow the natural Rel2 sweep direction.
 * Any other value is used as-is, so up and down drags are symmetric.
 */
function resolveCurveBias(bias: number, spanX: number, spanY: number): number {
  const b = clamp(bias, -1, 1);
  if (Math.abs(b) >= AUTO_EPS) return b;
  const along = isHorizontalRoute(Math.abs(spanX), Math.abs(spanY))
    ? spanY
    : spanX;
  return (along > 0 ? -1 : 1) * DEFAULT_S;
}

function lerp(a: ConnectorPoint, b: ConnectorPoint, t: number): ConnectorPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function cubicAt(
  p0: ConnectorPoint,
  p1: ConnectorPoint,
  p2: ConnectorPoint,
  p3: ConnectorPoint,
  t: number
): ConnectorPoint {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}
