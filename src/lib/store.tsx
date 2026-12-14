import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BookLocalState, ProgressMap, ProgressRecord } from "../types";
import * as store from "./db";
import { applyLearning, applySpeed, applyStar, mergeRecord, restamp, sameProgress } from "./progress";
import { defaultCurrentBook } from "./books";
import { cleanTurns, type PageTurns } from "./turns";
import { cleanHands, isEmptyPosition, type HandPosition, type HandPositions } from "./hands";
import { DEFAULT_TIP_MINUTES, DEFAULT_TIPS_ON, TIP_INTERVALS, cleanTipsOn } from "./tips";

interface Settings {
  /** The book she's working through (Dad tools). Stored under the old key "mainBookId". */
  currentBookId: string;
  warmupItemIds: string[];
  /** Go full screen (hiding Chrome's toolbar and Android's bars) on the first tap. */
  autoFullscreen: boolean;
  /** Backing-track volume, 0–1. One setting for the whole app, not per song. */
  volume: number;
  /** Cut the white margins off the music pages so the notes are bigger. */
  trimMargins: boolean;
  /** A technique tip every this many minutes of practice (the bell on song pages); 0 = off. */
  tipsEveryMinutes: number;
  /** Which tips are on (IDs from src/lib/tips.ts), so she gets a few at a time. */
  tipsOn: string[];
  /** Where each song's pages turn in its backing track (Dad marks them). */
  pageTurns: PageTurns;
  /** Where her fingers start for each song (Dad enters them). */
  handPositions: HandPositions;
  /** The metronome's tempo, beats a minute. One setting for every song. */
  metronomeBpm: number;
  /** The metronome's own volume, 0–1 (the volume slider sets it while the metronome ticks). */
  metronomeVolume: number;
}

interface AppState {
  ready: boolean;
  progress: ProgressMap;
  bookStates: Record<string, BookLocalState>;
  settings: Settings;
  setLearning(itemId: string, learning: boolean): Promise<void>;
  setStar(itemId: string, starred: boolean): Promise<void>;
  setSpeed(itemId: string, speed: number): Promise<void>;
  setWarmup(ids: string[]): Promise<void>;
  setCurrentBook(id: string): Promise<void>;
  setAutoFullscreen(on: boolean): Promise<void>;
  setVolume(v: number): void;
  setMetronomeBpm(bpm: number): void;
  setMetronomeVolume(v: number): void;
  setTrimMargins(on: boolean): Promise<void>;
  setTipsEvery(minutes: number): Promise<void>;
  setTipsOn(ids: string[]): Promise<void>;
  /** Set (or with null, clear) a song's page turns. */
  setPageTurns(itemId: string, turns: number[] | null): Promise<void>;
  /** Restore page turns from a backup; replace=false keeps this tablet's where both have one. */
  importPageTurns(turns: PageTurns, replace: boolean): Promise<void>;
  /** Set (or with null or an empty position, clear) a song's hand position. */
  setHandPosition(itemId: string, pos: HandPosition | null): Promise<void>;
  /** Restore hand positions from a backup; replace=false keeps this tablet's where both have one. */
  importHandPositions(hands: HandPositions, replace: boolean): Promise<void>;
  /** Positions changed on another device (phone sync): set each, or with null clear it. */
  applyHandPositions(changes: Record<string, HandPosition | null>): Promise<void>;
  /**
   * Replace all progress. With asNewChange (reset, "Replace everything"), every item is saved as
   * a fresh change, so a synced phone takes it on instead of bringing the old ticks back.
   */
  replaceProgress(records: ProgressRecord[], opts?: { asNewChange?: boolean }): Promise<void>;
  /** Progress as of right now (not as of the last render), for sync. */
  progressNow(): ProgressMap;
  /** Merge records from the sync server; saves only what changed. Returns how many changed. */
  mergeRemote(records: ProgressRecord[]): Promise<number>;
  reloadBooks(): Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [bookStates, setBookStates] = useState<Record<string, BookLocalState>>({});
  const [settings, setSettings] = useState<Settings>({
    currentBookId: defaultCurrentBook()?.id ?? "",
    warmupItemIds: [],
    autoFullscreen: true,
    volume: 1,
    trimMargins: true,
    tipsEveryMinutes: DEFAULT_TIP_MINUTES,
    tipsOn: DEFAULT_TIPS_ON,
    pageTurns: {},
    handPositions: {},
    metronomeBpm: 80,
    metronomeVolume: 0.8,
  });
  const volumeSave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bpmSave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const metroVolSave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const turnsRef = useRef<PageTurns>({});
  turnsRef.current = settings.pageTurns;
  const saveTurns = useCallback(async (next: PageTurns) => {
    turnsRef.current = next;
    setSettings((s) => ({ ...s, pageTurns: next }));
    await store.setSetting("pageTurns", next);
  }, []);
  const handsRef = useRef<HandPositions>({});
  handsRef.current = settings.handPositions;
  const saveHands = useCallback(async (next: HandPositions) => {
    handsRef.current = next;
    setSettings((s) => ({ ...s, handPositions: next }));
    await store.setSetting("handPositions", next);
  }, []);

