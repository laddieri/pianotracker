# Piano Practice App — Spec

A tablet app for a young beginner ("the student") to practice piano at home from the **Supersonics Piano** method books. It puts each page of music, its backing track and her checklist on one screen. Adam (her dad) teaches one lesson a week and gives the final "I can play it!" sign-off. The rest of the week she practices alone for 20–30 minutes a day.

This is version 1. Section 10 describes version 2 (phone sync), which v1 must not block.

---

## 1. What lives where

| Thing | Where | In this app? |
|---|---|---|
| Book pages (PDF) | Tablet | **Yes**: shown page by page |
| Backing tracks (MP3) | Tablet | **Yes**: played under the page |
| Rolling checklist (learning-it box + Dad's star) | Tablet | **Yes** |
| Progress map (color in a stop per finished unit) | Paper, on the fridge | No |
| Practice log (color a circle per practice day) | Paper, on the fridge | No |

Do not build a practice log, streaks, rewards or a map in v1. Paper does those jobs.

## 2. Device and platform

- **Target:** Samsung Galaxy Tab A11+ (11"), Chrome on Android. The tablet sits on the piano's music stand. Assume portrait orientation, and support landscape without breaking.
- The student's tablet profile is supervised with **Google Family Link**, so the app must work as an installed **PWA** (home-screen icon) opened in Chrome.
- **Offline-first:** once a book is loaded, everything works with no network.
- **Suggested stack** (Claude Code may adjust with a reason): Vite + React + TypeScript, `pdfjs-dist` for rendering, `vite-plugin-pwa` for the service worker, and IndexedDB (via `idb` or Dexie) for files and progress.

## 3. Copyright and repo hygiene (must-follow)

The PDFs and MP3s are licensed, copyrighted material.

- **Never** commit a PDF, MP3 or page image to the repo. Add `*.pdf`, `*.mp3`, `*.m4a`, `*.wav` and any test-fixture folder holding them to `.gitignore` from the first commit.
- The app code contains no book content, so it can be hosted anywhere (for example GitHub Pages). Book files exist **only** in the tablet's browser storage after import.
- The **book-map JSON files** (`books/*.json`) hold only titles, page numbers and file names. They are fine to commit.
- For local testing, read files from a folder outside the repo (for example an env var like `BOOK_FILES_DIR`), or use generated dummy PDFs and silent MP3s.

## 4. Book maps

Each book has a JSON map. Two are provided, in `books/primer-c.json` and `books/primer-d.json`.

```jsonc
{
  "schemaVersion": 1,
  "id": "primer-d",
  "title": "Supersonics Primer D",
  "role": "main",               // "main" = checklist book; "review" = warm-up source
  "pdfFile": "Supersonics Primer D.pdf",
  "pdfPageOffset": null,        // PDF page index = printed page + offset; set during calibration
  "certificatePage": 88,
  "units": [
    {
      "id": "primer-d.u1", "number": 1, "title": "Unit 1",
      "pageStart": 8, "pageEnd": 15,
      "items": [
        { "id": "primer-d.u1.scale",  "type": "scale",  "title": "Scale Challenge",  "page": 8,  "pageEnd": 8,  "core": true },
        { "id": "primer-d.u1.finger", "type": "finger", "title": "Finger Challenge", "page": 9,  "pageEnd": 9,  "core": true },
        { "id": "primer-d.u1.far-far-away", "type": "piece", "title": "Far, Far Away", "page": 10, "pageEnd": 11,
          "track": "Far, Far Away.mp3", "core": true },
        { "id": "primer-d.u1.brother-john", "type": "piece", "title": "Brother John", "page": 12, "pageEnd": 13,
          "track": "Brother John.mp3", "core": true },
        { "id": "primer-d.u1.rote",    "type": "rote",    "title": "Rote piece",  "page": 14, "pageEnd": 14, "core": false },
        { "id": "primer-d.u1.compose", "type": "compose", "title": "Compose it!", "page": 15, "pageEnd": 15, "core": false }
      ]
    }
  ]
}
```

- **Item IDs are permanent.** Progress is keyed by them, and v2 sync depends on them. Never derive IDs from array positions.
- `core: false` items (rote piece, composition) are optional bonuses. They never block unit completion.
- Primer C's page numbers were read from PDF text and are best-effort. Primer D's are reliable. Both need the PDF page offset calibrated (see section 6).
- Adding a future book (Blast Off Bridge, Book 1) should only require a new JSON file. Writing the map by hand is fine.

## 5. Screens

The student uses every screen except Dad mode. Keep text short, touch targets at least 56 px, and the look friendly but calm: navy `#1E3A8A` and orange `#C2410C` on white, with rounded type (for example Fredoka for headings and Nunito for body text) to match the printed fridge pages.

### 5.1 Home ("My Book")
- The current main book's title and a list of units. Each unit shows its items as small icons: empty, learning (box ticked), or starred.
- A big **"Keep going"** button that opens the first core item in book order that isn't starred yet.
- Finished units (all core items starred) get a clear "Done! Color in your map stop" badge. This is the hand-off to the paper map.
- When the warm-up list is set (section 5.5), a **Warm-up** section appears above Unit 1 until all its songs are starred.

### 5.2 Item screen (the main screen)
- **Top bar:** item title, unit, a back button, and a small "p. 10" label.
- **Page area:** renders the PDF page(s) for `page` to `pageEnd`, fit to width. For a two-page piece, swipe between pages or tap left and right edges. The page must be crisp on the 11" screen, so render at device pixel ratio.
- **Track bar** (pieces only, pinned to the bottom):
  - Large play/pause button and a restart button.
  - **Speed control: 50%–100% in 5% steps, keeping the pitch** (`audio.preservesPitch = true` with `playbackRate`). This is the most important feature. Show it as big chips (50 · 60 · 70 · 80 · 90 · 100) instead of a fiddly slider.
  - Remember the last speed per item.
  - A progress scrubber she can drag.
- **Her button:** a big **"I'm learning it"** toggle. Once Dad stars the item, it shows the earned star instead, read-only for her.
- **Screen wake lock** (Wake Lock API) while this screen is open, so the tablet doesn't sleep mid-song.
- Scale, finger, rote and compose items show only the page and her button. They have no track bar.

### 5.3 Star rule shown to her
Show this line on piece screens: "To earn your star: play it with the backing track at 100% without stopping." Dad gives the star at the weekly lesson, or whenever she shows him.

### 5.4 Dad mode (PIN)
- Entered from a small, unobtrusive control (for example a long-press on the title). A 4-digit PIN is set the first time it's used. It's a deterrent for an 8-year-old, not real security.
- In Dad mode, every item shows **star / unstar**.
- **Load a book** (section 6), **Calibrate pages** (section 6), **Set warm-up songs** (section 5.5) and **Reset progress** (with confirmation). Back up progress first (section 8).
- Dad mode times out after 5 minutes or when the app goes to the background.

### 5.5 Warm-up (Primer C review)
- In Dad mode, Adam picks about 4 songs from the review book (Primer C). They appear as the Warm-up section on Home and behave like core items: page, track, learning toggle, star.
- Warm-up stars are stored like any others, keyed by the Primer C item IDs.

## 6. Loading a book (import)

1. In Dad mode: **Load a book**, then pick the book map (bundled JSON files are listed), then pick files using `<input type="file" multiple accept=".pdf,.mp3,audio/*,application/pdf">`. Adam selects the PDF and all its MP3s at once. Don't rely on folder pickers, since support on Android Chrome is spotty.
2. Match files to the map:
   - PDF by `pdfFile` name.
   - Tracks by `track`, with **normalized** comparison: lowercase, strip punctuation, collapse spaces, ignore a trailing `backing track` or `audio`.
3. Show a result screen: "20 of 20 tracks matched." List anything unmatched in either direction. Let Adam assign an unmatched file to a song by hand.
4. Store the blobs in IndexedDB. Call `navigator.storage.persist()` and show whether it was granted. If it wasn't, show a warning that Android could clear the files when space is low.
5. **Calibrate pages:** show a PDF page and ask "What page number is printed on this page?" Compute and save `pdfPageOffset` for that book, stored locally rather than in the repo JSON. Then show the item for printed page 10 so he can confirm it's "Far, Far Away."
6. Storage budget is about 11 MB for the PDF plus about 45 MB of MP3s per book. Keep at least two books (review and main). Let Dad remove a book's files without losing progress.

## 7. Progress rules

- **Learning:** she ticks "I'm learning it." She can untick it until the item is starred.
- **Starred:** Dad only. Starring implies learning.
- **Unit complete:** every `core: true` item is starred.
- **Book complete:** every unit is complete. Show a celebration screen and point to the certificate page (`certificatePage`) and the `next` book.
- **No pacing or deadlines in the app.** Adam sets weekly goals on the paper log. The app never says she's behind.

## 8. Data model (designed for v2 sync)

All progress is a set of records keyed by item ID:

```ts
type ProgressRecord = {
  itemId: string;          // e.g. "primer-d.u3.ode-to-joy"
  learning: boolean;
  starred: boolean;
  starredAt?: string;      // ISO timestamp
  lastSpeed?: number;      // 0.5–1.0, local convenience
  updatedAt: string;       // ISO timestamp, set on every change
  updatedBy: "child" | "dad";
};
```

- Store progress in IndexedDB, in a store separate from the file blobs.
- Every write sets `updatedAt`. For v2, conflict rule: latest `updatedAt` wins per field, **except** a star set by Dad is never undone by a child-side write.
- **Export / import progress as JSON** from Dad mode. This is a backup, and the v2 migration path.
- No accounts, network or analytics in v1.

## 9. v1 acceptance checklist

- [ ] Installs as a PWA on the Tab A11+ and opens offline after a book is loaded.
- [ ] Load Primer D: all 20 tracks auto-match, and calibration makes p. 10 show "Far, Far Away."
- [ ] Item screen: crisp page, track plays, speed chips change tempo with no pitch change, and the screen stays awake.
- [ ] She can tick and untick "learning." Only Dad mode can star.
- [ ] Unit shows "Done!" when its 4 core items are starred. Bonus items don't affect it.
- [ ] Warm-up: Dad picks Primer C songs, and they appear above Unit 1.
- [ ] Progress survives closing the app and restarting the tablet. Export and re-import round-trips.
- [ ] Repo contains no PDF or MP3, and `.gitignore` blocks them.

## 10. Version 2 (later; don't build yet, don't block)

> **As built (stars and ticks, practice time, then instant updates and a few settings, then hand positions):** see README "Phone sync". It differs from the plan below in two
> ways: devices link with a one-time code and a device token instead of Supabase Auth (no magic
> link, no email), and the table keeps a change time per field (`learning_at`, `star_at`) so the
> merge rule can work field by field.

**Goal:** Adam can star items from his phone (Pixel), and the tablet picks up the stars.

- **Backend:** Supabase. One table for progress only. **Never sync book files.**
  ```sql
  create table progress (
    family_id uuid not null,
    item_id text not null,
    learning boolean not null default false,
    starred boolean not null default false,
    starred_at timestamptz,
    updated_at timestamptz not null,
    updated_by text not null check (updated_by in ('child','dad')),
    primary key (family_id, item_id)
  );
  ```
  Use row-level security scoped to `family_id`.
- **Auth:** Adam signs in on his phone (magic link). The tablet is linked once with a device code or a long-lived token, so the student never logs in.
- **Dad view on the phone:** the same PWA in a "dad" layout. It shows the checklist only, with no PDFs or tracks (those stay on the tablet), and lets him star and unstar.
- **Sync:** on app open, on regaining focus, and every few minutes while open. Use the conflict rule in section 8.
- **Migration:** the first sync uploads the tablet's existing local progress.

## 11. Open questions for Adam

1. The PDF page offset for each book (found during calibration).
2. Primer C page numbers are best-effort. Fix any wrong ones in `books/primer-c.json` after calibrating.
3. Primer C also has two non-song tracks ("Chipmunk, Chipmunk Audio", "Music notation duration-Audio"). Ignore them unless you want them.
