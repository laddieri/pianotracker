import { useEffect, useRef, useState } from "react";
import {
  C_POSITION,
  MIDDLE_C,
  MIDDLE_C_POSITION,
  emptyPosition,
  isBlack,
  isEmptyPosition,
  keyboardRange,
  noteName,
  placeFinger,
  type Hand,
  type HandPosition,
} from "../lib/hands";

const FINGER = ["thumb", "finger 2", "finger 3", "finger 4", "finger 5"];
const HAND_NAME: Record<Hand, string> = { lh: "Left hand", rh: "Right hand" };

/** Words for a screen reader (and the tests): "Right hand: thumb C4, finger 2 D4…". */
export function describePosition(p: HandPosition): string {
  return (["lh", "rh"] as const)
    .map((h) => {
      const parts = p[h].flatMap((m, i) => (m === null ? [] : [`${FINGER[i]} ${noteName(m)}`]));
      return parts.length ? `${HAND_NAME[h]}: ${parts.join(", ")}` : "";
    })
    .filter(Boolean)
    .join(". ");
}

interface Props {
  itemId: string;
  position: HandPosition | undefined;
  /** Dad mode: the pop-up is also the editor. */
  editable: boolean;
  onChange: (p: HandPosition | null) => void;
  /** The last earlier song with a position, to start from. */
  copyFrom?: { title: string; position: HandPosition };
  /** Dad's phone: a small icon button named for the song, and the song's name on the pop-up. */
  songTitle?: string;
}

/**
 * The "Hands" button in the player's controls and the big keyboard it opens. She only sees it
 * once Dad has entered the song's position; in Dad mode it is always there.
 */
