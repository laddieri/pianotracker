import { describe, expect, it } from "vitest";
import { addDays, addListen, addPractice, dayKey, isValidDay, mergeDays, metDayCount, oneListenItemIds, songTotals, streak, type PracticeDays } from "./practice";
import { getBook } from "./books";

const met = (date: string) => ({ date, seconds: 1200, goalMinutes: 20, met: true, updatedAt: "" });
const short = (date: string) => ({ date, seconds: 60, goalMinutes: 20, met: false, updatedAt: "" });
const byDate = (...ds: ReturnType<typeof met>[]): PracticeDays => Object.fromEntries(ds.map((d) => [d.date, d]));

describe("practice days", () => {
  it("uses local dates and steps across months and years", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("meets the goal once enough time is added, and stays met", () => {
    let d = addPractice(undefined, "2026-12-12", 1199, 20);
    expect(d.met).toBe(false);
    d = addPractice(d, "2026-12-12", 1, 20);
    expect(d.met).toBe(true);
    d = addPractice(d, "2026-12-12", 1, 30); // Dad raises the goal later in the day
    expect(d.met).toBe(true);
    expect(addPractice(undefined, "2026-12-12", 5000, 0).met).toBe(false); // no goal set
  });

  it("counts a streak back from today without breaking it before today's goal is met", () => {
    const days = byDate(met("2026-12-09"), met("2026-12-10"), met("2026-12-11"), short("2026-12-12"));
    expect(streak(days, "2026-12-12")).toBe(3);
    days["2026-12-12"] = met("2026-12-12");
    expect(streak(days, "2026-12-12")).toBe(4);
    expect(streak(days, "2026-12-14")).toBe(0); // missed the 13th
    expect(metDayCount(days)).toBe(4);
  });

  it("merges a backup keeping the longer time and any met day", () => {
    const merged = mergeDays(byDate(short("2026-12-01"), met("2026-12-02")), [met("2026-12-01"), short("2026-12-02"), met("2026-12-03")]);
    expect(merged["2026-12-01"].met).toBe(true);
    expect(merged["2026-12-02"]).toMatchObject({ met: true, seconds: 1200 });
    expect(Object.keys(merged)).toHaveLength(3);
  });
});

describe("one listen a day before the tracks unlock", () => {
  const book = getBook("primer-d")!;
  const star = (id: string) => ({ itemId: id, learning: false, starred: true, starredAt: "", updatedAt: "", updatedBy: "dad" as const });

  it("offers the songs with tracks in the lowest unit that still has stars missing", () => {
    const u1 = book.units[0];
    expect([...oneListenItemIds(book, {})]).toEqual(u1.items.filter((i) => i.track).map((i) => i.id));
    const allU1 = Object.fromEntries(u1.items.filter((i) => i.core).map((i) => [i.id, star(i.id)]));
    expect([...oneListenItemIds(book, allU1)]).toEqual(book.units[1].items.filter((i) => i.track).map((i) => i.id));
  });

  it("remembers listened songs for the day, survives more practice time and merges", () => {
    let d = addListen(undefined, "2026-12-12", "a", 20);
    d = addPractice(d, "2026-12-12", 30, 20);
    d = addListen(d, "2026-12-12", "a", 20);
    expect(d.listened).toEqual(["a"]);
    const merged = mergeDays({ "2026-12-12": d }, [{ ...d, listened: ["b"] }]);
    expect(merged["2026-12-12"].listened).toEqual(["a", "b"]);
  });
});

describe("time per song", () => {
  it("adds each second to the song that was open", () => {
    let d = addPractice(undefined, "2026-12-13", 30, 20, new Date(), "a");
    d = addPractice(d, "2026-12-13", 10, 20, new Date(), "b");
    d = addPractice(d, "2026-12-13", 5, 20, new Date(), "a");
    d = addPractice(d, "2026-12-13", 0, 20); // a goal change keeps the songs
    expect(d.seconds).toBe(45);
    expect(d.items).toEqual({ a: 35, b: 10 });
    expect(addListen(d, "2026-12-13", "c", 20).items).toEqual({ a: 35, b: 10 });
  });

  it("merging two copies of a day keeps each song's longer time", () => {
    const a = { ...addPractice(undefined, "2026-12-13", 100, 0, new Date(), "x"), items: { x: 100 } };
    const b = { ...addPractice(undefined, "2026-12-13", 60, 0, new Date(), "y"), items: { x: 20, y: 40 } };
    const m = mergeDays({ [a.date]: a }, [b])[a.date];
    expect(m.seconds).toBe(100);
    expect(m.items).toEqual({ x: 100, y: 40 });
  });

  it("totals songs over a period, most first", () => {
    const days = {
      "2026-12-11": { date: "2026-12-11", seconds: 60, goalMinutes: 0, met: false, updatedAt: "", items: { a: 60 } },
      "2026-12-12": { date: "2026-12-12", seconds: 90, goalMinutes: 0, met: false, updatedAt: "", items: { a: 30, b: 60 } },
      "2026-12-13": { date: "2026-12-13", seconds: 500, goalMinutes: 0, met: false, updatedAt: "", items: { c: 500 } },
    };
    expect(songTotals(days, "2026-12-11", "2026-12-12")).toEqual([
      { itemId: "a", seconds: 90 },
      { itemId: "b", seconds: 60 },
    ]);
  });

  it("backups with and without songs are valid; bad song times are not", () => {
    const base = { date: "2026-12-13", seconds: 1, goalMinutes: 0, met: false, updatedAt: "x" };
    expect(isValidDay(base)).toBe(true);
    expect(isValidDay({ ...base, items: { a: 3 } })).toBe(true);
    expect(isValidDay({ ...base, items: { a: "3" } })).toBe(false);
    expect(isValidDay({ ...base, items: [1] })).toBe(false);
  });
});
