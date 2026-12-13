import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/store";
import { usePractice } from "../lib/practiceTimer";
import { getSetting, setSetting } from "../lib/db";
import { NO_TIPS_YET, isTipsState, openTip, tipsEarned, tipsWaiting, type Tip, type TipsState } from "../lib/tips";

/**
 * The tips bell on a song's page. Every few minutes of practice a technique tip waits behind it:
 * the bell glows, wiggles and shows how many. Tapping it shows them one at a time. Nothing pops
 * up over the music by itself. Dad sets how often in Dad tools (or turns tips off).
 */
export function TipsBell() {
  const { settings } = useApp();
  const practice = usePractice();
  const [state, setState] = useState<TipsState | null>(null);
  const [shown, setShown] = useState<Tip | null>(null);
  const stateRef = useRef<TipsState>(NO_TIPS_YET);

  useEffect(() => {
    getSetting<unknown>("tipsState").then((s) => {
      stateRef.current = isTipsState(s) ? s : NO_TIPS_YET;
      setState(stateRef.current);
    });
  }, []);

  const every = settings.tipsEveryMinutes;
  const on = settings.tipsOn;
  if (!every || !on.length || !state) return null;
  const earned = tipsEarned(practice.todaySeconds, every);
  const waiting = tipsWaiting(state, practice.today, earned);

  const open = () => {
    const r = openTip(stateRef.current, practice.today, earned, on);
    if (!r) return;
    if (r.fresh) {
      stateRef.current = r.state;
      setState(r.state);
      void setSetting("tipsState", r.state);
    }
    setShown(r.tip);
  };
  const close = () => setShown(null);

  return (
    <>
      <button
        className={waiting ? "tips-bell has" : "tips-bell"}
        onClick={open}
        aria-label={waiting ? `Practice tips: ${waiting} new` : "Practice tips"}
        aria-haspopup="dialog"
      >
        {/* Keyed on the count, so it wiggles again each time a tip arrives. */}
        <svg key={waiting} viewBox="0 0 24 24" aria-hidden>
          <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
          <path d="M10 20.5a2 2 0 0 0 4 0" />
        </svg>
        {waiting > 0 && <span className="tips-count">{waiting}</span>}
      </button>
      {shown && (
        <TipPop tip={shown} more={waiting} onNext={open} onClose={close} />
      )}
    </>
  );
}

function TipPop({ tip, more, onNext, onClose }: { tip: Tip; more: number; onNext: () => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="tip-overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tip-pop" role="dialog" aria-modal="true" aria-label="Practice tip">
        <span className="tip-label">Practice tip</span>
        <span className="tip-emoji" aria-hidden>
          {tip.emoji}
        </span>
        <p className="tip-text">{tip.text}</p>
        {more > 0 ? (
          <button className="btn tip-ok" onClick={onNext}>
            Next tip ({more} more)
          </button>
        ) : (
          <button className="btn tip-ok" onClick={onClose}>
            Got it! 👍
          </button>
        )}
      </div>
    </div>
  );
}
