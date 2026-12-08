import { useApp } from "../lib/store";
import { useDad } from "../lib/dad";
import { defaultMainBook, findItem, getBook } from "../lib/books";
import { isBookComplete, isUnitComplete, nextItem, statusOf } from "../lib/progress";
import { go } from "../lib/router";
import { useLongPress } from "../lib/hooks";
import { StatusIcon, TYPE_LABEL } from "../components/Icons";
import type { BookItem } from "../types";

function ItemRow({ item }: { item: BookItem }) {
  const { progress, setStar } = useApp();
  const dad = useDad();
  const st = statusOf(progress[item.id]);
  return (
    <li className={`item-row ${st}`}>
      <button className="item-open" onClick={() => go("item", item.id)}>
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

export function Home() {
  const { progress, settings, bookStates } = useApp();
  const dad = useDad();
  const book = getBook(settings.mainBookId) ?? defaultMainBook();
  const longPress = useLongPress(() => !dad.active && dad.openPrompt());

  if (!book) return <div className="page-msg">No books found.</div>;

  const loaded = !!bookStates[book.id]?.pdfName;
  const next = nextItem(book, progress);
  const done = isBookComplete(book, progress);
  const warmup = settings.warmupItemIds.map((id) => findItem(id)).filter((r) => !!r);
  const showWarmup = warmup.length > 0 && !warmup.every((r) => progress[r.item.id]?.starred);

  return (
    <div className="home">
      <header className="home-head">
        <h1 {...longPress} className="book-title" title="">
          {book.title.replace(/^Supersonics\s+/i, "")}
        </h1>
        <p className="subtitle">My Book</p>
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
          The book isn't on this tablet yet. <b>Ask Dad to load it.</b>
        </div>
      )}

      {done ? (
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
      )}

      {showWarmup && (
        <section className="unit warmup">
          <h2>
            <span>🔥 Warm-up</span>
          </h2>
          <ul>
            {warmup.map((r) => (
              <ItemRow key={r.item.id} item={r.item} />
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
              {complete && <span className="done-badge">Done! Color in your map stop 🖍️</span>}
            </h2>
            <ul>
              {u.items.map((i) => (
                <ItemRow key={i.id} item={i} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
