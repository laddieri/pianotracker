import { describe, expect, it } from "vitest";
import type { ProgressMap, ProgressRecord } from "../types";
// @ts-expect-error: plain JS test helper, no types
import { startBackend } from "../../scripts/pglite-backend.mjs";
import { applyLearning, applyStar, mergeProgress, mergeRecord, restamp, sameProgress } from "./progress";
import {
  changesToPush,
  formatCode,
  handsSnapshotOf,
  handsToPush,
  noteLocalHands,
  takeHands,
  type HandRow,
  fromPracticeRow,
  fromRow,
  notePractice,
  practiceToPush,
  noteLocalSettings,
  settingsSnapshotOf,
  settingsToPush,
  snapshotOf,
  takeSettings,
  toPracticeRow,
  toRow,
  type PracticeRow,
  type ServerRow,
  type LocalSettings,
  type SettingRow,
  type Snapshot,
} from "./sync";
import { addPractice, mergeDays, type PracticeDays } from "./practice";

const t = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();

describe("per-field merge", () => {
  it("her tick and Dad's star made on different devices both survive", () => {
    const tablet: ProgressRecord = { itemId: "x", learning: true, learningAt: t(5), starred: false, updatedAt: t(5), updatedBy: "child" };
    const phone: ProgressRecord = { itemId: "x", learning: false, starred: true, starredAt: t(3), starAt: t(3), updatedAt: t(3), updatedBy: "dad" };
    for (const m of [mergeRecord(tablet, phone)!, mergeRecord(phone, tablet)!]) {
      expect(m).toMatchObject({ learning: true, starred: true, starredAt: t(3) });
    }
  });

  it("a newer unstar from the phone wins over an older star on the tablet", () => {
    const tablet: ProgressRecord = { itemId: "x", learning: true, starred: true, starredAt: t(1), starAt: t(1), updatedAt: t(1), updatedBy: "dad" };
    const phone: ProgressRecord = { itemId: "x", learning: true, starred: false, starAt: t(2), updatedAt: t(2), updatedBy: "dad" };
    const m = mergeRecord(tablet, phone)!;
    expect(m.starred).toBe(false);
    expect(m.starredAt).toBeUndefined();
  });

  it("keeps the tablet's speed", () => {
    const tablet: ProgressRecord = { itemId: "x", learning: true, starred: false, lastSpeed: 0.7, updatedAt: t(1), updatedBy: "child" };
    const remote = fromRow({ item_id: "x", learning: true, learning_at: t(1), starred: true, starred_at: t(2), star_at: t(2) });
    expect(mergeRecord(tablet, remote)).toMatchObject({ starred: true, lastSpeed: 0.7 });
  });

  it("restamp (reset) beats older changes from anywhere", () => {
    const old = applyStar("x", true)!;
    const reset = { ...restamp("x", undefined), learningAt: t(9999), starAt: t(9999), updatedAt: t(9999) };
    expect(mergeRecord({ ...old, starAt: t(1), learningAt: t(1) }, reset)).toMatchObject({ starred: false, learning: false });
  });
});

describe("rows and snapshots", () => {
  it("toRow/fromRow round-trip a record (speed stays local)", () => {
    const r = { ...applyStar("primer-c.u1.a", true)!, lastSpeed: 0.8 };
    const back = fromRow(JSON.parse(JSON.stringify(toRow(r))));
    expect(back.lastSpeed).toBeUndefined();
    expect(sameProgress(back, r)).toBe(true);
  });

  it("server times like 2026-01-01T00:00:00+00:00 compare equal to the app's", () => {
    const row: ServerRow = { item_id: "x", learning: true, learning_at: "2026-01-01T00:01:00+00:00", starred: false, starred_at: null, star_at: null };
    expect(fromRow(row).learningAt).toBe(t(1));
  });

  it("pushes everything the first time, then only newer changes", () => {
    const p: ProgressMap = { a: { itemId: "a", learning: true, learningAt: t(1), starred: false, updatedAt: t(1), updatedBy: "child" } };
    expect(changesToPush(p, {})).toHaveLength(1);
    const snap: Snapshot = snapshotOf([toRow(p.a)]);
    expect(changesToPush(p, snap)).toHaveLength(0);
    p.a = { ...p.a, starred: true, starAt: t(2), starredAt: t(2) };
    expect(changesToPush(p, snap).map((r) => r.itemId)).toEqual(["a"]);
  });

  it("records saved before sync (no field times) still upload", () => {
    const legacy: ProgressRecord = { itemId: "a", learning: true, starred: true, starredAt: t(1), updatedAt: t(1), updatedBy: "dad" };
    expect(toRow(legacy)).toMatchObject({ learning_at: t(1), star_at: t(1), starred_at: t(1) });
  });

  it("formats codes for reading out", () => {
    expect(formatCode("abcd2345")).toBe("ABCD-2345");
  });
});

