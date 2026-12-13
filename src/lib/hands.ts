// Hand positions: which key each finger starts on for a song (the little keyboard diagram
// in the corner of each Supersonics page). Dad enters them; she sees them on a big keyboard.
//
// Keys are MIDI note numbers (middle C = 60). Each hand is five slots, finger 1 (thumb)
// first; null = that finger isn't shown. Stored on the tablet (settings "handPositions",
// keyed by item ID), never in books/*.json.

export type Hand = "lh" | "rh";
export type Fingers = (number | null)[]; // length 5, index 0 = thumb
export interface HandPosition {
  lh: Fingers;
  rh: Fingers;
}
export type HandPositions = Record<string, HandPosition>;

export const MIDDLE_C = 60;
const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

export const emptyFingers = (): Fingers => [null, null, null, null, null];
export const emptyPosition = (): HandPosition => ({ lh: emptyFingers(), rh: emptyFingers() });

export const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
export const noteName = (midi: number) => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

/** Both hands' fingers on the C major five-finger pattern: LH C3–G3, RH C4–G4. */
export const C_POSITION: HandPosition = { lh: [55, 53, 52, 50, 48], rh: [60, 62, 64, 65, 67] };
/** Both thumbs share middle C: LH F3–C4, RH C4–G4. */
export const MIDDLE_C_POSITION: HandPosition = { lh: [60, 59, 57, 55, 53], rh: [60, 62, 64, 65, 67] };

/**
 * Tap a key while placing `finger` (1–5) of `hand`. A key that already has a finger of that
 * hand on it lifts that finger (whichever it is); otherwise `finger` moves there. The other
 * hand isn't touched, so both thumbs can share middle C.
 */
export function placeFinger(pos: HandPosition, hand: Hand, finger: number, midi: number): HandPosition {
  const fingers = [...pos[hand]];
  const there = fingers.indexOf(midi);
  if (there >= 0) fingers[there] = null;
  else fingers[finger - 1] = midi;
  return { ...pos, [hand]: fingers };
}

export const isEmptyPosition = (p: HandPosition | undefined) =>
  !p || [...p.lh, ...p.rh].every((m) => m === null);

/** Every key with a finger on it. */
export const usedKeys = (p: HandPosition) => [...p.lh, ...p.rh].filter((m): m is number => m !== null);

/**
 * The keys to draw: at least two octaves (C3 to C5) so she sees where the hands sit on the
 * whole keyboard, widened by an octave at a time to take in any finger outside it.
 */
export function keyboardRange(p: HandPosition | undefined): { lo: number; hi: number } {
  let lo = 48;
  let hi = 72;
  for (const m of p ? usedKeys(p) : []) {
    while (m < lo) lo -= 12;
    while (m > hi) hi += 12;
  }
  return { lo, hi };
}

function isValidFingers(v: unknown): v is Fingers {
  return (
    Array.isArray(v) &&
    v.length === 5 &&
    v.every((m) => m === null || (Number.isInteger(m) && m >= 21 && m <= 108)) &&
    new Set(v.filter((m) => m !== null)).size === v.filter((m) => m !== null).length
  );
}

export function isValidPosition(v: unknown): v is HandPosition {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return isValidFingers(p.lh) && isValidFingers(p.rh) && !isEmptyPosition(p as unknown as HandPosition);
}

/** The last song before `itemId` (in book order) with a position: the "Same as …" quick start. */
export function earlierWithHands<T extends { id: string }>(items: T[], itemId: string, hands: HandPositions): T | undefined {
  const at = items.findIndex((i) => i.id === itemId);
  return items
    .slice(0, Math.max(0, at))
    .reverse()
    .find((i) => !isEmptyPosition(hands[i.id]));
}

/** Keep only well-formed entries (for loading from storage or a backup). */
export function cleanHands(v: unknown): HandPositions {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v)
      .filter(([, p]) => isValidPosition(p))
      .map(([id, p]) => [id, { lh: [...(p as HandPosition).lh], rh: [...(p as HandPosition).rh] }]),
  );
}
