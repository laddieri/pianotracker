import { useEffect, useRef, useState } from "react";
import { getFile } from "./db";

/** Hold a screen wake lock while `on` is true; re-acquire after returning to the app. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState === "visible" && !cancelled) lock = await navigator.wakeLock.request("screen");
      } catch {
        /* denied (e.g. battery saver) — nothing to do */
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") acquire();
    };
    acquire();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

/** Object URL for a stored file blob, revoked on unmount. */
export function useStoredFileUrl(key: string | undefined): { url: string | null; loading: boolean } {
  const [state, setState] = useState<{ url: string | null; loading: boolean }>({ url: null, loading: !!key });
  useEffect(() => {
    if (!key) {
      setState({ url: null, loading: false });
      return;
    }
    let url: string | null = null;
    let cancelled = false;
    setState({ url: null, loading: true });
    getFile(key).then((f) => {
      if (cancelled) return;
      url = f ? URL.createObjectURL(f.blob) : null;
      setState({ url, loading: false });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);
  return state;
}

/** Long-press handler props (for the hidden Dad-mode entry). */
export function useLongPress(onLongPress: () => void, ms = 800) {
  const t = useRef<number | undefined>(undefined);
  const start = () => {
    window.clearTimeout(t.current);
    t.current = window.setTimeout(onLongPress, ms);
  };
  const cancel = () => window.clearTimeout(t.current);
  return {
    onPointerDown: start,
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** True while the media query matches (e.g. "(orientation: landscape)"). */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}
