// Technique tips: while she practises, a new tip waits behind the bell every few minutes of
// practice time (the same time the practice ring counts). She opens them when she likes; they
// never pop up over the music by themselves.

export interface Tip {
  emoji: string;
  text: string;
}

/** In the order she meets them (posture, then hands, then habits); it carries on from day to day. */
export const TIPS: Tip[] = [
  { emoji: "🪑", text: "Sit up tall, with a straight back." },
  { emoji: "👍", text: "Keep your thumbs up on the keys." },
  { emoji: "🫧", text: "Curve your fingers, like you're holding a bubble." },
  { emoji: "😌", text: "Relax your shoulders. Let them drop down." },
  { emoji: "☝️", text: "Play on the tips of your fingers." },
  { emoji: "🦶", text: "Feet flat on the floor (or on a footstool)." },
  { emoji: "🎯", text: "Sit in the middle: your tummy lines up with middle C." },
  { emoji: "🌉", text: "Keep your wrists level, not drooping down." },
  { emoji: "💪", text: "Sit back far enough that your elbows are a little in front of you." },
  { emoji: "🎹", text: "Keep your fingers close to the keys." },
  { emoji: "👀", text: "Eyes on the music, not on your hands." },
  { emoji: "🐢", text: "Tricky part? Play it slowly first. Slow is how you get fast!" },
  { emoji: "🥁", text: "Count the beats out loud." },
  { emoji: "⏳", text: "Hold long notes for all of their beats." },
  { emoji: "🎶", text: "Made a mistake? Keep going, just like the backing track does." },
  { emoji: "👂", text: "Listen to yourself. Does it sound smooth?" },
  { emoji: "🤲", text: "Take a little break: shake out your hands and wiggle your fingers." },
];

/** Never more than this many waiting at once (after a long session she isn't greeted by ten). */
export const MAX_WAITING = 3;
/** Dad's choices for how often (minutes of practice); 0 = off. */
export const TIP_INTERVALS = [0, 3, 5, 10];
export const DEFAULT_TIP_MINUTES = 5;

/** Kept in IndexedDB (settings "tipsState"). */
export interface TipsState {
  /** The day `opened` counts for (dayKey); "" before the first tip. */
  date: string;
  /** Tips used up today (opened, or skipped past the cap). */
  opened: number;
  /** Index in TIPS of the next tip to show. */
  next: number;
}
export const NO_TIPS_YET: TipsState = { date: "", opened: 0, next: 0 };

export function isTipsState(x: unknown): x is TipsState {
  const s = x as TipsState;
  return !!s && typeof s.date === "string" && Number.isInteger(s.opened) && Number.isInteger(s.next);
}

/** Tips earned today: one per `everyMinutes` of practice. */
export const tipsEarned = (seconds: number, everyMinutes: number) =>
  everyMinutes > 0 ? Math.floor(seconds / (everyMinutes * 60)) : 0;

export function tipsWaiting(state: TipsState, today: string, earned: number): number {
  const opened = state.date === today ? state.opened : 0;
  return Math.min(MAX_WAITING, Math.max(0, earned - opened));
}

/**
 * Open the bell: the next waiting tip, and the state with it used up. With none waiting, the
 * last tip she saw again (or the first one, before any), and the state unchanged.
 */
export function openTip(state: TipsState, today: string, earned: number): { tip: Tip; state: TipsState; fresh: boolean } {
  const n = TIPS.length;
  const next = ((state.next % n) + n) % n;
  const waiting = tipsWaiting(state, today, earned);
  if (!waiting) return { tip: TIPS[state.date ? (next - 1 + n) % n : next], state, fresh: false };
  // Tips beyond the cap are skipped, not saved up.
  return { tip: TIPS[next], state: { date: today, opened: earned - waiting + 1, next: (next + 1) % n }, fresh: true };
}
