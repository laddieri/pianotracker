import { useApp } from "../lib/store";
import { useSync } from "../lib/syncProvider";
import { BOOKS, currentBook, shortTitle } from "../lib/books";
import { isUnitComplete, statusOf } from "../lib/progress";
import { StatusIcon } from "../components/Icons";
import { SyncCard, SyncLine } from "../components/SyncCard";

const STATUS_TEXT = { empty: "", learning: "Learning", starred: "" } as const;

/**
 * Dad's phone (SPEC §10): the checklist only, with star buttons. No pages or tracks: those stay
 * on the tablet. Which book shows is this phone's own choice (the tablet's current book isn't
 * synced yet); it starts on the same default as the tablet.
 */
export function PhoneHome() {
  const { progress, settings, setStar, setCurrentBook } = useApp();
  const sync = useSync();
  const book = currentBook(settings.currentBookId);

  const toggle = (id: string, title: string, starred: boolean) => {
    if (starred && !window.confirm(`Take the star away from “${title}”?`)) return;
    setStar(id, !starred);
  };

  return (
    <div className="phone">
      <header className="phone-head">
        <h1>⭐ Stars</h1>
        <SyncLine />
      </header>

      {!sync.device && <SyncCard />}

      <label className="phone-book">
        <span>Book</span>
        <select aria-label="Book" value={book?.id} onChange={(e) => setCurrentBook(e.target.value)}>
          {BOOKS.map((b) => (
            <option key={b.id} value={b.id}>
              {shortTitle(b)}
            </option>
          ))}
        </select>
      </label>
      <p className="muted phone-rule">
        Star a song when she plays it with the backing track at 100% without stopping.
      </p>

      {book?.units.map((u) => (
        <section key={u.id} className={isUnitComplete(u, progress) ? "unit done" : "unit"}>
          <h2>
            <span>{u.title}</span>
            {isUnitComplete(u, progress) && <span className="done-badge">Done ⭐</span>}
          </h2>
          <ul>
            {u.items.map((i) => {
              const st = statusOf(progress[i.id]);
              return (
                <li key={i.id} className={`item-row ${st}`}>
                  <span className="item-open phone-item">
                    <StatusIcon status={st} />
                    <span className="item-title">{i.title}</span>
                    <span className="item-type">{STATUS_TEXT[st]}</span>
                  </span>
                  <button
                    className={st === "starred" ? "dad-star on" : "dad-star"}
                    onClick={() => toggle(i.id, i.title, st === "starred")}
                    aria-label={st === "starred" ? `Unstar ${i.title}` : `Star ${i.title}`}
                  >
                    {st === "starred" ? "★ Starred" : "☆ Star"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {sync.device && <SyncCard showStatus={false} />}
    </div>
  );
}
