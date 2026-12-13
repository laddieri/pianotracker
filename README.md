# Piano Practice App

A tablet PWA for practicing from the **Supersonics Piano** method books: the page of music, its
backing track (with pitch-preserving speed control) and a rolling checklist on one screen.
See [`SPEC.md`](SPEC.md) for the full spec. This is v1.

## ⚠️ No book content in this repo

The PDFs and MP3s are licensed. They are **never** committed: `.gitignore` blocks `*.pdf`, `*.mp3`,
`*.m4a`, `*.wav`, `*.ogg`, `book-files/` and `test-fixtures/`. Book files only ever live in the
tablet's browser storage (IndexedDB) after Dad imports them. `books/*.json` holds only titles,
page numbers and file names.

## Develop

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests (matching, progress rules, merge/round-trip)
npm run build        # type-check + production build to dist/
```

### Testing with book files

- `npm run fixtures` generates **dummy** PDFs (printed page numbers, song titles, offset +2) and
  tone MP3s with the real file names into `test-fixtures/` (gitignored). Set `BOOK_FILES_DIR` to
  write them somewhere else.
- `npm run build && npm run e2e` runs a headless walk through the v1 acceptance checklist
  (import, auto-match, calibration, warm-up, learning/star rules, unit "Done!", speed + pitch,
  persistence, export/reset/import, offline, landscape) against those fixtures, then
  `npm run e2e:sync`: a tablet and a phone linked through a stand-in backend (below).
- To try the real books, keep them in a folder **outside the repo** and pick them in the app.

## Deploy / install on the tablet

The app is static and needs HTTPS for the service worker. `.github/workflows/pages.yml` builds
and deploys to GitHub Pages on every push to `main` (enable it once under *Settings → Pages →
Source: GitHub Actions*). Any static host works; for a sub-path set `BASE_PATH`, e.g.
`BASE_PATH=/pianotracker/ npm run build`.

On the Galaxy Tab: open the URL in Chrome → menu → **Add to home screen** (Install). Then, in
Dad mode, load each book once; after that everything works offline. If the tablet's file
picker allows only one file at a time, pick them one by one (each pick adds to the list), or
pick a single `.zip` holding the PDF and all the MP3s.

## Phone sync (Dad stars from his phone)

Dad can give and take away stars from his phone, and the tablet picks them up within seconds,
and he can see her practice habits there, change a few of the tablet's settings, and enter hand
positions. Synced: stars, "I'm learning it" ticks, practice time (minutes per day, the goal that
day, whether it was met, and minutes per song), a few settings (her current book, the daily
practice goal, the "lock the recordings until half the goal" switch, and the technique tips: how
often and which are on), and each song's hand position. Book files, speeds, page turns and every other setting stay on the tablet. Without a backend in the build, none of this shows and the app works as
before.

**Backend, once:** a free [Supabase](https://supabase.com) project. Run
each file in `supabase/migrations/`, in name order, in it (SQL editor, or `supabase db push`), then
in the GitHub repo set two Actions **variables** (Settings → Secrets and variables → Actions →
Variables): `SUPABASE_URL` (`https://<ref>.supabase.co`) and `SUPABASE_PUBLISHABLE_KEY`
(`sb_publishable_…`). Both are public by design; the database only answers through four functions
that check a device token. For a local build put them in `.env.local` as `VITE_SUPABASE_URL` and
`VITE_SUPABASE_KEY`. If the tablet's Family Link profile only allows approved sites, allow the
project's `supabase.co` address. A free project is paused after about a week with no use; the
app keeps working offline, and syncs again once it's resumed in the Supabase dashboard.

**Linking:**
1. Tablet: Dad tools → **Phone sync** → **Start syncing from this tablet**. This uploads the
   tablet's progress. Then **Add a device** shows a code like `A3K6-V6SM` (one use, 15 minutes).
