# Teaching plan

This file is maintained from the planning chat, where teaching decisions are made. It says **what** the student is working on and **how progress counts**. SPEC.md describes how the app was first designed; where the two disagree, this file wins.

_Last updated: 2026-12-12_

## Current plan

- **Book order:** all of **Primer C** first (changed from "a couple of review weeks"), then **Primer D**, then **Blast Off Bridge**, then Book 1.
- **What counts, in every book so far:** the **two songs in each unit, and nothing else.** Skip the scale challenges, rhythm challenges (Primer C), finger challenges (Primer D), rote pieces and compositions.
- **Unit complete:** both songs in the unit are starred. The student then colors in that unit's stop on the paper map.
- **Star rule:** only Dad gives the star ("I can play it!"), when she plays the song with its backing track at full speed without stopping. She ticks "I'm learning it" herself.
- **Pacing:** at least one unit a week, and faster is welcome. The app never says she's behind or sets deadlines. Weekly goals are written on the paper practice log.
- **Practice routine:** one lesson a week with Dad, plus about 20–30 minutes of practice on her own each day.
- **Paper vs app:**
  - On paper (fridge): the progress map and the monthly practice log.
  - In the app (tablet): the music, the backing tracks and the checklist.
  - The app also has an optional daily practice goal (Dad tools, off by default). While a goal is set, backing tracks unlock once half the goal is practiced; before that, each song in her current unit can be heard once a day.
- **Rewards:** no money for now.

## Open items for the app

- [x] **Current book as a Dad-mode setting** (default: Primer C) instead of the `role` field in the book JSON. Keep going, unit Done badges and the celebration screen follow the current book. Primer D stays browsable as a tab until Dad switches.
- [x] **Primer C two-page songs:** Toucan Twist 28–29, Hot Sands 42–43, Wally Whale 68–69 (`pageEnd` fixed in `books/primer-c.json`).
- [ ] **Primer D songs only:** remove the scale, finger, rote and compose items from `books/primer-d.json`, keeping every song's item ID unchanged. Update the unit tests and e2e script that use those items.
- [x] **Warm-up section:** not needed while Primer C is the current book. Hide it when the current book is the one the warm-up songs come from. Low priority.
- [ ] **v2: Dad stars from his phone** (SPEC §10). Later.
