import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BookLocalState, ProgressMap, ProgressRecord } from "../types";
import * as store from "./db";
import { applyLearning, applySpeed, applyStar } from "./progress";
import { defaultMainBook } from "./books";

interface Settings {
  mainBookId: string;
  warmupItemIds: string[];
  /** Go full screen (hiding Chrome's toolbar and Android's bars) on the first tap. */
  autoFullscreen: boolean;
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
  setMainBook(id: string): Promise<void>;
  setAutoFullscreen(on: boolean): Promise<void>;
  replaceProgress(records: ProgressRecord[]): Promise<void>;
  reloadBooks(): Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<ProgressMap>({});
  const [bookStates, setBookStates] = useState<Record<string, BookLocalState>>({});
  const [settings, setSettings] = useState<Settings>({
    mainBookId: defaultMainBook()?.id ?? "",
    warmupItemIds: [],
    autoFullscreen: true,
  });
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const reloadBooks = useCallback(async () => {
    const states = await store.getAllBookStates();
    setBookStates(Object.fromEntries(states.map((s) => [s.bookId, s])));
  }, []);

  useEffect(() => {
    (async () => {
      const [recs, main, warm, fs] = await Promise.all([
        store.getAllProgress(),
        store.getSetting<string>("mainBookId"),
        store.getSetting<string[]>("warmupItemIds"),
        store.getSetting<boolean>("autoFullscreen"),
      ]);
      setProgress(Object.fromEntries(recs.map((r) => [r.itemId, r])));
      setSettings((s) => ({ mainBookId: main ?? s.mainBookId, warmupItemIds: warm ?? [], autoFullscreen: fs ?? true }));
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
      async setMainBook(id) {
        setSettings((s) => ({ ...s, mainBookId: id }));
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
