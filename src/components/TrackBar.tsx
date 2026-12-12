import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { useMediaQuery } from "../lib/hooks";
import { usePractice, useTrackAccess } from "../lib/practiceTimer";

/** Fired when she taps the locked Play button, so the hint can wiggle. */
const LOCKED_TAP = "pianotracker:locked-tap";

const CHIPS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
const clampSpeed = (s: number) => Math.round(Math.min(1, Math.max(0.5, s)) * 20) / 20;

interface Props {
  itemId: string;
  url: string | null;
  loading: boolean;
  speed: number;
  onSpeed: (s: number) => void;
  /** 0–1, shared by every song. */
  volume: number;
  onVolume: (v: number) => void;
  /** Where the track is (seconds of track time): every frame while playing, and after a seek. */
  onPosition?: (t: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  /** More buttons for the controls (Hands, the metronome). */
  extra?: ReactNode;
  /** While the metronome ticks, the volume slider sets its volume instead of the track's. */
  metronomeVolume?: { value: number; onChange: (v: number) => void } | null;
  ref?: Ref<TrackBarHandle>;
}

export interface TrackBarHandle {
  /** The track's position right now, in seconds of track time. */
  currentTime(): number;
  pause(): void;
}

export function fmt(t: number) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Backing-track player: play/pause, restart, scrubber, pitch-preserving speed, and volume. */
export function TrackBar({ itemId, url, loading, speed, onSpeed, volume, onVolume, onPosition, onPlayingChange, extra, metronomeVolume, ref }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const access = useTrackAccess(itemId);
  const { startListen, endListen } = usePractice();
  const locked = access.state === "locked";
  const open = access.state === "open";
  const listening = access.state === "listening";

  // Locked (e.g. Dad left Dad mode with a track playing): stop it.
  useEffect(() => {
    if (locked) audio.current?.pause();
  }, [locked]);
  // Leaving the song ends its one listen.
  useEffect(() => () => endListen(itemId), [itemId, endListen]);

  useImperativeHandle(ref, () => ({
    currentTime: () => audio.current?.currentTime ?? 0,
    pause: () => audio.current?.pause(),
  }));
  const position = useRef(onPosition);
  position.current = onPosition;
  const report = () => audio.current && position.current?.(audio.current.currentTime);
  useEffect(() => onPlayingChange?.(playing), [playing, onPlayingChange]);
  // Page turns follow the music, so check every frame while playing (timeupdate is only ~4 a second).
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      report();
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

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
  // Squared so the slider feels even: half-way sounds about half as loud.
  useEffect(() => {
    if (audio.current) audio.current.volume = volume * volume;
  }, [volume, url]);

  useEffect(() => {
    setPlaying(false);
    setTime(0);
    setDur(0);
  }, [url]);

  const toggle = async () => {
    const a = audio.current;
    if (!a) return;
    if (locked) {
      window.dispatchEvent(new Event(LOCKED_TAP));
      return;
    }
    if (access.state === "free") startListen(itemId); // uses today's one listen of this song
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
    if (!a || !open) return;
    a.currentTime = 0;
    setTime(0);
    if (a.paused) {
      applyRate();
      await a.play().catch(() => {});
    }
  };

  if (!url) {
    return (
      <div className="trackbar empty">
        <span>{loading ? "Loading track…" : "No backing track on this tablet yet."}</span>
        {extra}
      </div>
    );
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
          e.currentTarget.volume = volume * volume;
        }}
        onTimeUpdate={(e) => dragging === null && setTime(e.currentTarget.currentTime)}
        onSeeked={report}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          if (listening) endListen(itemId);
        }}
      />
      <div className="transport">
        <button
          className={locked ? "play locked" : "play"}
          onClick={toggle}
          aria-label={
            locked ? "Play (locked)" : playing ? "Pause" : access.state === "free" ? "Play (your one listen)" : "Play"
          }
        >
          {locked ? (
            <svg viewBox="0 0 24 24" aria-hidden>
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#fff" strokeWidth="2.4" />
            </svg>
          ) : playing ? (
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
        <button className="restart" onClick={restart} aria-label="Start again" disabled={!open}>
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
          disabled={!open} // one listen plays straight through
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
        {extra}
        {metronomeVolume ? (
          <VolumeControl volume={metronomeVolume.value} onVolume={metronomeVolume.onChange} metronome />
        ) : (
          <VolumeControl volume={volume} onVolume={onVolume} />
        )}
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

/**
 * Landscape: a tall slider in the sidebar. Portrait (no room in the bottom bar): a speaker
 * button that pops the same slider up above it.
 */
function VolumeControl({ volume, onVolume, metronome = false }: { volume: number; onVolume: (v: number) => void; metronome?: boolean }) {
  const label = metronome ? "Metronome volume" : "Volume";
  const landscape = useMediaQuery("(orientation: landscape)");
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const pct = Math.round(volume * 100);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (landscape) {
    return (
      <div className={metronome ? "vol inline metro-vol" : "vol inline"}>
        <VSlider value={volume} onChange={onVolume} label={label} />
        <SpeakerIcon volume={volume} />
      </div>
    );
  }
  return (
    <div className={metronome ? "vol-wrap metro-vol" : "vol-wrap"} ref={wrap}>
      <button className="vol-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${label} ${pct}%`}>
        <SpeakerIcon volume={volume} />
      </button>
      {open && (
        <div className="vol-pop">
          <VSlider value={volume} onChange={onVolume} label={label} />
        </div>
      )}
    </div>
  );
}

/** A big vertical slider (bottom = quiet, top = loud). Built by hand so it looks the same everywhere. */
function VSlider({ value, onChange, label = "Volume" }: { value: number; onChange: (v: number) => void; label?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const fromY = (y: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (r.bottom - y) / r.height)) * 100) / 100;
  };
  const pct = Math.round(value * 100);
  return (
    <div
      className="vslider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}%`}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(fromY(e.clientY));
      }}
      onPointerMove={(e) => dragging.current && onChange(fromY(e.clientY))}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={(e) => {
        const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key];
        if (step !== undefined) onChange(Math.min(1, Math.max(0, Math.round((value + step) * 20) / 20)));
        else if (e.key === "Home") onChange(0);
        else if (e.key === "End") onChange(1);
        else return;
        e.preventDefault();
      }}
    >
      <div className="vs-track" ref={track}>
        <div className="vs-fill" style={{ height: `${pct}%` }} />
        <div className="vs-thumb" style={{ bottom: `${pct}%` }} />
      </div>
    </div>
  );
}

