// "My Piano Journey": each book is a winding road with a stop (circle) per unit, colored in
// once the unit is complete. Like the paper map on the fridge; pure layout and state here.
import type { BookMap, ProgressMap } from "../types";
import { isUnitComplete } from "./progress";

/** Drawing units (SVG user units); the drawing scales to the screen. */
export const MAP_W = 1000;
export const PER_ROW = 5;
const ROW_H = 230;
const TOP = 120;
const X0 = 110;
const DX = (MAP_W - 2 * X0) / (PER_ROW - 1);
/** How far a U-turn at a row's end swings out past the last stop. */
const TURN = 90;

export interface Point {
  x: number;
  y: number;
}

/** Where stop i sits: rows of five, back and forth like a road down the page. */
export function stopAt(i: number): Point {
  const row = Math.floor(i / PER_ROW);
  const col = i % PER_ROW;
  const x = row % 2 === 0 ? X0 + col * DX : MAP_W - X0 - col * DX;
  return { x, y: TOP + row * ROW_H };
}

export function mapHeight(stops: number): number {
  return TOP + Math.max(0, Math.ceil(stops / PER_ROW) - 1) * ROW_H + 130;
}

/** The road from stop `from` to stop `from + 1`: straight along a row, a U-turn between rows. */
function leg(from: number): string {
  const a = stopAt(from);
  const b = stopAt(from + 1);
  if (a.y === b.y) return ` L ${b.x} ${b.y}`;
  const out = a.x > MAP_W / 2 ? a.x + TURN : a.x - TURN;
  return ` C ${out} ${a.y} ${out} ${b.y} ${b.x} ${b.y}`;
}

/** The road through the first `upTo` + 1 stops (from the start flag to stop `upTo`). */
export function roadPath(upTo: number): string {
  const s = stopAt(0);
  let d = `M ${s.x - 80} ${s.y} L ${s.x} ${s.y}`;
  for (let i = 0; i < upTo; i++) d += leg(i);
  return d;
}

/** The road on past the last stop to the finish (the book's end). */
export function finishPoint(stops: number): Point {
  const last = stopAt(stops - 1);
  const row = Math.floor((stops - 1) / PER_ROW);
  return { x: last.x + (row % 2 === 0 ? 85 : -85), y: last.y };
}

export interface StopState {
  unitId: string;
  number: number;
  title: string;
  done: boolean;
  /** One per core song: starred or not. */
  songs: { id: string; title: string; starred: boolean }[];
}

export function bookStops(book: BookMap, progress: ProgressMap): StopState[] {
  return book.units.map((u) => ({
    unitId: u.id,
    number: u.number,
    title: u.title,
    done: isUnitComplete(u, progress),
    songs: u.items.filter((i) => i.core).map((i) => ({ id: i.id, title: i.title, starred: !!progress[i.id]?.starred })),
  }));
}

/** How many stops, from the start, are all colored in: the road is colored that far. */
export function leadingDone(stops: StopState[]): number {
  const i = stops.findIndex((s) => !s.done);
  return i === -1 ? stops.length : i;
}

/** Units colored in since she last looked (they get the coloring-in animation once). */
export function newlyDone(doneIds: string[], seen: string[]): string[] {
  const s = new Set(seen);
  return doneIds.filter((id) => !s.has(id));
}
