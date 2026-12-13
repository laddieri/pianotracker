import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getSetting, setSetting } from "./db";
import { useApp } from "./store";
import { usePractice } from "./practiceTimer";
import {
  changesToPush,
  fromPracticeRow,
  fromRow,
  isDevice,
  isPracticeSnapshot,
  isSnapshot,
  notePractice,
  practiceToPush,
  rpc,
  snapshotOf,
  SyncError,
  syncConfigured,
  toPracticeRow,
  toRow,
  type DeviceInfo,
  type PracticeRow,
  type PracticeSnapshot,
  type DeviceKind,
  type ServerRow,
  type Snapshot,
  type SyncDevice,
} from "./sync";

/** While the app is on screen, check for new stars this often. */
export const SYNC_EVERY_MS = 60 * 1000;
/** After a tick or a star here, wait this long (more changes may follow), then send it. */
const PUSH_DELAY_MS = 1500;

export type SyncStatus = "off" | "idle" | "syncing" | "offline" | "error";

interface SyncState {
  configured: boolean;
  loaded: boolean;
  /** "phone": this device shows Dad's star list instead of the books (Dad tools switch). */
  mode: DeviceKind;
  device: SyncDevice | null;
  status: SyncStatus;
  lastSyncedAt: number | null;
  /** Why the last sync failed, or that this device was unlinked from another one. */
  message: string | null;
  setMode(m: DeviceKind): Promise<void>;
  /** Start a family with this device as its first member (uploads this device's progress). */
  startFamily(): Promise<void>;
  /** Link to a family with a code shown on one of its devices. */
  joinWithCode(code: string): Promise<void>;
  makeCode(): Promise<{ code: string; expiresAt: number }>;
  listDevices(): Promise<DeviceInfo[]>;
  /** Unlink a device (this one included). Progress on every device stays as it is. */
  removeDevice(id: string): Promise<void>;
  syncNow(opts?: { keepalive?: boolean }): Promise<void>;
}

