import type { BookItem, BookMap, BookUnit } from "../types";

// Every books/*.json is bundled. Adding a book = adding a JSON file.
const modules = import.meta.glob<{ default: BookMap }>("../../books/*.json", { eager: true });

export const BOOKS: BookMap[] = Object.values(modules)
  .map((m) => m.default)
  .filter((b) => b && b.schemaVersion === 1)
  .sort((a, b) => a.title.localeCompare(b.title));

/** "Supersonics Primer D" -> "Primer D" */
export const shortTitle = (b: BookMap) => b.title.replace(/^Supersonics\s+/i, "");

export function getBook(id: string): BookMap | undefined {
  return BOOKS.find((b) => b.id === id);
}

/** The book she works through first (see docs/teaching-plan.md). Dad changes it in Dad tools. */
export const DEFAULT_CURRENT_BOOK_ID = "primer-c";

export function defaultCurrentBook(): BookMap | undefined {
  return getBook(DEFAULT_CURRENT_BOOK_ID) ?? BOOKS[0];
}

/** The current book: Keep going, unit "Done!" badges, the celebration and the one-listen unit follow it. */
export function currentBook(id: string): BookMap | undefined {
  return getBook(id) ?? defaultCurrentBook();
}

/** The books that aren't current: browsable, and where warm-up songs come from. */
export function otherBooks(currentId: string): BookMap[] {
  const cur = currentBook(currentId);
  return BOOKS.filter((b) => b.id !== cur?.id);
}

export interface ItemRef {
  book: BookMap;
  unit: BookUnit;
  item: BookItem;
}

export function findItem(itemId: string, books: BookMap[] = BOOKS): ItemRef | undefined {
  for (const book of books) {
    for (const unit of book.units) {
      const item = unit.items.find((i) => i.id === itemId);
      if (item) return { book, unit, item };
    }
  }
  return undefined;
}

export function allItems(book: BookMap): BookItem[] {
  return book.units.flatMap((u) => u.items);
}

export function trackItems(book: BookMap): BookItem[] {
  return allItems(book).filter((i) => i.track);
}
