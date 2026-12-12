import { describe, expect, it } from "vitest";
import { findContentBox, unionBoxes } from "./trim";

function page(w: number, h: number, ink: [number, number, number, number][]) {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x0, y0, x1, y1] of ink)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) data.set([20, 20, 20, 255], (y * w + x) * 4);
  return { data, width: w, height: h };
}

describe("findContentBox", () => {
  it("finds the printed area with a little padding", () => {
    const box = findContentBox(page(200, 300, [[40, 30, 160, 270]]))!;
    expect(box.x).toBeCloseTo(0.2 - 0.015, 3);
    expect(box.y).toBeCloseTo(0.1 - 0.015, 3);
    expect(box.x + box.w).toBeCloseTo(0.8 + 0.015, 3);
    expect(box.y + box.h).toBeCloseTo(0.9 + 0.015, 3);
  });

  it("keeps everything printed, including a page number in the corner", () => {
    const box = findContentBox(page(200, 300, [[40, 30, 160, 200], [170, 280, 180, 290]]))!;
    expect(box.x + box.w).toBeGreaterThan(0.9);
    expect(box.y + box.h).toBeGreaterThan(0.96);
  });

  it("ignores a single speck of dust", () => {
    const box = findContentBox(page(400, 600, [[80, 60, 320, 540], [5, 5, 6, 6]]))!;
    expect(box.x).toBeGreaterThan(0.18);
    expect(box.y).toBeGreaterThan(0.08);
  });

  it("leaves blank pages, near-blank pages and full-bleed pages alone", () => {
    expect(findContentBox(page(100, 100, []))).toBeNull();
    expect(findContentBox(page(100, 100, [[40, 40, 50, 50]]))).toBeNull();
    expect(findContentBox(page(100, 100, [[0, 0, 100, 100]]))).toBeNull();
  });
});

describe("unionBoxes", () => {
  it("covers every page of a song, and keeps the whole page if one can't be trimmed", () => {
    const a = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    const halfEmpty = { x: 0.12, y: 0.1, w: 0.7, h: 0.4 };
    expect(unionBoxes([a, halfEmpty])).toEqual(a);
    expect(unionBoxes([a, null])).toBeNull();
  });
});
