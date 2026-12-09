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
  /** Go to the next/previous item: swiping past the last/first page, or the edge tab there. */
  onNextItem?: () => void;
  onPrevItem?: () => void;
  nextLabel?: string;
  prevLabel?: string;
}

const SWIPE_PX = 70;

/** Shows printed pages pageStart..pageEnd. Swipe, or tap the left/right edge, to turn. */
export function PageViewer({ bookId, offset, pageStart, pageEnd, onPageChange, onNextItem, onPrevItem, nextLabel, prevLabel }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; index: number } | null>(null);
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

  // Swiping past the last (or first) page moves to the next (or previous) item.
  // Scroll-snap can't scroll beyond the ends, so watch the raw touch instead.
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, index } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
    if (dx < 0 && start.index === pages.length - 1) onNextItem?.();
    if (dx > 0 && start.index === 0) onPrevItem?.();
  };

  const atFirst = index === 0;
  const atLast = index === pages.length - 1;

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
      <div className="strip" ref={strip} onScroll={onScroll} onClick={onClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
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
      {!atFirst ? (
        <button className="edge left" onClick={() => goTo(index - 1)} aria-label="Previous page">
          ‹
        </button>
      ) : (
        onPrevItem && (
          <button className="edge left item" onClick={onPrevItem} aria-label={`Back to ${prevLabel ?? "the previous one"}`}>
            ‹
          </button>
        )
      )}
      {!atLast ? (
        <button className="edge right" onClick={() => goTo(index + 1)} aria-label="Next page">
          ›
        </button>
      ) : (
        onNextItem && (
          <button className="edge right item" onClick={onNextItem} aria-label={`Next: ${nextLabel ?? "the next one"}`}>
            ›
          </button>
        )
      )}
    </div>
  );
}
