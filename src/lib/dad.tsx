import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getSetting, setSetting } from "./db";

// Dad mode: a 4-digit PIN deterrent for an 8-year-old, not real security (SPEC §5.4).
const TIMEOUT_MS = 5 * 60 * 1000;

interface DadState {
  active: boolean;
  hasPin: boolean | null;
  promptOpen: boolean;
  openPrompt(): void;
  closePrompt(): void;
  setPin(pin: string): Promise<void>;
  tryPin(pin: string): Promise<boolean>;
  exit(): void;
  changePin(): void;
  /** Keep Dad mode alive while a system dialog (file picker) backgrounds the page. */
  holdOpen(on: boolean): void;
}

const Ctx = createContext<DadState | null>(null);

async function hash(pin: string): Promise<string> {
  const data = new TextEncoder().encode("pianotracker:" + pin);
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return "plain:" + pin; // non-secure context fallback (dev over LAN)
}

export function DadProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false);
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);

  useEffect(() => {
    getSetting<string>("pinHash").then((h) => setHasPin(!!h));
  }, []);

  const exit = useCallback(() => {
    setActive(false);
    window.clearTimeout(timer.current);
  }, []);

  const bump = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!held.current) exit();
      else bump();
    }, TIMEOUT_MS);
  }, [exit]);

  useEffect(() => {
    if (!active) return;
    bump();
    const onActivity = () => bump();
    const onVis = () => {
      if (document.visibilityState === "hidden" && !held.current) exit();
    };
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      document.removeEventListener("visibilitychange", onVis);
      window.clearTimeout(timer.current);
    };
  }, [active, bump, exit]);

  const value = useMemo<DadState>(
    () => ({
      active,
      hasPin,
      promptOpen,
      openPrompt: () => setPromptOpen(true),
      closePrompt: () => setPromptOpen(false),
      async setPin(pin) {
        await setSetting("pinHash", await hash(pin));
        setHasPin(true);
        setActive(true);
        setPromptOpen(false);
      },
      async tryPin(pin) {
        const ok = (await getSetting<string>("pinHash")) === (await hash(pin));
        if (ok) {
          setActive(true);
          setPromptOpen(false);
        }
        return ok;
      },
      exit,
      changePin() {
        setHasPin(false);
        setPromptOpen(true);
      },
      holdOpen(on) {
        held.current = on;
        if (!on) bump();
      },
    }),
    [active, hasPin, promptOpen, exit, bump],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDad(): DadState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDad outside DadProvider");
  return v;
}
