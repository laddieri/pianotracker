import { describe, expect, it } from "vitest";
import { addDays, addListen, addPractice, dayKey, mergeDays, metDayCount, oneListenItemIds, streak, type PracticeDays } from "./practice";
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
