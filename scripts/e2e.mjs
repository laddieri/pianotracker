// End-to-end smoke test of the v1 acceptance checklist, using DUMMY fixtures
// (npm run fixtures). Builds must exist (npm run build). Usage: npm run e2e
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
import { createRequire } from "node:module";
import { join } from "node:path";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(import.meta.dirname, "..");
const fixtures = process.env.BOOK_FILES_DIR ?? join(root, "test-fixtures");
const shots = process.env.SHOTS_DIR ?? join(root, "test-results");
mkdirSync(shots, { recursive: true });
const PORT = 4179;
const URL = `http://localhost:${PORT}/`;

const server = spawn(join(root, "node_modules", ".bin", "vite"), ["preview", "--port", String(PORT), "--strictPort"], { cwd: root, stdio: "pipe" });
console.log("starting preview…");
await new Promise((res, rej) => {
  server.stdout.on("data", (d) => String(d).includes("Local") && res());
  server.on("exit", (c) => rej(new Error("preview exited " + c)));
});

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
// Record full-screen requests instead of entering full screen: headless Chrome shrinks its
// window to an 800x600 "screen" in full screen, so taps lower down would be dropped. (On a
// real tablet full screen covers the whole display.)
await page.addInitScript(() => {
  window.__fsRequests = 0;
  Element.prototype.requestFullscreen = function () {
    window.__fsRequests++;
    return Promise.resolve();
  };
});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const step = (s) => console.log("•", s);
const files = (id) => readdirSync(join(fixtures, id)).map((f) => join(fixtures, id, f));

async function longPress(locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
}
async function swipe(fromX, toX, y = 600) {
  // Raw touch events with finger-like timing: fires the app's touch handlers and
  // drives native scroll-snap, as a finger on the tablet would.
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", fromX);
  for (let i = 1; i <= 15; i++) {
    await page.waitForTimeout(16);
    await touch("touchMove", fromX + ((toX - fromX) * i) / 15);
  }
  await touch("touchEnd");
  await cdp.detach();
  await page.waitForTimeout(500); // let scroll-snap settle
}
async function pin(digits) {
  for (const d of digits) await page.locator(".keys button", { hasText: new RegExp(`^${d}$`) }).click();
}

