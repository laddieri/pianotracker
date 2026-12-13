import type { PracticeDay } from "./lib/practice";
// Book maps (books/*.json). Only titles, page numbers and file names.
export type ItemType = "piece" | "scale" | "finger" | "rote" | "compose";

export interface BookItem {
  id: string; // permanent; progress is keyed by it
  type: ItemType;
  title: string;
  page: number; // printed page
  pageEnd: number;
  track?: string; // MP3 file name
  core: boolean;
}

export interface BookUnit {
  id: string;
  number: number;
  title: string;
  pageStart?: number;
  pageEnd?: number;
  items: BookItem[];
}

export interface BookMap {
  schemaVersion: 1;
  id: string;
  title: string;
  series?: string;
  pdfFile: string;
  pdfPageOffset: number | null;
  certificatePage?: number;
  next?: string;
  extraTracks?: string[];
  units: BookUnit[];
}

// SPEC §8 — designed for v2 sync.
export type ProgressRecord = {
  itemId: string;
  learning: boolean;
  starred: boolean;
  starredAt?: string;
  /** When "learning" last changed (her field). Missing on records saved before phone sync. */
  learningAt?: string;
  /** When the star was last given or taken away (Dad's field). Missing on older records. */
  starAt?: string;
  lastSpeed?: number; // 0.5–1.0, local convenience (not synced)
  updatedAt: string;
  updatedBy: "child" | "dad";
};

export type ProgressMap = Record<string, ProgressRecord>;

// Locally stored per-book state (never in the repo JSON).
export interface BookLocalState {
  bookId: string;
  pdfPageOffset: number | null;
  importedAt?: string;
  pdfName?: string;
  pdfSize?: number;
  /** itemId -> stored file name for its track */
  tracks: Record<string, { name: string; size: number }>;
}

export interface StoredFile {
  key: string; // `${bookId}/pdf` or `${bookId}/track/${itemId}`
  bookId: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
}

export interface ProgressExport {
  app: "pianotracker";
  kind: "progress";
  version: 1;
  exportedAt: string;
  records: ProgressRecord[];
  settings?: {
    warmupItemIds?: string[];
    practiceGoalMinutes?: number;
    /** itemId -> track times where its pages turn (added later). */
    pageTurns?: Record<string, number[]>;
    /** itemId -> starting key of each finger (added later). */
    handPositions?: Record<string, { lh: (number | null)[]; rh: (number | null)[] }>;
  };
  /** Daily practice time (added later; older backups don't have it). */
  practiceDays?: PracticeDay[];
}