function SpeakerIcon({ volume }: { volume: number }) {
  return (
    <svg className="speaker" viewBox="0 0 24 24" aria-hidden>
      <path className="cone" d="M4 9h4l5-4v14l-5-4H4z" />
      {volume === 0 ? (
        <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
      ) : (
        <>
          <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
          {volume > 0.5 && <path d="M18.5 7a7 7 0 0 1 0 10" />}
        </>
      )}
    </svg>
  );
}

/**
 * The line under the player: the star rule, or, while the recording is still locked, how much
 * longer she practises on her own first.
 */
export function TrackHint({ itemId, children }: { itemId: string; children: React.ReactNode }) {
  const access = useTrackAccess(itemId);
  const [nudge, setNudge] = useState(0);
  useEffect(() => {
    const on = () => setNudge((n) => n + 1);
    window.addEventListener(LOCKED_TAP, on);
    return () => window.removeEventListener(LOCKED_TAP, on);
  }, []);
  if (access.state === "open") return <>{children}</>;
  const mins = Math.ceil(access.lockedFor / 60);
  const left = (
    <b>
      {mins} {mins === 1 ? "minute" : "minutes"}
    </b>
  );
  const text =
    access.state === "free" ? (
      <>🎧 You can listen to this song once now. Unlimited listening unlocks in {left}.</>
    ) : access.state === "listening" ? (
      <>🎧 Your one listen of this song today. Unlimited listening unlocks in {left}.</>
    ) : access.used ? (
      <>🔒 You've had today's listen of this song. Unlimited listening unlocks in {left}.</>
    ) : (
      <>🔒 Practice on your own first! The recording unlocks in {left}.</>
    );
  return (
    <p key={nudge} className={nudge ? "star-rule lock-hint nudge" : "star-rule lock-hint"} role="status">
      {text}
    </p>
  );
}
