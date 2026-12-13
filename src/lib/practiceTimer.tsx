import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as store from "./db";
import { useDad } from "./dad";
import { useApp } from "./store";
import { currentBook } from "./books";
import {
  addListen,
  addPractice,
  dayKey,
  mergeDays,
  metDayCount,
  sameDay,
  oneListenItemIds,
  streak,
  type PracticeDay,
  type PracticeDays,
} from "./practice";

/** No tap and no backing track for this long: she has probably wandered off, so stop counting. */
export const IDLE_MS = 5 * 60 * 1000;
const SAVE_EVERY_S = 15;
/** Share of the daily goal she practises on her own before the backing tracks unlock. */
export const UNLOCK_SHARE = 0.5;

interface PracticeState {
  /** The goal and the lock switch have been read from storage. */
  loaded: boolean;
  goalMinutes: number; // 0 = no goal
  today: string;
  todaySeconds: number;
  todayMet: boolean;
  days: PracticeDays;
  streak: number;
  metDays: number;
  /** True for a few seconds after today's goal is reached, for the "Goal met!" banner. */
  justMet: boolean;
  /** Dad's switch: keep the backing tracks locked until UNLOCK_SHARE of the goal is done. */
  lockTracks: boolean;
  /** Seconds still to practise today before the tracks unlock (0 = unlocked, or no lock). */
  lockedForSeconds: number;
  setGoal(minutes: number): Promise<void>;
  setLockTracks(on: boolean): Promise<void>;
  /** The song whose one listen is playing right now (not saved: leaving the song ends it). */
  listeningId: string | null;
  startListen(itemId: string): void;
  endListen(itemId: string): void;
  /** Merge in days from a backup or the sync server; saves only days that changed. */
  importDays(days: PracticeDay[]): Promise<number>;
  /** Practice days as of right now (not as of the last render), for sync. */
  daysNow(): PracticeDays;
}

const StateCtx = createContext<PracticeState | null>(null);
// Kept separate (and stable) so the item screen doesn't re-render every second.
const ActiveCtx = createContext<(itemId: string, on: boolean) => void>(() => {});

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
  const [lockTracks, setLockTracksState] = useState(true);
  const [listeningId, setListeningId] = useState<string | null>(null);
  const [isLoaded, setLoaded] = useState(false);

  const daysRef = useRef(days);
  const goalRef = useRef(goalMinutes);
  goalRef.current = goalMinutes;
  const dadRef = useRef(dad.active);
  dadRef.current = dad.active;
  /** Song screens showing now, most recent last (its song gets the time). */
  const active = useRef<string[]>([]);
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
      const [list, goal, lock] = await Promise.all([
        store.getAllPracticeDays(),
        store.getSetting<number>("practiceGoalMinutes"),
        store.getSetting<boolean>("lockTracksUntilHalf"),
      ]);
      setLockTracksState(lock ?? true);
      // Keep anything counted while loading.
      daysRef.current = mergeDays(Object.fromEntries(list.map((d) => [d.date, d])), Object.values(daysRef.current));
      setDays(daysRef.current);
      setGoalMinutes(goal ?? 0);
      loaded.current = true;
      setLoaded(true);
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
      const itemId = active.current[active.current.length - 1];
      if (!itemId || dadRef.current || document.visibilityState !== "visible") return;
      const playing = Array.from(document.querySelectorAll("audio")).some((a) => !a.paused);
      if (playing) lastActivity.current = Date.now();
      else if (Date.now() - lastActivity.current > IDLE_MS) return;

      const before = daysRef.current[key];
      const after = addPractice(before, key, 1, goalRef.current, new Date(), itemId);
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
    () => (itemId: string, on: boolean) => {
      const i = active.current.lastIndexOf(itemId);
      if (on) {
        active.current = [...active.current, itemId];
        lastActivity.current = Date.now();
      } else {
        if (i >= 0) active.current = active.current.filter((_, j) => j !== i);
        save();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Stable, so effects that depend on them (TrackBar's "leaving the song ends the listen") don't re-run every tick.
  const startListen = useCallback((itemId: string) => {
    const key = dayKey();
    commit({ ...daysRef.current, [key]: addListen(daysRef.current[key], key, itemId, goalRef.current) }, key);
    save();
    setListeningId(itemId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const endListen = useCallback((itemId: string) => setListeningId((cur) => (cur === itemId ? null : cur)), []);

  const todayDay = days[today];
  const todaySeconds = todayDay?.seconds ?? 0;
  const lockedForSeconds =
    lockTracks && goalMinutes > 0 ? Math.max(0, Math.ceil(goalMinutes * 60 * UNLOCK_SHARE - todaySeconds)) : 0;
  const value = useMemo<PracticeState>(
    () => ({
      goalMinutes,
      today,
      todaySeconds,
      todayMet: !!todayDay?.met,
      days,
      streak: streak(days, today),
      metDays: metDayCount(days),
      justMet,
      lockTracks,
      loaded: isLoaded,
      lockedForSeconds,
      listeningId,
      startListen,
      endListen,
      async setLockTracks(on) {
        setLockTracksState(on);
        await store.setSetting("lockTracksUntilHalf", on);
      },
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
        const cur = daysRef.current;
        const next = mergeDays(cur, list);
        const changed = Object.values(next).filter((d) => !sameDay(cur[d.date], d));
        if (!changed.length) return 0;
        daysRef.current = next;
        setDays(next);
        await store.putPracticeDays(changed);
        return changed.length;
      },
      daysNow: () => daysRef.current,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [goalMinutes, today, todayDay, days, justMet, lockTracks, listeningId, isLoaded],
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

/** Count practice time, for this song, while the calling screen is shown. */
export function usePracticeTime(itemId: string) {
  const setActive = useContext(ActiveCtx);
  useEffect(() => {
    setActive(itemId, true);
    return () => setActive(itemId, false);
  }, [setActive, itemId]);
}

export type TrackAccess =
  /** Playable as much as she likes (half the goal done, no goal, lock off, or Dad mode). */
  | { state: "open"; lockedFor: 0 }
  /** Still locked, but this song (in the unit she's working on) has its one listen left today. */
  | { state: "free"; lockedFor: number }
  /** Her one listen for this song is playing (or paused) now. */
  | { state: "listening"; lockedFor: number }
  /** Locked until half the goal is done. `used`: this song's one listen is gone for today. */
  | { state: "locked"; lockedFor: number; used: boolean };

/** Whether she can play this song's backing track right now. */
export function useTrackAccess(itemId: string): TrackAccess {
  const p = usePractice();
  const dad = useDad();
  const { progress, settings } = useApp();
  const lockedFor = dad.active ? 0 : p.lockedForSeconds;
  if (lockedFor <= 0) return { state: "open", lockedFor: 0 };
  if (p.listeningId === itemId) return { state: "listening", lockedFor };
  const eligible = oneListenItemIds(currentBook(settings.currentBookId), progress).has(itemId);
  const used = !!p.days[p.today]?.listened?.includes(itemId);
  if (eligible && !used) return { state: "free", lockedFor };
  return { state: "locked", lockedFor, used: eligible && used };
}
