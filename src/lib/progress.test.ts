import { describe, expect, it } from "vitest";
import primerD from "../../books/primer-d.json";
import type { BookMap, ProgressMap, ProgressRecord } from "../types";
import {
  applyLearning,
  applySpeed,
  applyStar,
  isBookComplete,
  isUnitComplete,
  mergeProgress,
  mergeRecord,
  nextItem,
} from "./progress";

const D = primerD as BookMap;
const u1 = D.units[0];

function starAll(ids: string[]): ProgressMap {
  const p: ProgressMap = {};
  for (const id of ids) p[id] = applyStar(id, true)!;
  return p;
}

describe("progress rules", () => {
  it("child can tick and untick learning until starred", () => {
    const a = applyLearning("x", true)!;
    expect(a.learning).toBe(true);
    expect(a.updatedBy).toBe("child");
    const b = applyLearning("x", false, a)!;
    expect(b.learning).toBe(false);
    const s = applyStar("x", true, b)!;
    expect(s.learning).toBe(true);
    expect(applyLearning("x", false, s)).toBeNull();
  });

  it("unit completes when its 4 core items are starred; bonus items don't matter", () => {
    const core = u1.items.filter((i) => i.core).map((i) => i.id);
    expect(core).toHaveLength(4);
    expect(isUnitComplete(u1, starAll(core.slice(0, 3)))).toBe(false);
    expect(isUnitComplete(u1, starAll(core))).toBe(true);
  });

  it("nextItem skips starred and bonus items", () => {
    const p = starAll(["primer-d.u1.scale", "primer-d.u1.finger"]);
    expect(nextItem(D, p)?.id).toBe("primer-d.u1.far-far-away");
    const all = starAll(D.units.flatMap((u) => u.items.filter((i) => i.core).map((i) => i.id)));
    expect(nextItem(D, all)).toBeUndefined();
    expect(isBookComplete(D, all)).toBe(true);
  });

  it("speed changes don't bump updatedAt", () => {
    const r: ProgressRecord = { itemId: "x", learning: true, starred: false, updatedAt: "2026-01-01T00:00:00.000Z", updatedBy: "child" };
    expect(applySpeed("x", 0.7, r)).toMatchObject({ lastSpeed: 0.7, updatedAt: r.updatedAt });
  });
});

describe("merge (conflict rule)", () => {
  const t = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
  it("latest updatedAt wins", () => {
    const a: ProgressRecord = { itemId: "x", learning: true, starred: false, updatedAt: t(1), updatedBy: "child" };
    const b: ProgressRecord = { itemId: "x", learning: false, starred: false, updatedAt: t(2), updatedBy: "child" };
    expect(mergeRecord(a, b)?.learning).toBe(false);
    expect(mergeRecord(b, a)?.learning).toBe(false);
  });
  it("a dad star is never undone by a newer child write", () => {
    const dad: ProgressRecord = { itemId: "x", learning: true, starred: true, starredAt: t(1), updatedAt: t(1), updatedBy: "dad" };
    const kid: ProgressRecord = { itemId: "x", learning: false, starred: false, updatedAt: t(5), updatedBy: "child" };
    const m = mergeRecord(dad, kid)!;
    expect(m.starred).toBe(true);
    expect(m.starredAt).toBe(t(1));
  });
  it("a newer dad unstar does win", () => {
    const star: ProgressRecord = { itemId: "x", learning: true, starred: true, updatedAt: t(1), updatedBy: "dad" };
    const unstar: ProgressRecord = { itemId: "x", learning: true, starred: false, updatedAt: t(2), updatedBy: "dad" };
    expect(mergeRecord(star, unstar)?.starred).toBe(false);
  });
  it("export/import round-trips", () => {
    const p = starAll(["primer-d.u1.scale"]);
    p["primer-d.u1.finger"] = applyLearning("primer-d.u1.finger", true)!;
    const json = JSON.parse(JSON.stringify(Object.values(p)));
    expect(mergeProgress({}, json)).toEqual(p);
  });
});
