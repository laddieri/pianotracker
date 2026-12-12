import { describe, expect, it } from "vitest";
import { BOOKS, currentBook, otherBooks } from "./books";

describe("current book", () => {
  it("starts on Primer C, as the teaching plan says", () => {
    expect(currentBook("")?.id).toBe("primer-c");
    expect(currentBook("no-such-book")?.id).toBe("primer-c");
  });

  it("follows Dad's choice; every other book stays browsable", () => {
    expect(currentBook("primer-d")?.id).toBe("primer-d");
    expect(otherBooks("primer-d").map((b) => b.id)).toEqual(BOOKS.filter((b) => b.id !== "primer-d").map((b) => b.id));
    expect(otherBooks("").map((b) => b.id)).not.toContain("primer-c");
  });
});
