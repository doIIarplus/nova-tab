/**
 * Grid placement helpers.
 *
 * The default "free placement" compactor never moves widgets at rest, so a new
 * widget dropped at (0,0) used to land on top of whatever was already there.
 * These helpers find an unoccupied slot instead.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function fits(candidate: Rect, occupied: Rect[], cols: number): boolean {
  if (candidate.x < 0 || candidate.x + candidate.w > cols) return false;
  return !occupied.some((r) => overlaps(candidate, r));
}

/**
 * First free slot for a `w`×`h` widget, scanning rows top-to-bottom and
 * columns left-to-right. Falls back to the row below everything.
 * An optional `preferred` position is tried first (e.g. beside the original
 * when duplicating).
 */
export function findFreeSlot(
  occupied: Rect[],
  w: number,
  h: number,
  cols: number,
  preferred?: { x: number; y: number },
): { x: number; y: number; w: number } {
  const width = Math.max(1, Math.min(w, cols));
  if (preferred) {
    const c = { x: preferred.x, y: preferred.y, w: width, h };
    if (fits(c, occupied, cols)) return { x: c.x, y: c.y, w: width };
  }
  const bottom = occupied.reduce((max, r) => Math.max(max, r.y + r.h), 0);
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + width <= cols; x++) {
      if (fits({ x, y, w: width, h }, occupied, cols)) return { x, y, w: width };
    }
  }
  return { x: 0, y: bottom, w: width };
}
