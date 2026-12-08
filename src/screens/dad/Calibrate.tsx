import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useApp } from "../../lib/store";
import { allItems, getBook } from "../../lib/books";
import { getBookState, putBookState } from "../../lib/db";
import { loadBookPdf } from "../../lib/pdf";
import { go } from "../../lib/router";
import { PdfPage } from "../../components/PdfPage";
import { PageViewer } from "../../components/PageViewer";
import { DadHeader } from "./DadHeader";
import type { BookLocalState } from "../../types";

export function Calibrate({ bookId }: { bookId: string }) {
  const app = useApp();
  const book = getBook(bookId);
  const [doc, setDoc] = useState<PDFDocumentProxy | null | undefined>(undefined);
  const [pdfPage, setPdfPage] = useState(1);
  const [printed, setPrinted] = useState("");
  const [step, setStep] = useState<"ask" | "confirm">("ask");

  const probe = book ? (allItems(book).find((i) => i.type === "piece") ?? allItems(book)[0]) : undefined;
  const offset = app.bookStates[bookId]?.pdfPageOffset;

  useEffect(() => {
    loadBookPdf(bookId).then((d) => {
      setDoc(d);
      // Start near the probe item's page so a printed number is likely visible.
      if (d && probe) setPdfPage(Math.min(d.numPages, Math.max(1, probe.page + (offset ?? 0))));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  if (!book) return null;
  if (doc === undefined) return <div className="page-msg">Opening the PDF…</div>;
  if (doc === null)
    return (
      <div className="dad-screen">
        <DadHeader title="Calibrate pages" />
        <div className="dad-body">
          <div className="notice">Load this book's PDF first.</div>
        </div>
      </div>
    );

  const save = async () => {
    const n = parseInt(printed, 10);
    if (!Number.isFinite(n)) return;
    const prev = await getBookState(bookId);
    const base: BookLocalState = prev ?? { bookId, tracks: {}, pdfPageOffset: null };
    await putBookState({ ...base, pdfPageOffset: pdfPage - n });
    await app.reloadBooks();
    setStep("confirm");
  };

  if (step === "confirm" && probe) {
    return (
      <div className="dad-screen calibrate">
        <DadHeader title={`Check ${book.title}`} />
        <div className="calib-q">
          <p>
            Offset saved: <b>{offset != null && (offset >= 0 ? "+" : "")}{offset}</b>. This should be page {probe.page}:{" "}
            <b>“{probe.title}”</b>.
          </p>
          <div className="row">
            <button className="btn" onClick={() => go("dad")}>
              Yes, that's right
            </button>
            <button className="btn ghost" onClick={() => { setStep("ask"); setPrinted(""); }}>
              No, try again
            </button>
          </div>
        </div>
        <div className="calib-page">
          <PageViewer bookId={bookId} offset={offset} pageStart={probe.page} pageEnd={probe.page} />
        </div>
      </div>
    );
  }

  return (
    <div className="dad-screen calibrate">
      <DadHeader title={`Calibrate ${book.title}`} />
      <div className="calib-q">
        <p>
          PDF page {pdfPage} of {doc.numPages}. <b>What page number is printed on this page?</b>
        </p>
        <div className="row">
          <button className="btn ghost" onClick={() => setPdfPage((p) => Math.max(1, p - 1))} disabled={pdfPage <= 1}>
            ‹ Prev
          </button>
          <button className="btn ghost" onClick={() => setPdfPage((p) => Math.min(doc.numPages, p + 1))} disabled={pdfPage >= doc.numPages}>
            Next ›
          </button>
          <input
            className="num"
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="Page #"
            value={printed}
            onChange={(e) => setPrinted(e.target.value.replace(/\D/g, ""))}
            aria-label="Printed page number"
          />
          <button className="btn" onClick={save} disabled={!printed}>
            Save
          </button>
        </div>
        <p className="muted">No number on this page? Use Next/Prev to find one.</p>
      </div>
      <div className="calib-page">
        <PdfPage doc={doc} pageNumber={pdfPage} />
      </div>
    </div>
  );
}
