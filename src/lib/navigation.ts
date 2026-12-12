import type { BookItem, BookMap, ProgressMap } from "../types";
import { allItems, findItem } from "./books";
import { nextItem } from "./progress";

export interface Neighbours {
  prev?: BookItem;
  next?: BookItem;
}

/**
 * Previous/next item for the item screen's Next button and swipe.
 * - Current book: plain book order, bonus pages included (no skipping, so it's predictable).
 * - Warm-up song: the warm-up list in Dad's order; after the last one, continue where
 *   "Keep going" would (first unstarred core item of the main book).
 */
export function neighbours(itemId: string, warmupIds: string[], mainBook: BookMap | undefined, progress: ProgressMap): Neighbours {
  const w = warmupIds.indexOf(itemId);
  if (w >= 0) {
    const prev = w > 0 ? findItem(warmupIds[w - 1])?.item : undefined;
    let next = w < warmupIds.length - 1 ? findItem(warmupIds[w + 1])?.item : undefined;
    if (!next && mainBook) next = nextItem(mainBook, progress) ?? allItems(mainBook)[0];
    return { prev, next };
  }
  const ref = findItem(itemId);
  if (!ref) return {};
  const list = allItems(ref.book);
  const i = list.findIndex((x) => x.id === itemId);
  return { prev: list[i - 1], next: list[i + 1] };
}