describe("practice days", () => {
  const day = (seconds: number, items: Record<string, number>, met = false) => ({
    date: "2026-12-13",
    seconds,
    goalMinutes: 20,
    met,
    updatedAt: "2026-12-13T10:00:00.000Z",
    items,
  });
  it("pushes a day until the server is known to hold as much", () => {
    const days: PracticeDays = { "2026-12-13": day(120, { a: 120 }) };
    expect(practiceToPush(days, {})).toHaveLength(1);
    const snap = notePractice({}, [toPracticeRow(days["2026-12-13"])]);
    expect(practiceToPush(days, snap)).toHaveLength(0);
    // More time, a met goal, or more on one song: send again.
    expect(practiceToPush({ "2026-12-13": day(121, { a: 121 }) }, snap)).toHaveLength(1);
    expect(practiceToPush({ "2026-12-13": day(120, { a: 120 }, true) }, snap)).toHaveLength(1);
    expect(practiceToPush({ "2026-12-13": day(120, { a: 60, b: 60 }) }, snap)).toHaveLength(1);
  });
  it("leaves the one-listen list on the tablet", () => {
    expect(toPracticeRow({ ...day(5, {}), listened: ["a"] })).not.toHaveProperty("listened");
  });
});

/** A device as the app runs it: local progress, a snapshot, and the sync round trip. */
function device(backend: Awaited<ReturnType<typeof startBackend>>) {
  const d = { token: "", progress: {} as ProgressMap, snap: {} as Snapshot };
  const p = { days: {} as PracticeDays, snap: {} };
  async function syncPractice() {
    const sent = practiceToPush(p.days, p.snap).map(toPracticeRow);
    const res = await backend.rpc("sync_practice", { p_token: d.token, p_days: sent });
    if (res.status !== 200) throw new Error(res.body.message);
    p.days = mergeDays(p.days, (res.body as PracticeRow[]).map(fromPracticeRow));
    p.snap = notePractice(notePractice(p.snap, sent), res.body);
    return sent.length;
  }
  async function sync() {
    const changes = changesToPush(d.progress, d.snap).map(toRow);
    const res = await backend.rpc("sync_progress", { p_token: d.token, p_changes: changes });
    if (res.status !== 200) throw new Error(res.body.message);
    d.progress = mergeProgress(d.progress, (res.body as ServerRow[]).map(fromRow));
    d.snap = snapshotOf(res.body);
  }
  return Object.assign(d, { sync, practice: p, syncPractice });
}

