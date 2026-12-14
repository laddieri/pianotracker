// Phone sync (SPEC §10), part 1: stars and "learning" ticks only. Book files never leave the
// tablet. The backend is a Supabase project (supabase/migrations): this file calls its
// database functions over HTTPS with the project's publishable key, and each device proves
// which family it belongs to with its own long random token (no accounts, no email).
import type { ProgressMap, ProgressRecord } from "../types";
import { fieldTimes, ms } from "./progress";
import { maxItems, type PracticeDay, type PracticeDays } from "./practice";
import { isValidPosition, type HandPosition, type HandPositions } from "./hands";

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") ?? "";
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) ?? "";

/** Was this build given a backend? Without one the app works exactly as before. */
export const syncConfigured = !!(URL_ && KEY);
/** The backend's address and public key (for Realtime). */
export const syncBackend = { url: URL_, key: KEY };

export type DeviceKind = "tablet" | "phone";

/** This device's link to the family, kept in IndexedDB (settings "syncDevice"). */
export interface SyncDevice {
  token: string;
  deviceId: string;
  kind: DeviceKind;
  linkedAt: string;
}

export interface DeviceInfo {
  id: string;
  kind: DeviceKind;
  label: string;
  created_at: string;
  last_seen_at: string;
  this: boolean;
}

/** One row of the server's progress table, as the functions send and return it. */
export interface ServerRow {
  item_id: string;
  learning: boolean;
  learning_at: string | null;
  starred: boolean;
  starred_at: string | null;
  star_at: string | null;
}

/** What this device last heard from the server, per item: field change times in ms. */
export type Snapshot = Record<string, { l: number; s: number }>;

export type SyncErrorKind = "offline" | "unlinked" | "bad-code" | "full" | "server";
export class SyncError extends Error {
  constructor(
    public kind: SyncErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Call one of the backend's functions (POST /rest/v1/rpc/<name>). keepalive lets a request made
 * as the app goes to the background finish after it's gone (up to 64 KB).
 */
export async function rpc<T>(name: string, args: Record<string, unknown>, opts?: { keepalive?: boolean }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: KEY,
        // A legacy (JWT) anon key also goes in Authorization; a publishable key must not.
        ...(KEY.startsWith("eyJ") ? { Authorization: `Bearer ${KEY}` } : {}),
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(20000),
      keepalive: !!opts?.keepalive,
    });
  } catch {
    throw new SyncError("offline", "No connection");
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const msg = String((body as { message?: string } | null)?.message ?? `HTTP ${res.status}`);
    if (msg.includes("unknown device")) throw new SyncError("unlinked", msg);
    if (msg.includes("bad code")) throw new SyncError("bad-code", msg);
    if (msg.includes("too many families")) throw new SyncError("full", msg);
    throw new SyncError(res.status >= 500 || res.status === 0 ? "offline" : "server", msg);
  }
  return body as T;
}

const iso = (t: string | null | undefined): string | undefined => (t ? new Date(t).toISOString() : undefined);

/** A local record as the server stores it (no speed: that stays on the tablet). */
export function toRow(r: ProgressRecord): ServerRow {
  const t = fieldTimes(r);
  return {
    item_id: r.itemId,
    learning: r.learning,
    learning_at: iso(t.learningAt) ?? null,
    starred: r.starred,
    starred_at: r.starred ? (iso(r.starredAt) ?? null) : null,
    star_at: iso(t.starAt) ?? null,
  };
}

/** A server row as a local record, ready for mergeRecord. */
export function fromRow(row: ServerRow): ProgressRecord {
  const learningAt = iso(row.learning_at);
  const starAt = iso(row.star_at);
  const starredAt = row.starred ? iso(row.starred_at) : undefined;
  const dadLast = ms(starAt) >= ms(learningAt) && !!starAt;
  return {
    itemId: row.item_id,
    learning: row.learning,
    ...(learningAt ? { learningAt } : {}),
    starred: row.starred,
    ...(starredAt ? { starredAt } : {}),
    ...(starAt ? { starAt } : {}),
    updatedAt: (dadLast ? starAt : learningAt) ?? new Date(0).toISOString(),
    updatedBy: dadLast ? "dad" : "child",
  };
}

