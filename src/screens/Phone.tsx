import { useState } from "react";
import { useApp } from "../lib/store";
import { usePractice } from "../lib/practiceTimer";
import { useSync } from "../lib/syncProvider";
import { BOOKS, currentBook, shortTitle } from "../lib/books";
import { isUnitComplete, statusOf } from "../lib/progress";
import { StatusIcon } from "../components/Icons";
import { SyncCard, SyncLine } from "../components/SyncCard";
import { replace, useRoute } from "../lib/router";
import { PhonePractice } from "./PhonePractice";
import { HandsButton } from "../components/Hands";
import { TipChooser } from "../components/TipChooser";
import { earlierWithHands } from "../lib/hands";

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
      {tab === "stars" && sync.device && <TabletSettings />}
      {/* Linking lives on the Stars tab: first thing when not linked, last thing when linked. */}
      {tab === "stars" && sync.device && <SyncCard showStatus={false} />}
    </div>
  );
}

/**
 * The checklist with star buttons. It opens on her current book (synced from the tablet); the
 * picker here only browses, so looking at another book's stars doesn't change hers.
 */
function StarList() {
  const { progress, settings, setStar, setHandPosition } = useApp();
  const sync = useSync();
  const [browsing, setBrowsing] = useState<string | null>(null);
  const herBook = currentBook(settings.currentBookId);
  const book = currentBook(browsing ?? settings.currentBookId);

  const songs = book?.units.flatMap((u) => u.items) ?? [];
  const copyFrom = (id: string) => {
    const from = earlierWithHands(songs, id, settings.handPositions);
    return from && { title: from.title, position: settings.handPositions[from.id] };
  };

  const toggle = (id: string, title: string, starred: boolean) => {
    if (starred && !window.confirm(`Take the star away from “${title}”?`)) return;
    setStar(id, !starred);
  };

  return (
    <>
      {!sync.device && <SyncCard />}

      <label className="phone-book">
        <span>Book</span>
        <select aria-label="Book" value={book?.id} onChange={(e) => setBrowsing(e.target.value)}>
          {BOOKS.map((b) => (
            <option key={b.id} value={b.id}>
              {shortTitle(b)}
              {b.id === herBook?.id ? " (her book)" : ""}
            </option>
          ))}
        </select>
      </label>
      <p className="muted phone-rule">
        Star a song when she plays it with the backing track at 100% without stopping. The ✋ button sets where her fingers
        start: copy it from the little keyboard on the song's page.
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
                  {i.type === "piece" && (
                    <HandsButton
                      itemId={i.id}
                      position={settings.handPositions[i.id]}
                      editable
                      songTitle={i.title}
                      onChange={(p) => void setHandPosition(i.id, p)}
                      copyFrom={copyFrom(i.id)}
                    />
                  )}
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

/**
 * The tablet settings Dad can change from here (part 3): her current book, the daily practice
 * goal, and the track lock. They sync both ways; the newest change wins.
 */
function TabletSettings() {
  const { settings, setCurrentBook } = useApp();
  const practice = usePractice();
  const goal = practice.goalMinutes;
  return (
    <section className="card phone-settings">
      <h2>Her tablet</h2>
      <label className="phone-book">
        <span>Her book</span>
        <select aria-label="Her book" value={settings.currentBookId} onChange={(e) => setCurrentBook(e.target.value)}>
          {BOOKS.map((b) => (
            <option key={b.id} value={b.id}>
              {shortTitle(b)}
            </option>
          ))}
        </select>
      </label>
      <div className="goal-row">
        <span className="ps-label">Daily goal</span>
        <button
          className="btn goal-step"
          aria-label="Shorter goal"
          disabled={goal <= 0}
          onClick={() => practice.setGoal(goal <= 5 ? 0 : goal - 5)}
        >
          −
        </button>
        <span className="goal-value" aria-live="polite">
          {goal ? `${goal} min` : "Off"}
        </span>
        <button className="btn goal-step" aria-label="Longer goal" disabled={goal >= 120} onClick={() => practice.setGoal(goal + 5)}>
          +
        </button>
      </div>
      <label className="check">
        <input type="checkbox" checked={practice.lockTracks} onChange={(e) => practice.setLockTracks(e.target.checked)} />
        <span>
          Lock the recordings until she has practiced half the goal{goal > 0 && ` (${goal / 2} min)`}
        </span>
      </label>
      <TipChooser />
      <p className="muted">Changes reach the tablet within a few seconds when it's on.</p>
    </section>
  );
}
