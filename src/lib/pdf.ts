import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { getFile, pdfKey } from "./db";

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