export function snapshotOf(rows: ServerRow[]): Snapshot {
  return Object.fromEntries(rows.map((r) => [r.item_id, { l: ms(r.learning_at), s: ms(r.star_at) }]));
}

/**
 * Local records with a change the server hasn't seen yet. With an empty snapshot (the first
 * sync) that is every record, which is how the tablet's existing progress gets uploaded.
 */
export function changesToPush(local: ProgressMap, snap: Snapshot): ProgressRecord[] {
  return Object.values(local).filter((r) => {
    const t = fieldTimes(r);
    const s = snap[r.itemId];
    return ms(t.learningAt) > (s?.l ?? 0) || ms(t.starAt) > (s?.s ?? 0);
  });
}

export function isSnapshot(x: unknown): x is Snapshot {
  return !!x && typeof x === "object" && Object.values(x).every((v) => v && typeof v.l === "number" && typeof v.s === "number");
}

export function isDevice(x: unknown): x is SyncDevice {
  const d = x as SyncDevice;
  return !!d && typeof d.token === "string" && typeof d.deviceId === "string" && (d.kind === "tablet" || d.kind === "phone");
}

// ---------- practice days (part 2) ----------

/** One day of the server's practice table. */
export interface PracticeRow {
  date: string;
  seconds: number;
  goal_minutes: number;
  met: boolean;
  items: Record<string, number>;
  updated_at?: string;
}

/** What the server is known to hold for each day (it only ever grows). */
export type PracticeSnapshot = Record<string, { s: number; m: boolean; i: Record<string, number> }>;

/** A local day as the server stores it ("listened" stays on the tablet). */
export function toPracticeRow(d: PracticeDay): PracticeRow {
  return {
    date: d.date,
    seconds: Math.round(d.seconds),
    goal_minutes: d.goalMinutes,
    met: d.met,
    items: Object.fromEntries(Object.entries(d.items ?? {}).map(([k, v]) => [k, Math.round(v)])),
  };
}

export function fromPracticeRow(r: PracticeRow): PracticeDay {
  const items = r.items && Object.keys(r.items).length ? r.items : undefined;
  return {
    date: r.date,
    seconds: r.seconds,
    goalMinutes: r.goal_minutes,
    met: r.met,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date(0).toISOString(),
    ...(items ? { items } : {}),
  };
}

/**
 * Add what the server now holds: the days it returned, and the days just sent (it keeps the
 * larger of each count, so it holds at least those, even ones too old to come back).
 */
export function notePractice(snap: PracticeSnapshot, rows: PracticeRow[]): PracticeSnapshot {
  const out = { ...snap };
  for (const r of rows) {
    const cur = out[r.date];
    out[r.date] = {
      s: Math.max(cur?.s ?? 0, r.seconds),
      m: !!cur?.m || r.met,
      i: maxItems(cur?.i, r.items) ?? {},
    };
  }
  return out;
}

/** Local days holding more than the server is known to have: more time, a met goal, or more on a song. */
export function practiceToPush(days: PracticeDays, snap: PracticeSnapshot): PracticeDay[] {
  return Object.values(days).filter((d) => {
    const s = snap[d.date];
    if (!s) return d.seconds > 0 || d.met;
    return (
      Math.round(d.seconds) > s.s ||
      (d.met && !s.m) ||
      Object.entries(d.items ?? {}).some(([k, v]) => Math.round(v) > (s.i[k] ?? 0))
    );
  });
}

export function isPracticeSnapshot(x: unknown): x is PracticeSnapshot {
  return (
    !!x &&
    typeof x === "object" &&
    Object.values(x).every((v) => v && typeof v.s === "number" && typeof v.m === "boolean" && !!v.i && typeof v.i === "object")
  );
}