  const reloadBooks = useCallback(async () => {
    const states = await store.getAllBookStates();
    setBookStates(Object.fromEntries(states.map((s) => [s.bookId, s])));
  }, []);

  useEffect(() => {
    (async () => {
      const [recs, main, warm, fs, vol, trim, turns, hands, bpm, mvol, tips, tipsOn] = await Promise.all([
        store.getAllProgress(),
        store.getSetting<string>("mainBookId"),
        store.getSetting<string[]>("warmupItemIds"),
        store.getSetting<boolean>("autoFullscreen"),
        store.getSetting<number>("volume"),
        store.getSetting<boolean>("trimMargins"),
        store.getSetting<unknown>("pageTurns"),
        store.getSetting<unknown>("handPositions"),
        store.getSetting<number>("metronomeBpm"),
        store.getSetting<number>("metronomeVolume"),
        store.getSetting<number>("tipsEveryMinutes"),
        store.getSetting<unknown>("tipsOn"),
      ]);
      progressRef.current = Object.fromEntries(recs.map((r) => [r.itemId, r]));
      setProgress(progressRef.current);
      setSettings((s) => ({ currentBookId: main ?? s.currentBookId, warmupItemIds: warm ?? [], autoFullscreen: fs ?? true, volume: vol ?? 1, trimMargins: trim ?? true, pageTurns: cleanTurns(turns), handPositions: cleanHands(hands), metronomeBpm: typeof bpm === "number" && bpm >= 40 && bpm <= 208 ? bpm : 80, metronomeVolume: mvol ?? 0.8, tipsEveryMinutes: TIP_INTERVALS.includes(tips as number) ? (tips as number) : DEFAULT_TIP_MINUTES, tipsOn: cleanTipsOn(tipsOn) ?? DEFAULT_TIPS_ON }));
      await reloadBooks();
      setReady(true);
    })();
  }, [reloadBooks]);

  const write = useCallback(async (rec: ProgressRecord | null) => {
    if (!rec) return;
    progressRef.current = { ...progressRef.current, [rec.itemId]: rec };
    setProgress((p) => ({ ...p, [rec.itemId]: rec }));
    await store.putProgress(rec);
  }, []);

