import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSync } from "../lib/syncProvider";
import { ago, formatCode, SyncError, type DeviceInfo } from "../lib/sync";

/** "Synced 2 min ago", "Offline", … */
export function SyncLine() {
  const sync = useSync();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30000);
    return () => window.clearInterval(t);
  }, []);
  if (!sync.device) return null;
  const text =
    sync.status === "syncing"
      ? "Syncing…"
      : sync.status === "offline"
        ? "Offline: changes are kept and sent when back online"
        : sync.status === "error"
          ? `Couldn't sync: ${sync.message ?? "unknown error"}`
          : sync.lastSyncedAt
            ? `Synced ${ago(sync.lastSyncedAt)}`
            : "Not synced yet";
  return (
    <p className={`sync-line ${sync.status}`} role="status">
      {text}
    </p>
  );
}

function errorText(e: unknown): string {
  if (e instanceof SyncError) {
    if (e.kind === "offline") return "No connection. Try again when online.";
    if (e.kind === "bad-code") return "That code didn't work. Codes last 15 minutes and work once: make a new one.";
    if (e.kind === "full") return "The sync server is full (it allows 10 families).";
  }
  return `Something went wrong: ${(e as Error).message}`;
}

const KIND_NAME = { tablet: "Tablet", phone: "Phone" } as const;

/** Link this device, add another, see and unlink devices, switch phone/tablet layout. */
export function SyncCard({ showStatus = true }: { showStatus?: boolean }) {
  const sync = useSync();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [devices, setDevices] = useState<DeviceInfo[] | null>(null);
  const linked = !!sync.device;
  const here = sync.mode === "phone" ? "phone" : "tablet";

  const refresh = useCallback(() => {
    sync.listDevices().then(setDevices, () => setDevices(null));
  }, [sync.device]);
  useEffect(() => {
    if (linked) refresh();
    else {
      setDevices(null);
      setNewCode(null);
    }
  }, [linked, refresh]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await f();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!sync.configured) return null;

  const join = (e: FormEvent) => {
    e.preventDefault();
    run(() => sync.joinWithCode(code)).then(() => setCode(""));
  };

  return (
    <section className="card sync-card">
      <h2>📱 Phone sync</h2>
      {sync.message && !linked && <div className="notice">{sync.message}</div>}
      {!linked ? (
        <>
          <p className="muted">
            Give stars from your phone and see them on the tablet. Only stars and “I'm learning it” ticks are synced:
            the books and tracks stay on the tablet.
          </p>
          {sync.mode === "tablet" && (
            <div className="sub-card">
              <p>
                <b>Setting up your phone?</b> Switch it to the star list first (no music on it), then link it.
              </p>
              <button className="btn ghost" onClick={() => sync.setMode("phone")}>
                Use as Dad's phone
              </button>
            </div>
          )}
          <h3>Is this the first device?</h3>
          <button className="btn" disabled={busy} onClick={() => run(sync.startFamily)}>
            Start syncing from this {here}
          </button>
          <h3>Already syncing on another device?</h3>
          <p className="muted">On that device, open Phone sync and tap “Add a device” to get a code, then type it here.</p>
          <form className="row code-form" onSubmit={join}>
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD-EFGH"
              aria-label="Link code"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={12}
            />
            <button className="btn" disabled={busy || code.replace(/[^A-Za-z0-9]/g, "").length < 8}>
              Link
            </button>
          </form>
        </>
      ) : (
        <>
          <div className="row">
            {showStatus && <SyncLine />}
            <button className="btn small ghost" disabled={sync.status === "syncing"} onClick={() => sync.syncNow()}>
              Sync now
            </button>
          </div>
          {newCode ? (
            <div className="sub-card new-code">
              <p>Type this code on the other device (Dad tools → Phone sync, or the phone's star list):</p>
              <p className="pair-code" aria-label="Link code">
                {formatCode(newCode.code)}
              </p>
              <p className="muted">
                Works once, until {new Date(newCode.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.
              </p>
              <button className="btn small ghost" onClick={() => { setNewCode(null); refresh(); }}>
                Done
              </button>
            </div>
          ) : (
            <button className="btn" disabled={busy} onClick={() => run(async () => setNewCode(await sync.makeCode()))}>
              Add a device
            </button>
          )}
          <h3>Linked devices</h3>
          {devices ? (
            <ul className="device-list">
              {devices.map((d) => (
                <li key={d.id}>
                  <span>
                    {d.kind === "phone" ? "📱" : "📒"} <b>{KIND_NAME[d.kind]}</b>
                    {d.this && " (this one)"}
                    <span className="muted">
                      {" "}
                      · linked {new Date(d.created_at).toLocaleDateString()} · seen {ago(Date.parse(d.last_seen_at))}
                    </span>
                  </span>
                  <button
                    className="btn small ghost"
                    disabled={busy}
                    onClick={() => {
                      const q = d.this
                        ? "Stop syncing on this device? Its stars and ticks stay here."
                        : `Unlink this ${d.kind}? It stops syncing; its stars and ticks stay on it.`;
                      if (window.confirm(q)) run(() => sync.removeDevice(d.id)).then(refresh);
                    }}
                  >
                    Unlink
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">…</p>
          )}
        </>
      )}
      {err && <p className="sync-err">{err}</p>}
      {sync.mode === "phone" && (
        <div className="mode-switch">
          <button className="btn ghost" onClick={() => sync.setMode("tablet")}>
            Use as the piano tablet instead
          </button>
        </div>
      )}
    </section>
  );
}