/** "ABCDEFGH" → "ABCD-EFGH", easier to read out and type. */
export function formatCode(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/** "just now", "3 min ago", "2 h ago", or a date. */
export function ago(t: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

// ---------- settings (part 3) ----------

/** The tablet settings Dad can change from his phone. */
export interface SettingValues {
  currentBook: string;
  goalMinutes: number;
  lockTracks: boolean;
  /** Technique tips: minutes of practice between tips (0 = off). */
  tipEvery: number;
  /** Technique tips that are on (tip IDs). */
  tipsOn: string[];
}
export type SettingKey = keyof SettingValues;
export const SETTING_KEYS: SettingKey[] = ["currentBook", "goalMinutes", "lockTracks", "tipEvery", "tipsOn"];

/** Same value? (tipsOn is a list, the rest are plain values.) */
export const sameSetting = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * This device's settings, each with when it was last changed (here, or on another device and
 * taken from the server), in ms. -1: a value from before sync that nobody has changed since.
 * Kept in IndexedDB (settings "settingsTimes").
 */
export type LocalSettings = Partial<Record<SettingKey, { v: SettingValues[SettingKey]; t: number }>>;
/** When the server's copy of each setting last changed, as this device last heard (ms). */
export type SettingsSnapshot = Partial<Record<SettingKey, number>>;

export interface SettingRow {
  key: SettingKey;
  value: unknown;
  changed_at: string;
}

const validSetting = (k: SettingKey, v: unknown) => {
  switch (k) {
    case "currentBook":
      return typeof v === "string" && /^[a-z0-9-]{1,60}$/.test(v);
    case "goalMinutes":
      return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 180;
    case "lockTracks":
      return typeof v === "boolean";
    case "tipEvery":
      return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 60;
    case "tipsOn":
      return (
        Array.isArray(v) &&
        v.length <= 100 &&
        v.every((x) => typeof x === "string" && /^[a-z0-9-]{1,40}$/.test(x)) &&
        new Set(v).size === v.length
      );
  }
};

/**
 * Note this device's current values. A value that differs from the one noted was changed here
 * just now; a setting seen for the first time is "from before sync" (-1). Null: nothing new.
 */
export function noteLocalSettings(local: LocalSettings, values: SettingValues, now = Date.now()): LocalSettings | null {
  let out: LocalSettings | null = null;
  for (const k of SETTING_KEYS) {
    const cur = local[k];
    if (cur && sameSetting(cur.v, values[k])) continue;
    out ??= { ...local };
    out[k] = { v: values[k], t: cur ? now : -1 };
  }
  return out;
}

/**
 * Settings to send: changed here since the server last said. A tablet also sends its settings
 * from before sync (as changed at the epoch, so any real change beats them) while the server has
 * none; a phone never does, so its defaults can't overwrite the tablet's.
 */
export function settingsToPush(local: LocalSettings, snap: SettingsSnapshot, kind: DeviceKind): SettingRow[] {
  return SETTING_KEYS.flatMap((k) => {
    const l = local[k];
    if (!l) return [];
    const send = l.t < 0 ? kind === "tablet" && snap[k] === undefined : l.t > (snap[k] ?? -Infinity);
    return send ? [{ key: k, value: l.v, changed_at: new Date(Math.max(0, l.t)).toISOString() }] : [];
  });
}

/** Take the server's settings that are newer than this device's: the new notes, and what to change here. */
export function takeSettings(local: LocalSettings, rows: SettingRow[]): { local: LocalSettings; apply: Partial<SettingValues> } {
  const out = { ...local };
  const apply: Partial<SettingValues> = {};
  for (const r of rows) {
    if (!SETTING_KEYS.includes(r.key) || !validSetting(r.key, r.value)) continue;
    const t = ms(r.changed_at);
    const cur = out[r.key];
    if (cur && t <= cur.t) continue;
    out[r.key] = { v: r.value as SettingValues[SettingKey], t };
    if (!cur || !sameSetting(cur.v, r.value)) (apply as Record<string, unknown>)[r.key] = r.value;
  }
  return { local: out, apply };
}

export function settingsSnapshotOf(rows: SettingRow[]): SettingsSnapshot {
  return Object.fromEntries(rows.filter((r) => SETTING_KEYS.includes(r.key)).map((r) => [r.key, ms(r.changed_at)]));
}

export function isLocalSettings(x: unknown): x is LocalSettings {
  return (
    !!x &&
    typeof x === "object" &&
    Object.entries(x).every(([k, v]) => SETTING_KEYS.includes(k as SettingKey) && v && typeof v.t === "number" && "v" in v)
  );
}

export function isSettingsSnapshot(x: unknown): x is SettingsSnapshot {
  return !!x && typeof x === "object" && Object.values(x).every((v) => typeof v === "number");
}

/** The family's Realtime channel name for pokes (from sync_settings). */
export const pokeTopic = (channel: string) => `pianotracker-${channel}`;

// ---------- hand positions (part 4) ----------

/**
 * Per song: this device's hand position (null: none, or cleared) and when it last changed (here,
 * or on another device and taken from the server), in ms. -1: a position from before sync that
 * nobody has changed since. Kept in IndexedDB (settings "handsTimes").
 */
export type LocalHands = Record<string, { v: HandPosition | null; t: number }>;
/** When the server's copy of each song's position last changed, as this device last heard (ms). */
export type HandsSnapshot = Record<string, number>;

export interface HandRow {
  item_id: string;
  position: HandPosition | null;
  changed_at: string;
}

const handKey = (p: HandPosition | null | undefined) => (p ? JSON.stringify([p.lh, p.rh]) : "");
export const samePosition = (a: HandPosition | null | undefined, b: HandPosition | null | undefined) => handKey(a) === handKey(b);

/**
 * Note this device's current positions. `local` null: never noted before, so every position
 * here is "from before sync" (-1); after that, a position that differs from the one noted
 * (set, changed or cleared) was changed here just now. Null: nothing new.
 */
export function noteLocalHands(local: LocalHands | null, hands: HandPositions, now = Date.now()): LocalHands | null {
  const first = local === null;
  const base = local ?? {};
  let out: LocalHands | null = first ? { ...base } : null;
  for (const id of new Set([...Object.keys(base), ...Object.keys(hands)])) {
    const v = hands[id] ?? null;
    const cur = base[id];
    if (cur ? samePosition(cur.v, v) : v === null) continue;
    out ??= { ...base };
    out[id] = { v, t: first ? -1 : now };
  }
  return out;
}

/**
 * Positions to send: changed here since the server last said. A tablet also sends its positions
 * from before sync (as changed at the epoch, so any real change beats them) for songs the server
 * has none for; a phone has none from before sync.
 */
export function handsToPush(local: LocalHands, snap: HandsSnapshot, kind: DeviceKind): HandRow[] {
  return Object.entries(local).flatMap(([id, l]) => {
    const send = l.t < 0 ? kind === "tablet" && l.v !== null && snap[id] === undefined : l.t > (snap[id] ?? -Infinity);
    return send ? [{ item_id: id, position: l.v, changed_at: new Date(Math.max(0, l.t)).toISOString() }] : [];
  });
}

/** Take the server's positions that are newer than this device's: the new notes, and what to change here. */
export function takeHands(local: LocalHands, rows: HandRow[]): { local: LocalHands; apply: Record<string, HandPosition | null> } {
  const out = { ...local };
  const apply: Record<string, HandPosition | null> = {};
  for (const r of rows) {
    const v = r.position ?? null;
    if (typeof r.item_id !== "string" || (v !== null && !isValidPosition(v))) continue;
    const t = ms(r.changed_at);
    const cur = out[r.item_id];
    if (cur && t <= cur.t) continue;
    out[r.item_id] = { v, t };
    if (!samePosition(cur?.v, v)) apply[r.item_id] = v;
  }
  return { local: out, apply };
}

export const handsSnapshotOf = (rows: HandRow[]): HandsSnapshot => Object.fromEntries(rows.map((r) => [r.item_id, ms(r.changed_at)]));

export function isLocalHands(x: unknown): x is LocalHands {
  return (
    !!x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.values(x).every((e) => e && typeof e.t === "number" && (e.v === null || isValidPosition(e.v)))
  );
}

export function isHandsSnapshot(x: unknown): x is HandsSnapshot {
  return !!x && typeof x === "object" && !Array.isArray(x) && Object.values(x).every((v) => typeof v === "number");
}
