import type { BookMap, BookUnit, ProgressMap } from "../types";
import { isUnitComplete } from "./progress";

/** One day of practice. Keyed by the tablet's local date, so "today" matches the kitchen clock. */
export interface PracticeDay {
  date: string; // YYYY-MM-DD, local time
  seconds: number;
  /** The goal in force when the day was last updated (0 = no goal). */
  goalMinutes: number;
  /** Once met, a day stays met, even if Dad raises the goal later. */
  met: boolean;
  updatedAt: string;
  /** Songs she used her one listen on while the tracks were still locked (added later; may be missing). */
  listened?: string[];
  /** Seconds per song (item ID) that day. Recorded from phone sync part 2 on; older days lack it. */
  items?: Record<string, number>;
}
export type PracticeDays = Record<string, PracticeDay>;

const pad = (n: number) => String(n).padStart(2, "0");
export function dayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function parseKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Add practice time to a day (and to the song it was on) and settle whether its goal is met. */
export function addPractice(
  day: PracticeDay | undefined,
  date: string,
  seconds: number,
  goalMinutes: number,
  now = new Date(),
  itemId?: string | null,
): PracticeDay {
  const total = (day?.seconds ?? 0) + seconds;
  const items = itemId && seconds > 0 ? { ...day?.items, [itemId]: (day?.items?.[itemId] ?? 0) + seconds } : day?.items;
  return {
    date,
    seconds: total,
    goalMinutes,
    met: !!day?.met || (goalMinutes > 0 && total >= goalMinutes * 60),
    updatedAt: now.toISOString(),
    ...(day?.listened ? { listened: day.listened } : {}),
    ...(items ? { items } : {}),
  };
}

/** Per-song seconds, each song's larger count (two copies of the same day). */
export function maxItems(a?: Record<string, number>, b?: Record<string, number>): Record<string, number> | undefined {
  if (!a) return b;
  if (!b) return a;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}

/** Record that she used today's one listen on a song. */
export function addListen(day: PracticeDay | undefined, date: string, itemId: string, goalMinutes: number, now = new Date()): PracticeDay {
  const d = addPractice(day, date, 0, goalMinutes, now);
  const listened = d.listened ?? [];
  return listened.includes(itemId) ? d : { ...d, listened: [...listened, itemId] };
}

/**
 * The unit she's working on: the first in the book that still has core items without a star
 * (the same rule as Home's "Done!" badge). Its songs get one listen a day before the tracks unlock.
 */
export function currentUnit(book: BookMap | undefined, progress: ProgressMap): BookUnit | undefined {
  return book?.units.find((u) => !isUnitComplete(u, progress));
}
export function oneListenItemIds(book: BookMap | undefined, progress: ProgressMap): Set<string> {
  return new Set((currentUnit(book, progress)?.items ?? []).filter((i) => i.track).map((i) => i.id));
}

/**
 * Days in a row with the goal met, counting back from today. Today only adds to the
 * streak once it's met; not having met it *yet* doesn't break yesterday's streak.
 */
export function streak(days: PracticeDays, today: string): number {
  let key = days[today]?.met ? today : addDays(today, -1);
  let n = 0;
  while (days[key]?.met) {
    n++;
    key = addDays(key, -1);
  }
  return n;
}

export function metDayCount(days: PracticeDays): number {
  return Object.values(days).filter((d) => d.met).length;
}

/** Combine two copies of one day: the longer time, either "met", each song's longer time. */
export function mergeDay(cur: PracticeDay | undefined, d: PracticeDay): PracticeDay {
  if (!cur) return d;
  const listened = [...new Set([...(cur.listened ?? []), ...(d.listened ?? [])])];
  const items = maxItems(cur.items, d.items);
  const { listened: _l, items: _i, ...base } = d.seconds > cur.seconds ? d : cur;
  return {
    ...base,
    seconds: Math.max(d.seconds, cur.seconds),
    met: cur.met || d.met,
    ...(listened.length ? { listened } : {}),
    ...(items && Object.keys(items).length ? { items } : {}),
  };
}

/** Combine two histories (backup import, phone sync): see mergeDay. */
export function mergeDays(a: PracticeDays, incoming: PracticeDay[]): PracticeDays {
  const out = { ...a };
  for (const d of incoming) out[d.date] = mergeDay(out[d.date], d);
  return out;
}

/** Do two copies of a day say the same (time, met, songs)? */
export function sameDay(a: PracticeDay | undefined, b: PracticeDay | undefined): boolean {
  if (!a || !b) return a === b;
  const ia = a.items ?? {};
  const ib = b.items ?? {};
  return (
    a.seconds === b.seconds &&
    a.met === b.met &&
    a.goalMinutes === b.goalMinutes &&
    (a.listened ?? []).length === (b.listened ?? []).length &&
    Object.keys(ia).length === Object.keys(ib).length &&
    Object.entries(ia).every(([k, v]) => ib[k] === v)
  );
}

/** Seconds per song over the days from `from` to `to` (YYYY-MM-DD, inclusive), most first. */
export function songTotals(days: PracticeDays, from: string, to: string): { itemId: string; seconds: number }[] {
  const sum: Record<string, number> = {};
  for (const d of Object.values(days)) {
    if (d.date < from || d.date > to) continue;
    for (const [id, s] of Object.entries(d.items ?? {})) sum[id] = (sum[id] ?? 0) + s;
  }
  return Object.entries(sum)
    .map(([itemId, seconds]) => ({ itemId, seconds }))
    .sort((a, b) => b.seconds - a.seconds || a.itemId.localeCompare(b.itemId));
}

export function isValidDay(x: unknown): x is PracticeDay {
  const d = x as PracticeDay;
  return (
    !!d &&
    typeof d.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
    typeof d.seconds === "number" &&
    d.seconds >= 0 &&
    typeof d.goalMinutes === "number" &&
    typeof d.met === "boolean" &&
    typeof d.updatedAt === "string" &&
    (d.listened === undefined || (Array.isArray(d.listened) && d.listened.every((x) => typeof x === "string"))) &&
    (d.items === undefined ||
      (!!d.items &&
        typeof d.items === "object" &&
        !Array.isArray(d.items) &&
        Object.values(d.items).every((v) => typeof v === "number" && v >= 0)))
  );
}

export function fmtMinutes(seconds: number): string {
  return `${Math.floor(seconds / 60)}`;
}
