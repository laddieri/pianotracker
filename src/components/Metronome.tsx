import { useEffect, useRef, useState } from "react";
import { audioContext, bpmAt, playTick, stepBpm, swing, weightPos } from "../lib/metronome";

const AMPLITUDE = 22; // degrees each side
const FULL_DRAG = 160; // px of finger travel from one end of the scale to the other
const LOOKAHEAD = 0.1; // seconds of ticks scheduled ahead, so they stay steady
const PIVOT = { x: 32, y: 66 };

interface Props {
  bpm: number;
  onBpm: (bpm: number) => void;
  /** 0–1, the metronome's own volume (the volume slider sets it while it ticks). */
  volume: number;
  running: boolean;
  onRunning: (on: boolean) => void;
}

/**
 * A little pendulum metronome. Tap it to start or stop a steady tick; the pendulum swings in
 * time, reaching the end of its swing on each tick. Drag up or down to slide the weight:
 * up the rod is slower, down by the pivot faster, snapping to the classic markings (40–208).
 */
export function Metronome({ bpm, onBpm, volume, running, onRunning }: Props) {
  const [dragging, setDragging] = useState(false);
  const rod = useRef<SVGGElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const volRef = useRef(volume);
  volRef.current = volume;
  const drag = useRef<{ y: number; pos: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const stop = useRef(onRunning);
  stop.current = onRunning;
  // Leaving the song stops it.
  useEffect(() => () => stop.current(false), []);

  useEffect(() => {
    if (!running) {
      rod.current?.setAttribute("transform", `rotate(0 ${PIVOT.x} ${PIVOT.y})`);
      return;
    }
    const c = audioContext();
    // Beats scheduled on the audio clock; the drawing follows the same clock, so the swing
    // and the tick never drift apart. The first tick comes half a beat in, as the pendulum
    // swings out from the middle to the end of its swing.
    const beats: { t: number; n: number; p: number }[] = [];
    let next = c.currentTime + 30 / bpmRef.current;
    let n = 0;
    const schedule = () => {
      while (next < c.currentTime + LOOKAHEAD) {
        const p = 60 / bpmRef.current;
        playTick(c, next, volRef.current ** 2);
        beats.push({ t: next, n, p });
        next += p;
        n++;
      }
    };
    schedule();
    const timer = setInterval(schedule, 25);
    let frame = 0;
    let ticked = -1;
    const draw = () => {
      const now = c.currentTime;
      while (beats.length > 1 && beats[1].t <= now) beats.shift();
      const b = beats[0] ?? { t: next, n: 0, p: 60 / bpmRef.current };
      const angle = AMPLITUDE * swing(now, b.t, b.n, b.p);
      rod.current?.setAttribute("transform", `rotate(${angle.toFixed(2)} ${PIVOT.x} ${PIVOT.y})`);
      const done = b.t <= now ? b.n + 1 : 0;
      if (done !== ticked && svg.current) svg.current.dataset.beats = String((ticked = done));
      frame = requestAnimationFrame(draw);
    };
    draw();
    const onHide = () => document.hidden && stop.current(false);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [running]);

  const wy = PIVOT.y - 18 - weightPos(bpm) * 38; // weight's centre on the rod

  return (
    <div className="metro-wrap">
      <button
        className={running ? "metro running" : "metro"}
        aria-pressed={running}
        aria-label={`Metronome, ${bpm} beats a minute`}
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, pos: weightPos(bpm), moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dy = e.clientY - d.y;
          if (!d.moved && Math.abs(dy) < 6) return; // a tap, not a drag (yet)
          if (!d.moved) setDragging((d.moved = true));
          const b = bpmAt(d.pos - dy / FULL_DRAG); // finger up = weight up = slower
          if (b !== bpmRef.current) onBpm(b);
        }}
        onPointerUp={() => {
          skipClick.current = !!drag.current?.moved;
          drag.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
        onClick={() => {
          if (skipClick.current) {
            skipClick.current = false;
            return;
          }
          if (!running) audioContext(); // start the sound inside her tap
          onRunning(!running);
        }}
        onKeyDown={(e) => {
          const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key] as 1 | -1 | undefined;
          if (!dir) return;
          e.preventDefault();
          onBpm(stepBpm(bpm, dir));
        }}
      >
        <svg ref={svg} viewBox="0 0 64 84" aria-hidden data-beats="0">
          <defs>
            <linearGradient id="metro-wood" x1="0" x2="1">
              <stop offset="0" stopColor="#9a3412" />
              <stop offset="0.5" stopColor="#c2410c" />
              <stop offset="1" stopColor="#7c2d12" />
            </linearGradient>
          </defs>
          <polygon className="metro-body" points="22,3 42,3 57,77 7,77" fill="url(#metro-wood)" />
          <polygon className="metro-face" points="25.5,8 38.5,8 48,62 16,62" />
          {Array.from({ length: 10 }, (_, i) => (
            <line key={i} className="metro-scale" x1={29} x2={35} y1={13 + i * 4.6} y2={13 + i * 4.6} />
          ))}
          <rect className="metro-base" x={3} y={73} width={58} height={9} rx={2.5} />
          <g ref={rod} className="metro-rod" transform={`rotate(0 ${PIVOT.x} ${PIVOT.y})`}>
            <line x1={PIVOT.x} y1={PIVOT.y} x2={PIVOT.x} y2={6} />
            <rect className="metro-weight" x={PIVOT.x - 6} y={wy - 4} width={12} height={8} rx={2} />
          </g>
          <circle className="metro-pivot" cx={PIVOT.x} cy={PIVOT.y} r={2.6} />
        </svg>
        <span className="metro-bpm">{bpm}</span>
      </button>
      {dragging && (
        <span className="metro-bubble" aria-hidden>
          {bpm} <small>{bpm < 66 ? "slow" : bpm < 108 ? "medium" : "fast"}</small>
        </span>
      )}
    </div>
  );
}
