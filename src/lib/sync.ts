// Phone sync (SPEC §10), part 1: stars and "learning" ticks only. Book files never leave the
// tablet. The backend is a Supabase project (supabase/migrations): this file calls its
// database functions over HTTPS with the project's publishable key, and each device proves
// which family it belongs to with its own long random token (no accounts, no email).
import type { ProgressMap, ProgressRecord } from "../types";
import { fieldTimes, ms } from "./progress";

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") ?? "";
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) ?? "";

/** Was this build given a backend? Without one the app works exactly as before. */
export const syncConfigured = !!(URL_ && KEY);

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

/** Call one of the backend's functions (POST /rest/v1/rpc/<name>). */
export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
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
