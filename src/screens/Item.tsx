import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/store";
import { useDad } from "../lib/dad";
import { currentBook, findItem, shortTitle } from "../lib/books";
import { neighbours } from "../lib/navigation";
import type { BookItem } from "../types";
import { trackKey } from "../lib/db";
import { back, go, replace } from "../lib/router";
import { useLongPress, useStoredFileUrl, useWakeLock } from "../lib/hooks";
import { statusOf } from "../lib/progress";
import { PageViewer, type PageViewerHandle } from "../components/PageViewer";
import { TrackBar, TrackHint, fmt, type TrackBarHandle } from "../components/TrackBar";
import { StatusIcon } from "../components/Icons";
import { PracticeRing } from "../components/PracticeRing";
import { HandsButton } from "../components/Hands";
import { TipsBell } from "../components/TipsBell";
import { earlierWithHands } from "../lib/hands";
import { Metronome } from "../components/Metronome";
import { usePracticeTime } from "../lib/practiceTimer";
import { pageForTime, withTurn } from "../lib/turns";

// Set when going back from a song's first page, so the previous song opens on its last page.
let openAtEndId: string | null = null;

export function ItemScreen({ itemId, fromWarmup = false }: { itemId: string; fromWarmup?: boolean }) {
  const { progress, bookStates, settings, setLearning, setStar, setSpeed, setVolume, setPageTurns, setHandPosition, setMetronomeBpm, setMetronomeVolume } = useApp();
  const [startAtEnd] = useState(() => openAtEndId === itemId);
  useEffect(() => {
    if (openAtEndId === itemId) openAtEndId = null;
  }, [itemId]);
  const dad = useDad();
  const ref = findItem(itemId);
  const [shownPage, setShownPage] = useState<number | null>(null);
  const viewer = useRef<PageViewerHandle>(null);
  const player = useRef<TrackBarHandle>(null);
  const [playing, setPlaying] = useState(false);
  const [ticking, setTicking] = useState(false);
  // The metronome and the backing track never sound together: the music stops the metronome,
  // and starting the metronome pauses the music.
  useEffect(() => {
    if (playing) setTicking(false);
  }, [playing]);
  // The page the track last put on screen, so turns happen only when the music crosses one:
  // between turns she can still swipe by hand without the app pulling the page back.
  const trackPage = useRef<number | null>(null);
  const longPress = useLongPress(() => !dad.active && dad.openPrompt());
  useWakeLock(true);
  usePracticeTime(itemId);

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
  const mainBook = currentBook(settings.currentBookId);
  const unitLabel = fromWarmup
    ? `Warm-up · ${unit.title}`
    : book.id !== mainBook?.id
      ? `${shortTitle(book)} · ${unit.title}`
      : unit.title;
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

  // Page turns that follow the backing track (Dad marks them below).
  const pageCount = item.pageEnd - item.page + 1;
  const turns = pageCount > 1 ? settings.pageTurns[item.id] : undefined;
  const followTrack = (t: number) => {
    if (!turns) return;
    const p = Math.min(pageForTime(turns, t), pageCount - 1);
    if (p === trackPage.current) return;
    trackPage.current = p;
    viewer.current?.goToPage(p);
  };
  const shownIndex = onPage - item.page;
  const markTurn = () => {
    const t = player.current?.currentTime() ?? 0;
    const next = withTurn(turns, shownIndex, t);
    if (!next) return;
    void setPageTurns(item.id, next);
    trackPage.current = shownIndex + 1; // turn now, as it will for her
    viewer.current?.goToPage(shownIndex + 1);
  };
  // Hand position: the Hands button opens a big keyboard; in Dad mode it's the editor.
  const hands = settings.handPositions[item.id];
  const copyItem = earlierWithHands(
    book.units.flatMap((u) => u.items),
    item.id,
    settings.handPositions,
  );
  const handsButton = (
    <HandsButton
      itemId={item.id}
      position={hands}
      editable={dad.active}
      onChange={(p) => void setHandPosition(item.id, p)}
      copyFrom={copyItem && { title: copyItem.title, position: settings.handPositions[copyItem.id] }}
    />
  );

  // Play-along: while the track plays, swipes and Next/Last only turn pages, never change song,
  // so a stray swipe can't stop the music mid-song. Pause first to move on.
  const songNext = playing ? undefined : goNext;
  const songPrev = playing ? undefined : goPrev;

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
        <TipsBell />
        {(earlierPages || (prev && !playing)) && (
          <button className="last-btn" onClick={onLast} aria-label={earlierPages ? "Last page" : `Last: ${prev!.title}`}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" fill="none" />
            </svg>
            Last
          </button>
        )}
        {(morePages || (next && !playing)) && (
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
          onNextItem={songNext}
          onPrevItem={songPrev}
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
              onPosition={followTrack}
              onPlayingChange={setPlaying}
              extra={
                <>
                  {handsButton}
                  <Metronome
                    bpm={settings.metronomeBpm}
                    onBpm={setMetronomeBpm}
                    volume={settings.metronomeVolume}
                    running={ticking}
                    onRunning={(on) => {
                      if (on) player.current?.pause();
                      setTicking(on);
                    }}
                  />
                </>
              }
              metronomeVolume={ticking ? { value: settings.metronomeVolume, onChange: setMetronomeVolume } : null}
              ref={player}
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
        {dad.active && isPiece && pageCount > 1 && track.url && (
          <div className="dad-turns">
            {shownIndex < pageCount - 1 && (
              <button className="dad-star" onClick={markTurn}>
                Turn to p. {onPage + 1} here
              </button>
            )}
            {turns ? (
              <span className="turns-note">
                Page {turns.length > 1 ? "turns" : "turn"} at {turns.map(fmt).join(", ")} ·{" "}
                <button className="link" onClick={() => void setPageTurns(item.id, null)}>
                  Clear
                </button>
              </span>
            ) : (
              <span className="turns-note">Play the track and tap where the page should turn.</span>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
