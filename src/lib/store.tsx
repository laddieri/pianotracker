import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BookLocalState, ProgressMap, ProgressRecord } from "../types";
import * as store from "./db";
import { applyLearning, applySpeed, applyStar } from "./progress";
import { defaultCurrentBook } from "./books";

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
  setTrimMargins(on: boolean): Promise<void>;
  replaceProgress(records: ProgressRecord[]): Promise<void>;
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
  });
  const volumeSave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const reloadBooks = useCallback(async () => {
    const states = await store.getAllBookStates();
    setBookStates(Object.fromEntries(states.map((s) => [s.bookId, s])));
  }, []);

  useEffect(() => {
    (async () => {
      const [recs, main, warm, fs, vol, trim] = await Promise.all([
        store.getAllProgress(),
        store.getSetting<string>("mainBookId"),
        store.getSetting<string[]>("warmupItemIds"),
        store.getSetting<boolean>("autoFullscreen"),
        store.getSetting<number>("volume"),
        store.getSetting<boolean>("trimMargins"),
      ]);
      setProgress(Object.fromEntries(recs.map((r) => [r.itemId, r])));
      setSettings((s) => ({ currentBookId: main ?? s.currentBookId, warmupItemIds: warm ?? [], autoFullscreen: fs ?? true, volume: vol ?? 1, trimMargins: trim ?? true }));
      await reloadBooks();
      setReady(true);
    })();
  }, [reloadBooks]);

  const write = useCallback(async (rec: ProgressRecord | null) => {
    if (!rec) return;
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
      async setTrimMargins(on) {
        setSettings((s) => ({ ...s, trimMargins: on }));
        await store.setSetting("trimMargins", on);
      },
      setVolume(v) {
        const vol = Math.min(1, Math.max(0, v));
        setSettings((s) => ({ ...s, volume: vol }));
        // Dragging fires many changes; save once it settles.
        clearTimeout(volumeSave.current);
        volumeSave.current = setTimeout(() => void store.setSetting("volume", vol), 300);
      },
      async setCurrentBook(id) {
        setSettings((s) => ({ ...s, currentBookId: id }));
        await store.setSetting("mainBookId", id);
      },
      async replaceProgress(records) {
        await store.clearProgress();
        await store.putManyProgress(records);
        setProgress(Object.fromEntries(records.map((r) => [r.itemId, r])));
      },
      reloadBooks,
    }),
    [ready, progress, bookStates, settings, write, reloadBooks],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