export function HandsButton({ itemId, position, editable, onChange, copyFrom, songTitle }: Props) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [itemId]);
  const has = !isEmptyPosition(position);
  if (!has && !editable) return null;
  const label = (has ? "Hand position" : "Set hand position") + (songTitle ? ` for ${songTitle}` : "");
  return (
    <>
      <button
        className={["hands-btn", !has && "unset", songTitle && "compact"].filter(Boolean).join(" ")}
        onClick={() => setOpen(true)}
        aria-label={label}
        title={songTitle ? label : undefined}
        aria-haspopup="dialog"
      >
        <HandIcon />
        {!songTitle && <span>{has ? "Hands" : "Set hands"}</span>}
      </button>
      {open && (
        <HandsDialog
          position={position}
          editable={editable}
          onChange={onChange}
          copyFrom={copyFrom}
          songTitle={songTitle}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function HandsDialog({
  position,
  editable,
  onChange,
  copyFrom,
  songTitle,
  onClose,
}: Omit<Props, "itemId"> & { onClose: () => void }) {
  const [hand, setHand] = useState<Hand>("rh");
  const [finger, setFinger] = useState(1);
  const pos = position ?? emptyPosition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tapKey = (midi: number) => {
    const lifted = pos[hand].indexOf(midi);
    onChange(placeFinger(pos, hand, finger, midi));
    // Taking a finger off selects it, ready to put back. Placing one moves on to the next,
    // so copying a diagram is five taps a hand.
    if (lifted >= 0) setFinger(lifted + 1);
    else if (finger < 5) setFinger(finger + 1);
  };

  return (
    <div className="hands-overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hands-pop" role="dialog" aria-modal="true" aria-label="Hand position">
        <header className="hands-head">
          <h2>
            {editable ? "Hand position" : "Where your fingers go"}
            {songTitle && <span className="hands-song">{songTitle}</span>}
          </h2>
          <button className="hands-close" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <KeyboardScroller>
          <Keyboard position={pos} onKey={editable ? tapKey : undefined} />
        </KeyboardScroller>

        <div className="hands-legend" aria-hidden>
          <span>
            <i className="dot lh" /> Left hand
          </span>
          <span>
            <i className="dot rh" /> Right hand
          </span>
          <span className="muted">1 = thumb</span>
        </div>

        {editable && (
          <div className="hands-edit">
            <div className="seg" role="group" aria-label="Hand">
              {(["lh", "rh"] as const).map((h) => (
                <button key={h} className={hand === h ? `on ${h}` : h} aria-pressed={hand === h} onClick={() => setHand(h)}>
                  {HAND_NAME[h]}
                </button>
              ))}
            </div>
            <div className="seg fingers" role="group" aria-label="Finger">
              {[1, 2, 3, 4, 5].map((f) => (
                <button
                  key={f}
                  className={finger === f ? `on ${hand}` : ""}
                  aria-pressed={finger === f}
                  aria-label={`Finger ${f}`}
                  onClick={() => setFinger(f)}
                >
                  {f}
                </button>
              ))}
            </div>
            <p className="muted hands-tip">
              Pick a hand and a finger, then tap its key. Fingers go 1, 2, 3… by themselves. Tap a numbered key to take that finger off.
            </p>
            <div className="hands-presets">
              <button className="btn small" onClick={() => onChange({ lh: [...C_POSITION.lh], rh: [...C_POSITION.rh] })}>
                C position
              </button>
              <button
                className="btn small"
                onClick={() => onChange({ lh: [...MIDDLE_C_POSITION.lh], rh: [...MIDDLE_C_POSITION.rh] })}
              >
                Middle C position
              </button>
              {copyFrom && (
                <button
                  className="btn small"
                  onClick={() => onChange({ lh: [...copyFrom.position.lh], rh: [...copyFrom.position.rh] })}
                >
                  Same as {copyFrom.title}
                </button>
              )}
              <button className="btn small ghost" onClick={() => onChange(null)} disabled={isEmptyPosition(position)}>
                Clear
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * On a narrow screen (Dad's phone) the keyboard keeps its keys big enough to tap and scrolls
 * sideways instead, opening with middle C in the middle. On a tablet it simply fits.
 */
function KeyboardScroller({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const c = el?.querySelector(".middle-c");
    if (!el || !c || el.scrollWidth <= el.clientWidth) return;
    const key = c.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    el.scrollLeft += key.left + key.width / 2 - (box.left + box.width / 2);
  }, []);
  return (
    <div className="kb-scroll" ref={ref}>
      {children}
    </div>
  );
}

// Keyboard drawing, in SVG units: white keys 40 × 200, black keys 24 × 124.
const WW = 40;
const WH = 200;
const BW = 24;
const BH = 124;
const R = 15;

/** A big keyboard (two octaves or more) with numbered dots where each finger goes. */
export function Keyboard({ position, onKey }: { position: HandPosition; onKey?: (midi: number) => void }) {
  const { lo, hi } = keyboardRange(position);
  const whites: number[] = [];
  const blacks: { midi: number; x: number }[] = [];
  for (let m = lo; m <= hi; m++) {
    if (isBlack(m)) blacks.push({ midi: m, x: whites.length * WW - BW / 2 });
    else whites.push(m);
  }
  const xOfWhite = (m: number) => whites.indexOf(m) * WW;
  const width = whites.length * WW;

  // Which fingers sit on each key: [hand, finger number].
  const on = new Map<number, [Hand, number][]>();
  for (const h of ["lh", "rh"] as const)
    position[h].forEach((m, i) => m !== null && on.set(m, [...(on.get(m) ?? []), [h, i + 1]]));

  const dots = (midi: number, cx: number, bottom: number) =>
    (on.get(midi) ?? []).map(([h, f], k, all) => {
      // Two fingers on one key (both thumbs on middle C): stack them, left hand on top.
      const cy = bottom - R - 6 - (all.length - 1 - k) * (2 * R + 4);
      return (
        <g key={h} className={`finger ${h}`} data-key={noteName(midi)} data-finger={f}>
          <circle cx={cx} cy={cy} r={R} />
          <text x={cx} y={cy + 1}>
            {f}
          </text>
        </g>
      );
    });

  const keyProps = (midi: number) =>
    onKey
      ? {
          role: "button",
          "aria-label": noteName(midi),
          tabIndex: 0,
          onClick: () => onKey(midi),
          onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onKey(midi)),
        }
      : {};

  return (
    <svg
      className={onKey ? "keyboard editing" : "keyboard"}
      viewBox={`-2 -2 ${width + 4} ${WH + 34}`}
      style={{ "--whites": whites.length } as React.CSSProperties}
      role={onKey ? "group" : "img"}
      aria-label={isEmptyPosition(position) ? "Keyboard (no fingers set yet)" : describePosition(position)}
    >
      {whites.map((m) => (
        <g key={m} {...keyProps(m)}>
          <rect className={m === MIDDLE_C ? "white middle-c" : "white"} x={xOfWhite(m)} y={0} width={WW} height={WH} rx={5} />
          {noteName(m).startsWith("C") && (
            <text className="key-name" x={xOfWhite(m) + WW / 2} y={WH - 10}>
              C
            </text>
          )}
        </g>
      ))}
      {blacks.map(({ midi, x }) => (
        <g key={midi} {...keyProps(midi)}>
          <rect className="black" x={x} y={0} width={BW} height={BH} rx={3} />
        </g>
      ))}
      {/* Dots last, so a black key never covers one. They let taps through to the key. */}
      {whites.map((m) => dots(m, xOfWhite(m) + WW / 2, WH - 22))}
      {blacks.map(({ midi, x }) => dots(midi, x + BW / 2, BH - 2))}
      {MIDDLE_C >= lo && MIDDLE_C <= hi && (
        <text className="middle-c-label" x={xOfWhite(MIDDLE_C) + WW / 2} y={WH + 24}>
          Middle C
        </text>
      )}
    </svg>
  );
}

function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10.5V5.5a1.5 1.5 0 0 1 3 0V12M17 11.5V9a1.5 1.5 0 0 1 3 0v5a7 7 0 0 1-7 7h-1a6.5 6.5 0 0 1-5.2-2.6l-3.1-4.3a1.6 1.6 0 0 1 2.6-1.9L8 14.5" />
    </svg>
  );
}
