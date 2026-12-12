import { describe, expect, it } from "vitest";
import { buildExport, parseExport } from "./backup";

describe("backup page turns", () => {
  it("round-trips page turns", () => {
    const data = buildExport({}, [], {}, 0, { "primer-d.u1.far-far-away": [31.5] });
    expect(parseExport(JSON.stringify(data)).pageTurns).toEqual({ "primer-d.u1.far-far-away": [31.5] });
  });
  it("older backups have none (so importing them leaves the tablet's alone)", () => {
    const old = { app: "pianotracker", kind: "progress", version: 1, records: [], settings: { warmupItemIds: [] } };
    expect(parseExport(JSON.stringify(old)).pageTurns).toBeUndefined();
  });
  it("drops broken entries", () => {
    const data = { records: [], settings: { pageTurns: { a: [10], b: [5, 2], c: "x" } } };
    expect(parseExport(JSON.stringify(data)).pageTurns).toEqual({ a: [10] });
  });
});
