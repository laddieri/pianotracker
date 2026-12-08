// Generates DUMMY book files for local testing: a PDF per book whose pages
// show a printed page number and the song title, and a short tone MP3 per track.
// Output goes to $BOOK_FILES_DIR (default ./test-fixtures, which is gitignored).
// Never put the real licensed PDFs/MP3s in the repo.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const root = join(import.meta.dirname, "..");
const out = process.env.BOOK_FILES_DIR ?? join(root, "test-fixtures");
const OFFSET = 2; // dummy PDFs have 2 front pages before printed page 1

for (const f of readdirSync(join(root, "books")).filter((f) => f.endsWith(".json"))) {
  const book = JSON.parse(readFileSync(join(root, "books", f), "utf8"));
  const dir = join(out, book.id);
  mkdirSync(dir, { recursive: true });

  const byPage = new Map();
  for (const u of book.units)
    for (const it of u.items)
      for (let p = it.page; p <= it.pageEnd; p++) byPage.set(p, `${it.title}${it.pageEnd > it.page ? ` (${p - it.page + 1}/${it.pageEnd - it.page + 1})` : ""}`);
  const last = Math.max(book.certificatePage ?? 0, ...byPage.keys()) + 1;

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= last + OFFSET; i++) {
    const page = pdf.addPage([595, 842]); // A4
    const printed = i - OFFSET;
    page.drawRectangle({ x: 30, y: 30, width: 535, height: 782, borderColor: rgb(0.8, 0.8, 0.85), borderWidth: 2 });
    if (printed < 1) {
      page.drawText(i === 1 ? book.title : "Contents", { x: 60, y: 700, size: 30, font });
    } else {
      const title = byPage.get(printed) ?? (printed === book.certificatePage ? "Certificate!" : "");
      page.drawText(title, { x: 60, y: 720, size: 32, font, color: rgb(0.12, 0.23, 0.54) });
      for (let s = 0; s < 4; s++)
        for (let l = 0; l < 5; l++)
          page.drawLine({ start: { x: 60, y: 600 - s * 120 - l * 10 }, end: { x: 535, y: 600 - s * 120 - l * 10 }, thickness: 1 });
      page.drawText(String(printed), { x: printed % 2 ? 520 : 60, y: 50, size: 16, font });
    }
  }
  writeFileSync(join(dir, book.pdfFile), await pdf.save());

  const tracks = [...book.units.flatMap((u) => u.items.filter((i) => i.track).map((i) => i.track)), ...(book.extraTracks ?? [])];
  let n = 0;
  for (const t of tracks) {
    const file = join(dir, t);
    if (existsSync(file)) continue;
    const freq = 220 + 20 * n++;
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=${freq}:duration=20`, "-q:a", "9", file]);
  }
  console.log(`${book.id}: ${last + OFFSET}-page PDF (offset +${OFFSET}), ${tracks.length} tracks -> ${dir}`);
}
