import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PdfPage } from "./PdfPage";
import { loadBookPdf, pdfPageFor } from "../lib/pdf";

interface Props {
  bookId: string;
  offset: number | null | undefined;
  pageStart: number; // printed
  pageEnd: number; // printed
  onPageChange?: (printed: number) => void;
  /** Go to the next/previous item when swiping past the last/first page. */
  onNextItem?: () => void;
  onPrevItem?: () => void;
  /** Open on the song's last page (when going back from the next song). */
  startAtEnd?: boolean;
  ref?: Ref<PageViewerHandle>;
}

export interface PageViewerHandle {
  /** Turn to the next page if there is one. Returns false on the last page. */
  nextPage(): boolean;
  /** Turn back a page if there is one. Returns false on the first page. */
  prevPage(): boolean;
}

const SWIPE_PX = 70;

/** Shows printed pages pageStart..pageEnd. Swipe (or the item screen's Last/Next buttons) to turn. */
export function PageViewer({ bookId, offset, pageStart, pageEnd, onPageChange, onNextItem, onPrevItem, startAtEnd, ref }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null | undefined>(undefined);
  const pages = Array.from({ length: Math.max(1, pageEnd - pageStart + 1) }, (_, i) => pageStart + i);
  const firstIndex = startAtEnd ? pages.length - 1 : 0;
  const [index, setIndex] = useState(firstIndex);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; index: number } | null>(null);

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

  // Show the starting page as soon as the strip exists (it appears once the PDF has opened).
  const hasStrip = !!doc;
  useLayoutEffect(() => {
    setIndex(firstIndex);
    const el = strip.current;
    if (el) el.scrollLeft = firstIndex * el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageStart, pageEnd, hasStrip]);

  const goTo = (i: number) => {
    const el = strip.current;
    if (!el) return;
    const n = Math.max(0, Math.min(pages.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };
  useImperativeHandle(ref, () => ({
    nextPage() {
      if (index >= pages.length - 1) return false;
      goTo(index + 1);
      return true;
    },
    prevPage() {
      if (index <= 0) return false;
      goTo(index - 1);
      return true;
    },
  }));


  const onScroll = () => {
    const el = strip.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) setIndex(i);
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
      <div className="strip" ref={strip} onScroll={onScroll} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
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
    </div>
  );
}
