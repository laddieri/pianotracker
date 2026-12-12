// The metronome's tempo scale and its click.

/** The classic markings printed on a pendulum metronome's scale. */
export const MARKS = [
  40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 63, 66, 69, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108, 112, 116,
  120, 126, 132, 138, 144, 152, 160, 168, 176, 184, 192, 200, 208,
];

/** The marking nearest to `bpm`. */
export function snapBpm(bpm: number): number {
  let best = MARKS[0];
  for (const m of MARKS) if (Math.abs(m - bpm) < Math.abs(best - bpm)) best = m;
  return best;
}

/** One marking faster (+1) or slower (−1), stopping at the ends. */
export function stepBpm(bpm: number, dir: 1 | -1): number {
  const i = MARKS.indexOf(snapBpm(bpm));
  return MARKS[Math.min(MARKS.length - 1, Math.max(0, i + dir))];
}

/**
 * Where the weight sits on the rod, 0 (by the pivot: fastest) to 1 (at the top: slowest).
 * The markings are evenly spaced along the rod, as on a real metronome's scale.
 */
export function weightPos(bpm: number): number {
  return 1 - MARKS.indexOf(snapBpm(bpm)) / (MARKS.length - 1);
}

/** The tempo for a weight position (0 = by the pivot, 1 = at the top). */
export function bpmAt(pos: number): number {
  const p = Math.min(1, Math.max(0, pos));
  return MARKS[Math.round((1 - p) * (MARKS.length - 1))];
}

/**
 * The pendulum's angle at time t, as a fraction of its full swing (−1…1): at a beat it is at
 * the end of its swing, as a real one ticks there; it swings across to the other side by the next.
 * `beat` is the time of the latest beat at or before t, `n` its number, `period` seconds a beat.
 * Before the first beat (t up to half a beat early) it swings out from the middle.
 */
export function swing(t: number, beat: number, n: number, period: number): number {
  const phase = Math.min(1, Math.max(-0.5, (t - beat) / period));
  return (n % 2 === 0 ? 1 : -1) * Math.cos(Math.PI * phase);
}

// ---------- sound ----------

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** One AudioContext for the app, made on her first tap (browsers need a tap to start sound). */
export function audioContext(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A short wooden "tick" at time `at` (AudioContext time), at `level` 0–1. */
export function playTick(c: AudioContext, at: number, level: number) {
  if (level <= 0) return;
  if (!noise) {
    noise = c.createBuffer(1, Math.round(c.sampleRate * 0.05), c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // A burst of filtered noise (the click) over a short low tone (the wood).
  const src = c.createBufferSource();
  src.buffer = noise;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2600;
  band.Q.value = 1.2;
  const g1 = c.createGain();
  g1.gain.setValueAtTime(level, at);
  g1.gain.exponentialRampToValueAtTime(0.001, at + 0.03);
  src.connect(band).connect(g1).connect(c.destination);
  src.start(at);
  src.stop(at + 0.05);

  const osc = c.createOscillator();
  osc.frequency.value = 1100;
  const g2 = c.createGain();
  g2.gain.setValueAtTime(0.0001, at);
  g2.gain.exponentialRampToValueAtTime(level * 0.6, at + 0.002);
  g2.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
  osc.connect(g2).connect(c.destination);
  osc.start(at);
  osc.stop(at + 0.05);
}
