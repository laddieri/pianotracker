# CLAUDE.md

A tablet PWA for a young beginner practicing from the Supersonics Piano method books. Her dad teaches a weekly lesson and gives the final sign-off ("star") on each song.

## Read first

1. **`docs/teaching-plan.md`**: the current teaching decisions (which book, what's skipped, the star rule, pacing) and the **Open items for the app** list. These decisions are made in a separate planning chat. Where it disagrees with SPEC.md, **the teaching plan wins**, because it is newer.
2. **`SPEC.md`**: the original design and the v2 (phone sync) plan.

When a change finishes an item in "Open items for the app," tick it in the same PR. Don't change the "Current plan" section on your own. If a code change makes something there untrue, say so in the PR description so it can be updated from the planning chat.

## Privacy (this repo is public)

- **Never write the student's name** anywhere in the repo or its history: code, comments, docs, test data, fixtures, branch names, commit messages, or PR titles and descriptions. Call her "the student" or "she."
- Don't add other personal details about her either: school, birthday, photos, or recordings.
- If the app ever needs to greet her by name, read it from a setting stored on the device (for example a Dad-mode field saved in IndexedDB), never from code or a committed file.

## Book content (licensed)

Never commit PDFs, MP3s or page images. `.gitignore` already blocks them, so don't override it. `books/*.json` holds only titles, page numbers and file names. Item IDs in those files are permanent: never rename them, because saved progress is keyed by them.

## Checks before a PR

`npm test`, `npm run build`, and `npm run e2e` (after `npm run fixtures`) when the change touches screens or import.
