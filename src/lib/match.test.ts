import { describe, expect, it } from "vitest";
import { matchFiles, normalizeName } from "./match";
import primerD from "../../books/primer-d.json";
import primerC from "../../books/primer-c.json";
import type { BookMap } from "../types";
import { trackItems } from "./books";

const D = primerD as BookMap;
const C = primerC as BookMap;
const file = (name: string) => new File(["x"], name);

describe("normalizeName", () => {
  it("strips case, punctuation, extension and suffixes", () => {
    expect(normalizeName("Far, Far Away.mp3")).toBe("far far away");
    expect(normalizeName("Melanie Mouse backing track.mp3")).toBe("melanie mouse");
    expect(normalizeName("MELANIE  MOUSE - Backing Track.MP3")).toBe("melanie mouse");
    expect(normalizeName("Music notation duration-Audio.mp3")).toBe("music notation duration");
    expect(normalizeName("A-Tisket, A-Tasket.mp3")).toBe("a tisket a tasket");
  });
});

describe("matchFiles", () => {
  it("matches all 20 Primer D tracks and the PDF", () => {
    const tracks = trackItems(D);
    expect(tracks).toHaveLength(20);
    const files = [file("Supersonics Primer D.pdf"), ...tracks.map((t) => file(t.track!))];
    const r = matchFiles(D, files);
    expect(r.pdf?.name).toBe("Supersonics Primer D.pdf");
    expect(Object.keys(r.matched)).toHaveLength(20);
    expect(r.unmatchedItems).toEqual([]);
    expect(r.unmatchedFiles).toEqual([]);
  });

  it("matches loosely-named files and reports leftovers both ways", () => {
    const files = [
      file("supersonics primer d.pdf"),
      file("far far away - audio.mp3"),
      file("Brother John Backing Track.mp3"),
      file("Mystery.mp3"),
    ];
    const r = matchFiles(D, files);
    expect(r.pdf).not.toBeNull();
    expect(r.matched["primer-d.u1.far-far-away"]?.name).toBe("far far away - audio.mp3");
    expect(r.matched["primer-d.u1.brother-john"]).toBeDefined();
    expect(r.unmatchedItems).toHaveLength(18);
    expect(r.unmatchedFiles.map((f) => f.name)).toEqual(["Mystery.mp3"]);
  });

  it("sets Primer C's known extra tracks aside", () => {
    const files = [file("Chipmunk, Chipmunk Audio.mp3"), file("Occy Octopus.mp3")];
    const r = matchFiles(C, files);
    expect(r.extraFiles).toHaveLength(1);
    expect(r.matched["primer-c.u9.occy-octopus"]).toBeDefined();
    expect(r.unmatchedFiles).toEqual([]);
  });
});