2. Phone: open the app's address in Chrome (and *Add to home screen* if you like). Tap
   **Setting up Dad's phone? Dad tools →**, choose a PIN for the phone, then **Use as Dad's
   phone** and type the code. From then on the phone opens straight to its two tabs, and shows
   no music:
   - **⭐ Stars:** units and songs with ☆ Star / ★ Starred (taking a star away asks first), a
     ✋ button per song that opens the same hand-position editor as tablet Dad mode (dashed until
     a position is set; on a phone the keyboard scrolls sideways so the keys stay big enough to
     tap; the book pages aren't on the phone, so copy the diagram from the paper book), the
     book picker (it opens on her book; picking another only browses), **Her tablet** (her
     book, the daily goal, the recordings lock, the technique tips), and Phone sync.
   - **⏱ Practice:** today, the last 7 days and the goal streak (or the daily average when no
     goal is set); a 4-week calendar shaded by minutes, with a ✓ on goal days; tap a day for its
     minutes per song; and minutes per song over 7 days or 4 weeks. Read-only.
3. Either device can add more devices or **Unlink** one (a lost phone, say). Unlinked devices
   keep their own copy and stop syncing.

**When it syncs:** when the app opens or comes back on screen, when it's back online, every
minute while it's on screen, 1.5 s after a tick, star, setting or hand-position change, and as it goes to the
background (practice first, sent with `keepalive` so it finishes after the app is gone). Changes
made offline are kept and sent later.

**Instant updates:** while the app is on screen, each linked device listens on its family's
[Supabase Realtime](https://supabase.com/docs/guides/realtime/broadcast) broadcast channel
(`src/lib/realtime.ts`; the client library is only loaded once linked). After a device sends a
change it posts a "poke" there, and the family's other open devices sync within a second or two
instead of within the minute. A poke carries no data; everything still goes through the
token-checked functions. The channel name is a random secret per family that only
`sync_settings` hands out, so only linked devices know it. This needs Realtime's public
channels, which new Supabase projects allow by default (Project Settings → Realtime: "Allow
public access" on). Without Realtime, or offline, the regular syncs still run.

**How it works:** no accounts or email. Linking gives each device a long random token, kept in
its IndexedDB (`syncDevice` setting) and stored only as a hash on the server. The tables are in a
`private` schema that the API doesn't expose; the app calls `create_family`,
`create_pairing_code`, `redeem_pairing_code`, `list_devices`, `remove_device` and
`sync_progress`, which find the family from the token. `sync_progress` takes this device's
changes and returns every row (a few hundred at most); `syncSnapshot` remembers what the server
last said, so only newer changes are sent. Each field has one owner and the newer change to it
wins: "learning" is hers, the star is Dad's (on the phone or in tablet Dad mode). So her ticks
can never undo a star, and a later unstar from the phone does stick. Reset progress and "Replace
everything" count as new changes, so they reach the phone too instead of being synced back.
Practice days go through `sync_practice` (migration `20261213100000_practice_sync.sql`): time
only grows, so the longer time, a met goal and each song's longer time win, and nothing can
lose practice. The tablet sends days holding more than the server is known to have
(`practiceSnapshot`); every device gets the family's last 400 days back. Settings go through
`sync_settings` (migrations `20261213200000_settings_sync.sql` and `20261213400000_tip_settings.sql`): only the settings above,
each checked for type and range, and the newer change wins. Each device notes when it last
changed each one (`settingsTimes`); a tablet's settings from before sync go up as changed at the
epoch, so they seed the server but lose to any real change, and a phone never sends its untouched
defaults. Hand positions go through `sync_hands` (migration `20261213300000_hands_sync.sql`), one
row per song, the same way: the newer change wins, a cleared position is kept (as null) so
clearing syncs too, and each position is checked (five slots a hand, piano keys only, no key
twice, at least one finger). `handsTimes` and `handsSnapshot` play the parts of `settingsTimes`
and `settingsSnapshot`. The family count is capped at 10 so the public key can't fill the database.

**Tests:** `src/lib/sync.test.ts` and `npm run e2e:sync` run the real migration in
[PGlite](https://pglite.dev) (`scripts/pglite-backend.mjs`), called the way Supabase's REST API
calls it.

## Using it

- **The student:** Home → **Keep going**, or tap any item. The **Book** menu at the top switches books: the current
  book (Dad tools → Books, Primer C to start) has Keep going, the unit "Done!" badges and the
  warm-ups; the other books can be browsed in full. Warm-up songs are picked from the other books,
  and the Warm-up section is hidden when its songs come from the current book. Tick **I'm learning it**. The **Speed**
  button opens a small picker (50–100, ± for 5% steps) that slows the backing track without changing
  pitch; each song remembers its speed. Volume is one setting for every song: a tall slider in the
  landscape sidebar, or the speaker button in portrait. The screen stays awake on the item screen.
  To move on, tap **Next**: on a two-page song it turns to the second page first, then goes on to
  the next song. **Last** is the reverse: back a page, then to the previous song's last page.
  Swiping works too: left past the last page, right on the first page to go back one.
  Next follows book order (warm-up songs first, then on to where "Keep going" would go), and
  the house button always returns straight to Home.
- **Page turns with the recording:** on a two-page song, Dad marks where the page turns: in Dad
  mode, play the track and tap **Turn to p. N here** at that spot (a bar or so early gives her
  time to read ahead); **Clear** removes it. From then on the page follows the track: it turns
  when the music reaches that point, at any speed (the mark is a position in the recording),
  and goes back to page 1 on **Start again** or when she scrubs back. Between turns she can still
  swipe by hand. Turn points are kept on the tablet (`pageTurns` setting, keyed by item ID; see
  `src/lib/turns.ts`) and are in the progress backup, never in `books/*.json`.
  While the track is playing, swipes and Next/Last only turn pages and never change song, so a
  stray swipe can't stop the music mid-song; pause to move on.
- **Hand position:** the **Hands** button in the player's controls opens a big keyboard (two
  octaves or more, with middle C marked) showing a numbered dot where each finger starts:
  left hand in blue, right hand in orange, 1 = thumb. Dad copies it from the little diagram in
  the corner of the song's page: in Dad mode tap **Set hands**, pick a hand and finger, then tap
  the key (fingers step 1, 2, 3… by themselves; tap a numbered key to take it off). **C
  position**, **Middle C position** and **Same as** the last song with one are quick starts.
  The app doesn't read the diagram from the PDF: the drawings vary too much to read reliably.
  She only sees the button on songs Dad has set. Dad can also set them from his phone (README
  "Phone sync"). Positions are kept on the device (`handPositions` setting, keyed by item ID; see
  `src/lib/hands.ts`), synced to a linked phone, and in the progress backup, never in `books/*.json`.
- **Metronome:** a little pendulum metronome in the controls. Tap it to start or stop a steady
  tick; the pendulum swings in time, reaching the end of its swing on each tick. Drag up or down
  on it to slide the weight: up the rod is slower, down by the pivot faster, snapping to the
  classic markings from 40 to 208 (arrow keys step one marking). The metronome and the backing
  track take turns: Play stops the metronome, and starting the metronome pauses the music.
  While it ticks, the volume slider (shown in orange) sets the metronome's own volume. Tempo and
  volume are one setting each for every song (`src/lib/metronome.ts`).
- **My Piano Journey:** the button under the book title on Home opens a map like the paper one on
  the fridge: each book (Primer C, Primer D, in book order) is a winding road with a numbered stop
  per unit. A stop is colored in gold once both of the unit's songs are starred, and two little
  stars under it fill in song by song. The road turns orange as far as every stop is colored in,
  "You are here" marks the first unfinished unit of the current book, and the book after the last
  one (Blast Off Bridge) shows as "Coming up". Tap a stop to see its songs and open one. Stops
  colored in since she last looked color in as she watches, once (`journeySeen` setting; see
  `src/lib/journey.ts`). It only shows the stars; there's nothing to change on it.
- **Bigger music:** the white margins around each page are trimmed away (on by default; Dad
  tools → Other to switch off). The printed area is found from a small render of each page
  (`src/lib/trim.ts`), and all pages of a song share one trim box so they show at the same size.
- **Daily practice goal:** set in Dad tools (off by default, 5-minute steps). A ring in the bottom
  corner (Home and song pages) fills as she practises and turns gold with **Goal met!** once she
  reaches it, with a banner at that moment. Time counts while a song's page is open and the app
  is on screen, not in Dad mode, and pauses after 5 minutes with no tap and no backing track
  playing. Each day's minutes are kept in IndexedDB (`practice` store, keyed by the tablet's local
  date), with the seconds spent on each song (`items`, by item ID); Dad tools shows the last 14
  days, the number of days the goal was met and the current streak, and a synced phone shows
  more (README "Phone sync"). Practice days are in the progress backup; "Reset progress" keeps them.
  While a goal is set, the backing tracks stay locked each day until she has practised half of
  it (Play shows a padlock and the line under the player says how long is left; the ring has a
  mark at the halfway point). Never locked in Dad mode; Dad tools has a switch to turn it off.
  While locked, each song with a track in the lowest unit of the current book that still has stars
  missing gets **one listen a day**: the first Play uses it; pause and resume are fine, but Start
  again and the scrubber are off, and it ends when the track finishes or she leaves the song. The
  songs she's used it on are saved with the day (`listened` on the practice record).
- **Technique tips:** a 🔔 bell on each song page. After every 5 minutes of practice (the time
  the practice ring counts, with or without a goal) a tip waits behind it: the bell glows, wiggles
  and shows how many are waiting (at most 3; extra ones are skipped, not saved up). Tapping it
  shows them one at a time ("Sit up tall, with a straight back.", "Keep your thumbs up on the
  keys.", "Curve your fingers…" and so on); with none waiting it shows the last one again. Nothing
  pops up over the music by itself. Only the tips Dad has ticked come up, in turn, carrying on from
  day to day; three are on to start (sit up tall, thumbs up, curved fingers), so he can add more as
  she's ready. Dad tools → Daily practice goal, or **Her tablet** on his phone, sets how often (3, 5
  or 10 minutes, or off) and which tips are on. The list is in `src/lib/tips.ts`; each tip's `id`
  is permanent (Dad's choices are saved by it).
- **Dad mode:** long-press the book title (Home) or the item title (item screen) and enter the
  4-digit PIN (set on first use). Star/unstar items, and in **Dad tools**: choose the current book, load a book, calibrate
  pages, set warm-up songs, set the daily practice goal and technique tips, export/import progress, remove a book's files, reset progress. Dad
  mode ends after 5 minutes without a tap, or when the app goes to the background.

## Adding a book

Add `books/<id>.json` following the schema in `SPEC.md` §4 (item IDs are permanent — never
rename them), rebuild, then load its files and calibrate in Dad mode. The `role` field in the
SPEC's schema is no longer used: which book is current is a Dad tools setting.

## Implementation notes

- Stack: Vite + React + TypeScript, `pdfjs-dist`, `vite-plugin-pwa` (Workbox), `idb`. Fonts
  (Fredoka, Nunito) and pdf.js fonts/cmaps are bundled so nothing needs the network.
- IndexedDB stores: `progress` (records keyed by item ID), `files` (blobs), `books` (local per-book
  state: page offset, which tracks are loaded), `settings` (PIN hash, warm-up list, and for phone
  sync `syncDevice`, `syncSnapshot`, `practiceSnapshot` and `deviceMode`).
- `lastSpeed` lives on the progress record (per spec) but changing speed does **not** bump
  `updatedAt`: speed is local-only and isn't in the v2 table, so a speed tweak must not out-date a
  newer star change from Dad's phone. Every learning/star change does set `updatedAt`.
- `mergeRecord` in `src/lib/progress.ts` implements the §8 conflict rule per field: each record
  has `learningAt` (her field) and `starAt` (Dad's), and the newer change to each wins, so a Dad
  star is never undone by a child write. Records saved before sync fall back to `updatedAt`.
  Progress import ("Merge") and phone sync both use it.
- Page fit: fit-to-width in portrait (per spec); in landscape the whole page is fitted to the
  full screen height so she doesn't have to scroll mid-song, with the title and controls in a
  right-hand sidebar.
- Dad mode isn't dropped while the system file picker is open (Android backgrounds the page then).
- Full screen: the first tap after opening (outside Dad tools) enters full screen, hiding
  Chrome's toolbar and Android's bars; browsers only allow this from a tap. Back or switching
  apps exits it and the next tap re-enters. Switch it off in Dad tools → Other.
- Hash routing (`#/item/<id>`) so deep links work on any static host and offline.
