// End-to-end test of phone sync: a tablet and a phone (two browsers) linked through the real
// migration running in PGlite (scripts/pglite-backend.mjs), standing in for Supabase. Builds
// its own copy of the app (dist-sync/) with a fake backend address. Usage: npm run e2e:sync
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { startBackend } from "./pglite-backend.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(import.meta.dirname, "..");
const shots = process.env.SHOTS_DIR ?? join(root, "test-results");
mkdirSync(shots, { recursive: true });
const PORT = 4180;
const URL = `http://localhost:${PORT}/`;
const API = "https://sync.test";
const vite = join(root, "node_modules", ".bin", "vite");

console.log("building with a test backend…");
execFileSync(vite, ["build", "--outDir", "dist-sync", "--logLevel", "warn"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_SUPABASE_URL: API, VITE_SUPABASE_KEY: "sb_publishable_test" },
});
const backend = await startBackend();
const server = spawn(vite, ["preview", "--outDir", "dist-sync", "--port", String(PORT), "--strictPort"], { cwd: root, stdio: "pipe" });
await new Promise((res, rej) => {
  server.stdout.on("data", (d) => String(d).includes("Local") && res());
  server.on("exit", (c) => rej(new Error("preview exited " + c)));
});

const browser = await chromium.launch();
const errors = [];
// A stand-in for Supabase Realtime (Phoenix channels, protocol 2.0.0): replies to joins and
// heartbeats, and passes each broadcast ("poke") to the other sockets on the same channel.
const rt = { sockets: new Set(), pokes: 0 };
function realtimeServer(ws) {
  if (new globalThis.URL(ws.url()).searchParams.get("apikey") !== "sb_publishable_test") return ws.close();
  const me = { ws, topics: new Set() };
  rt.sockets.add(me);
  ws.onMessage((m) => {
    if (typeof m !== "string") {
      // A user broadcast: [kind 3, joinRef len, ref len, topic len, event len, meta len, encoding, ...strings].
      const b = Buffer.from(m);
      if (b[0] !== 3) return;
      const at = 7 + b[1] + b[2];
      const topic = b.subarray(at, at + b[3]).toString();
      const event = b.subarray(at + b[3], at + b[3] + b[4]).toString();
      rt.pokes++;
      for (const s of rt.sockets)
        if (s !== me && s.topics.has(topic)) s.ws.send(JSON.stringify([null, null, topic, "broadcast", { type: "broadcast", event, payload: {} }]));
      return;
    }
    const [joinRef, ref, topic, event] = JSON.parse(m);
    const reply = (response = {}) => ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response }]));
    if (event === "phx_join") {
      me.topics.add(topic);
      reply({ postgres_changes: [] });
    } else if (event === "phx_leave") {
      me.topics.delete(topic);
      reply();
    } else reply(); // heartbeat, access_token
  });
  ws.onClose(() => rt.sockets.delete(me));
}
/** Sockets listening on a family channel right now. */
const listening = () => [...rt.sockets].filter((s) => [...s.topics].some((t) => t.startsWith("realtime:pianotracker-"))).length;
let offline = false;
const calls = [];
async function device(viewport) {
  // Service workers off, so every request reaches the route below.
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: "block" });
  await ctx.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (offline) return route.abort("internetdisconnected");
    if (req.headers().apikey !== "sb_publishable_test" || req.headers().authorization) return route.fulfill({ status: 401, body: "{}" });
    const name = new globalThis.URL(req.url()).pathname.split("/").pop();
    calls.push(name);
    const { status, body } = await backend.rpc(name, req.postDataJSON() ?? {});
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  await ctx.routeWebSocket(/^wss:\/\/sync\.test\/realtime\//, realtimeServer);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => (Element.prototype.requestFullscreen = () => Promise.resolve()));
  return page;
}
const step = (s) => console.log("•", s);
async function longPress(page, locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
}
async function pin(page, digits) {
  for (const d of digits) await page.locator(".keys button", { hasText: new RegExp(`^${d}$`) }).click();
}
/** Tick "I'm learning it" on the open song, and let the save finish before moving on. */
async function tickLearning(page) {
  await page.getByRole("button", { name: "I'm learning it" }).click();
  await page.locator(".learning-btn[aria-pressed=true]").waitFor();
  await page.waitForTimeout(300);
}
/** Bring the app back on screen: it syncs then (as on a real device when it's opened again). */
const refocus = (page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const row = (page, title) => page.locator(".item-row", { has: page.locator(".item-title", { hasText: new RegExp(`^${title}$`) }) });

try {
  const tablet = await device({ width: 800, height: 1280 });
  const phone = await device({ width: 412, height: 915 });

  step("tablet: progress from before sync (one star, one learning tick)");
  await tablet.goto(URL);
  await tablet.locator(".book-title", { hasText: "Primer C" }).waitFor();
  await longPress(tablet, tablet.locator(".book-title"));
  await pin(tablet, "1234");
  await pin(tablet, "1234");
  await tablet.getByText("Dad mode").waitFor();
  const [song1, song2, song3] = await tablet.locator(".unit .item-title").allInnerTexts();
  await row(tablet, song1).getByRole("button", { name: `Star ${song1}` }).click();
  await row(tablet, song2).locator(".item-open").click();
  await tickLearning(tablet);
  await tablet.goto(URL);
  await row(tablet, song2).locator(".ic.learning").waitFor();

  step("tablet: Dad tools → Phone sync → start syncing (uploads that progress)");
  await longPress(tablet, tablet.locator(".book-title"));
  await pin(tablet, "1234");
  await tablet.getByRole("button", { name: "Dad tools" }).click();
  await tablet.getByRole("heading", { name: "📱 Phone sync" }).waitFor();
  await tablet.getByRole("button", { name: "Start syncing from this tablet" }).click();
  await tablet.getByText(/^Synced just now$/).waitFor();
  await tablet.getByRole("button", { name: "Add a device" }).click();
  const code = (await tablet.locator(".pair-code").innerText()).trim();
  if (!/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)) throw new Error("bad code shown: " + code);
  await tablet.screenshot({ path: join(shots, "sync-tablet-code.png") });

  step("phone: Home → 'Setting up Dad's phone?' → PIN → Dad tools → use as Dad's phone");
  await phone.goto(URL);
  await phone.getByRole("button", { name: /Setting up Dad's phone/ }).click();
  await pin(phone, "4321");
  await pin(phone, "4321");
  await phone.getByRole("heading", { name: "Dad tools" }).waitFor();
  await phone.getByRole("button", { name: "Use as Dad's phone" }).click();
  await phone.getByRole("button", { name: "⭐ Stars", pressed: true }).waitFor();

  step("phone: type the code (lower case, no dash) → linked; sees the tablet's star and tick");
  await phone.getByLabel("Link code").fill(code.replace("-", "").toLowerCase());
  await phone.getByRole("button", { name: "Link" }).click();
  await phone.getByText(/^Synced just now$/).waitFor();
  await row(phone, song1).getByRole("button", { name: `Unstar ${song1}` }).waitFor();
  await row(phone, song2).getByText("Learning").waitFor();
  if ((await phone.locator("canvas, audio").count()) !== 0) throw new Error("phone should show no music");

  step("phone: star a song → tablet gets it when it's back on screen");
  await row(phone, song2).getByRole("button", { name: `Star ${song2}` }).click();
  await row(phone, song2).getByRole("button", { name: `Unstar ${song2}` }).waitFor();
  await phone.waitForFunction(() => document.querySelector(".sync-line")?.textContent === "Synced just now");
  await phone.waitForTimeout(2000); // the push goes out 1.5 s after the tap
  await tablet.goto(URL); // she's on Home (not in Dad mode)
  await refocus(tablet);
  await row(tablet, song2).locator(".ic.star").waitFor();
  await tablet.screenshot({ path: join(shots, "sync-tablet-home.png") });

  step("her tick on the tablet and Dad's unstar on the phone both land");
  await row(tablet, song3).locator(".item-open").click();
  await tickLearning(tablet);
  await tablet.goto(URL);
  await row(phone, song1).getByRole("button", { name: `Unstar ${song1}` }).click(); // confirm() accepted
  await tablet.waitForTimeout(2000);
  await refocus(tablet);
  await refocus(phone);
  await row(phone, song3).getByText("Learning").waitFor();
  await row(tablet, song1).locator(".ic.learning").waitFor();
  await phone.screenshot({ path: join(shots, "sync-phone.png"), fullPage: true });

  step("offline: the phone keeps the star and sends it once back online");
  offline = true;
  await row(phone, song1).getByRole("button", { name: `Star ${song1}` }).click();
  await phone.getByText(/^Offline/).waitFor();
  offline = false;
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await phone.getByText(/^Synced just now$/).waitFor();
  await refocus(tablet);
  await row(tablet, song1).locator(".ic.star").waitFor();

  step("reload: both stay linked; the phone opens straight to the star list");
  await phone.reload();
  await phone.getByRole("button", { name: "⭐ Stars", pressed: true }).waitFor();
  await row(phone, song1).getByRole("button", { name: `Unstar ${song1}` }).waitFor();

  step("instant: a star on the phone shows on the tablet within seconds, no refocus");
  await tablet.goto(URL);
  await row(tablet, song1).locator(".ic.star").waitFor();
  for (let i = 0; i < 100 && listening() < 2; i++) await tablet.waitForTimeout(100);
  if (listening() < 2) throw new Error(`both devices should listen for pokes, got ${listening()}`);
  const pokesBefore = rt.pokes;
  await row(phone, song3).getByRole("button", { name: `Star ${song3}` }).click();
  await row(tablet, song3).locator(".ic.star").waitFor({ timeout: 6000 }); // the regular sync is a minute away
  if (rt.pokes <= pokesBefore) throw new Error("the phone should have poked");
  await row(phone, song3).getByRole("button", { name: `Unstar ${song3}` }).click(); // and an unstar, the same
  await row(tablet, song3).locator(".ic.learning").waitFor({ timeout: 6000 });

  step("settings from the phone: her book, the goal and the lock reach the tablet; the tablet's reach the phone");
  const herBook = phone.getByLabel("Her book");
  await phone.locator(".phone-settings").scrollIntoViewIfNeeded();
  if ((await herBook.inputValue()) !== "primer-c") throw new Error("phone should show the tablet's book");
  await phone.locator(".phone-settings .goal-value", { hasText: "Off" }).waitFor();
  await herBook.selectOption("primer-d");
  await tablet.locator(".book-title", { hasText: "Primer D" }).waitFor({ timeout: 6000 });
  for (let i = 0; i < 4; i++) await phone.getByRole("button", { name: "Longer goal" }).click();
  await phone.locator(".phone-settings .goal-value", { hasText: "20 min" }).waitFor();
  await tablet.getByRole("status", { name: /of 20 minutes today/ }).waitFor({ timeout: 6000 });
  await phone.getByLabel(/Lock the recordings/).uncheck();
  await tablet.waitForFunction(
    async () => {
      const db = await new Promise((ok) => (indexedDB.open("pianotracker").onsuccess = (e) => ok(e.target.result)));
      const v = await new Promise((ok) => (db.transaction("settings").objectStore("settings").get("lockTracksUntilHalf").onsuccess = (e) => ok(e.target.result)));
      db.close();
      return v === false;
    },
    null,
    { timeout: 6000, polling: 200 },
  );
  // Technique tips: Dad turns one more on and picks every 3 minutes on the phone; the tablet follows.
  const idbSetting = (page, key) =>
    page.evaluate(async (k) => {
      const db = await new Promise((ok) => (indexedDB.open("pianotracker").onsuccess = (e) => ok(e.target.result)));
      const v = await new Promise((ok) => (db.transaction("settings").objectStore("settings").get(k).onsuccess = (e) => ok(e.target.result)));
      db.close();
      return v;
    }, key);
  const waitIdb = async (page, key, want) => {
    for (let i = 0; i < 60; i++) {
      if (JSON.stringify(await idbSetting(page, key)) === JSON.stringify(want)) return;
      await page.waitForTimeout(100);
    }
    throw new Error(`${key} should be ${JSON.stringify(want)}, is ${JSON.stringify(await idbSetting(page, key))}`);
  };
  const phoneTips = phone.locator(".phone-settings .tip-chooser");
  await phoneTips.getByText("Tips on: 3 of").waitFor();
  await phoneTips.getByLabel(/Relax your shoulders/).check();
  await phoneTips.getByRole("button", { name: "3 min" }).click();
  await waitIdb(tablet, "tipsOn", ["sit-tall", "thumbs-up", "curved-fingers", "relax-shoulders"]);
  await waitIdb(tablet, "tipsEveryMinutes", 3);
  await phone.screenshot({ path: join(shots, "sync-phone-settings.png"), fullPage: true });
  // Browsing another book's stars on the phone doesn't change hers.
  await phone.getByLabel("Book", { exact: true }).selectOption("primer-c");
  await row(phone, song1).waitFor();
  if ((await herBook.inputValue()) !== "primer-d") throw new Error("browsing shouldn't change her book");
  // And back the other way: Dad tools on the tablet.
  await longPress(tablet, tablet.locator(".book-title"));
  await pin(tablet, "1234");
  await tablet.getByRole("button", { name: "Dad tools" }).click();
  await tablet.getByLabel("Current book").selectOption("primer-c");
  await tablet.getByRole("button", { name: "Shorter goal" }).click();
  await phone.locator(".phone-settings .goal-value", { hasText: "15 min" }).waitFor({ timeout: 6000 });
  await tablet.locator(".tip-chooser").getByLabel(/Keep your thumbs up/).uncheck();
  await phoneTips.getByText("Tips on: 3 of").waitFor({ timeout: 6000 });
  if (await phoneTips.getByLabel(/Keep your thumbs up/).isChecked()) throw new Error("phone should follow the tablet's tips");
  if ((await herBook.inputValue()) !== "primer-c") throw new Error("phone should follow the tablet's book");
  await tablet.getByRole("button", { name: "Exit Dad mode" }).click();
  for (let i = 0; i < 3; i++) await phone.getByRole("button", { name: "Shorter goal" }).click(); // off again
  await tablet.getByRole("status", { name: /minutes today/ }).waitFor({ state: "detached", timeout: 6000 });
  await tablet.locator(".book-title", { hasText: "Primer C" }).waitFor();

  step("hand positions: set on the phone → on her song; changed on the tablet → on the phone; cleared on the phone");
  const phoneHands = phone.getByRole("dialog", { name: "Hand position" });
  await row(phone, song1).getByRole("button", { name: `Set hand position for ${song1}` }).click();
  await phoneHands.getByText(song1).waitFor();
  await phoneHands.getByRole("button", { name: "C position", exact: true }).click();
  await phoneHands.getByRole("button", { name: "Left hand" }).click();
  await phoneHands.getByRole("button", { name: "Finger 1" }).click();
  await phoneHands.getByRole("button", { name: "C4", exact: true }).click(); // left thumb on middle C
  await phoneHands.getByRole("group", { name: /Left hand: thumb C4/ }).waitFor();
  await phone.screenshot({ path: join(shots, "sync-phone-hands.png") });
  await phoneHands.getByRole("button", { name: "Close" }).click();
  await row(phone, song1).getByRole("button", { name: `Hand position for ${song1}` }).waitFor();
  await row(tablet, song1).locator(".item-open").click();
  await tablet.getByRole("button", { name: "Hand position", exact: true }).click({ timeout: 6000 }); // she sees it
  await tablet.getByRole("img", { name: /^Left hand: thumb C4, finger 2 F3.*Right hand: thumb C4/ }).waitFor();
  await tablet.getByRole("button", { name: "Close" }).click();
  await longPress(tablet, tablet.locator(".tb-title"));
  await pin(tablet, "1234");
  await tablet.getByRole("button", { name: "Hand position", exact: true }).click();
  await tablet.getByRole("dialog").getByRole("button", { name: "Middle C position" }).click();
  await tablet.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await row(phone, song1).getByRole("button", { name: `Hand position for ${song1}` }).click();
  await phoneHands.getByRole("group", { name: /^Left hand: thumb C4, finger 2 B3/ }).waitFor({ timeout: 6000 });
  await phoneHands.getByRole("button", { name: "Clear" }).click();
  await phoneHands.getByRole("button", { name: "Close" }).click();
  await tablet.getByRole("button", { name: "Set hand position", exact: true }).waitFor({ timeout: 6000 });
  await tablet.goto(URL);
  await tablet.reload();
  await tablet.locator(".book-title").waitFor();

  step("practice on the tablet, per song → the phone's Practice tab");
  // Fake timers that still run in real time; runFor() jumps ahead, firing the app's 1 s ticks.
  await tablet.clock.install();
  await tablet.goto(URL);
  await tablet.reload();
  await row(tablet, song1).locator(".item-open").click();
  await tablet.getByRole("button", { name: "I'm learning it" }).or(tablet.getByLabel("Star earned")).first().waitFor();
  await tablet.clock.runFor(3 * 60_000 + 5_000);
  await tablet.goBack();
  await row(tablet, song3).locator(".item-open").click();
  await tablet.getByRole("button", { name: "I'm learning it" }).waitFor();
  await tablet.clock.runFor(2 * 60_000 + 5_000);
  await tablet.goBack();
  await tablet.locator(".book-title").waitFor();
  await refocus(tablet);
  await tablet.clock.runFor(3_000);
  await refocus(phone);
  await phone.getByRole("button", { name: "⏱ Practice" }).click();
  const today = phone.locator(".stat", { hasText: "Today" });
  await today.locator(".stat-value", { hasText: /^5$/ }).waitFor();
  const detail = phone.locator(".day-detail");
  await detail.locator(".song-bars li", { hasText: song1 }).getByText("3 min").waitFor();
  await detail.locator(".song-bars li", { hasText: song3 }).getByText("2 min").waitFor();
  const bySong = phone.locator(".card", { hasText: "By song" });
  if ((await bySong.locator(".sb-title").first().innerText()) !== song1) throw new Error("most-practised song should come first");
  await phone.screenshot({ path: join(shots, "sync-phone-practice.png"), fullPage: true });
  await phone.getByRole("button", { name: "⭐ Stars" }).click();
  await row(phone, song1).waitFor();

  step("tablet unlinks the phone → the phone says so and stops syncing");
  await longPress(tablet, tablet.locator(".book-title"));
  await pin(tablet, "1234");
  await tablet.getByRole("button", { name: "Dad tools" }).click();
  await tablet.locator(".device-list li", { hasText: "Phone" }).getByRole("button", { name: "Unlink" }).click();
  await tablet.locator(".device-list li", { hasText: "Phone" }).waitFor({ state: "detached" });
  await refocus(phone);
  await phone.getByText(/This device was unlinked/).waitFor();
  await phone.getByLabel("Link code").waitFor();
  await row(phone, song1).getByRole("button", { name: `Unstar ${song1}` }).waitFor(); // its copy stays

  step("phone can go back to being a tablet");
  await phone.getByRole("button", { name: "Use as the piano tablet instead" }).click();
  await phone.locator(".book-title").waitFor();

  if (errors.length) throw new Error("page errors:\n" + errors.join("\n"));
  console.log(`\nSYNC E2E PASSED (${calls.length} backend calls)`);
} catch (e) {
  console.error("\nSYNC E2E FAILED:", e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
