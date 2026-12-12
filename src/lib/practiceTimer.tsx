import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as store from "./db";
import { useDad } from "./dad";
import { addPractice, dayKey, mergeDays, metDayCount, streak, type PracticeDay, type PracticeDays } from "./practice";

/** No tap and no backing track for this long: she has probably wandered off, so stop counting. */
export const IDLE_MS = 5 * 60 * 1000;
const SAVE_EVERY_S = 15;

interface PracticeState {
  goalMinutes: number; // 0 = no goal
  today: string;
  todaySeconds: number;
  todayMet: boolean;
  days: PracticeDays;
  streak: number;
  metDays: number;
  /** True for a few seconds after today's goal is reached, for the "Goal met!" banner. */
  justMet: boolean;
  setGoal(minutes: number): Promise<void>;
  importDays(days: PracticeDay[]): Promise<void>;
}

const StateCtx = createContext<PracticeState | null>(null);
// Kept separate (and stable) so the item screen doesn't re-render every second.
const ActiveCtx = createContext<(on: boolean) => void>(() => {});

/**
 * Counts practice time: seconds spent on a song's page while the app is on screen, outside Dad
 * mode, and while she's still there (a tap or the backing track playing in the last 5 minutes).
 */
export function PracticeProvider({ children }: { children: ReactNode }) {
  const dad = useDad();
  const [goalMinutes, setGoalMinutes] = useState(0);
  const [days, setDays] = useState<PracticeDays>({});
  const [today, setToday] = useState(dayKey());
  const [justMet, setJustMet] = useState(false);

  const daysRef = useRef(days);
  const goalRef = useRef(goalMinutes);
  goalRef.current = goalMinutes;
  const dadRef = useRef(dad.active);
  dadRef.current = dad.active;
  const active = useRef(0);
  const lastActivity = useRef(Date.now());
  const dirty = useRef(new Set<string>());
  const sinceSave = useRef(0);
  const loaded = useRef(false);
  const metTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const save = () => {
    if (!dirty.current.size) return;
    const list = [...dirty.current].map((k) => daysRef.current[k]).filter(Boolean);
    dirty.current.clear();
    sinceSave.current = 0;
    void store.putPracticeDays(list);
  };
  const commit = (next: PracticeDays, key: string) => {
    daysRef.current = next;
    dirty.current.add(key);
    setDays(next);
  };

  useEffect(() => {
    (async () => {
      const [list, goal] = await Promise.all([store.getAllPracticeDays(), store.getSetting<number>("practiceGoalMinutes")]);
      // Keep anything counted while loading.
      daysRef.current = mergeDays(Object.fromEntries(list.map((d) => [d.date, d])), Object.values(daysRef.current));
      setDays(daysRef.current);
      setGoalMinutes(goal ?? 0);
      loaded.current = true;
    })();
  }, []);

  useEffect(() => {
    const touch = () => (lastActivity.current = Date.now());
    const hidden = () => document.visibilityState === "hidden" && save();
    window.addEventListener("pointerdown", touch, true);
    window.addEventListener("keydown", touch, true);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", save);

    const tick = setInterval(() => {
      const key = dayKey();
      setToday((t) => (t === key ? t : key));
      if (!active.current || dadRef.current || document.visibilityState !== "visible") return;
      const playing = Array.from(document.querySelectorAll("audio")).some((a) => !a.paused);
      if (playing) lastActivity.current = Date.now();
      else if (Date.now() - lastActivity.current > IDLE_MS) return;

      const before = daysRef.current[key];
      const after = addPractice(before, key, 1, goalRef.current);
      commit({ ...daysRef.current, [key]: after }, key);
      if (after.met && !before?.met) {
        setJustMet(true);
        clearTimeout(metTimer.current);
        metTimer.current = setTimeout(() => setJustMet(false), 6000);
        save();
      } else if (loaded.current && ++sinceSave.current >= SAVE_EVERY_S) save();
    }, 1000);

    return () => {
      clearInterval(tick);
      window.removeEventListener("pointerdown", touch, true);
      window.removeEventListener("keydown", touch, true);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", save);
      save();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setActive = useMemo(
    () => (on: boolean) => {
      active.current = Math.max(0, active.current + (on ? 1 : -1));
      if (on) lastActivity.current = Date.now();
      else save();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const todayDay = days[today];
  const value = useMemo<PracticeState>(
    () => ({
      goalMinutes,
      today,
      todaySeconds: todayDay?.seconds ?? 0,
      todayMet: !!todayDay?.met,
      days,
      streak: streak(days, today),
      metDays: metDayCount(days),
      justMet,
      async setGoal(minutes) {
        const m = Math.max(0, Math.min(180, Math.round(minutes)));
        setGoalMinutes(m);
        goalRef.current = m;
        await store.setSetting("practiceGoalMinutes", m);
        // A lower goal may already be met today.
        const key = dayKey();
        const cur = daysRef.current[key];
        if (cur) {
          commit({ ...daysRef.current, [key]: addPractice(cur, key, 0, m) }, key);
          save();
        }
      },
      async importDays(list) {
        const next = mergeDays(daysRef.current, list);
        daysRef.current = next;
        setDays(next);
        await store.putPracticeDays(Object.values(next));
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goalMinutes, today, todayDay, days, justMet],
  );

  return (
    <ActiveCtx.Provider value={setActive}>
      <StateCtx.Provider value={value}>{children}</StateCtx.Provider>
    </ActiveCtx.Provider>
  );
}

export function usePractice(): PracticeState {
  const v = useContext(StateCtx);
  if (!v) throw new Error("usePractice outside PracticeProvider");
  return v;
}

/** Count practice time while the calling screen is shown. */
export function usePracticeTime() {
  const setActive = useContext(ActiveCtx);
  useEffect(() => {
    setActive(true);
    return () => setActive(false);
  }, [setActive]);
}
