import type { BookItem, BookMap, BookUnit, ProgressMap, ProgressRecord } from "../types";
import { allItems } from "./books";

export type ItemStatus = "empty" | "learning" | "starred";

export function statusOf(rec: ProgressRecord | undefined): ItemStatus {
  if (!rec) return "empty";
  if (rec.starred) return "starred";
  if (rec.learning) return "learning";
  return "empty";
}

export function isStarred(p: ProgressMap, itemId: string): boolean {
  return !!p[itemId]?.starred;
}

/** Unit complete: every core item starred. Bonus (core:false) items never block. */
export function isUnitComplete(unit: BookUnit, p: ProgressMap): boolean {
  const core = unit.items.filter((i) => i.core);
  return core.length > 0 && core.every((i) => isStarred(p, i.id));
}

export function isBookComplete(book: BookMap, p: ProgressMap): boolean {
  return book.units.length > 0 && book.units.every((u) => isUnitComplete(u, p));
}

/** First core item in book order that isn't starred yet. */
export function nextItem(book: BookMap, p: ProgressMap): BookItem | undefined {
  return allItems(book).find((i) => i.core && !isStarred(p, i.id));
}

const now = () => new Date().toISOString();

function base(itemId: string, prev?: ProgressRecord): ProgressRecord {
  return prev ? { ...prev } : { itemId, learning: false, starred: false, updatedAt: now(), updatedBy: "child" };
}

/** Child toggles "I'm learning it". Can't untick once starred. Returns null if no change. */
export function applyLearning(itemId: string, learning: boolean, prev?: ProgressRecord): ProgressRecord | null {
  if (prev?.starred) return null;
  if ((prev?.learning ?? false) === learning) return null;
  const t = now();
  return { ...base(itemId, prev), learning, learningAt: t, updatedAt: t, updatedBy: "child" };
}

/** Dad stars/unstars. Starring implies learning. */
export function applyStar(itemId: string, starred: boolean, prev?: ProgressRecord): ProgressRecord | null {
  if ((prev?.starred ?? false) === starred) return null;
  const t = now();
  const r = base(itemId, prev);
  r.starred = starred;
  r.starAt = t;
  if (starred) {
    if (!r.learning) {
      r.learning = true;
      r.learningAt = t;
    }
    r.starredAt = t;
  } else {
    delete r.starredAt;
  }
  r.updatedAt = t;
  r.updatedBy = "dad";
  return r;
}

/**
 * Speed is a local convenience, not part of the synced progress (the v2
 * table has no speed column). It deliberately does NOT bump updatedAt, so a
 * speed tweak on the tablet can't out-date a newer star change from Dad.
 */
export function applySpeed(itemId: string, speed: number, prev?: ProgressRecord): ProgressRecord {
  const r = base(itemId, prev);
  r.lastSpeed = speed;
  return r;
}

/**
 * Reset or "Replace everything": the new state as a fresh change to every field, so it also
 * wins over older stars and ticks on a synced phone (instead of them coming back at the next sync).
 */
export function restamp(itemId: string, rec: ProgressRecord | undefined, by: ProgressRecord["updatedBy"] = "dad"): ProgressRecord {
  const t = now();
  const starred = rec?.starred ?? false;
  return {
    itemId,
    learning: rec?.learning ?? false,
    learningAt: t,
    starred,
    ...(starred ? { starredAt: rec?.starredAt ?? t } : {}),
    starAt: t,
    ...(rec?.lastSpeed !== undefined ? { lastSpeed: rec.lastSpeed } : {}),
    updatedAt: t,
    updatedBy: by,
  };
}

/**
 * When each field last changed. Records saved before phone sync have only updatedAt: a Dad
 * write then counts as a star change, and only a starred child record has a star time (its
 * starredAt), so an old child-side record never takes a star away.
 */
export function fieldTimes(r: ProgressRecord): { learningAt: string; starAt: string } {
  return {
    learningAt: r.learningAt ?? r.updatedAt,
    starAt: r.starAt ?? (r.updatedBy === "dad" ? r.updatedAt : r.starred ? (r.starredAt ?? r.updatedAt) : ""),
  };
}

/** An ISO time as milliseconds; a missing or bad time is 0 (older than anything). */
export function ms(t: string | null | undefined): number {
  return (t && Date.parse(t)) || 0;
}

/**
 * Merge two versions of one record (import and phone sync). Each field has one owner, and the
 * newer change to it wins: "learning" is hers, the star is Dad's. So a star is never undone by
 * her ticks, and a newer unstar from Dad does win (SPEC §8, made per field). Ties keep `a`,
 * except that a star given at the same moment wins.
 */
export function mergeRecord(a: ProgressRecord | undefined, b: ProgressRecord | undefined): ProgressRecord | undefined {
  if (!a) return b;
  if (!b) return a;
  const ta = fieldTimes(a);
  const tb = fieldTimes(b);
  const L = ms(tb.learningAt) > ms(ta.learningAt) ? b : a;
  const S = ms(tb.starAt) > ms(ta.starAt) || (ms(tb.starAt) === ms(ta.starAt) && b.starred && !a.starred) ? b : a;
  const learningAt = L === a ? ta.learningAt : tb.learningAt;
  const starAt = S === a ? ta.starAt : tb.starAt;
  const newer = a.updatedAt >= b.updatedAt ? a : b;
  const lastSpeed = a.lastSpeed ?? b.lastSpeed;
  return {
    itemId: a.itemId,
    learning: L.learning,
    ...(learningAt ? { learningAt } : {}),
    starred: S.starred,
    ...(S.starred && S.starredAt ? { starredAt: S.starredAt } : {}),
    ...(starAt ? { starAt } : {}),
    ...(lastSpeed !== undefined ? { lastSpeed } : {}),
    updatedAt: newer.updatedAt,
    updatedBy: newer.updatedBy,
  };
}

/** Do two records say the same thing (ignoring speed and bookkeeping)? */
export function sameProgress(a: ProgressRecord | undefined, b: ProgressRecord | undefined): boolean {
  if (!a || !b) return a === b;
  const ta = fieldTimes(a);
  const tb = fieldTimes(b);
  return (
    a.learning === b.learning &&
    a.starred === b.starred &&
    ms(a.starredAt) === ms(b.starredAt) &&
    ms(ta.learningAt) === ms(tb.learningAt) &&
    ms(ta.starAt) === ms(tb.starAt)
  );
}

export function mergeProgress(local: ProgressMap, incoming: ProgressRecord[]): ProgressMap {
  const out: ProgressMap = { ...local };
  for (const r of incoming) {
    const m = mergeRecord(out[r.itemId], r);
    if (m) out[r.itemId] = m;
  }
  return out;
}

export function isValidRecord(r: unknown): r is ProgressRecord {
  if (!r || typeof r !== "object") return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.itemId === "string" &&
    typeof o.learning === "boolean" &&
    typeof o.starred === "boolean" &&
    typeof o.updatedAt === "string" &&
    (o.updatedBy === "child" || o.updatedBy === "dad") &&
    (o.lastSpeed === undefined || typeof o.lastSpeed === "number") &&
    (o.starredAt === undefined || typeof o.starredAt === "string") &&
    (o.learningAt === undefined || typeof o.learningAt === "string") &&
    (o.starAt === undefined || typeof o.starAt === "string")
  );
}
