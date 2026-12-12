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

/** Add practice time to a day and settle whether its goal is met. */
export function addPractice(day: PracticeDay | undefined, date: string, seconds: number, goalMinutes: number, now = new Date()): PracticeDay {
  const total = (day?.seconds ?? 0) + seconds;
  return {
    date,
    seconds: total,
    goalMinutes,
    met: !!day?.met || (goalMinutes > 0 && total >= goalMinutes * 60),
    updatedAt: now.toISOString(),
    ...(day?.listened ? { listened: day.listened } : {}),
  };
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

/** Combine two histories (backup import): the longer time and either "met" wins for each day. */
export function mergeDays(a: PracticeDays, incoming: PracticeDay[]): PracticeDays {
  const out = { ...a };
  for (const d of incoming) {
    const cur = out[d.date];
    if (!cur) out[d.date] = d;
    else {
      const listened = [...new Set([...(cur.listened ?? []), ...(d.listened ?? [])])];
      out[d.date] = {
        ...(d.seconds > cur.seconds ? d : cur),
        seconds: Math.max(d.seconds, cur.seconds),
        met: cur.met || d.met,
        ...(listened.length ? { listened } : {}),
      };
    }
  }
  return out;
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
    (d.listened === undefined || (Array.isArray(d.listened) && d.listened.every((x) => typeof x === "string")))
  );
}

export function fmtMinutes(seconds: number): string {
  return `${Math.floor(seconds / 60)}`;
}
