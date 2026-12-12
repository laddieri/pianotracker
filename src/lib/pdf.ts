import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { getFile, pdfKey } from "./db";
import { findContentBox, type CropBox } from "./trim";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const assets = `${import.meta.env.BASE_URL}pdfjs/`;
const cache = new Map<string, Promise<PDFDocumentProxy | null>>();

/** Load (and cache) a book's PDF from IndexedDB. Resolves null if not imported. */
export function loadBookPdf(bookId: string): Promise<PDFDocumentProxy | null> {
  let p = cache.get(bookId);
  if (!p) {
    p = (async () => {
      const f = await getFile(pdfKey(bookId));
      if (!f) return null;
      const data = new Uint8Array(await f.blob.arrayBuffer());
      return pdfjs.getDocument({
        data,
        standardFontDataUrl: assets + "standard_fonts/",
        cMapUrl: assets + "cmaps/",
        wasmUrl: assets + "wasm/",
        iccUrl: assets + "iccs/",
      }).promise;
    })();
    p.catch(() => cache.delete(bookId));
    cache.set(bookId, p);
  }
  return p;
}

/** Drop a cached document after its files are replaced or removed. */
export function forgetBookPdf(bookId: string) {
  const p = cache.get(bookId);
  cache.delete(bookId);
  p?.then((d) => d?.loadingTask.destroy()).catch(() => {});
}

/** PDF page number (1-based) for a printed page: PDF page = printed page + offset. */
export function pdfPageFor(printed: number, offset: number | null | undefined): number {
  return printed + (offset ?? 0);
}

// ---------- trimming white margins ----------
const cropCache = new Map<string, Promise<CropBox | null>>();

/** Where the printed content sits on a page (found once from a small render, then cached). */
export function pageContentBox(doc: PDFDocumentProxy, pageNumber: number): Promise<CropBox | null> {
  const key = `${doc.fingerprints[0] ?? "doc"}#${pageNumber}`;
  let p = cropCache.get(key);
  if (!p) {
    p = (async () => {
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 500 / base.width });
      const c = document.createElement("canvas");
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      await page.render({ canvas: c, viewport: vp }).promise;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      return findContentBox(ctx.getImageData(0, 0, c.width, c.height));
    })().catch(() => null);
    cropCache.set(key, p);
  }
  return p;
}
