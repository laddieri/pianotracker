/** Part of a page, as fractions of its width and height (0–1). */
export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const INK = 200; // average RGB below this counts as printed (not paper)
const PAD = 0.015; // keep a little paper around the music
const MIN_SIZE = 0.2; // a "content" box smaller than this is probably a stray mark: don't trim

/**
 * Finds the printed area of a rendered page, so the white margins can be cut away.
 * A row or column counts as printed if a few of its pixels are dark, which ignores
 * the odd speck of scanner dust. Returns null when there's nothing sensible to trim.
 */
export function findContentBox({ data, width, height }: Pixels): CropBox | null {
  const rows = new Uint32Array(height);
  const cols = new Uint32Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 0 && data[i] + data[i + 1] + data[i + 2] < INK * 3) {
        rows[y]++;
        cols[x]++;
      }
    }
  }
  const minRow = Math.max(2, Math.round(width * 0.003));
  const minCol = Math.max(2, Math.round(height * 0.003));
  const top = rows.findIndex((n) => n >= minRow);
  if (top < 0) return null;
  const bottom = height - 1 - [...rows].reverse().findIndex((n) => n >= minRow);
  const left = cols.findIndex((n) => n >= minCol);
  const right = width - 1 - [...cols].reverse().findIndex((n) => n >= minCol);

  const x0 = Math.max(0, left / width - PAD);
  const y0 = Math.max(0, top / height - PAD);
  const x1 = Math.min(1, (right + 1) / width + PAD);
  const y1 = Math.min(1, (bottom + 1) / height + PAD);
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  if (box.w < MIN_SIZE || box.h < MIN_SIZE) return null;
  if (box.w > 0.98 && box.h > 0.98) return null; // no margins worth trimming
  return box;
}

/**
 * One box that covers every page of a song, so all its pages are trimmed alike and shown at the
 * same size (a half-empty last page isn't blown up). A page with nothing to trim keeps it all.
 */
export function unionBoxes(boxes: (CropBox | null)[]): CropBox | null {
  if (!boxes.length || boxes.some((b) => !b)) return null;
  const x0 = Math.min(...boxes.map((b) => b!.x));
  const y0 = Math.min(...boxes.map((b) => b!.y));
  const x1 = Math.max(...boxes.map((b) => b!.x + b!.w));
  const y1 = Math.max(...boxes.map((b) => b!.y + b!.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
