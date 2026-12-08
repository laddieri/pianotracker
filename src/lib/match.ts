import type { BookMap } from "../types";
import { trackItems } from "./books";

/**
 * Normalize a file or track name for matching (SPEC §6.2):
 * lowercase, strip extension and punctuation, collapse spaces,
 * ignore a trailing "backing track" or "audio".
 */
export function normalizeName(name: string): string {
  let s = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  s = s.replace(/\.(mp3|m4a|wav|ogg|aac|pdf)$/i, "");
  s = s.replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  // Strip trailing suffixes, possibly stacked ("... backing track audio").
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\s*(backing track|audio)$/, "").trim();
  } while (s !== prev && s.length > 0);
  return s;
}

export interface MatchResult {
  pdf: File | null;
  /** itemId -> file */
  matched: Record<string, File>;
  /** items with a track that no file matched */
  unmatchedItems: string[];
  /** selected files that matched nothing (excluding known extras) */
  unmatchedFiles: File[];
  /** files that match the book's extraTracks list (ignored) */
  extraFiles: File[];
  /** selected PDFs other than the book's */
  otherPdfs: File[];
}

function isPdf(f: File) {
  return /\.pdf$/i.test(f.name) || f.type === "application/pdf";
}

export function matchFiles(book: BookMap, files: File[]): MatchResult {
  const result: MatchResult = {
    pdf: null,
    matched: {},
    unmatchedItems: [],
    unmatchedFiles: [],
    extraFiles: [],
    otherPdfs: [],
  };

  const pdfs = files.filter(isPdf);
  const audio = files.filter((f) => !isPdf(f));

  const wantPdf = normalizeName(book.pdfFile);
  result.pdf = pdfs.find((f) => normalizeName(f.name) === wantPdf) ?? null;
  // If exactly one PDF was chosen and the name differs, still use it — Dad picked it for this book.
  if (!result.pdf && pdfs.length === 1) result.pdf = pdfs[0];
  result.otherPdfs = pdfs.filter((f) => f !== result.pdf);

  const byName = new Map<string, File>();
  for (const f of audio) {
    const k = normalizeName(f.name);
    if (!byName.has(k)) byName.set(k, f);
  }
  const used = new Set<File>();
  for (const item of trackItems(book)) {
    const f = byName.get(normalizeName(item.track!));
    if (f && !used.has(f)) {
      result.matched[item.id] = f;
      used.add(f);
    } else {
      result.unmatchedItems.push(item.id);
    }
  }
  const extras = new Set((book.extraTracks ?? []).map(normalizeName));
  for (const f of audio) {
    if (used.has(f)) continue;
    if (extras.has(normalizeName(f.name))) result.extraFiles.push(f);
    else result.unmatchedFiles.push(f);
  }
  return result;
}
