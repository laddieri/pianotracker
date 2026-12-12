import type { ProgressExport, ProgressMap, ProgressRecord } from "../types";
import { isValidRecord } from "./progress";
import { isValidDay, type PracticeDay, type PracticeDays } from "./practice";
import { cleanTurns, type PageTurns } from "./turns";
import { cleanHands, type HandPositions } from "./hands";

export function buildExport(
  progress: ProgressMap,
  warmupItemIds: string[],
  practiceDays: PracticeDays = {},
  practiceGoalMinutes = 0,
  pageTurns: PageTurns = {},
  handPositions: HandPositions = {},
): ProgressExport {
  return {
    app: "pianotracker",
    kind: "progress",
    version: 1,
    exportedAt: new Date().toISOString(),
    records: Object.values(progress),
    settings: { warmupItemIds, practiceGoalMinutes, pageTurns, handPositions },
    practiceDays: Object.values(practiceDays),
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

export interface ParsedExport {
  records: ProgressRecord[];
  warmupItemIds?: string[];
  practiceDays: PracticeDay[];
  practiceGoalMinutes?: number;
  /** Absent in backups made before page turns existed. */
  pageTurns?: PageTurns;
  /** Absent in backups made before hand positions existed. */
  handPositions?: HandPositions;
}

export function parseExport(text: string): ParsedExport {
  const data = JSON.parse(text);
  const raw: unknown[] = Array.isArray(data) ? data : data?.records;
  if (!Array.isArray(raw)) throw new Error("This doesn't look like a progress backup.");
  const records = raw.filter(isValidRecord);
  if (records.length !== raw.length) throw new Error(`${raw.length - records.length} records in this file are not valid.`);
  const w = data?.settings?.warmupItemIds;
  const days: unknown[] = Array.isArray(data?.practiceDays) ? data.practiceDays : [];
  const g = data?.settings?.practiceGoalMinutes;
  return {
    records,
    warmupItemIds: Array.isArray(w) && w.every((x: unknown) => typeof x === "string") ? w : undefined,
    practiceDays: days.filter(isValidDay),
    practiceGoalMinutes: typeof g === "number" && g >= 0 ? g : undefined,
    pageTurns: data?.settings?.pageTurns === undefined ? undefined : cleanTurns(data.settings.pageTurns),
    handPositions: data?.settings?.handPositions === undefined ? undefined : cleanHands(data.settings.handPositions),
  };
}
