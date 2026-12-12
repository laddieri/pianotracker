import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/store";
import { useDad } from "../lib/dad";
import { defaultMainBook, findItem, getBook, shortTitle } from "../lib/books";
import { neighbours } from "../lib/navigation";
import type { BookItem } from "../types";
import { trackKey } from "../lib/db";
import { back, go, replace } from "../lib/router";
import { useLongPress, useStoredFileUrl, useWakeLock } from "../lib/hooks";
import { statusOf } from "../lib/progress";
import { PageViewer, type PageViewerHandle } from "../components/PageViewer";
import { TrackBar, TrackHint } from "../components/TrackBar";
import { StatusIcon } from "../components/Icons";
import { PracticeRing } from "../components/PracticeRing";
import { usePracticeTime } from "../lib/practiceTimer";

// Set when going back from a song's first page, so the previous song opens on its last page.
let openAtEndId: string | null = null;

export function ItemScreen({ itemId, fromWarmup = false }: { itemId: string; fromWarmup?: boolean }) {
  const { progress, bookStates, settings, setLearning, setStar, setSpeed, setVolume } = useApp();
  const [startAtEnd] = useState(() => openAtEndId === itemId);
  useEffect(() => {
    if (openAtEndId === itemId) openAtEndId = null;
  }, [itemId]);
  const dad = useDad();
  const ref = findItem(itemId);
  const [shownPage, setShownPage] = useState<number | null>(null);
  const viewer = useRef<PageViewerHandle>(null);
  const longPress = useLongPress(() => !dad.active && dad.openPrompt());
  useWakeLock(true);
  usePracticeTime();

  const hasTrack = !!ref?.item.track && !!ref && !!bookStates[ref.book.id]?.tracks[itemId];
  const track = useStoredFileUrl(hasTrack && ref ? trackKey(ref.book.id, itemId) : undefined);

  if (!ref) {
    return (
      <div className="page-msg">
        <p>Can't find that page.</p>
        <button className="btn" onClick={() => go()}>
          Home
        </button>
      </div>
    );
  }
  const { book, unit, item } = ref;
  const rec = progress[item.id];
  const st = statusOf(rec);
  const isPiece = item.type === "piece";
  const speed = rec?.lastSpeed ?? 1;
  const offset = bookStates[book.id]?.pdfPageOffset;
  const onPage = shownPage ?? (startAtEnd ? item.pageEnd : item.page);
  const pageLabel =
    item.pageEnd > item.page ? `p. ${onPage} of ${item.page}–${item.pageEnd}` : `p. ${item.page}`;
  const unitLabel = fromWarmup ? `Warm-up · ${unit.title}` : book.role === "review" ? `${shortTitle(book)} · ${unit.title}` : unit.title;
  const mainBook = getBook(settings.mainBookId) ?? defaultMainBook();
  // Opened from the Warm-up section: Next walks the warm-up list. Opened from a book: book order.
  const warmupIds = fromWarmup ? settings.warmupItemIds : [];
  const { prev, next } = neighbours(item.id, warmupIds, mainBook, progress);
  const open = (target: BookItem) =>
    fromWarmup && warmupIds.includes(target.id) ? replace("item", target.id, "warmup") : replace("item", target.id);
  const goNext = next ? () => open(next) : undefined;
  const goPrev = prev
    ? () => {
        openAtEndId = prev.id;
        open(prev);
      }
    : undefined;
  // Next turns to the song's next page first, then moves on to the next item; Last is the reverse.
  const morePages = onPage < item.pageEnd;
  const earlierPages = onPage > item.page;
  const onNext = () => {
    if (viewer.current?.nextPage()) return;
    goNext?.();
  };
  const onLast = () => {
    if (viewer.current?.prevPage()) return;
    goPrev?.();
  };

  const herButton =
    st === "starred" ? (
      <div className="earned" aria-label="Star earned">
        <StatusIcon status="starred" size={40} /> <span>You earned your star!</span>
      </div>
    ) : (
      <button
        className={st === "learning" ? "learning-btn on" : "learning-btn"}
        onClick={() => setLearning(item.id, st !== "learning")}
        aria-pressed={st === "learning"}
      >
        <StatusIcon status={st} size={36} />
        <span>I'm learning it</span>
      </button>
    );

  const dadButton = dad.active && (
    <button className={st === "starred" ? "dad-star big on" : "dad-star big"} onClick={() => setStar(item.id, st !== "starred")}>
      {st === "starred" ? "★ Unstar" : "☆ Give star"}
    </button>
  );

  return (
    <div className="item-screen">
      <header className="topbar">
        <button className="back" onClick={back} aria-label="Back">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M4 11.5L12 4l8 7.5M6.5 9.5V20h11V9.5" fill="none" />
          </svg>
        </button>
        <div className="tb-title" {...longPress}>
          <h1>{item.title}</h1>
          <span className="tb-unit">{unitLabel}</span>
        </div>
        <span className="tb-page">{pageLabel}</span>
        {(earlierPages || prev) && (
          <button className="last-btn" onClick={onLast} aria-label={earlierPages ? "Last page" : `Last: ${prev!.title}`}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" fill="none" />
            </svg>
            Last
          </button>
        )}
        {(morePages || next) && (
          <button className="next-btn" onClick={onNext} aria-label={morePages ? "Next page" : `Next: ${next!.title}`}>
            Next
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" fill="none" />
            </svg>
          </button>
        )}
      </header>

      <main className="page-area">
        <PageViewer
          ref={viewer}
          bookId={book.id}
          offset={offset}
          pageStart={item.page}
          pageEnd={item.pageEnd}
          onPageChange={setShownPage}
          onNextItem={goNext}
          onPrevItem={goPrev}
          startAtEnd={startAtEnd}
          trim={settings.trimMargins}
        />
        <PracticeRing where="item" />
      </main>

      <footer className="bottom">
        {isPiece && (
          <>
            <TrackBar
              itemId={item.id}
              url={track.url}
              loading={track.loading}
              speed={speed}
              onSpeed={(s) => setSpeed(item.id, s)}
              volume={settings.volume}
              onVolume={setVolume}
            />
            <TrackHint itemId={item.id}>
              <p className="star-rule">⭐ To earn your star: play it with the backing track at 100% without stopping.</p>
            </TrackHint>
          </>
        )}
        <div className="her-row">
          {herButton}
          {dadButton}
        </div>
      </footer>
    </div>
  );
}
