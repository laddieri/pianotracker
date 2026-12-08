import { useState } from "react";
import { useDad } from "../lib/dad";

/** 4-digit PIN entry. First use sets the PIN (entered twice). */
export function PinPad() {
  const dad = useDad();
  const [pin, setPin] = useState("");
  const [first, setFirst] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (!dad.promptOpen) return null;

  const setting = !dad.hasPin;
  const title = setting ? (first ? "Type the PIN again" : "Choose a 4-digit Dad PIN") : "Dad PIN";

  const press = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next);
    setMsg(null);
    if (next.length < 4) return;
    if (setting) {
      if (!first) {
        setFirst(next);
        setPin("");
      } else if (first === next) {
        await dad.setPin(next);
        reset();
      } else {
        setFirst(null);
        setPin("");
        setMsg("Those didn't match. Try again.");
      }
    } else if (!(await dad.tryPin(next))) {
      setPin("");
      setMsg("Not quite.");
    } else reset();
  };
  const reset = () => {
    setPin("");
    setFirst(null);
    setMsg(null);
  };
  const close = () => {
    reset();
    dad.closePrompt();
  };

  return (
    <div className="modal-back" onClick={close}>
      <div className="modal pinpad" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <div className="pin-dots" aria-live="polite">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={i < pin.length ? "pd on" : "pd"} />
          ))}
        </div>
        <p className="pin-msg">{msg ?? " "}</p>
        <div className="keys">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} onClick={() => press(d)}>
              {d}
            </button>
          ))}
          <button className="ghost" onClick={close}>
            Cancel
          </button>
          <button onClick={() => press("0")}>0</button>
          <button className="ghost" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Delete">
            ⌫
          </button>
        </div>
      </div>
    </div>
  );
}
