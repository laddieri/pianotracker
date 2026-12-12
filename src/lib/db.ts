import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { BookLocalState, ProgressRecord, StoredFile } from "../types";
import type { PracticeDay } from "./practice";

// Progress and file blobs live in separate object stores (SPEC §8).
interface PianoDB extends DBSchema {
  progress: { key: string; value: ProgressRecord };
  files: { key: string; value: StoredFile; indexes: { byBook: string } };
  books: { key: string; value: BookLocalState };
  settings: { key: string; value: unknown };
  practice: { key: string; value: PracticeDay };
}

let dbPromise: Promise<IDBPDatabase<PianoDB>> | null = null;

export function db() {
  dbPromise ??= openDB<PianoDB>("pianotracker", 2, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore("progress", { keyPath: "itemId" });
        const files = d.createObjectStore("files", { keyPath: "key" });
        files.createIndex("byBook", "bookId");
        d.createObjectStore("books", { keyPath: "bookId" });
        d.createObjectStore("settings");
      }
      // v2: daily practice time, one record per local date.
      if (oldVersion < 2) d.createObjectStore("practice", { keyPath: "date" });
    },
  });
  return dbPromise;
}

// ---------- progress ----------
export async function getAllProgress(): Promise<ProgressRecord[]> {
  return (await db()).getAll("progress");
}
export async function putProgress(r: ProgressRecord) {
  await (await db()).put("progress", r);
}
export async function putManyProgress(rs: ProgressRecord[]) {
  const tx = (await db()).transaction("progress", "readwrite");
  await Promise.all([...rs.map((r) => tx.store.put(r)), tx.done]);
}
export async function clearProgress() {
  await (await db()).clear("progress");
}

// ---------- practice days ----------
export async function getAllPracticeDays(): Promise<PracticeDay[]> {
  return (await db()).getAll("practice");
}
export async function putPracticeDays(days: PracticeDay[]) {
  const tx = (await db()).transaction("practice", "readwrite");
  await Promise.all([...days.map((d) => tx.store.put(d)), tx.done]);
}

// ---------- settings ----------
export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get("settings", key)) as T | undefined;
}
export async function setSetting(key: string, value: unknown) {
  await (await db()).put("settings", value, key);
}

// ---------- books & files ----------
export const pdfKey = (bookId: string) => `${bookId}/pdf`;
export const trackKey = (bookId: string, itemId: string) => `${bookId}/track/${itemId}`;

export async function getBookState(bookId: string): Promise<BookLocalState | undefined> {
  return (await db()).get("books", bookId);
}
export async function getAllBookStates(): Promise<BookLocalState[]> {
  return (await db()).getAll("books");
}
export async function putBookState(s: BookLocalState) {
  await (await db()).put("books", s);
}

export async function getFile(key: string): Promise<StoredFile | undefined> {
  return (await db()).get("files", key);
}

/** Store (or overwrite) a book's files. Files not given are kept. Progress is untouched. */
export async function saveBookFiles(files: StoredFile[]) {
  const tx = (await db()).transaction("files", "readwrite");
  for (const f of files) await tx.store.put(f);
  await tx.done;
}

/** Remove a book's PDF and tracks, keeping its progress and calibration. */
export async function removeBookFiles(bookId: string) {
  const d = await db();
  const tx = d.transaction(["files", "books"], "readwrite");
  const files = tx.objectStore("files");
  const keys = await files.index("byBook").getAllKeys(bookId);
  for (const k of keys) await files.delete(k);
  const books = tx.objectStore("books");
  const s = await books.get(bookId);
  if (s) await books.put({ ...s, tracks: {}, pdfName: undefined, pdfSize: undefined, importedAt: undefined });
  await tx.done;
}
