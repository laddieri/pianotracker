import { describe, expect, it } from "vitest";
import { BOOKS } from "./books";
import { bookStops, finishPoint, leadingDone, newlyDone, roadPath, stopAt } from "./journey";
import { applyStar } from "./progress";
import type { ProgressMap } from "../types";

const book = BOOKS.find((b) => b.id === "primer-d")!;

describe("journey map", () => {
  it("lays stops out in rows of five, back and forth", () => {
    expect(stopAt(0).y).toBe(stopAt(4).y);
    expect(stopAt(4).x).toBeGreaterThan(stopAt(0).x);
    expect(stopAt(5).y).toBeGreaterThan(stopAt(4).y);
    expect(stopAt(5).x).toBe(stopAt(4).x); // the road turns back under the row's last stop
    expect(stopAt(9).x).toBe(stopAt(0).x);
  });

  it("draws the road stop by stop, with a U-turn between rows", () => {
    expect(roadPath(0).match(/[LC]/g)).toHaveLength(1);
    expect(roadPath(4)).not.toContain("C");
    expect(roadPath(5)).toContain("C");
    expect(finishPoint(10).x).toBeLessThan(stopAt(9).x); // the second row runs right to left
  });

  it("colors a stop in when both its songs are starred", () => {
    const [u1, u2] = book.units;
    const progress: ProgressMap = {};
    for (const i of u1.items) progress[i.id] = applyStar(i.id, true)!;
    progress[u2.items[0].id] = applyStar(u2.items[0].id, true)!;
    const stops = bookStops(book, progress);
    expect(stops).toHaveLength(10);
    expect(stops[0].done).toBe(true);
    expect(stops[1].done).toBe(false);
    expect(stops[1].songs.map((s) => s.starred)).toEqual([true, false]);
    expect(leadingDone(stops)).toBe(1);
  });

  it("the road is colored only as far as every stop before is done", () => {
    const progress: ProgressMap = {};
    for (const i of book.units[2].items) progress[i.id] = applyStar(i.id, true)!; // unit 3 only
    expect(leadingDone(bookStops(book, progress))).toBe(0);
  });

  it("knows which stops are newly colored in", () => {
    expect(newlyDone(["a", "b", "c"], ["a"])).toEqual(["b", "c"]);
    expect(newlyDone(["a"], ["a", "x"])).toEqual([]);
  });
});
