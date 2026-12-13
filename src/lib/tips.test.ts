import { describe, expect, it } from "vitest";
import { DEFAULT_TIPS_ON, MAX_WAITING, NO_TIPS_YET, TIPS, cleanTipsOn, openTip, tipsEarned, tipsWaiting } from "./tips";

const tip = (id: string) => TIPS.find((t) => t.id === id)!;
const ALL = TIPS.map((t) => t.id);
const DAY = "2026-12-14";

describe("technique tips", () => {
  it("has permanent, unique IDs; the starting three are the basics", () => {
    expect(new Set(ALL).size).toBe(TIPS.length);
    expect(ALL.every((id) => /^[a-z0-9-]{1,40}$/.test(id))).toBe(true);
    expect(DEFAULT_TIPS_ON.map((id) => tip(id).text)).toEqual([
      "Sit up tall, with a straight back.",
      "Keep your thumbs up on the keys.",
      "Curve your fingers, like you're holding a bubble.",
    ]);
  });

  it("earns one tip per interval of practice; none when off", () => {
    expect(tipsEarned(4 * 60 + 59, 5)).toBe(0);
    expect(tipsEarned(5 * 60, 5)).toBe(1);
    expect(tipsEarned(23 * 60, 5)).toBe(4);
    expect(tipsEarned(60 * 60, 0)).toBe(0);
  });

  it("opens waiting tips in order, then shows the last one again", () => {
    let s = NO_TIPS_YET;
    expect(openTip(s, DAY, 0, ALL)).toMatchObject({ tip: TIPS[0], fresh: false, state: s }); // before any: the first, not used up
    expect(tipsWaiting(s, DAY, 2)).toBe(2);
    const a = openTip(s, DAY, 2, ALL)!;
    expect(a).toMatchObject({ tip: TIPS[0], fresh: true });
    s = a.state;
    expect(tipsWaiting(s, DAY, 2)).toBe(1);
    const b = openTip(s, DAY, 2, ALL)!;
    expect(b.tip).toBe(TIPS[1]);
    s = b.state;
    expect(tipsWaiting(s, DAY, 2)).toBe(0);
    expect(openTip(s, DAY, 2, ALL)).toMatchObject({ tip: TIPS[1], fresh: false });
  });

  it("only shows the tips Dad has on, going round them", () => {
    const on = ["sit-tall", "curved-fingers"];
    let s = NO_TIPS_YET;
    const seen: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const r = openTip(s, DAY, i, on)!;
      seen.push(r.tip.id);
      s = r.state;
    }
    expect(seen).toEqual(["sit-tall", "curved-fingers", "sit-tall"]);
    // Dad turns another one on: it comes in its place in the list.
    expect(openTip(s, DAY, 4, [...on, "thumbs-up"])!.tip.id).toBe("thumbs-up");
    // The last one shown was turned off: showing "again" gives the next one that's on.
    expect(openTip(s, DAY, 3, ["curved-fingers"])!.tip.id).toBe("curved-fingers");
    expect(openTip(s, DAY, 9, [])).toBeNull();
  });

  it("caps the tips waiting and skips the extra ones", () => {
    const s = NO_TIPS_YET;
    expect(tipsWaiting(s, DAY, 9)).toBe(MAX_WAITING);
    const a = openTip(s, DAY, 9, ALL)!.state;
    expect(tipsWaiting(a, DAY, 9)).toBe(MAX_WAITING - 1);
    expect(tipsWaiting(a, DAY, 10)).toBe(MAX_WAITING);
  });

  it("starts each day afresh but carries on through the list", () => {
    const yesterday = { date: "2026-12-13", opened: 4, last: TIPS[3].id };
    expect(tipsWaiting(yesterday, DAY, 0)).toBe(0);
    expect(tipsWaiting(yesterday, DAY, 1)).toBe(1);
    expect(openTip(yesterday, DAY, 1, ALL)!.tip).toBe(TIPS[4]);
    const last = { date: DAY, opened: 0, last: TIPS[TIPS.length - 1].id };
    expect(openTip(last, DAY, 1, ALL)!.tip).toBe(TIPS[0]); // wraps around
  });

  it("cleans a stored list: known tips only, in list order", () => {
    expect(cleanTipsOn(["curved-fingers", "nope", "sit-tall", "sit-tall"])).toEqual(["sit-tall", "curved-fingers"]);
    expect(cleanTipsOn("sit-tall")).toBeNull();
    expect(cleanTipsOn([1])).toBeNull();
  });
});
