import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

interface Props {
  doc: PDFDocumentProxy;
  pageNumber: number; // 1-based PDF page
  label?: string;
  /**
   * "width": always fit to width (scroll for the rest).
   * "auto": fit to width in a tall box (portrait), fit the whole page in a wide box (landscape),
   * so the music stays readable on the stand without scrolling mid-song.
   */
  fit?: "width" | "auto";
}

/** Renders one PDF page fit to its container, at device pixel ratio so it's crisp. */
export function PdfPage({ doc, pageNumber, label, fit = "width" }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = wrap.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => {
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(parent.clientHeight);
      setBox((prev) => (Math.abs(prev.w - w) > 2 || Math.abs(prev.h - h) > 2 ? { w, h } : prev));
    });
    ro.observe(el);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  const landscape = fit === "auto" && box.h > 0 && box.w > box.h;
  const width = box.w;

  useEffect(() => {
    if (!width || !canvas.current) return;
    if (pageNumber < 1 || pageNumber > doc.numPages) {
      setError(`This book's PDF has no page ${pageNumber}.`);
      return;
    }
    setError(null);
    let task: RenderTask | null = null;
    let cancelled = false;
    (async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const base = page.getViewport({ scale: 1 });
      const cssWidth = landscape ? Math.min(width, Math.floor((box.h * base.width) / base.height)) : width;
      const scale = cssWidth / base.width;
      const vp = page.getViewport({ scale: scale * dpr });
      const c = canvas.current!;
      // Render into an offscreen canvas, then swap, to avoid a blank flash on resize.
      const off = document.createElement("canvas");
      off.width = Math.floor(vp.width);
      off.height = Math.floor(vp.height);
      task = page.render({ canvas: off, viewport: vp });
      try {
        await task.promise;
      } catch {
        return; // cancelled
      }
      if (cancelled) return;
      c.width = off.width;
      c.height = off.height;
      c.style.width = `${cssWidth}px`;
      c.style.height = `${Math.floor(base.height * scale)}px`;
      c.getContext("2d")!.drawImage(off, 0, 0);
    })().catch((e) => !cancelled && setError(String(e?.message ?? e)));
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber, width, landscape, landscape ? box.h : 0]);

  return (
    <div ref={wrap} className="pdf-page">
      {error ? <div className="pdf-error">{error}</div> : <canvas ref={canvas} aria-label={label} role="img" />}
    </div>
  );
}
