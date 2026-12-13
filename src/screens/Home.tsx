import { useEffect, useRef } from "react";
import { useSync } from "../lib/syncProvider";
import { useApp } from "../lib/store";
import { useDad } from "../lib/dad";
import { currentBook, findItem, getBook, otherBooks, shortTitle } from "../lib/books";
import { isBookComplete, isUnitComplete, nextItem, statusOf } from "../lib/progress";
import { go, replace } from "../lib/router";
import { useLongPress } from "../lib/hooks";
import { StatusIcon, TYPE_LABEL } from "../components/Icons";
import type { BookItem } from "../types";
import { PracticeRing } from "../components/PracticeRing";

function ItemRow({ item, warmup = false }: { item: BookItem; warmup?: boolean }) {
  const { progress, setStar } = useApp();
  const dad = useDad();
  const st = statusOf(progress[item.id]);
  return (
    <li className={`item-row ${st}`}>
      {/* "warmup" tells the item screen to step through the warm-up list with Next. */}
      <button className="item-open" onClick={() => (warmup ? go("item", item.id, "warmup") : go("item", item.id))}>
        <StatusIcon status={st} />
        <span className="item-title">{item.title}</span>
        <span className="item-type">
          {TYPE_LABEL[item.type]}
          {!item.core && " ✨"}
        </span>
      </button>
      {dad.active && (
        <button
          className={st === "starred" ? "dad-star on" : "dad-star"}
          onClick={() => setStar(item.id, st !== "starred")}
          aria-label={st === "starred" ? `Unstar ${item.title}` : `Star ${item.title}`}
        >
          {st === "starred" ? "★ Unstar" : "☆ Star"}
        </button>
      )}
    </li>
  );
}

/** Home: one tab per book. The main book has Keep going and warm-ups; other books are for browsing. */
export function Home({ bookId }: { bookId?: string }) {
  const { progress, settings, bookStates } = useApp();
  const dad = useDad();
  const main = currentBook(settings.currentBookId);
  const book = (bookId && getBook(bookId)) || main;
  const longPress = useLongPress(() => !dad.active && dad.openPrompt());
  const sync = useSync();
  // "Setting up your phone?": once the PIN is in, go on to Dad tools, where Phone sync is.
  const toDadTools = useRef(false);
  useEffect(() => {
    if (dad.active && toDadTools.current) {
      toDadTools.current = false;
      go("dad");
    }
    if (!dad.promptOpen && !dad.active) toDadTools.current = false;
  }, [dad.active, dad.promptOpen]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [book?.id]);

  if (!book || !main) return <div className="page-msg">No books found.</div>;

  const isMain = book.id === main.id;
  const tabs = [main, ...otherBooks(main.id)];
  const loaded = !!bookStates[book.id]?.pdfName;
  const next = isMain ? nextItem(book, progress) : undefined;
  const done = isMain && isBookComplete(book, progress);
  const warmup = isMain ? settings.warmupItemIds.map((id) => findItem(id)).filter((r) => !!r) : [];
  // Not needed when the warm-up songs come from the book she's working through: they're in its units.
  const showWarmup =
    warmup.length > 0 && warmup.some((r) => r.book.id !== main.id) && !warmup.every((r) => progress[r.item.id]?.starred);

  return (
    <div className="home">
      {tabs.length > 1 && (
        <nav className="book-picker">
          <label>
            <span className="bp-label">📚 Book</span>
            <span className="bp-select">
              <select
                aria-label="Book"
                value={book.id}
                // Switching books replaces the history entry, so Back from a song returns to this book.
                onChange={(e) => (e.target.value === main.id ? replace() : replace("book", e.target.value))}
              >
                {tabs.map((b) => (
                  <option key={b.id} value={b.id}>
                    {shortTitle(b)}
                    {b.id === main.id ? " (my book)" : ""}
                  </option>
                ))}
              </select>
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M6 9l6 6 6-6" fill="none" />
              </svg>
            </span>
          </label>
        </nav>
      )}

      <header className="home-head">
        <h1 {...longPress} className="book-title" title="">
          {shortTitle(book)}
        </h1>
        <p className="subtitle">{isMain ? "My Book" : "Another book"}</p>
        <button className="journey-btn" onClick={() => go("journey")}>
          <span aria-hidden>🗺️</span> My Piano Journey
        </button>
        {dad.active && (
          <div className="dad-bar">
            <span>Dad mode</span>
            <button onClick={() => go("dad")}>Dad tools</button>
            <button className="ghost" onClick={dad.exit}>
              Done
            </button>
          </div>
        )}
      </header>

      {!loaded && (
        <div className="notice">
          This book isn't on this tablet yet. <b>Ask Dad to load it.</b>
          {sync.configured && !sync.device && (
            <button
              className="link-btn"
              onClick={() => {
                if (dad.active) go("dad");
                else {
                  toDadTools.current = true;
                  dad.openPrompt();
                }
              }}
            >
              Setting up Dad's phone? Dad tools →
            </button>
          )}
        </div>
      )}

      {isMain &&
        (done ? (
          <button className="keep-going celebrate" onClick={() => go("celebrate")}>
            🎉 You finished the book!
          </button>
        ) : (
          next && (
            <button className="keep-going" onClick={() => go("item", next.id)}>
              <span className="kg-label">Keep going</span>
              <span className="kg-item">{next.title}</span>
            </button>
          )
        ))}

      {showWarmup && (
        <section className="unit warmup">
          <h2>
            <span>🔥 Warm-up</span>
          </h2>
          <ul>
            {warmup.map((r) => (
              <ItemRow key={r.item.id} item={r.item} warmup />
            ))}
          </ul>
        </section>
      )}

      {book.units.map((u) => {
        const complete = isUnitComplete(u, progress);
        return (
          <section key={u.id} className={complete ? "unit done" : "unit"}>
            <h2>
              <span>{u.title}</span>
              {complete && (
                <span className="done-badge">{isMain ? "Done! Color in your map stop 🖍️" : "All starred ⭐"}</span>
              )}
            </h2>
            <ul>
              {u.items.map((i) => (
                <ItemRow key={i.id} item={i} />
              ))}
            </ul>
          </section>
        );
      })}
      <PracticeRing where="home" />
    </div>
  );
}
