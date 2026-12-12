import { describe, expect, it } from "vitest";
import { MARKS, bpmAt, snapBpm, stepBpm, swing, weightPos } from "./metronome";

describe("metronome tempo", () => {
  it("snaps to the classic markings", () => {
    expect(snapBpm(81)).toBe(80);
    expect(snapBpm(61)).toBe(60);
    expect(snapBpm(10)).toBe(40);
    expect(snapBpm(300)).toBe(208);
  });

  it("steps one marking at a time and stops at the ends", () => {
    expect(stepBpm(60, 1)).toBe(63);
    expect(stepBpm(60, -1)).toBe(58);
    expect(stepBpm(208, 1)).toBe(208);
    expect(stepBpm(40, -1)).toBe(40);
  });

  it("weight up the rod is slower, down by the pivot is faster", () => {
    expect(weightPos(40)).toBe(1);
    expect(weightPos(208)).toBe(0);
    expect(weightPos(120)).toBeGreaterThan(weightPos(132));
    for (const m of MARKS) expect(bpmAt(weightPos(m))).toBe(m);
    expect(bpmAt(2)).toBe(40);
    expect(bpmAt(-1)).toBe(208);
  });

  it("ticks at the ends of the swing, crossing the middle between beats", () => {
    expect(swing(9.5, 10, 0, 1)).toBeCloseTo(0); // starts from the middle
    expect(swing(10, 10, 0, 1)).toBeCloseTo(1);
    expect(swing(10.5, 10, 0, 1)).toBeCloseTo(0);
    expect(swing(11, 11, 1, 1)).toBeCloseTo(-1);
    expect(swing(11.25, 11, 1, 1)).toBeCloseTo(-Math.SQRT1_2);
  });
});
