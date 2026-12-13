import { useApp } from "../lib/store";
import { useSync } from "../lib/syncProvider";
import { BOOKS, currentBook, shortTitle } from "../lib/books";
import { isUnitComplete, statusOf } from "../lib/progress";
import { StatusIcon } from "../components/Icons";
import { SyncCard, SyncLine } from "../components/SyncCard";
import { replace, useRoute } from "../lib/router";
import { PhonePractice } from "./PhonePractice";

const STATUS_TEXT = { empty: "", learning: "Learning", starred: "" } as const;

/**
 * Dad's phone (SPEC §10): two tabs. Stars: the checklist with star buttons. Practice: her
 * practice time from the tablet. No pages or tracks: those stay on the tablet.
 */
export function PhoneHome() {
  const sync = useSync();
  const tab = useRoute()[0] === "practice" ? "practice" : "stars";

  return (
    <div className="phone">
      <header className="phone-head">
        <nav className="phone-tabs" aria-label="Phone views">
          <button className={tab === "stars" ? "on" : ""} aria-pressed={tab === "stars"} onClick={() => replace()}>
            ⭐ Stars
          </button>
          <button className={tab === "practice" ? "on" : ""} aria-pressed={tab === "practice"} onClick={() => replace("practice")}>
            ⏱ Practice
          </button>
        </nav>
        <SyncLine />
      </header>

      {tab === "practice" ? <PhonePractice /> : <StarList />}
      {/* Linking lives on the Stars tab: first thing when not linked, last thing when linked. */}
      {tab === "stars" && sync.device && <SyncCard showStatus={false} />}
    </div>
  );
}

/**
 * The checklist with star buttons. Which book shows is this phone's own choice (the tablet's
 * current book isn't synced yet); it starts on the same default as the tablet.
 */
function StarList() {
  const { progress, settings, setStar, setCurrentBook } = useApp();
  const sync = useSync();
  const book = currentBook(settings.currentBookId);

  const toggle = (id: string, title: string, starred: boolean) => {
    if (starred && !window.confirm(`Take the star away from “${title}”?`)) return;
    setStar(id, !starred);
  };

  return (
    <>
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
      <p className="muted phone-rule">Star a song when she plays it with the backing track at 100% without stopping.</p>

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
    </>
  );
}