try {
  await page.goto(URL);
  await page.locator(".book-title", { hasText: "Primer C" }).waitFor(); // the current book starts as Primer C
  step("home renders; book not loaded notice");
  await page.getByText("This book isn't on this tablet yet.").waitFor();

  step("long-press title → set PIN");
  await longPress(page.locator(".book-title"));
  await page.getByText("Choose a 4-digit Dad PIN").waitFor();
  await pin("1234");
  await pin("1234");
  await page.getByText("Dad mode").waitFor();

  for (const [id, expected] of [["primer-d", "20 of 20 tracks matched."], ["primer-c", "20 of 20 tracks matched."]]) {
    step(`load ${id}`);
    await page.getByRole("button", { name: "Dad tools" }).click().catch(() => page.goto(URL + "#/dad"));
    await page.goto(URL + `#/dad/load/${id}`);
    const input = page.locator('input[type="file"]');
    if (id === "primer-d") {
      // One .zip holding everything (inside a folder, with macOS junk), as Dad might make on a computer.
      const entries = { "__MACOSX/Primer D/._Brother John.mp3": new Uint8Array([0]) };
      for (const f of files(id)) entries[`Primer D/${f.split("/").pop()}`] = [readFileSync(f), { level: 0 }];
      const zipPath = join(shots, "primer-d.zip");
      writeFileSync(zipPath, zipSync(entries));
      await input.setInputFiles(zipPath);
    } else {
      // A picker that allows one file at a time: every pick adds to the list.
      const all = files(id).sort((a, b) => Number(b.endsWith(".pdf")) - Number(a.endsWith(".pdf")));
      await input.setInputFiles(all[0]);
      await page.getByText("0 of 20 tracks matched.").waitFor();
      await page.getByText("Still missing (20)").waitFor();
      for (const f of all.slice(1)) await input.setInputFiles(f);
      await page.getByText(`${all.length} files picked so far.`).waitFor();
    }
    await page.getByText(expected).waitFor();
    if (id === "primer-c") await page.getByText(/Ignored \(not songs\)/).waitFor();
    await page.getByRole("button", { name: "Save to this tablet" }).click();
    await page.getByText("3. Saved ✓").waitFor();
    await page.getByRole("button", { name: "Next: calibrate pages" }).click();
    await page.getByText(/What page number is printed/).waitFor();
    await page.locator(".calib-page canvas").waitFor();
    // Dummy PDFs have an offset of +2, so the page shown first (PDF p. N) is printed N-2.
    const txt = await page.locator(".calib-q p").first().innerText();
    const pdfPage = Number(txt.match(/PDF page (\d+)/)[1]);
    await page.getByLabel("Printed page number").fill(String(pdfPage - 2));
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText(/This should be page/).waitFor();
    if (id === "primer-d") {
      await page.getByText("“Far, Far Away”").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(shots, "calibrate-confirm.png") });
    }
    await page.getByRole("button", { name: "Yes, that's right" }).click();
    await page.getByText("Page offset +2").first().waitFor();
  }

  step("current book: Primer C by default; Dad switches to Primer D");
  await page.getByRole("button", { name: "Home" }).click();
  await page.locator(".book-title", { hasText: "Primer C" }).waitFor();
  await page.locator(".subtitle", { hasText: "My Book" }).waitFor();
  await page.locator(".keep-going", { hasText: "Melanie Mouse" }).waitFor(); // first song of Primer C
  assert.equal(await page.getByRole("combobox", { name: "Book" }).inputValue(), "primer-c");
  await page.getByRole("button", { name: "Dad tools" }).click();
  assert.equal(await page.getByRole("combobox", { name: "Current book" }).inputValue(), "primer-c");
  await page.getByRole("combobox", { name: "Current book" }).selectOption("primer-d");
  await page.locator(".book-row", { hasText: "Primer D" }).getByText("Current book").waitFor();
  await page.screenshot({ path: join(shots, "dad-current-book.png") });

  step("set warm-up songs");
  await page.getByRole("button", { name: "Set warm-up songs" }).click();
  for (const t of ["Melanie Mouse", "Helen Hippo", "Zachary Zebra", "Rainbows"]) await page.getByText(t, { exact: true }).click();
  await page.getByRole("button", { name: "Save warm-up" }).click();
  await page.getByText("Melanie Mouse · Helen Hippo · Zachary Zebra · Rainbows").waitFor();
  // With Primer C current, its own songs needn't show again as warm-ups.
  await page.getByRole("combobox", { name: "Current book" }).selectOption("primer-c");
  await page.getByText("Hidden on Home while Primer C is the current book").waitFor();
  await page.getByRole("button", { name: "Home" }).click();
  await page.locator(".book-title", { hasText: "Primer C" }).waitFor();
  assert.equal(await page.locator(".unit.warmup").count(), 0, "no warm-up section for the book they come from");
  await page.getByRole("button", { name: "Dad tools" }).click();
  await page.getByRole("combobox", { name: "Current book" }).selectOption("primer-d");
  await page.getByRole("button", { name: "Exit Dad mode" }).click();

  step("home: warm-up above Unit 1");
  await page.locator(".unit.warmup").waitFor();
  const order = await page.locator(".unit h2 span:first-child").allInnerTexts();
  assert.equal(order[0], "🔥 Warm-up");
  assert.equal(order[1], "Unit 1");
  assert.equal(await page.locator(".dad-star").count(), 0, "no star buttons outside Dad mode");
  await page.screenshot({ path: join(shots, "home.png") });

  step("book menu: browse all of Primer C; Next follows how the song was opened");
  await page.getByRole("combobox", { name: "Book" }).selectOption({ label: "Primer C" });
  await page.locator(".book-title", { hasText: "Primer C" }).waitFor();
  assert.equal(await page.locator(".unit.warmup").count(), 0, "no warm-up section on the review tab");
  assert.equal(await page.locator(".keep-going").count(), 0, "no Keep going on the review tab");
  await page.getByText("Wally Whale").waitFor(); // a song that isn't a warm-up
  await page.locator(".unit", { hasText: "Unit 2" }).getByRole("button", { name: /Zachary Zebra/ }).click();
  await page.getByText("Primer C · Unit 2").waitFor();
  await page.locator(".next-btn").click(); // book order
  await page.locator(".tb-title h1", { hasText: "Monika Meerkat" }).waitFor();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".book-title", { hasText: "Primer C" }).waitFor(); // back to the same book
  await page.getByRole("combobox", { name: "Book" }).selectOption("primer-d");
  await page.locator(".unit.warmup").getByRole("button", { name: /Zachary Zebra/ }).click();
  await page.getByText("Warm-up · Unit 2").waitFor();
  await page.locator(".next-btn").click(); // warm-up order: Melanie, Helen, Zachary, Rainbows
  await page.locator(".tb-title h1", { hasText: "Rainbows" }).waitFor();
  await page.getByText("Warm-up · Unit 3").waitFor();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".unit.warmup").waitFor();

  step("Primer D is songs only; keep going → Far, Far Away; tick and untick learning");
  const d1 = await page.locator(".unit:not(.warmup)").first().locator(".item-title").allInnerTexts();
  assert.deepEqual(d1, ["Far, Far Away", "Brother John"], "a unit is its two songs");
  await page.locator(".keep-going", { hasText: "Far, Far Away" }).click();
  await page.locator(".tb-title h1", { hasText: "Far, Far Away" }).waitFor();
  await page.getByRole("button", { name: /I'm learning it/ }).click();
  assert.equal(await page.getByRole("button", { name: /I'm learning it/ }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: /I'm learning it/ }).click();
  assert.equal(await page.getByRole("button", { name: /I'm learning it/ }).getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: /I'm learning it/ }).click();

  step("piece screen: page, track, pitch-preserving speed");
  await page.goto(URL + "#/item/primer-d.u1.far-far-away");
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByText("p. 10 of 10–11").waitFor();
  await page.getByText("To earn your star: play it with the backing track at 100% without stopping.").waitFor();
  assert.equal(await page.getByRole("button", { name: "70", exact: true }).count(), 0, "speed chips hidden until opened");
  await page.getByRole("button", { name: "Speed 100%" }).click();
  await page.getByRole("button", { name: "70", exact: true }).click(); // picking a chip closes the popup
  assert.equal(await page.getByRole("button", { name: "70", exact: true }).count(), 0, "popup closes after a pick");
  await page.getByRole("button", { name: "Speed 70%" }).click();
  await page.getByRole("button", { name: "Faster" }).click(); // −/+ keep it open
  await page.getByRole("button", { name: "Speed 75%" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Faster" }).count(), 1, "popup stays open for −/+");
  await page.screenshot({ path: join(shots, "item-speed-popup.png") });
  step("volume: speaker button pops up a slider; one setting for every song");
  await page.getByRole("button", { name: "Volume 100%" }).click();
  const vs = await page.getByRole("slider", { name: "Volume" }).boundingBox();
  await page.mouse.click(vs.x + vs.width / 2, vs.y + vs.height / 2);
  await page.getByRole("button", { name: "Volume 50%" }).waitFor();
  await page.keyboard.press("ArrowDown");
  await page.getByRole("button", { name: "Volume 45%" }).waitFor();
  await page.screenshot({ path: join(shots, "item-volume-popup.png") });
  const vol = await page.evaluate(() => document.querySelector("audio").volume);
  assert.ok(Math.abs(vol - 0.45 * 0.45) < 0.01, `audio volume follows the slider, got ${vol}`);
  await page.getByRole("button", { name: "Play" }).click();
  await page.waitForTimeout(1200);
  const a = await page.evaluate(() => {
    const el = document.querySelector("audio");
    return { rate: el.playbackRate, pitch: el.preservesPitch, paused: el.paused, t: el.currentTime };
  });
  assert.equal(a.rate, 0.75);
  assert.equal(a.pitch, true);
  assert.equal(a.paused, false);
  assert.ok(a.t > 0.3, "audio advancing");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, "item-piece.png") });
  assert.equal(await page.getByRole("button", { name: "Faster" }).count(), 0, "tapping elsewhere closed the popup");
  assert.equal(await page.locator(".edge").count(), 0, "no arrow overlays on the music");
  step("two-page piece: Next turns the page first");
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByText("p. 11 of 10–11").waitFor();
  await page.getByRole("button", { name: "Pause" }).click();

  step("speed remembered per item");
  await page.goto(URL + "#/item/primer-d.u1.brother-john");
  await page.getByRole("button", { name: "Speed 100%" }).waitFor();
  await page.getByRole("button", { name: "Volume 45%" }).waitFor(); // volume isn't per song
  await page.goto(URL + "#/item/primer-d.u1.far-far-away");
  await page.getByRole("button", { name: "Speed 75%" }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Volume 45%" }).waitFor(); // and it's saved
  await page.getByRole("button", { name: "Volume 45%" }).click();
  await page.getByRole("slider", { name: "Volume" }).press("End");
  await page.getByRole("button", { name: "Volume 100%" }).waitFor();
  await page.mouse.click(5, 300); // tap elsewhere closes it
  assert.equal(await page.getByRole("slider", { name: "Volume" }).count(), 0);

  step("Next (page, then song) and swipes move between items; Back still goes Home");
  await page.goto(URL);
  await page.locator(".unit", { hasText: "Unit 1" }).getByRole("button", { name: /Far, Far Away/ }).click();
  await page.locator(".tb-title h1", { hasText: "Far, Far Away" }).waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByText("p. 11 of 10–11").waitFor();
  await page.getByRole("button", { name: "Next: Brother John" }).click(); // last page: Next goes to the next song
  await page.locator(".tb-title h1", { hasText: "Brother John" }).waitFor();
  await page.getByText("p. 12 of 12–13").waitFor();
  assert.equal(await page.locator(".next-btn").getAttribute("aria-label"), "Next page");
  await page.locator(".next-btn").click();
  await page.getByText("p. 13 of 12–13").waitFor();
  await page.locator(".next-btn").click();
  await page.locator(".tb-title h1", { hasText: "Andy Armadillo" }).waitFor(); // on into Unit 2
  await page.getByText("p. 18 of 18–19").waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await swipe(650, 150); // first page: swipe left turns the page
  await page.getByText("p. 19 of 18–19").waitFor();
  await swipe(650, 150); // last page: swipe left → next song
  await page.locator(".tb-title h1", { hasText: "Twinkle, Twinkle Little Star" }).waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await swipe(150, 650); // first page: swipe right → previous song, opened on its last page
  await page.locator(".tb-title h1", { hasText: "Andy Armadillo" }).waitFor();
  await page.getByText("p. 19 of 18–19").waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await swipe(150, 650); // back a page
  await page.getByText("p. 18 of 18–19").waitFor();
  await swipe(150, 650); // back into Unit 1's last song, on its last page
  await page.locator(".tb-title h1", { hasText: "Brother John" }).waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByText("p. 13 of 12–13").waitFor();
  step("Last turns back a page, then goes to the previous song's last page");
  await page.getByRole("button", { name: "Last page" }).click();
  await page.getByText("p. 12 of 12–13").waitFor();
  await page.getByRole("button", { name: "Last: Far, Far Away" }).click();
  await page.locator(".tb-title h1", { hasText: "Far, Far Away" }).waitFor();
  await page.getByText("p. 11 of 10–11").waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.waitForFunction(() => {
    const s = document.querySelector(".strip");
    return s && Math.abs(s.scrollLeft - s.clientWidth) < 2;
  }); // really showing page 11, not just labelled so
  await page.getByRole("button", { name: "Next: Brother John" }).click(); // forward opens on page 1
  await page.locator(".tb-title h1", { hasText: "Brother John" }).waitFor();
  await page.getByText("p. 12 of 12–13").waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await swipe(650, 150); // two-page piece, on page 1: swipe turns the page, not the item
  await page.getByText("p. 13 of 12–13").waitFor();
  assert.equal(await page.locator(".tb-title h1").innerText(), "Brother John");
  await swipe(650, 150); // now on its last page: swipe goes on to the next item
  await page.locator(".tb-title h1", { hasText: "Andy Armadillo" }).waitFor();
  await page.screenshot({ path: join(shots, "item-next.png") });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".keep-going").waitFor();

  step("page turns follow the backing track; no song change while it plays");
  const audioTime = () => page.evaluate(() => document.querySelector("audio").currentTime);
  const showing = (n) =>
    page.waitForFunction((i) => {
      const s = document.querySelector(".strip");
      return s && Math.abs(s.scrollLeft - i * s.clientWidth) < 2;
    }, n); // really on page n, not just labelled so
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByText("Dad mode").waitFor();
  await page.evaluate(() => (location.hash = "#/item/primer-d.u2.andy-armadillo"));
  await page.locator(".tb-title h1", { hasText: "Andy Armadillo" }).waitFor();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByText("Play the track and tap where the page should turn.").waitFor();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("audio").currentTime > 1.5);
  await page.getByRole("button", { name: "Turn to p. 19 here" }).click();
  await page.getByText("p. 19 of 18–19").waitFor(); // turns as soon as Dad marks it
  await page.getByText(/Page turn at 0:0\d/).waitFor();
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByText("Play the track and tap where the page should turn.").waitFor();
  await page.getByRole("button", { name: "Last page" }).click();
  await page.getByText("p. 18 of 18–19").waitFor();
  await page.getByRole("button", { name: "Turn to p. 19 here" }).click();
  await page.getByText("p. 19 of 18–19").waitFor();
  await page.screenshot({ path: join(shots, "item-dad-turn.png") });
  await page.getByRole("button", { name: "Start again" }).click(); // back to the start: back to page 1
  await page.getByText("p. 18 of 18–19").waitFor();
  await showing(0);
  const restartedAt = await page.evaluate(() => document.querySelector("audio").currentTime);
  assert.ok(restartedAt < 1, `restarted, at ${restartedAt}s`);
  await page.getByText("p. 19 of 18–19").waitFor(); // the music reaches the turn
  await showing(1);
  assert.ok((await audioTime()) > 1.5, "turned when the track got there, not before");
  assert.equal(await page.getByRole("button", { name: /^Next: / }).count(), 0, "no Next song while playing");
  await swipe(650, 150); // last page: a stray swipe doesn't leave the song mid-play
  assert.equal(await page.locator(".tb-title h1").innerText(), "Andy Armadillo");
  assert.equal(await page.evaluate(() => document.querySelector("audio").paused), false, "still playing");
  await page.evaluate(() => (document.querySelector("audio").currentTime = 0.2)); // scrub back
  await page.getByText("p. 18 of 18–19").waitFor();
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByText("p. 19 of 18–19").waitFor();
  await page.getByRole("button", { name: "Next: Twinkle, Twinkle Little Star" }).waitFor(); // paused: can move on
  await page.reload(); // saved on the tablet, and it works for her (Dad mode is gone after a reload)
  await page.locator(".pdf-page canvas").first().waitFor();
  assert.equal(await page.locator(".dad-turns").count(), 0, "turn controls are Dad-only");
  await page.getByText("p. 18 of 18–19").waitFor();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByText("p. 19 of 18–19").waitFor();
  await showing(1);
  await page.getByRole("button", { name: "Pause" }).click();
  await page.evaluate(() => (location.hash = ""));
  await page.locator(".keep-going").waitFor();

  step("hand position: Dad enters it on a big keyboard; she opens it from the controls");
  const handsLabel = () => page.locator("svg.keyboard").getAttribute("aria-label");
  await page.goto(URL + "#/item/primer-d.u1.far-far-away");
  await page.locator(".tb-title h1", { hasText: "Far, Far Away" }).waitFor();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  assert.equal(await page.locator(".hands-btn").count(), 0, "no Hands button for her until Dad sets one");
  await page.goto(URL);
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByText("Dad mode").waitFor();
  await page.evaluate(() => (location.hash = "#/item/primer-d.u1.far-far-away"));
  await page.locator(".tb-title h1", { hasText: "Far, Far Away" }).waitFor();
  await page.getByRole("button", { name: "Set hand position" }).click();
  await page.getByRole("dialog", { name: "Hand position" }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^Same as / }).count(), 0, "first song: nothing to copy");
  await page.getByRole("button", { name: "D4", exact: true }).click(); // right thumb (the default)
  await page.getByRole("button", { name: "Finger 2", pressed: true }).waitFor(); // moves on by itself
  await page.getByRole("button", { name: "E4", exact: true }).click();
  assert.equal(await handsLabel(), "Right hand: thumb D4, finger 2 E4");
  await page.getByRole("button", { name: "E4", exact: true }).click(); // tap again: off, and finger 2 is picked
  assert.equal(await handsLabel(), "Right hand: thumb D4");
  await page.getByRole("button", { name: "Finger 2", pressed: true }).waitFor();
  await page.getByRole("button", { name: "Left hand" }).click();
  await page.getByRole("button", { name: "Finger 1" }).click();
  await page.getByRole("button", { name: "C♯4", exact: true }).click(); // black keys work too
  assert.equal(await handsLabel(), "Left hand: thumb C♯4. Right hand: thumb D4");
  await page.getByRole("button", { name: "Middle C position" }).click();
  assert.match(await handsLabel(), /^Left hand: thumb C4, finger 2 B3.*Right hand: thumb C4, finger 2 D4/);
  assert.equal(await page.locator(".keyboard .finger").count(), 10);
  const whiteKeys = await page.locator(".keyboard .white").count();
  assert.ok(whiteKeys >= 15, `at least two octaves, got ${whiteKeys} white keys`);
  await page.screenshot({ path: join(shots, "hands-dad.png") });
  await page.getByRole("button", { name: "Close" }).click();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Next: Brother John" }).click();
  await page.locator(".tb-title h1", { hasText: "Brother John" }).waitFor();
  await page.getByRole("button", { name: "Set hand position" }).click();
  await page.getByRole("button", { name: "Same as Far, Far Away" }).click();
  assert.equal(await page.locator(".keyboard .finger").count(), 10, "copied from the last song");
  await page.getByRole("button", { name: "Clear" }).click();
  assert.equal(await page.locator(".keyboard .finger").count(), 0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Set hand position" }).waitFor();
  await page.waitForFunction(async () => {
    const db = await new Promise((ok) => (indexedDB.open("pianotracker").onsuccess = (e) => ok(e.target.result)));
    const hands = await new Promise((ok) => (db.transaction("settings").objectStore("settings").get("handPositions").onsuccess = (e) => ok(e.target.result)));
    db.close();
    return hands && hands["primer-d.u1.far-far-away"] && !hands["primer-d.u1.brother-john"];
  }); // saved on the tablet
  await page.reload(); // Dad mode ends: Brother John has no position, so no button for her
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  assert.equal(await page.locator(".hands-btn").count(), 0);
  await page.evaluate(() => (location.hash = "#/item/primer-d.u1.far-far-away"));
  await page.locator(".tb-title h1", { hasText: "Far, Far Away" }).waitFor();
  await page.getByRole("button", { name: "Hand position" }).click();
  await page.getByRole("dialog", { name: "Hand position" }).getByText("Where your fingers go").waitFor();
  assert.equal(await page.locator(".hands-edit").count(), 0, "she can look, not change");
  assert.equal(await page.locator(".keyboard [role=button]").count(), 0);
  await page.getByText("Middle C", { exact: true }).waitFor();
  await page.screenshot({ path: join(shots, "hands-her.png") });
  await page.mouse.click(5, 5); // tap outside closes it
  assert.equal(await page.getByRole("dialog").count(), 0);
  await page.evaluate(() => (location.hash = ""));
  await page.locator(".keep-going").waitFor();

  step("metronome: tap to tick and swing; music and metronome take turns; drag the weight");
  await page.goto(URL + "#/item/primer-d.u1.far-far-away");
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  const metro = page.getByRole("button", { name: /^Metronome, / });
  const metroOn = async () => (await metro.getAttribute("aria-pressed")) === "true";
  const bpmNow = async () => Number(/(\d+) beats/.exec(await metro.getAttribute("aria-label"))[1]);
  const rodAngle = () =>
    page.locator(".metro-rod").evaluate((g) => Number(/rotate\(([-\d.]+)/.exec(g.getAttribute("transform"))[1]));
  assert.equal(await bpmNow(), 80, "starts at 80");
  const trackVolLabel = await page.locator(".vol-btn").getAttribute("aria-label");
  await metro.click();
  assert.ok(await metroOn());
  await page.waitForFunction(() => Number(document.querySelector(".metro svg").dataset.beats) >= 2);
  const angles = [];
  for (let i = 0; i < 8; i++) {
    angles.push(await rodAngle());
    await page.waitForTimeout(80);
  }
  assert.ok(Math.max(...angles) - Math.min(...angles) > 15, `pendulum swings: ${angles.join(", ")}`);
  await page.screenshot({ path: join(shots, "metronome-on.png") });
  // While it ticks, the volume control is the metronome's (and leaves the track's alone).
  await page.getByRole("button", { name: /^Metronome volume/ }).click();
  const mvs = page.getByRole("slider", { name: "Metronome volume" });
  await mvs.focus();
  await page.keyboard.press("Home");
  assert.equal(await mvs.getAttribute("aria-valuenow"), "0");
  await page.keyboard.press("ArrowUp");
  assert.equal(await mvs.getAttribute("aria-valuenow"), "5");
  await page.mouse.click(5, 300); // close the pop-up
  // Music stops the metronome…
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Pause" }).waitFor();
  await page.waitForFunction(() => document.querySelector(".metro").getAttribute("aria-pressed") === "false");
  assert.equal(await page.locator(".vol-btn").getAttribute("aria-label"), trackVolLabel, "track volume untouched");
  // …and the metronome pauses the music.
  await metro.click();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  assert.ok(await metroOn());
  assert.equal(await page.evaluate(() => document.querySelector("audio").paused), true);
  await metro.click();
  assert.ok(!(await metroOn()));
  // Drag the weight up the rod: slower. A drag doesn't start or stop it.
  const mb = await metro.boundingBox();
  await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2 - i * 8);
  await page.locator(".metro-bubble").waitFor();
  await page.screenshot({ path: join(shots, "metronome-drag.png") });
  await page.mouse.up();
  const slower = await bpmNow();
  assert.ok(slower < 80 && slower >= 40, `dragging up slows it, got ${slower}`);
  assert.ok(!(await metroOn()), "a drag isn't a tap");
  assert.equal(await page.locator(".metro-bubble").count(), 0);
  await metro.focus();
  await page.keyboard.press("ArrowUp");
  const faster = await bpmNow();
  assert.ok(faster > slower, "arrow up: one marking faster");
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  assert.equal(await bpmNow(), faster, "tempo remembered");
  await page.evaluate(() => (location.hash = ""));
  await page.locator(".keep-going").waitFor();

  step("Dad stars Unit 1's two songs → Done badge");
  await page.goto(URL);
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByText("Dad mode").waitFor();
  for (const t of ["Far, Far Away", "Brother John"]) {
    await page.locator(".unit", { hasText: "Unit 1" }).first().getByRole("button", { name: `Star ${t}` }).click();
  }
  await page.getByText("Done! Color in your map stop").waitFor();
  assert.equal(await page.getByText("Done! Color in your map stop").count(), 1);

  step("starred item is read-only for her");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.goto(URL + "#/item/primer-d.u1.brother-john");
  await page.getByText("You earned your star!").waitFor();
  assert.equal(await page.getByRole("button", { name: /I'm learning it/ }).count(), 0);

  step("progress survives reload");
  await page.reload();
  await page.getByText("You earned your star!").waitFor();
  await page.goto(URL);
  await page.getByText("Done! Color in your map stop").waitFor();

  step("My Piano Journey: a stop colors in for each finished unit; tap a stop for its songs");
  await page.getByRole("button", { name: "My Piano Journey" }).click();
  await page.getByRole("heading", { name: "My Piano Journey" }).waitFor();
  await page.getByText("1 of 20 stops colored in").waitFor();
  const mainLeg = page.locator(".leg.main");
  assert.match(await mainLeg.locator("h2").innerText(), /Primer D/);
  assert.equal(await mainLeg.locator(".stop.done").count(), 1);
  assert.equal(await page.locator(".leg:not(.main) .stop.done").count(), 0);
  assert.equal(await mainLeg.locator(".stop.fresh").count(), 1, "first look: Unit 1 colors in");
  assert.equal(await mainLeg.locator(".stop.done .pip.on").count(), 2);
  assert.equal(await mainLeg.locator(".stop.here").getAttribute("aria-label"), "Unit 2: 0 of 2 songs starred");
  await page.getByText("You are here").waitFor();
  await page.getByText(/Coming up: Blast Off Bridge/).waitFor();
  await page.waitForTimeout(1600); // let the coloring-in finish
  await page.screenshot({ path: join(shots, "journey.png") });
  await mainLeg.getByRole("button", { name: "Unit 1: colored in" }).click();
  await mainLeg.locator(".stop-card", { hasText: "Colored in!" }).waitFor();
  await mainLeg.locator(".stop-card").getByText("Brother John").click();
  await page.getByText("You earned your star!").waitFor();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByText("1 of 20 stops colored in").waitFor();
  assert.equal(await page.locator(".stop.fresh").count(), 0, "colors in only once");
  await page.goto(URL);
  await page.locator(".keep-going").waitFor();

  step("export → reset → import round-trips");
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByRole("button", { name: "Dad tools" }).click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export progress" }).click()]);
  const backupPath = join(shots, "backup.json");
  await dl.saveAs(backupPath);
  const backup = JSON.parse(readFileSync(backupPath, "utf8"));
  assert.ok(backup.records.length >= 2);
  assert.equal(backup.settings.pageTurns["primer-d.u2.andy-armadillo"]?.length, 1, "backup holds Dad's page turn");
  assert.equal(backup.settings.handPositions["primer-d.u1.far-far-away"]?.rh[0], 60, "backup holds the hand position");
  await page.getByRole("button", { name: "Reset progress…" }).click();
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Back up & reset" }).click()]);
  await dl2.cancel();
  await page.getByText(/Progress reset/).waitFor();
  await page.getByRole("button", { name: "Home" }).click();
  assert.equal(await page.getByText("Done! Color in your map stop").count(), 0);
  await page.getByRole("button", { name: "Dad tools" }).click();
  await page.locator('input[accept=".json,application/json"]').setInputFiles(backupPath);
  await page.getByRole("button", { name: "Replace everything" }).click();
  await page.getByText(/Imported \d+ records/).waitFor();
  await page.goto(URL);
  await page.getByText("Done! Color in your map stop").waitFor();

  step("offline: app shell + book work with no network");
  await page.goto(URL);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // ensure SW controls the page
  await ctx.setOffline(true);
  await page.goto(URL + "#/item/primer-d.u1.far-far-away");
  await page.reload();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByRole("button", { name: "Play" }).waitFor();
  await ctx.setOffline(false);

  step("landscape: controls in a sidebar, page uses the full height");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(shots, "item-landscape.png") });
  const pageBox = await page.locator(".pdf-page canvas").first().boundingBox();
  const sideBox = await page.locator(".bottom").boundingBox();
  assert.ok(pageBox.height >= 780, `page should fill the height, got ${pageBox.height}px`);
  // Trimmed to the printed area (x y w h as fractions of the page): a good part of the paper is gone.
  const [, , cw, ch] = (await page.locator(".pdf-page").first().getAttribute("data-crop")).split(" ").map(Number);
  assert.ok(cw < 0.95 && ch < 0.95, `white margins trimmed, showing ${cw} × ${ch} of the page`);
  const crops = await page.locator(".pdf-page").evaluateAll((els) => els.map((e) => e.dataset.crop));
  assert.equal(new Set(crops).size, 1, "both pages of the song trimmed alike");
  assert.ok(sideBox.x >= pageBox.x + pageBox.width, "controls sit beside the page, not under it");
  assert.ok(sideBox.width <= 262, `sidebar is slim, got ${sideBox.width}px`);
  const lvs = await page.getByRole("slider", { name: "Volume" }).boundingBox();
  assert.ok(lvs && lvs.height >= 150 && lvs.x >= sideBox.x, "tall volume slider sits in the sidebar");
  await page.mouse.click(lvs.x + lvs.width / 2, lvs.y + lvs.height * 0.75);
  const lv = await page.getByRole("slider", { name: "Volume" }).getAttribute("aria-valuenow");
  assert.ok(Number(lv) > 10 && Number(lv) < 40, `tapping low on the slider turns it down, got ${lv}`);
  // Far, Far Away is the book's first song: on its first page there's nothing to go back to.
  assert.equal(await page.getByRole("button", { name: /^Last/ }).count(), 0, "no Last on the book's first page");
  for (const name of [/^Next/]) {
    const b = await page.getByRole("button", { name }).boundingBox();
    assert.ok(b && b.x >= sideBox.x && b.y + b.height <= 800, `${name} in the sidebar`);
  }
  const hb = await page.getByRole("button", { name: "Hand position" }).boundingBox();
  assert.ok(hb && hb.x >= sideBox.x && hb.y + hb.height <= 800, "Hands button in the sidebar");
  const mtb = await page.getByRole("button", { name: /^Metronome, / }).boundingBox();
  assert.ok(mtb && mtb.x >= sideBox.x && mtb.y + mtb.height <= 800, "metronome in the sidebar");
  await page.getByRole("button", { name: "Hand position" }).click();
  const kb = await page.locator("svg.keyboard").boundingBox();
  assert.ok(kb.width >= 900, `keyboard is big in landscape, got ${kb.width}px`);
  await page.screenshot({ path: join(shots, "hands-landscape.png") });
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /^Speed / }).click();
  await page.screenshot({ path: join(shots, "item-landscape-speed.png") });
  for (const name of ["Play", "Start again", "50", "100", "Faster"]) {
    const b = await page.getByRole("button", { name, exact: true }).boundingBox();
    assert.ok(b && b.y + b.height <= 800, `${name} visible without scrolling`);
  }
  const lb = await page.locator(".her-row").boundingBox();
  assert.ok(lb.y + lb.height <= 800, "learning/star row visible without scrolling");
  await page.setViewportSize({ width: 1280, height: 720 }); // Chrome tab with its toolbar showing
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, "item-landscape-720.png") });

  step("remove book files keeps progress");
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.goto(URL);
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByRole("button", { name: "Dad tools" }).click();
  await page.locator(".book-row", { hasText: "Primer C" }).getByRole("button", { name: "Remove files" }).click();
  await page.locator(".modal").getByRole("button", { name: "Remove files" }).click();
  await page.getByText(/Book files removed/).waitFor();
  await page.locator(".book-row", { hasText: "Primer C" }).getByText(/Not loaded · Page offset \+2/).waitFor();
  await page.getByRole("button", { name: "Home" }).click();
  await page.getByText("Done! Color in your map stop").waitFor();
  await page.locator(".unit.warmup").waitFor();
  await page.goto(URL + "#/item/primer-c.u1.melanie-mouse");
  await page.getByText("The book isn't on this tablet yet.").waitFor();

  step("full screen on a tap; not in Dad tools; can be switched off");
  const fsRequests = () => page.evaluate(() => window.__fsRequests);
  const resetFs = () => page.evaluate(() => (window.__fsRequests = 0));
  await page.goto(URL);
  await page.locator(".book-title").waitFor();
  assert.equal(await fsRequests(), 0, "not before a tap");
  await page.locator(".subtitle").click();
  assert.ok((await fsRequests()) > 0, "a tap on Home asks for full screen");
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByRole("button", { name: "Dad tools" }).click();
  await page.locator(".dad-screen h2", { hasText: "Other" }).waitFor();
  await resetFs();
  await page.locator(".dad-screen h2", { hasText: "Other" }).click();
  assert.equal(await fsRequests(), 0, "no full screen from taps in Dad tools");
  await page.getByLabel(/Full screen on first tap/).uncheck();
  await page.getByRole("button", { name: "Home" }).click();
  await resetFs();
  await page.locator(".subtitle").click();
  assert.equal(await fsRequests(), 0, "switched off");

  step("daily practice goal: ring fills on song pages, pauses when idle, goal met, days tracked");
  // Fake timers that still run in real time; runFor() jumps ahead, firing the app's 1 s ticks.
  // Today at 10 a.m., so the half hour of practice below never runs past midnight.
  const tenAm = new Date();
  tenAm.setHours(10, 0, 0, 0);
  await page.clock.install({ time: tenAm });
  await page.goto(URL);
  await page.reload();
  await page.locator(".book-title").waitFor();
  assert.equal(await page.locator(".practice-ring").count(), 0, "no ring until Dad sets a goal");
  const ring = page.locator(".practice-ring");
  const ringMinutes = async () => {
    const l = await ring.getAttribute("aria-label");
    return Number(/(\d+) (?:of|minutes)/.exec(l)[1]);
  };
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByRole("button", { name: "Dad tools" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Longer goal" }).click();
  await page.getByText("15 minutes a day").waitFor();
  await page.getByRole("button", { name: "Home" }).click();
  const m0 = await ringMinutes(); // earlier steps spent a little time on song pages
  assert.ok(m0 <= 3, `little time so far, got ${m0}`);
  await page.locator(".unit", { hasText: "Unit 1" }).locator(".item-open", { hasText: "Far, Far Away" }).click();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor(); // never locked for Dad
  await page.clock.runFor(2 * 60_000);
  assert.equal(await ringMinutes(), m0, "time in Dad mode doesn't count");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".dad-bar").getByRole("button", { name: "Done" }).click();
  await page.locator(".unit", { hasText: "Unit 1" }).locator(".item-open", { hasText: "Far, Far Away" }).click();
  await page.locator(".pdf-page canvas").first().waitFor();
  step("backing track locked until half the goal is practised");
  await page.getByText(/The recording unlocks in \d+ minutes/).waitFor();
  await page.getByRole("button", { name: "Play (locked)" }).click();
  assert.equal(await page.evaluate(() => document.querySelector("audio").paused), true, "locked Play doesn't play");
  assert.ok(await page.getByRole("button", { name: "Start again" }).isDisabled());
  await page.locator(".lock-hint.nudge").waitFor();
  await page.screenshot({ path: join(shots, "practice-locked.png") });

  step("while locked: one listen a day for each song in the unit she's working on (Unit 2)");
  const titles = { "primer-d.u2.andy-armadillo": "Andy Armadillo", "primer-d.u2.twinkle-twinkle-little-star": "Twinkle", "primer-d.u1.far-far-away": "Far, Far Away" };
  const openSong = async (id) => {
    await page.evaluate((h) => location.replace(h), `#/item/${id}`); // no extra history entries
    await page.locator(".tb-title h1", { hasText: titles[id] }).waitFor();
    await page.locator(".pdf-page canvas").first().waitFor();
  };
  await page.getByText("Practice on your own first!").waitFor(); // Unit 1 is all starred: no free listen
  await openSong("primer-d.u2.andy-armadillo");
  await page.getByText("You can listen to this song once now.").waitFor();
  assert.ok(await page.getByRole("button", { name: "Start again" }).isDisabled());
  await page.getByRole("button", { name: "Play (your one listen)" }).click();
  await page.waitForFunction(() => !document.querySelector("audio").paused);
  await page.getByText("Your one listen of this song today.").waitFor();
  assert.ok(await page.getByRole("slider", { name: "Position in the song" }).isDisabled(), "no scrubbing back");
  await page.screenshot({ path: join(shots, "practice-one-listen.png") });
  await page.getByRole("button", { name: "Pause" }).click(); // pausing is fine…
  await page.getByRole("button", { name: "Play", exact: true }).click(); // …and so is carrying on
  await page.waitForFunction(() => !document.querySelector("audio").paused);
  await page.evaluate(() => {
    const a = document.querySelector("audio");
    a.currentTime = a.duration - 0.3;
  });
  await page.getByRole("button", { name: "Play (locked)" }).waitFor(); // played to the end: used up
  await page.getByText("You've had today's listen of this song.").waitFor();
  await openSong("primer-d.u2.twinkle-twinkle-little-star");
  await page.getByRole("button", { name: "Play (your one listen)" }).click();
  await page.waitForFunction(() => !document.querySelector("audio").paused);
  await openSong("primer-d.u2.andy-armadillo"); // leaving the song ends its listen
  await openSong("primer-d.u2.twinkle-twinkle-little-star");
  await page.getByRole("button", { name: "Play (locked)" }).waitFor();
  await page.reload(); // remembered for the day
  await page.getByText("You've had today's listen of this song.").waitFor();
  await openSong("primer-d.u1.far-far-away");
  await page.clock.runFor(2 * 60_000);
  const m2 = await ringMinutes();
  assert.ok(m2 >= m0 + 1 && m2 <= m0 + 3, `two minutes on the page count, ${m0} → ${m2}`);
  await page.screenshot({ path: join(shots, "practice-ring.png") });
  await page.clock.runFor(10 * 60_000); // no taps, no track: stops 5 minutes after the last tap
  const m3 = await ringMinutes();
  assert.ok(m3 >= m0 + 4 && m3 <= m0 + 6, `idle time stops counting, ${m0} → ${m3}`);
  const tapPage = () => page.mouse.click(400, 500);
  for (let i = 0; i < 10 && (await page.getByRole("button", { name: "Play (locked)" }).count()); i++) {
    await tapPage();
    await page.clock.runFor(30_000);
  }
  const mu = await ringMinutes();
  assert.ok(mu >= 7 && mu <= 8, `unlocks at half of 15 minutes, got ${mu}`);
  await page.getByText("⭐ To earn your star").waitFor();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector("audio").paused);
  await page.getByRole("button", { name: "Pause" }).click();
  // A minute at a time (tapping now and then, as she would), then 5 s steps so the banner is still up.
  const practiseUntilMet = async () => {
    for (let i = 0; i < 20 && (await ringMinutes()) < 14; i++) {
      await tapPage();
      await page.clock.runFor(60_000);
    }
    await tapPage();
    for (let i = 0; i < 40 && !(await ring.getAttribute("class")).includes("met"); i++) await page.clock.runFor(5000);
  };
  await practiseUntilMet();
  await page.getByRole("status", { name: /^Goal met!/ }).waitFor();
  await page.locator(".goal-banner", { hasText: "Goal met!" }).waitFor();
  await page.screenshot({ path: join(shots, "practice-goal-met.png") });
  await page.clock.runFor(7000);
  assert.equal(await page.locator(".goal-banner").count(), 0, "banner goes away");
  step("technique tips: one waits behind the bell every 5 minutes of practice; she opens them one at a time");
  const bell = page.locator(".tips-bell");
  assert.equal(await bell.getAttribute("aria-label"), "Practice tips: 3 new", "15 minutes: three tips (at most three wait)");
  await page.screenshot({ path: join(shots, "tips-bell.png") });
  await bell.click();
  const tipPop = page.getByRole("dialog", { name: "Practice tip" });
  await tipPop.getByText("Sit up tall, with a straight back.").waitFor();
  await page.waitForTimeout(400); // let it finish popping in
  await page.screenshot({ path: join(shots, "tips-pop.png") });
  await tipPop.getByRole("button", { name: "Next tip (2 more)" }).click();
  await tipPop.getByText("Keep your thumbs up on the keys.").waitFor();
  await tipPop.getByRole("button", { name: "Next tip (1 more)" }).click();
  await tipPop.getByText(/Curve your fingers/).waitFor();
  await tipPop.getByRole("button", { name: "Got it! 👍" }).click();
  await tipPop.waitFor({ state: "detached" });
  assert.equal(await bell.getAttribute("aria-label"), "Practice tips");
  await bell.click(); // nothing new: the last one again
  await tipPop.getByText(/Curve your fingers/).waitFor();
  await page.keyboard.press("Escape");
  await tipPop.waitFor({ state: "detached" });
  await page.reload(); // remembered: still nothing new
  await page.locator(".pdf-page canvas").first().waitFor();
  assert.equal(await bell.getAttribute("aria-label"), "Practice tips");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".practice-ring.on-home", { hasText: "Goal met on 1 day" }).waitFor();
  await page.reload(); // saved
  await page.locator(".practice-ring.on-home.met").waitFor();
  const homeRing = await page.locator(".practice-ring.on-home").boundingBox();
  await page.screenshot({ path: join(shots, "practice-home.png") });
  assert.ok(homeRing.height <= 80, `home ring is a slim pill, got ${homeRing.height}px tall`);

  step("next day: a new ring; meeting it again makes a 2-day streak");
  const fakeNow = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(fakeNow + 24 * 3600_000);
  await page.clock.runFor(1500);
  await page.getByRole("status", { name: "0 of 15 minutes today" }).waitFor();
  await page.locator(".unit", { hasText: "Unit 1" }).locator(".item-open", { hasText: "Brother John" }).click();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByRole("button", { name: "Play (locked)" }).waitFor(); // locked again on a new day
  await page.getByText("The recording unlocks in 8 minutes.").waitFor();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByRole("button", { name: "Dad tools" }).click();
  await page.getByLabel(/Lock the backing tracks/).uncheck();
  await page.getByRole("button", { name: "Home" }).click();
  await page.locator(".dad-bar").getByRole("button", { name: "Done" }).click();
  await page.locator(".unit", { hasText: "Unit 1" }).locator(".item-open", { hasText: "Brother John" }).click();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor(); // Dad switched the lock off
  await practiseUntilMet();
  await page.locator(".goal-banner", { hasText: "2 days in a row" }).waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(shots, "practice-landscape.png") });
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".practice-ring.on-home", { hasText: "2 days in a row" }).waitFor();
  await longPress(page.locator(".book-title"));
  await pin("1234");
  await page.getByRole("button", { name: "Dad tools" }).click();
  await page.locator(".practice-history").waitFor();
  assert.equal(await page.locator(".practice-history li.met").count(), 2, "two goal days in the history");
  await page.locator(".dad-screen h2", { hasText: "Daily practice goal" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shots, "practice-dad.png") });
  const [pdl2] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export progress" }).click()]);
  const pbackup = JSON.parse(readFileSync(await pdl2.path(), "utf8"));
  assert.equal(pbackup.settings.practiceGoalMinutes, 15);
  assert.equal(pbackup.practiceDays.filter((d) => d.met).length, 2, "backup holds the practice days");
  await page.getByRole("group", { name: "Technique tips" }).getByRole("button", { name: "Off" }).click();
  await page.getByRole("button", { name: "Home" }).click();
  await page.locator(".unit", { hasText: "Unit 1" }).locator(".item-open", { hasText: "Brother John" }).click();
  await page.locator(".pdf-page canvas").first().waitFor();
  assert.equal(await page.locator(".tips-bell").count(), 0, "Dad can turn the tips off");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Dad tools" }).click(); // still in Dad mode

  step("Dad can switch margin trimming off");
  await page.getByLabel(/Trim the white margins/).uncheck();
  await page.getByRole("button", { name: "Home" }).click();
  await page.locator(".unit", { hasText: "Unit 1" }).locator(".item-open", { hasText: "Far, Far Away" }).click();
  await page.locator(".pdf-page canvas").first().waitFor();
  await page.waitForFunction(() => {
    const c = document.querySelector(".pdf-page canvas");
    return c && Math.abs(c.getBoundingClientRect().width / c.getBoundingClientRect().height - 595 / 842) < 0.01; // A4
  }); // whole page again
  assert.equal(await page.locator(".pdf-page[data-crop]").count(), 0);

  assert.deepEqual(errors, [], "no page errors");
  console.log("\nE2E PASSED");
} catch (e) {
  await page.screenshot({ path: join(shots, "failure.png") }).catch(() => {});
  console.error("\nE2E FAILED:", e.message, "\npage errors:", errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  process.exit(process.exitCode ?? 0);
}