const Ctx = createContext<SyncState | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const [loaded, setLoaded] = useState(false);
  const [mode, setModeState] = useState<DeviceKind>("tablet");
  const [device, setDevice] = useState<SyncDevice | null>(null);
  const [status, setStatus] = useState<SyncStatus>(syncConfigured ? "idle" : "off");
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const deviceRef = useRef<SyncDevice | null>(null);
  const snapRef = useRef<Snapshot>({});
  const practiceSnapRef = useRef<PracticeSnapshot>({});
  const practice = usePractice();
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  const running = useRef(false);
  const again = useRef(false);
  const appRef = useRef(app);
  appRef.current = app;

  useEffect(() => {
    (async () => {
      const [m, d, s, ps] = await Promise.all([
        getSetting<string>("deviceMode"),
        getSetting<unknown>("syncDevice"),
        getSetting<unknown>("syncSnapshot"),
        getSetting<unknown>("practiceSnapshot"),
      ]);
      setModeState(m === "phone" ? "phone" : "tablet");
      if (syncConfigured && isDevice(d)) {
        deviceRef.current = d;
        setDevice(d);
      }
      snapRef.current = isSnapshot(s) ? s : {};
      practiceSnapRef.current = isPracticeSnapshot(ps) ? ps : {};
      setLoaded(true);
    })();
  }, []);

  const forget = useCallback(async (why: string | null) => {
    deviceRef.current = null;
    snapRef.current = {};
    practiceSnapRef.current = {};
    setDevice(null);
    setStatus("idle");
    setLastSyncedAt(null);
    setMessage(why);
    await Promise.all([setSetting("syncDevice", null), setSetting("syncSnapshot", {}), setSetting("practiceSnapshot", {})]);
  }, []);

  const fail = useCallback(
    async (e: unknown) => {
      if (e instanceof SyncError && e.kind === "unlinked") {
        await forget("This device was unlinked, so it no longer syncs. Its stars and ticks are still here.");
      } else if (e instanceof SyncError && e.kind === "offline") {
        setStatus("offline");
      } else {
        setStatus("error");
        setMessage((e as Error).message);
      }
    },
    [forget],
  );

  const syncNow = useCallback(async (opts?: { keepalive?: boolean }) => {
    const d = deviceRef.current;
    if (!d || !appRef.current.ready) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setStatus("syncing");
    try {
      do {
        again.current = false;
        const progressStep = async () => {
          const changes = changesToPush(appRef.current.progressNow(), snapRef.current);
          const rows = (await rpc<ServerRow[]>("sync_progress", { p_token: d.token, p_changes: changes.map(toRow) }, opts)) ?? [];
          if (deviceRef.current !== d) return false; // unlinked meanwhile
          await appRef.current.mergeRemote(rows.map(fromRow));
          snapRef.current = snapshotOf(rows);
          await setSetting("syncSnapshot", snapRef.current);
          return true;
        };
        // Practice time: the tablet sends its newer days; every device gets the family's days.
        const practiceStep = async () => {
          const sent = practiceToPush(practiceRef.current.daysNow(), practiceSnapRef.current).map(toPracticeRow);
          const days = (await rpc<PracticeRow[]>("sync_practice", { p_token: d.token, p_days: sent }, opts)) ?? [];
          if (deviceRef.current !== d) return false;
          await practiceRef.current.importDays(days.map(fromPracticeRow));
          practiceSnapRef.current = notePractice(notePractice(practiceSnapRef.current, sent), days);
          await setSetting("practiceSnapshot", practiceSnapRef.current);
          return true;
        };
        // Going to the background, practice first: the page may be frozen before a second request.
        const steps = opts?.keepalive ? [practiceStep, progressStep] : [progressStep, practiceStep];
        for (const step of steps) if (!(await step())) return;
      } while (again.current);
      setStatus("idle");
      setMessage(null);
      setLastSyncedAt(Date.now());
    } catch (e) {
      await fail(e);
    } finally {
      running.current = false;
    }
  }, [fail]);

  // Sync when linked and loaded, when the app comes back on screen or online, and every minute.
  useEffect(() => {
    if (!device || !app.ready) return;
    syncNow();
    // Going to the background: send the last minutes of practice (keepalive lets it finish).
    const onVisible = () => (document.visibilityState === "visible" ? syncNow() : syncNow({ keepalive: true }));
    const timer = window.setInterval(() => document.visibilityState === "visible" && syncNow(), SYNC_EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
    const onFocus = () => syncNow();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [device, app.ready, syncNow]);

  // A tick or star made here: send it soon.
  useEffect(() => {
    if (!deviceRef.current || !app.ready) return;
    if (!changesToPush(app.progress, snapRef.current).length) return;
    const t = window.setTimeout(() => syncNow(), PUSH_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [app.progress, app.ready, syncNow]);

  const link = useCallback(async (r: { token: string; device_id: string }, kind: DeviceKind) => {
    const d: SyncDevice = { token: r.token, deviceId: r.device_id, kind, linkedAt: new Date().toISOString() };
    snapRef.current = {};
    practiceSnapRef.current = {};
    await Promise.all([setSetting("syncDevice", d), setSetting("syncSnapshot", {}), setSetting("practiceSnapshot", {})]);
    deviceRef.current = d;
    setMessage(null);
    setDevice(d); // the effect above runs the first sync, which uploads this device's progress
  }, []);

  const value = useMemo<SyncState>(
    () => ({
      configured: syncConfigured,
      loaded,
      mode,
      device,
      status,
      lastSyncedAt,
      message,
      async setMode(m) {
        setModeState(m);
        await setSetting("deviceMode", m);
      },
      async startFamily() {
        await link(await rpc("create_family", { p_kind: mode, p_label: "" }), mode);
      },
      async joinWithCode(code) {
        await link(await rpc("redeem_pairing_code", { p_code: code, p_kind: mode, p_label: "" }), mode);
      },
      async makeCode() {
        if (!deviceRef.current) throw new Error("Not linked");
        try {
          const r = await rpc<{ code: string; expires_at: string }>("create_pairing_code", { p_token: deviceRef.current.token });
          return { code: r.code, expiresAt: Date.parse(r.expires_at) };
        } catch (e) {
          await fail(e);
          throw e;
        }
      },
      async listDevices() {
        if (!deviceRef.current) return [];
        try {
          return (await rpc<DeviceInfo[]>("list_devices", { p_token: deviceRef.current.token })) ?? [];
        } catch (e) {
          await fail(e);
          throw e;
        }
      },
      async removeDevice(id) {
        const d = deviceRef.current;
        if (!d) return;
        try {
          await rpc("remove_device", { p_token: d.token, p_device_id: id });
        } catch (e) {
          if (!(e instanceof SyncError && e.kind === "unlinked")) throw e;
        }
        if (id === d.deviceId) await forget(null);
      },
      syncNow,
    }),
    [loaded, mode, device, status, lastSyncedAt, message, link, fail, forget, syncNow],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSync(): SyncState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSync outside SyncProvider");
  return v;
}