describe("settings", () => {
  const vals = { currentBook: "primer-c", goalMinutes: 20, lockTracks: true, tipEvery: 5, tipsOn: ["sit-tall", "thumbs-up"] };
  it("notes values from before sync as such, and later changes with their time", () => {
    const first = noteLocalSettings({}, vals, 1000)!;
    expect(first.goalMinutes).toEqual({ v: 20, t: -1 });
    expect(noteLocalSettings(first, vals, 2000)).toBeNull();
    expect(noteLocalSettings(first, { ...vals, goalMinutes: 25 }, 3000)!.goalMinutes).toEqual({ v: 25, t: 3000 });
  });

  it("a tablet seeds its settings once; a phone never sends untouched defaults", () => {
    const local = noteLocalSettings({}, vals)!;
    expect(settingsToPush(local, {}, "tablet").map((r) => [r.key, r.changed_at])).toEqual([
      ["currentBook", new Date(0).toISOString()],
      ["goalMinutes", new Date(0).toISOString()],
      ["lockTracks", new Date(0).toISOString()],
      ["tipEvery", new Date(0).toISOString()],
      ["tipsOn", new Date(0).toISOString()],
    ]);
    expect(settingsToPush(local, { currentBook: 0, goalMinutes: 0, lockTracks: 0, tipEvery: 0, tipsOn: 0 }, "tablet")).toEqual([]);
    expect(settingsToPush(local, {}, "phone")).toEqual([]);
  });

  it("compares the tip list by value: the same tips are no change, a new one is", () => {
    const first = noteLocalSettings({}, vals, 1000)!;
    expect(noteLocalSettings(first, { ...vals, tipsOn: ["sit-tall", "thumbs-up"] }, 2000)).toBeNull();
    const more = noteLocalSettings(first, { ...vals, tipsOn: ["sit-tall", "thumbs-up", "curved-fingers"] }, 3000)!;
    expect(more.tipsOn).toEqual({ v: ["sit-tall", "thumbs-up", "curved-fingers"], t: 3000 });
    const rows: SettingRow[] = [
      { key: "tipsOn", value: ["sit-tall", "thumbs-up", "curved-fingers"], changed_at: new Date(4000).toISOString() }, // same list, newer
      { key: "tipEvery", value: 3, changed_at: new Date(4000).toISOString() },
    ];
    expect(takeSettings(more, rows).apply).toEqual({ tipEvery: 3 });
    const bad: SettingRow[] = [
      { key: "tipsOn", value: ["sit-tall", "sit-tall"], changed_at: new Date(9000).toISOString() },
      { key: "tipsOn", value: "sit-tall", changed_at: new Date(9000).toISOString() },
      { key: "tipEvery", value: 2.5, changed_at: new Date(9000).toISOString() },
    ];
    expect(takeSettings(more, bad).apply).toEqual({});
  });

  it("sends a change until the server has it", () => {
    const local: LocalSettings = { goalMinutes: { v: 30, t: 5000 } };
    expect(settingsToPush(local, { goalMinutes: 4000 }, "phone")).toHaveLength(1);
    expect(settingsToPush(local, { goalMinutes: 5000 }, "phone")).toHaveLength(0);
  });

  it("takes newer server values only, and says which to change here", () => {
    const local: LocalSettings = { currentBook: { v: "primer-c", t: -1 }, goalMinutes: { v: 20, t: 9000 } };
    const rows: SettingRow[] = [
      { key: "currentBook", value: "primer-d", changed_at: new Date(0).toISOString() }, // beats "from before sync"
      { key: "goalMinutes", value: 10, changed_at: new Date(8000).toISOString() }, // older than ours
      { key: "lockTracks", value: false, changed_at: new Date(7000).toISOString() },
      { key: "goalMinutes", value: "lots", changed_at: new Date(99999).toISOString() }, // bad value: skipped
    ];
    const { local: next, apply } = takeSettings(local, rows);
    expect(apply).toEqual({ currentBook: "primer-d", lockTracks: false });
    expect(next.goalMinutes).toEqual({ v: 20, t: 9000 });
    expect(settingsToPush(next, settingsSnapshotOf(rows.slice(0, 3)), "tablet")).toHaveLength(1); // our newer goal
  });
});

describe("hand positions", () => {
  const C = { lh: [55, 53, 52, 50, 48], rh: [60, 62, 64, 65, 67] };
  const MID = { lh: [60, 59, 57, 55, 53], rh: [60, 62, 64, 65, 67] };
  const at = (n: number) => new Date(n).toISOString();

  it("notes positions from before sync once, then sets, changes and clears with their time", () => {
    const first = noteLocalHands(null, { a: C })!;
    expect(first).toEqual({ a: { v: C, t: -1 } });
    expect(noteLocalHands(null, {})).toEqual({}); // noted, even with none
    expect(noteLocalHands(first, { a: { lh: [...C.lh], rh: [...C.rh] } }, 5)).toBeNull(); // same keys: nothing new
    const set = noteLocalHands(first, { a: C, b: MID }, 1000)!;
    expect(set.b).toEqual({ v: MID, t: 1000 }); // a new song later is a change, not "before sync"
    const cleared = noteLocalHands(set, { b: MID }, 2000)!;
    expect(cleared.a).toEqual({ v: null, t: 2000 });
  });

  it("a tablet seeds its positions once; a phone sends only what Dad changed on it", () => {
    const local = noteLocalHands(null, { a: C })!;
    expect(handsToPush(local, {}, "tablet")).toEqual([{ item_id: "a", position: C, changed_at: at(0) }]);
    expect(handsToPush(local, { a: 0 }, "tablet")).toEqual([]);
    expect(handsToPush(local, {}, "phone")).toEqual([]);
    const changed = noteLocalHands(local, {}, 3000)!; // cleared: the clearing is sent too
    expect(handsToPush(changed, { a: 0 }, "phone")).toEqual([{ item_id: "a", position: null, changed_at: at(3000) }]);
  });

  it("takes newer server positions only, and says which to set or clear here", () => {
    const local = noteLocalHands(null, { a: C, b: C })!;
    const rows: HandRow[] = [
      { item_id: "a", position: MID, changed_at: at(0) }, // beats "from before sync"
      { item_id: "b", position: null, changed_at: at(500) }, // cleared on the phone
      { item_id: "c", position: C, changed_at: at(700) },
      { item_id: "d", position: { lh: [1, 2, 3, 4, 5], rh: [null, null, null, null, null] }, changed_at: at(900) }, // bad: skipped
    ];
    const { local: next, apply } = takeHands(local, rows);
    expect(apply).toEqual({ a: MID, b: null, c: C });
    expect(handsToPush(next, handsSnapshotOf(rows), "tablet")).toEqual([]);
    expect(takeHands(next, rows).apply).toEqual({}); // the same rows again: nothing to do
  });
});

