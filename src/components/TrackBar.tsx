import { useEffect, useRef, useState } from "react";

const CHIPS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
const clampSpeed = (s: number) => Math.round(Math.min(1, Math.max(0.5, s)) * 20) / 20;

interface Props {
  url: string | null;
  loading: boolean;
  speed: number;
  onSpeed: (s: number) => void;
}

function fmt(t: number) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Backing-track player: play/pause, restart, scrubber, and pitch-preserving speed chips. */
export function TrackBar({ url, loading, speed, onSpeed }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);

  // Keep the pitch while changing tempo — the most important feature.
  const applyRate = () => {
    const a = audio.current;
    if (!a) return;
    a.preservesPitch = true;
    (a as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    a.playbackRate = speed;
    a.defaultPlaybackRate = speed;
  };
  useEffect(applyRate, [speed, url]);

  useEffect(() => {
    setPlaying(false);
    setTime(0);
    setDur(0);
  }, [url]);

  const toggle = async () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      applyRate();
      try {
        await a.play();
      } catch {
        /* ignore */
      }
    } else a.pause();
  };
  const restart = async () => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = 0;
    setTime(0);
    if (a.paused) {
      applyRate();
      await a.play().catch(() => {});
    }
  };

  if (!url) {
    return <div className="trackbar empty">{loading ? "Loading track…" : "No backing track on this tablet yet."}</div>;
  }

  return (
    <div className="trackbar">
      <audio
        ref={audio}
        src={url}
        preload="auto"
        onLoadedMetadata={(e) => {
          setDur(e.currentTarget.duration);
          applyRate();
        }}
        onTimeUpdate={(e) => dragging === null && setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className="transport">
        <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? (
            <svg viewBox="0 0 24 24" aria-hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
            </svg>
          )}
        </button>
        <button className="restart" onClick={restart} aria-label="Start again">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" />
          </svg>
        </button>
        <input
          className="scrub"
          type="range"
          min={0}
          max={dur || 0}
          step={0.1}
          value={dragging ?? time}
          aria-label="Position in the song"
          onChange={(e) => setDragging(Number(e.target.value))}
          onPointerUp={() => {
            if (dragging !== null && audio.current) audio.current.currentTime = dragging;
            if (dragging !== null) setTime(dragging);
            setDragging(null);
          }}
          onKeyUp={() => {
            if (dragging !== null && audio.current) audio.current.currentTime = dragging;
            setDragging(null);
          }}
          style={{ ["--pct" as string]: `${dur ? ((dragging ?? time) / dur) * 100 : 0}%` }}
        />
        <span className="time">
          {fmt(dragging ?? time)} / {fmt(dur)}
        </span>
        <SpeedPicker speed={speed} onSpeed={onSpeed} />
      </div>
    </div>
  );
}

/**
 * One "Speed 75%" button that opens a small panel of big chips (50–100) and −/+ for 5% steps.
 * Picking a chip closes it; −/+ keep it open for fine-tuning; tapping elsewhere closes it.
 */
function SpeedPicker({ speed, onSpeed }: { speed: number; onSpeed: (s: number) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const pct = Math.round(speed * 100);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div className="speed-wrap" ref={wrap}>
      <button
        className={speed < 1 ? "speed-btn slow" : "speed-btn"}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Speed ${pct}%`}
      >
        <span className="speed-label">Speed</span> {pct}%
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} fill="none" />
        </svg>
      </button>
      {open && (
        <div className="speed-pop" role="group" aria-label="Choose a speed">
          {CHIPS.map((c) => (
            <button
              key={c}
              className={Math.abs(c - speed) < 0.001 ? "chip on" : "chip"}
              onClick={() => {
                onSpeed(c);
                setOpen(false);
              }}
              aria-pressed={Math.abs(c - speed) < 0.001}
            >
              {Math.round(c * 100)}
            </button>
          ))}
          <button className="step" onClick={() => onSpeed(clampSpeed(speed - 0.05))} aria-label="Slower" disabled={speed <= 0.5}>
            −
          </button>
          <button className="step" onClick={() => onSpeed(clampSpeed(speed + 0.05))} aria-label="Faster" disabled={speed >= 1}>
            +
          </button>
        </div>
      )}
    </div>
  );
}
