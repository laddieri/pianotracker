import { describe, expect, it } from "vitest";
import { MAX_WAITING, NO_TIPS_YET, TIPS, openTip, tipsEarned, tipsWaiting } from "./tips";

describe("technique tips", () => {
  it("earns one tip per interval of practice; none when off", () => {
    expect(tipsEarned(4 * 60 + 59, 5)).toBe(0);
    expect(tipsEarned(5 * 60, 5)).toBe(1);
    expect(tipsEarned(23 * 60, 5)).toBe(4);
    expect(tipsEarned(60 * 60, 0)).toBe(0);
  });

  it("opens waiting tips in order, then shows the last one again", () => {
    let s = NO_TIPS_YET;
    expect(openTip(s, "2026-12-14", 0)).toMatchObject({ tip: TIPS[0], fresh: false, state: s }); // before any: the first, not used up
    expect(tipsWaiting(s, "2026-12-14", 2)).toBe(2);
    const a = openTip(s, "2026-12-14", 2);
    expect(a).toMatchObject({ tip: TIPS[0], fresh: true });
    s = a.state;
    expect(tipsWaiting(s, "2026-12-14", 2)).toBe(1);
    const b = openTip(s, "2026-12-14", 2);
    expect(b.tip).toBe(TIPS[1]);
    s = b.state;
    expect(tipsWaiting(s, "2026-12-14", 2)).toBe(0);
    expect(openTip(s, "2026-12-14", 2)).toMatchObject({ tip: TIPS[1], fresh: false });
  });

  it("caps the tips waiting and skips the extra ones", () => {
    const s = NO_TIPS_YET;
    expect(tipsWaiting(s, "2026-12-14", 9)).toBe(MAX_WAITING);
    const a = openTip(s, "2026-12-14", 9).state;
    expect(tipsWaiting(a, "2026-12-14", 9)).toBe(MAX_WAITING - 1);
    expect(tipsWaiting(a, "2026-12-14", 10)).toBe(MAX_WAITING);
  });

  it("starts each day afresh but carries on through the list", () => {
    const yesterday = { date: "2026-12-13", opened: 4, next: 4 };
    expect(tipsWaiting(yesterday, "2026-12-14", 0)).toBe(0);
    expect(tipsWaiting(yesterday, "2026-12-14", 1)).toBe(1);
    expect(openTip(yesterday, "2026-12-14", 1).tip).toBe(TIPS[4]);
    const last = { date: "2026-12-14", opened: 0, next: TIPS.length - 1 };
    expect(openTip(last, "2026-12-14", 1).state.next).toBe(0); // wraps around
  });
});
