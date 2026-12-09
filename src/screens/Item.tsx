import { useState } from "react";
import { useApp } from "../lib/store";
import { useDad } from "../lib/dad";
import { defaultMainBook, findItem, getBook } from "../lib/books";
import { neighbours } from "../lib/navigation";
import { trackKey } from "../lib/db";
import { back, go, replace } from "../lib/router";
import { useLongPress, useStoredFileUrl, useWakeLock } from "../lib/hooks";
import { statusOf } from "../lib/progress";
import { PageViewer } from "../components/PageViewer";
import { TrackBar } from "../components/TrackBar";
import { StatusIcon } from "../components/Icons";

export function ItemScreen({ itemId }: { itemId: string }) {
  const { progress, bookStates, settings, setLearning, setStar, setSpeed } = useApp();
  const dad = useDad();
  const ref = findItem(itemId);
  const [shownPage, setShownPage] = useState<number | null>(null);
  const longPress = useLongPress(() => !dad.active && dad.openPrompt());
  useWakeLock(true);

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
  const pageLabel =
    item.pageEnd > item.page ? `p. ${shownPage ?? item.page} of ${item.page}–${item.pageEnd}` : `p. ${item.page}`;
  const unitLabel = book.role === "review" ? `Warm-up · ${unit.title}` : unit.title;
  const mainBook = getBook(settings.mainBookId) ?? defaultMainBook();
  const { prev, next } = neighbours(item.id, settings.warmupItemIds, mainBook, progress);
  const goNext = next ? () => replace("item", next.id) : undefined;
  const goPrev = prev ? () => replace("item", prev.id) : undefined;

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
            <path d="M15 5l-7 7 7 7" fill="none" />
          </svg>
        </button>
        <div className="tb-title" {...longPress}>
          <h1>{item.title}</h1>
          <span className="tb-unit">{unitLabel}</span>
        </div>
        <span className="tb-page">{pageLabel}</span>
        {next && (
          <button className="next-btn" onClick={goNext} aria-label={`Next: ${next.title}`}>
            Next
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" fill="none" />
            </svg>
          </button>
        )}
      </header>

      <main className="page-area">
        <PageViewer
          bookId={book.id}
          offset={offset}
          pageStart={item.page}
          pageEnd={item.pageEnd}
          onPageChange={setShownPage}
          onNextItem={goNext}
          onPrevItem={goPrev}
          nextLabel={next?.title}
          prevLabel={prev?.title}
        />
      </main>

      <footer className="bottom">
        {isPiece && (
          <>
            <TrackBar url={track.url} loading={track.loading} speed={speed} onSpeed={(s) => setSpeed(item.id, s)} />
            <p className="star-rule">⭐ To earn your star: play it with the backing track at 100% without stopping.</p>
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
