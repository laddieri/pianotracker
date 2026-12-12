import { describe, expect, it } from "vitest";
import primerD from "../../books/primer-d.json";
import type { BookMap } from "../types";
import { neighbours } from "./navigation";
import { applyStar } from "./progress";

const D = primerD as BookMap;
const warm = ["primer-c.u1.melanie-mouse", "primer-c.u3.rainbows"];

describe("neighbours", () => {
  it("follows book order, across units", () => {
    expect(neighbours("primer-d.u1.far-far-away", [], D, {})).toMatchObject({
      prev: undefined,
      next: { id: "primer-d.u1.brother-john" },
    });
    expect(neighbours("primer-d.u1.brother-john", [], D, {}).next?.id).toBe("primer-d.u2.andy-armadillo");
    expect(neighbours("primer-d.u2.andy-armadillo", [], D, {}).prev?.id).toBe("primer-d.u1.brother-john");
    expect(neighbours("primer-d.u10.the-blue-danube-waltz", [], D, {}).next).toBeUndefined();
  });

  it("walks the warm-up list, then continues where Keep going would", () => {
    expect(neighbours(warm[0], warm, D, {})).toMatchObject({ prev: undefined, next: { id: warm[1] } });
    const p = { "primer-d.u1.far-far-away": applyStar("primer-d.u1.far-far-away", true)! };
    expect(neighbours(warm[1], warm, D, p)).toMatchObject({ prev: { id: warm[0] }, next: { id: "primer-d.u1.brother-john" } });
  });

  it("review-book items not in the warm-up list use their own book order", () => {
    expect(neighbours("primer-c.u1.melanie-mouse", [], D, {}).next?.id).toBe("primer-c.u1.helen-hippo");
  });
});
