// Technique tips: while she practises, a new tip waits behind the bell every few minutes of
// practice time (the same time the practice ring counts). She opens them when she likes; they
// never pop up over the music by themselves. Dad picks which tips are on (Dad tools, or his
// phone), so she can start with a few and get more as she's ready.

export interface Tip {
  /** Permanent: Dad's choices are saved by it. */
  id: string;
  emoji: string;
  text: string;
}

/** In the order she meets them (posture, then hands, then habits); it carries on from day to day. */
export const TIPS: Tip[] = [
  { id: "sit-tall", emoji: "🪑", text: "Sit up tall, with a straight back." },
  { id: "thumbs-up", emoji: "👍", text: "Keep your thumbs up on the keys." },
  { id: "curved-fingers", emoji: "🫧", text: "Curve your fingers, like you're holding a bubble." },
  { id: "relax-shoulders", emoji: "😌", text: "Relax your shoulders. Let them drop down." },
  { id: "fingertips", emoji: "☝️", text: "Play on the tips of your fingers." },
  { id: "feet-flat", emoji: "🦶", text: "Feet flat on the floor (or on a footstool)." },
  { id: "sit-middle", emoji: "🎯", text: "Sit in the middle: your tummy lines up with middle C." },
  { id: "level-wrists", emoji: "🌉", text: "Keep your wrists level, not drooping down." },
  { id: "elbows", emoji: "💪", text: "Sit back far enough that your elbows are a little in front of you." },
  { id: "close-to-keys", emoji: "🎹", text: "Keep your fingers close to the keys." },
  { id: "eyes-on-music", emoji: "👀", text: "Eyes on the music, not on your hands." },
  { id: "slow-first", emoji: "🐢", text: "Tricky part? Play it slowly first. Slow is how you get fast!" },
  { id: "count-aloud", emoji: "🥁", text: "Count the beats out loud." },
  { id: "hold-long-notes", emoji: "⏳", text: "Hold long notes for all of their beats." },
  { id: "keep-going", emoji: "🎶", text: "Made a mistake? Keep going, just like the backing track does." },
  { id: "listen", emoji: "👂", text: "Listen to yourself. Does it sound smooth?" },
  { id: "shake-out", emoji: "🤲", text: "Take a little break: shake out your hands and wiggle your fingers." },
];

/** On to start with, so it isn't too much at once: the basics of sitting and hand shape. */
export const DEFAULT_TIPS_ON = ["sit-tall", "thumbs-up", "curved-fingers"];

/** Never more than this many waiting at once (after a long session she isn't greeted by ten). */
export const MAX_WAITING = 3;
/** Dad's choices for how often (minutes of practice); 0 = off. */
export const TIP_INTERVALS = [0, 3, 5, 10];
export const DEFAULT_TIP_MINUTES = 5;

/** A list of tip IDs from storage or sync: known ones only, each once, in list order. */
export function cleanTipsOn(v: unknown): string[] | null {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return null;
  return TIPS.map((t) => t.id).filter((id) => v.includes(id));
}

/** Kept in IndexedDB (settings "tipsState"). */
export interface TipsState {
  /** The day `opened` counts for (dayKey); "" before the first tip. */
  date: string;
  /** Tips used up today (opened, or skipped past the cap). */
  opened: number;
  /** The last tip she was shown ("" none yet); the next is the next one on after it. */
  last: string;
}
export const NO_TIPS_YET: TipsState = { date: "", opened: 0, last: "" };

export function isTipsState(x: unknown): x is TipsState {
  const s = x as TipsState;
  return !!s && typeof s.date === "string" && Number.isInteger(s.opened) && typeof s.last === "string";
}

/** Tips earned today: one per `everyMinutes` of practice. */
export const tipsEarned = (seconds: number, everyMinutes: number) =>
  everyMinutes > 0 ? Math.floor(seconds / (everyMinutes * 60)) : 0;

export function tipsWaiting(state: TipsState, today: string, earned: number): number {
  const opened = state.date === today ? state.opened : 0;
  return Math.min(MAX_WAITING, Math.max(0, earned - opened));
}

/** The tip after `last` in list order, among those that are on (wrapping round). */
function nextOn(last: string, on: string[]): Tip | undefined {
  const tips = TIPS.filter((t) => on.includes(t.id));
  const at = TIPS.findIndex((t) => t.id === last);
  return tips.find((t) => TIPS.indexOf(t) > at) ?? tips[0];
}

/**
 * Open the bell: the next waiting tip, and the state with it used up. With none waiting, the
 * last tip she saw again (or the first one that's on, before any), and the state unchanged.
 * Null when no tip is on.
 */
export function openTip(
  state: TipsState,
  today: string,
  earned: number,
  on: string[],
): { tip: Tip; state: TipsState; fresh: boolean } | null {
  const waiting = tipsWaiting(state, today, earned);
  const next = nextOn(state.last, on);
  if (!next) return null;
  if (!waiting) {
    const last = TIPS.find((t) => t.id === state.last && on.includes(t.id));
    return { tip: last ?? next, state, fresh: false };
  }
  // Tips beyond the cap are skipped, not saved up.
  return { tip: next, state: { date: today, opened: earned - waiting + 1, last: next.id }, fresh: true };
}