  const value = useMemo<AppState>(
    () => ({
      ready,
      progress,
      bookStates,
      settings,
      setLearning: (id, v) => write(applyLearning(id, v, progressRef.current[id])),
      setStar: (id, v) => write(applyStar(id, v, progressRef.current[id])),
      setSpeed: (id, v) => write(applySpeed(id, v, progressRef.current[id])),
      async setWarmup(ids) {
        setSettings((s) => ({ ...s, warmupItemIds: ids }));
        await store.setSetting("warmupItemIds", ids);
      },
      async setAutoFullscreen(on) {
        setSettings((s) => ({ ...s, autoFullscreen: on }));
        await store.setSetting("autoFullscreen", on);
        if (!on && document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      },
      async setTipsEvery(minutes) {
        setSettings((s) => ({ ...s, tipsEveryMinutes: minutes }));
        await store.setSetting("tipsEveryMinutes", minutes);
      },
      async setTipsOn(ids) {
        const clean = cleanTipsOn(ids) ?? [];
        setSettings((s) => ({ ...s, tipsOn: clean }));
        await store.setSetting("tipsOn", clean);
      },
      async setTrimMargins(on) {
        setSettings((s) => ({ ...s, trimMargins: on }));
        await store.setSetting("trimMargins", on);
      },
      async setPageTurns(itemId, turns) {
        const { [itemId]: _old, ...rest } = turnsRef.current;
        await saveTurns(turns && turns.length ? { ...rest, [itemId]: turns } : rest);
      },
      async importPageTurns(turns, replace) {
        const clean = cleanTurns(turns);
        await saveTurns(replace ? clean : { ...clean, ...turnsRef.current });
      },
      async setHandPosition(itemId, pos) {
        const { [itemId]: _old, ...rest } = handsRef.current;
        await saveHands(pos && !isEmptyPosition(pos) ? { ...rest, [itemId]: pos } : rest);
      },
      async importHandPositions(hands, replace) {
        const clean = cleanHands(hands);
        await saveHands(replace ? clean : { ...clean, ...handsRef.current });
      },
      async applyHandPositions(changes) {
        const next = { ...handsRef.current };
        for (const [id, p] of Object.entries(changes)) {
          if (p && !isEmptyPosition(p)) next[id] = { lh: [...p.lh], rh: [...p.rh] };
          else delete next[id];
        }
        await saveHands(next);
      },
      setVolume(v) {
        const vol = Math.min(1, Math.max(0, v));
        setSettings((s) => ({ ...s, volume: vol }));
        // Dragging fires many changes; save once it settles.
        clearTimeout(volumeSave.current);
        volumeSave.current = setTimeout(() => void store.setSetting("volume", vol), 300);
      },
      setMetronomeBpm(bpm) {
        setSettings((s) => ({ ...s, metronomeBpm: bpm }));
        // Dragging the weight fires many changes; save once it settles.
        clearTimeout(bpmSave.current);
        bpmSave.current = setTimeout(() => void store.setSetting("metronomeBpm", bpm), 300);
      },
      setMetronomeVolume(v) {
        const vol = Math.min(1, Math.max(0, v));
        setSettings((s) => ({ ...s, metronomeVolume: vol }));
        clearTimeout(metroVolSave.current);
        metroVolSave.current = setTimeout(() => void store.setSetting("metronomeVolume", vol), 300);
      },
      async setCurrentBook(id) {
        setSettings((s) => ({ ...s, currentBookId: id }));
        await store.setSetting("mainBookId", id);
      },
      async replaceProgress(records, opts) {
        let list = records;
        if (opts?.asNewChange) {
          const next = Object.fromEntries(records.map((r) => [r.itemId, r]));
          const ids = new Set([...Object.keys(progressRef.current), ...Object.keys(next)]);
          list = [...ids].map((id) => restamp(id, next[id]));
        }
        await store.clearProgress();
        await store.putManyProgress(list);
        const map = Object.fromEntries(list.map((r) => [r.itemId, r]));
        progressRef.current = map;
        setProgress(map);
      },
      progressNow: () => progressRef.current,
      async mergeRemote(records) {
        const cur = progressRef.current;
        const changed: ProgressRecord[] = [];
        for (const r of records) {
          const m = mergeRecord(cur[r.itemId], r)!;
          if (!sameProgress(cur[r.itemId], m)) changed.push(m);
        }
        if (!changed.length) return 0;
        const map = { ...cur, ...Object.fromEntries(changed.map((r) => [r.itemId, r])) };
        progressRef.current = map;
        setProgress(map);
        await store.putManyProgress(changed);
        return changed.length;
      },
      reloadBooks,
    }),
    [ready, progress, bookStates, settings, write, reloadBooks, saveTurns, saveHands],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