describe("backend (the real migration, in PGlite)", async () => {
  const backend = await startBackend();

  it("links a phone with a one-time code and syncs both ways", async () => {
    const tablet = device(backend);
    const phone = device(backend);
    // The tablet already has progress from before sync.
    tablet.progress = {
      "primer-c.u1.a": { itemId: "primer-c.u1.a", learning: true, starred: true, starredAt: t(1), updatedAt: t(1), updatedBy: "dad" },
      "primer-c.u1.b": applyLearning("primer-c.u1.b", true)!,
    };
    tablet.token = (await backend.rpc("create_family", { p_kind: "tablet", p_label: "" })).body.token;
    await tablet.sync(); // uploads it

    const code = (await backend.rpc("create_pairing_code", { p_token: tablet.token })).body.code as string;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const joined = await backend.rpc("redeem_pairing_code", { p_code: formatCode(code).toLowerCase(), p_kind: "phone", p_label: "" });
    expect(joined.status).toBe(200);
    phone.token = joined.body.token;
    // A code works once.
    expect((await backend.rpc("redeem_pairing_code", { p_code: code, p_kind: "phone" })).body.message).toBe("bad code");

    await phone.sync();
    expect(phone.progress["primer-c.u1.a"].starred).toBe(true);
    expect(phone.progress["primer-c.u1.b"]).toMatchObject({ learning: true, starred: false });

    // Dad stars song b on the phone while she unticks nothing; the tablet picks it up.
    phone.progress["primer-c.u1.b"] = applyStar("primer-c.u1.b", true, phone.progress["primer-c.u1.b"])!;
    await phone.sync();
    await tablet.sync();
    expect(tablet.progress["primer-c.u1.b"].starred).toBe(true);
    expect(changesToPush(tablet.progress, tablet.snap)).toHaveLength(0);

    // Devices: both listed; unlinking the phone stops it.
    const list = (await backend.rpc("list_devices", { p_token: tablet.token })).body;
    expect(list.map((x: { kind: string }) => x.kind)).toEqual(["tablet", "phone"]);
    await backend.rpc("remove_device", { p_token: tablet.token, p_device_id: joined.body.device_id });
    await expect(phone.sync()).rejects.toThrow("unknown device");
  });

  it("merges per field on the server too, whatever order changes arrive in", async () => {
    const tok = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    const send = (c: Partial<ServerRow>) => backend.rpc("sync_progress", { p_token: tok, p_changes: [{ item_id: "x", ...c }] });
    await send({ starred: true, starred_at: t(5), star_at: t(5) });
    await send({ learning: false, learning_at: t(9) }); // her later untick: the star stays
    await send({ starred: false, star_at: t(2) }); // an older unstar arriving late: ignored
    const rows = (await send({})).body as ServerRow[];
    expect(fromRow(rows[0])).toMatchObject({ starred: true, starredAt: t(5), learning: false });
  });

  it("brings the tablet's practice time, per song, to the phone", async () => {
    const tablet = device(backend);
    const phone = device(backend);
    tablet.token = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    const code = (await backend.rpc("create_pairing_code", { p_token: tablet.token })).body.code;
    phone.token = (await backend.rpc("redeem_pairing_code", { p_code: code, p_kind: "phone" })).body.token;

    let today = addPractice(undefined, "2026-12-13", 600, 20, new Date(), "primer-c.u1.melanie-mouse");
    tablet.practice.days = { "2026-12-12": addPractice(undefined, "2026-12-12", 300, 20), "2026-12-13": today };
    expect(await tablet.syncPractice()).toBe(2); // older days (no songs) go up too
    expect(await tablet.syncPractice()).toBe(0); // nothing new

    today = addPractice(today, "2026-12-13", 700, 20, new Date(), "primer-c.u1.helen-hippo");
    tablet.practice.days["2026-12-13"] = today;
    expect(await tablet.syncPractice()).toBe(1);

    expect(await phone.syncPractice()).toBe(0); // the phone has nothing to send
    expect(phone.practice.days["2026-12-13"]).toMatchObject({
      seconds: 1300,
      met: true,
      goalMinutes: 20,
      items: { "primer-c.u1.melanie-mouse": 600, "primer-c.u1.helen-hippo": 700 },
    });
    expect(phone.practice.days["2026-12-12"].seconds).toBe(300);
    expect(await phone.syncPractice()).toBe(0); // and stays quiet
  });

  it("never loses practice time: a shorter copy of a day changes nothing", async () => {
    const tok = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    const send = (row: Partial<PracticeRow>) =>
      backend.rpc("sync_practice", { p_token: tok, p_days: [{ date: "2026-12-13", goal_minutes: 20, met: false, items: {}, seconds: 0, ...row }] });
    await send({ seconds: 900, met: true, items: { a: 900 } });
    const rows = (await send({ seconds: 100, items: { a: 50, b: 50 } })).body as PracticeRow[];
    expect(rows[0]).toMatchObject({ seconds: 900, met: true, items: { a: 900, b: 50 } });
  });

  it("syncs settings: newest change wins, the tablet's seed loses to any real change", async () => {
    const tablet = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    const code = (await backend.rpc("create_pairing_code", { p_token: tablet })).body.code;
    const phone = (await backend.rpc("redeem_pairing_code", { p_code: code, p_kind: "phone" })).body.token;
    const at = (ms: number) => new Date(Date.UTC(2026, 11, 13) + ms).toISOString();
    const send = (tok: string, changes: unknown[]) => backend.rpc("sync_settings", { p_token: tok, p_changes: changes });

    const seed = await send(tablet, [
      { key: "currentBook", value: "primer-c", changed_at: new Date(0).toISOString() },
      { key: "goalMinutes", value: 15, changed_at: new Date(0).toISOString() },
    ]);
    expect(seed.status).toBe(200);
    expect(seed.body.channel).toMatch(/^[0-9a-f]{32}$/);
    const fromPhone = await send(phone, []);
    expect(fromPhone.body.channel).toBe(seed.body.channel); // one channel per family
    expect(fromPhone.body.settings.map((r: SettingRow) => [r.key, r.value])).toEqual([["currentBook", "primer-c"], ["goalMinutes", 15]]);

    await send(phone, [{ key: "goalMinutes", value: 25, changed_at: at(2000) }, { key: "lockTracks", value: false, changed_at: at(2000) }]);
    await send(tablet, [{ key: "goalMinutes", value: 20, changed_at: at(1000) }]); // older: ignored
    // Bad values and unknown settings are skipped, not stored.
    await send(phone, [
      { key: "goalMinutes", value: 500, changed_at: at(3000) },
      { key: "currentBook", value: "../x", changed_at: at(3000) },
      { key: "pinHash", value: "x", changed_at: at(3000) },
    ]);
    // The technique tips: how often, and which are on (an empty list is fine: all off).
    await send(phone, [
      { key: "tipEvery", value: 3, changed_at: at(4000) },
      { key: "tipsOn", value: ["sit-tall", "thumbs-up", "relax-shoulders"], changed_at: at(4000) },
    ]);
    await send(phone, [
      { key: "tipEvery", value: 90, changed_at: at(5000) },
      { key: "tipsOn", value: ["sit-tall", "sit-tall"], changed_at: at(5000) },
      { key: "tipsOn", value: ["Sit tall!"], changed_at: at(5000) },
      { key: "tipsOn", value: "sit-tall", changed_at: at(5000) },
    ]);
    const rows = (await send(tablet, [])).body.settings as SettingRow[];
    expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
      currentBook: "primer-c",
      goalMinutes: 25,
      lockTracks: false,
      tipEvery: 3,
      tipsOn: ["sit-tall", "thumbs-up", "relax-shoulders"],
    });
    await send(tablet, [{ key: "tipsOn", value: [], changed_at: at(6000) }]);
    const none = (await send(phone, [])).body.settings as SettingRow[];
    expect(none.find((r) => r.key === "tipsOn")?.value).toEqual([]);

    const other = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    const theirs = await send(other, []);
    expect(theirs.body.settings).toEqual([]); // nothing leaks between families
    expect(theirs.body.channel).not.toBe(seed.body.channel);
  });

  it("syncs hand positions: newest change wins, clearing syncs too, bad positions are skipped", async () => {
    const tablet = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    const code = (await backend.rpc("create_pairing_code", { p_token: tablet })).body.code;
    const phone = (await backend.rpc("redeem_pairing_code", { p_code: code, p_kind: "phone" })).body.token;
    const at = (ms: number) => new Date(Date.UTC(2026, 11, 13) + ms).toISOString();
    const send = (tok: string, changes: unknown[]) => backend.rpc("sync_hands", { p_token: tok, p_changes: changes });
    const C = { lh: [55, 53, 52, 50, 48], rh: [60, 62, 64, 65, 67] };
    const RH = { lh: [null, null, null, null, null], rh: [60, 62, 64, 65, 67] };

    const seed = await send(tablet, [
      { item_id: "primer-c.u1.a", position: C, changed_at: new Date(0).toISOString() },
      { item_id: "primer-c.u1.b", position: C, changed_at: new Date(0).toISOString() },
    ]);
    expect(seed.status).toBe(200);
    expect((await send(phone, [])).body.map((r: HandRow) => r.item_id)).toEqual(["primer-c.u1.a", "primer-c.u1.b"]);

    await send(phone, [
      { item_id: "primer-c.u1.a", position: RH, changed_at: at(2000) },
      { item_id: "primer-c.u1.b", position: null, changed_at: at(2000) }, // cleared
    ]);
    await send(tablet, [{ item_id: "primer-c.u1.a", position: C, changed_at: at(1000) }]); // older: ignored
    const bad = [
      { lh: [55, 53, 52, 50], rh: [null, null, null, null, null] }, // four fingers
      { lh: [null, null, null, null, null], rh: [null, null, null, null, null] }, // nothing set
      { lh: [60, 60, null, null, null], rh: [null, null, null, null, null] }, // one key twice
      { lh: [10, null, null, null, null], rh: [null, null, null, null, null] }, // off the keyboard
      { lh: ["C4", null, null, null, null], rh: [null, null, null, null, null] },
      { ...C, extra: 1 },
      "C position",
    ];
    const r = await send(phone, bad.map((position, i) => ({ item_id: `x${i}`, position, changed_at: at(3000) })));
    expect(r.status).toBe(200);
    const rows = r.body as HandRow[];
    expect(rows.map((x) => [x.item_id, x.position])).toEqual([
      ["primer-c.u1.a", RH],
      ["primer-c.u1.b", null],
    ]);
    // Bad input as a whole is refused.
    expect((await send(phone, "nope" as unknown as unknown[])).status).toBe(400);
    const other = (await backend.rpc("create_family", { p_kind: "tablet" })).body.token;
    expect((await send(other, [])).body).toEqual([]); // nothing leaks between families
  });

  it("keeps the tables out of reach of the public key", async () => {
    for (const sql of ["select * from private.progress", "select * from private.devices", "select * from private.practice_days", "select * from private.settings", "select * from private.hand_positions", "select private.valid_position(null)", "select channel from private.families", "select private.new_token()"]) {
      await expect(backend.asAnon(sql)).rejects.toThrow(/permission denied/);
    }
    const bad = await backend.rpc("sync_progress", { p_token: "0".repeat(64), p_changes: [] });
    expect(bad.body.message).toBe("unknown device");
    expect((await backend.rpc("redeem_pairing_code", { p_code: "AAAA-AAAA", p_kind: "phone" })).body.message).toBe("bad code");
  });

  it("caps the number of families", async () => {
    let last;
    for (let i = 0; i < 12; i++) last = await backend.rpc("create_family", { p_kind: "phone" });
    expect(last.body.message).toBe("too many families");
  });
});
