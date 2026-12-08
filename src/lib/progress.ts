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
  return { ...base(itemId, prev), learning, updatedAt: now(), updatedBy: "child" };
}

/** Dad stars/unstars. Starring implies learning. */
export function applyStar(itemId: string, starred: boolean, prev?: ProgressRecord): ProgressRecord | null {
  if ((prev?.starred ?? false) === starred) return null;
  const r = base(itemId, prev);
  r.starred = starred;
  if (starred) {
    r.learning = true;
    r.starredAt = now();
  } else {
    delete r.starredAt;
  }
  r.updatedAt = now();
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
 * Merge two versions of one record (SPEC §8 conflict rule, used by import and v2 sync):
 * latest updatedAt wins, except a star set by Dad is never undone by a child-side write.
 */
export function mergeRecord(a: ProgressRecord | undefined, b: ProgressRecord | undefined): ProgressRecord | undefined {
  if (!a) return b;
  if (!b) return a;
  const [older, newer] = a.updatedAt <= b.updatedAt ? [a, b] : [b, a];
  const out: ProgressRecord = { ...newer };
  if (older.starred && older.updatedBy === "dad" && !newer.starred && newer.updatedBy === "child") {
    out.starred = true;
    out.learning = true;
    out.starredAt = older.starredAt;
  }
  // Keep a local speed if the winner has none.
  if (out.lastSpeed === undefined && older.lastSpeed !== undefined) out.lastSpeed = older.lastSpeed;
  return out;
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
    (o.starredAt === undefined || typeof o.starredAt === "string")
  );
}
