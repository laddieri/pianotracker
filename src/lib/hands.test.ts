import { describe, expect, it } from "vitest";
import {
  C_POSITION,
  MIDDLE_C_POSITION,
  cleanHands,
  emptyPosition,
  isBlack,
  keyboardRange,
  noteName,
  placeFinger,
} from "./hands";
import { buildExport, parseExport } from "./backup";

describe("hand positions", () => {
  it("names keys", () => {
    expect(noteName(60)).toBe("C4");
    expect(noteName(61)).toBe("C♯4");
    expect(noteName(48)).toBe("C3");
    expect(isBlack(61)).toBe(true);
    expect(isBlack(64)).toBe(false);
  });

  it("places, moves and lifts fingers", () => {
    let p = placeFinger(emptyPosition(), "rh", 1, 60);
    expect(p.rh[0]).toBe(60);
    p = placeFinger(p, "rh", 1, 62); // thumb moves
    expect(p.rh).toEqual([62, null, null, null, null]);
    p = placeFinger(p, "rh", 2, 64);
    expect(p.rh).toEqual([62, 64, null, null, null]);
    p = placeFinger(p, "rh", 3, 64); // a key with a finger on it: that finger comes off
    expect(p.rh).toEqual([62, null, null, null, null]);
    p = placeFinger(p, "rh", 3, 62);
    expect(p.rh).toEqual([null, null, null, null, null]);
  });

  it("lets both thumbs share middle C", () => {
    let p = placeFinger(emptyPosition(), "rh", 1, 60);
    p = placeFinger(p, "lh", 1, 60);
    expect(p.rh[0]).toBe(60);
    expect(p.lh[0]).toBe(60);
  });

  it("shows at least C3–C5, widening by octaves", () => {
    expect(keyboardRange(undefined)).toEqual({ lo: 48, hi: 72 });
    expect(keyboardRange(C_POSITION)).toEqual({ lo: 48, hi: 72 });
    expect(keyboardRange({ lh: [43, null, null, null, null], rh: [76, null, null, null, null] })).toEqual({ lo: 36, hi: 84 });
  });

  it("keeps only valid entries", () => {
    expect(
      cleanHands({
        a: C_POSITION,
        b: { lh: [1, 2], rh: [] },
        c: { lh: [null, null, null, null, null], rh: [null, null, null, null, null] }, // empty
        d: { lh: [60, 60, null, null, null], rh: [null, null, null, null, null] }, // two fingers, one key
        e: "x",
      }),
    ).toEqual({ a: C_POSITION });
    expect(cleanHands(null)).toEqual({});
  });

  it("round-trips through a backup; older backups have none", () => {
    const data = buildExport({}, [], {}, 0, {}, { "primer-d.u1.far-far-away": MIDDLE_C_POSITION });
    expect(parseExport(JSON.stringify(data)).handPositions).toEqual({ "primer-d.u1.far-far-away": MIDDLE_C_POSITION });
    const old = { records: [], settings: { warmupItemIds: [] } };
    expect(parseExport(JSON.stringify(old)).handPositions).toBeUndefined();
  });
});
