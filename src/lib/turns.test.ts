import { describe, expect, it } from "vitest";
import { cleanTurns, isValidTurns, pageForTime, withTurn } from "./turns";

describe("pageForTime", () => {
  it("stays on the first page with no turns", () => {
    expect(pageForTime(undefined, 50)).toBe(0);
    expect(pageForTime([], 50)).toBe(0);
  });
  it("turns at the marked point, and back when the track goes back", () => {
    expect(pageForTime([30], 0)).toBe(0);
    expect(pageForTime([30], 29.9)).toBe(0);
    expect(pageForTime([30], 30)).toBe(1);
    expect(pageForTime([30], 95)).toBe(1);
  });
  it("handles more than two pages", () => {
    expect(pageForTime([20, 40], 10)).toBe(0);
    expect(pageForTime([20, 40], 25)).toBe(1);
    expect(pageForTime([20, 40], 41)).toBe(2);
  });
});

describe("withTurn", () => {
  it("sets the first turn", () => {
    expect(withTurn(undefined, 0, 31.234)).toEqual([31.23]);
    expect(withTurn([30], 0, 28)).toEqual([28]);
  });
  it("needs the earlier turns first, before t", () => {
    expect(withTurn(undefined, 1, 40)).toBeNull();
    expect(withTurn([30], 1, 20)).toBeNull();
    expect(withTurn([30], 1, 40)).toEqual([30, 40]);
  });
  it("drops later turns that would come out of order", () => {
    expect(withTurn([20, 40], 0, 25)).toEqual([25, 40]);
    expect(withTurn([20, 40], 0, 45)).toEqual([45]);
  });
  it("refuses the very start of the track", () => {
    expect(withTurn(undefined, 0, 0)).toBeNull();
    expect(withTurn(undefined, -1, 10)).toBeNull();
  });
});

describe("cleanTurns", () => {
  it("keeps only increasing positive lists", () => {
    expect(isValidTurns([10, 20])).toBe(true);
    expect(isValidTurns([20, 10])).toBe(false);
    expect(isValidTurns([])).toBe(false);
    expect(cleanTurns({ a: [12.5], b: [], c: ["x"], d: [5, 3] })).toEqual({ a: [12.5] });
    expect(cleanTurns(null)).toEqual({});
    expect(cleanTurns([1])).toEqual({});
  });
});
