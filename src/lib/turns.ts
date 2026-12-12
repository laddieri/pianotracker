// Page turns that follow the backing track.
//
// For a song of N pages, Dad marks up to N-1 turn points: turns[k] is the position in the
// recording (seconds of track time) where page k+2 should appear. Track time, not wall-clock
// time, so the turn lands at the same spot in the music at any speed.
//
// Stored on the tablet (settings "pageTurns", keyed by item ID), never in books/*.json:
// they're tuned to the MP3 on this tablet and to Dad's taste.

export type PageTurns = Record<string, number[]>;

/** Which page (0-based) the music is on at track time t. */
export function pageForTime(turns: readonly number[] | undefined, t: number): number {
  if (!turns) return 0;
  let p = 0;
  while (p < turns.length && t >= turns[p]) p++;
  return p;
}

/**
 * Set the turn from page `from` (0-based) to the next one at track time t.
 * Earlier turns must already be set and come before t (null otherwise). Later turns that
 * no longer come after t are dropped, so the list stays in order.
 */
export function withTurn(turns: readonly number[] | undefined, from: number, t: number): number[] | null {
  const list = turns ?? [];
  if (from < 0 || !isFinite(t) || t <= 0) return null;
  const earlier = list.slice(0, from);
  if (earlier.length < from || earlier.some((x) => x >= t)) return null;
  const later: number[] = [];
  for (const x of list.slice(from + 1)) {
    if (x <= t) break;
    later.push(x);
  }
  return [...earlier, round(t), ...later];
}

const round = (t: number) => Math.round(t * 100) / 100;

export function isValidTurns(v: unknown): v is number[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((x, i) => typeof x === "number" && isFinite(x) && x > 0 && (i === 0 || x > v[i - 1]))
  );
}

/** Keep only well-formed entries (for loading from storage or a backup). */
export function cleanTurns(v: unknown): PageTurns {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, t]) => isValidTurns(t))) as PageTurns;
}
