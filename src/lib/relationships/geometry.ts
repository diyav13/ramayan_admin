/** Shared clamps / rounding for relationship map geometry. */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampCurveBias(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return clamp(value, -1, 1);
}

export function clampOffset(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return clamp(Math.round(value), -2400, 2400);
}

export function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Screen → board scale from the transformed board element. */
export function boardScale(
  board: HTMLElement | null,
  boardWidth: number
): number {
  if (!board || boardWidth <= 0) return 1;
  return Math.max(0.01, board.getBoundingClientRect().width / boardWidth);
}
