import type { ProgressExport, ProgressMap, ProgressRecord } from "../types";
import { isValidRecord } from "./progress";

export function buildExport(progress: ProgressMap, warmupItemIds: string[]): ProgressExport {
  return {
    app: "pianotracker",
    kind: "progress",
    version: 1,
    exportedAt: new Date().toISOString(),
    records: Object.values(progress),
    settings: { warmupItemIds },
  };
}

export function downloadExport(data: ProgressExport) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `piano-progress-${data.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function parseExport(text: string): { records: ProgressRecord[]; warmupItemIds?: string[] } {
  const data = JSON.parse(text);
  const raw: unknown[] = Array.isArray(data) ? data : data?.records;
  if (!Array.isArray(raw)) throw new Error("This doesn't look like a progress backup.");
  const records = raw.filter(isValidRecord);
  if (records.length !== raw.length) throw new Error(`${raw.length - records.length} records in this file are not valid.`);
  const w = data?.settings?.warmupItemIds;
  return { records, warmupItemIds: Array.isArray(w) && w.every((x: unknown) => typeof x === "string") ? w : undefined };
}
