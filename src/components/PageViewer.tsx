import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PdfPage } from "./PdfPage";
import { loadBookPdf, pdfPageFor } from "../lib/pdf";

interface Props {
  bookId: string;
  offset: number | null | undefined;
  pageStart: number; // printed
  pageEnd: number; // printed
  onPageChange?: (printed: number) => void;
}

/** Shows printed pages pageStart..pageEnd. Swipe, or tap the left/right edge, to turn. */
export function PageViewer({ bookId, offset, pageStart, pageEnd, onPageChange }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const pages = Array.from({ length: Math.max(1, pageEnd - pageStart + 1) }, (_, i) => pageStart + i);

  useEffect(() => {
    let alive = true;
    setDoc(undefined);
    loadBookPdf(bookId)
      .then((d) => alive && setDoc(d))
      .catch(() => alive && setDoc(null));
    return () => {
      alive = false;
    };
  }, [bookId]);

  useEffect(() => {
    onPageChange?.(pages[index]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, pageStart]);

  useEffect(() => {
    setIndex(0);
    strip.current?.scrollTo({ left: 0 });
  }, [pageStart, pageEnd]);

  const goTo = (i: number) => {
    const el = strip.current;
    if (!el) return;
    const n = Math.max(0, Math.min(pages.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };

  const onScroll = () => {
    const el = strip.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) setIndex(i);
  };

  const onClick = (e: React.MouseEvent) => {
    if (pages.length < 2) return;
    const r = strip.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x < 0.2) goTo(index - 1);
    else if (x > 0.8) goTo(index + 1);
  };

  if (doc === undefined) return <div className="page-msg">Opening the book…</div>;
  if (doc === null)
    return (
      <div className="page-msg">
        <p className="big">📖</p>
        <p>The book isn't on this tablet yet.</p>
        <p className="muted">Ask Dad to load it.</p>
      </div>
    );

  return (
    <div className="viewer">
      <div className="strip" ref={strip} onScroll={onScroll} onClick={onClick}>
        {pages.map((p) => (
          <div className="slide" key={p}>
            <PdfPage doc={doc} pageNumber={pdfPageFor(p, offset)} label={`Page ${p}`} fit="auto" />
          </div>
        ))}
      </div>
      {pages.length > 1 && (
        <div className="page-dots" aria-hidden>
          {pages.map((p, i) => (
            <button key={p} className={i === index ? "dot on" : "dot"} onClick={() => goTo(i)} tabIndex={-1} />
          ))}
        </div>
      )}
      {pages.length > 1 && index > 0 && (
        <button className="edge left" onClick={() => goTo(index - 1)} aria-label="Previous page">
          ‹
        </button>
      )}
      {pages.length > 1 && index < pages.length - 1 && (
        <button className="edge right" onClick={() => goTo(index + 1)} aria-label="Next page">
          ›
        </button>
      )}
    </div>
  );
}
