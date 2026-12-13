import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/store";
import { BOOKS, currentBook, shortTitle } from "../lib/books";
import { getSetting, setSetting } from "../lib/db";
import { back, go } from "../lib/router";
import { StatusIcon } from "../components/Icons";
import { statusOf } from "../lib/progress";
import {
  MAP_W,
  bookStops,
  finishPoint,
  leadingDone,
  mapHeight,
  newlyDone,
  roadPath,
  stopAt,
  type StopState,
} from "../lib/journey";
import type { BookMap } from "../types";

const R = 50; // a stop's radius

/** A five-point star centred on (0, 0). */
function starPoints(r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 ? r * 0.45 : r;
    return `${(Math.cos(a) * d).toFixed(1)},${(Math.sin(a) * d).toFixed(1)}`;
  }).join(" ");
}

/**
 * My Piano Journey: every book as a winding road with a stop per unit. A stop is colored in once
 * both its songs are starred (as she colors in the paper map on the fridge); the two little stars
 * under it fill in song by song. Stops colored in since she last looked color in as she watches.
 */
export function Journey() {
  const { progress, settings } = useApp();
  const main = currentBook(settings.currentBookId);
  const [fresh, setFresh] = useState<Set<string> | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const mainLeg = useRef<HTMLElement>(null);

  const legs = BOOKS.map((b) => ({ book: b, stops: bookStops(b, progress) }));
  const doneIds = legs.flatMap((l) => l.stops.filter((s) => s.done).map((s) => s.unitId));
  const total = legs.reduce((n, l) => n + l.stops.length, 0);
  // A book after the last one on this tablet (e.g. Blast Off Bridge, not added yet).
  const upNext = BOOKS.at(-1)?.next;

  // Which stops are newly colored in, once per visit; then remember them as seen.
  useEffect(() => {
    (async () => {
      const seen = (await getSetting<string[]>("journeySeen")) ?? [];
      setFresh(new Set(newlyDone(doneIds, seen)));
      await setSetting("journeySeen", doneIds);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open on the book she's working through.
  useEffect(() => {
    if (fresh && main && BOOKS[0]?.id !== main.id) mainLeg.current?.scrollIntoView({ block: "start" });
  }, [fresh, main]);

  if (!fresh) return <div className="page-msg">Loading…</div>;

  return (
    <div className="journey">
      <header className="topbar">
        <button className="back" onClick={back} aria-label="Back">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 5l-7 7 7 7" fill="none" />
          </svg>
        </button>
        <div className="tb-title">
          <h1>My Piano Journey</h1>
          <span className="tb-unit">
            ⭐ {doneIds.length} of {total} stops colored in
          </span>
        </div>
      </header>

      <div className="journey-body">
        {legs.map(({ book, stops }) => (
          <Leg
            key={book.id}
            ref={book.id === main?.id ? mainLeg : undefined}
            book={book}
            stops={stops}
            isMain={book.id === main?.id}
            fresh={fresh}
            picked={picked}
            onPick={(id) => setPicked(picked === id ? null : id)}
          />
        ))}
        {upNext && (
          <section className="journey-next" aria-label="Coming up">
            <span className="jn-icon" aria-hidden>
              🚀
            </span>
            <div>
              <b>Coming up: {upNext.replace(/^Supersonics\s+/i, "")}</b>
              <span className="muted">The next stop after the last book.</span>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

interface LegProps {
  book: BookMap;
  stops: StopState[];
  isMain: boolean;
  fresh: Set<string>;
  picked: string | null;
  onPick: (unitId: string) => void;
  ref?: React.Ref<HTMLElement>;
}

/** One book's road: start, a stop per unit, and the finish flag. */
function Leg({ book, stops, isMain, fresh, picked, onPick, ref }: LegProps) {
  const { progress } = useApp();
  const n = stops.length;
  const done = stops.filter((s) => s.done).length;
  const lead = leadingDone(stops);
  const complete = n > 0 && done === n;
  const here = isMain && !complete ? stops.findIndex((s) => !s.done) : -1;
  const finish = finishPoint(n);
  const h = mapHeight(n);
  const pickedStop = stops.find((s) => s.unitId === picked);
  let freshOrder = 0;

  return (
    <section className={isMain ? "leg main" : "leg"} ref={ref} aria-label={shortTitle(book)}>
      <h2>
        <span>{shortTitle(book)}</span>
        {isMain && <span className="tag">My book</span>}
        <span className="leg-count">
          {complete ? "🏆 All colored in!" : `${done} of ${n}`}
        </span>
      </h2>
      <svg className="journey-map" viewBox={`0 0 ${MAP_W} ${h}`} role="group" aria-label={`${shortTitle(book)} map`}>
        {/* The road: all of it, then the colored part as far as every stop is done. */}
        <path className="road" d={`${roadPath(n - 1)} L ${finish.x} ${finish.y}`} />
        <path className="road-line" d={`${roadPath(n - 1)} L ${finish.x} ${finish.y}`} />
        {lead > 0 && <path className="road done" d={lead === n ? `${roadPath(n - 1)} L ${finish.x} ${finish.y}` : roadPath(lead - 1)} />}

        <g className="start" transform={`translate(${stopAt(0).x - 80} ${stopAt(0).y})`}>
          <circle r={14} />
          <text y={-26}>Start</text>
        </g>

        <g className={complete ? "finish done" : "finish"} transform={`translate(${finish.x} ${finish.y})`} aria-hidden>
          <line x1={0} y1={18} x2={0} y2={-58} />
          <path d="M0 -58 L44 -45 L0 -32 Z" />
          {complete && <text y={52}>Book done!</text>}
        </g>

        {stops.map((s, i) => {
          const p = stopAt(i);
          const isFresh = fresh.has(s.unitId);
          const starred = s.songs.filter((x) => x.starred).length;
          return (
            <g
              key={s.unitId}
              className={["stop", s.done && "done", i === here && "here", isFresh && "fresh", picked === s.unitId && "picked"]
                .filter(Boolean)
                .join(" ")}
              transform={`translate(${p.x} ${p.y})`}
              style={isFresh ? ({ "--i": freshOrder++ } as React.CSSProperties) : undefined}
              role="button"
              tabIndex={0}
              aria-pressed={picked === s.unitId}
              aria-label={`${s.title}: ${s.done ? "colored in" : `${starred} of ${s.songs.length} songs starred`}`}
              onClick={() => onPick(s.unitId)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(s.unitId))}
            >
              {i === here && <circle className="here-pulse" r={R + 10} />}
              <circle className="stop-ring" r={R} />
              <circle className="stop-fill" r={R} />
              {isFresh && <circle className="stop-burst" r={R} />}
              <text className="stop-num" y={2}>
                {s.number}
              </text>
              <g className="pips" transform={`translate(0 ${R + 26})`}>
                {s.songs.map((song, k) => (
                  <polygon
                    key={song.id}
                    className={song.starred ? "pip on" : "pip"}
                    points={starPoints(14)}
                    transform={`translate(${(k - (s.songs.length - 1) / 2) * 34} 0)`}
                  />
                ))}
              </g>
              {i === here && (
                <g className="here-tag" transform={`translate(0 ${-R - 34})`}>
                  <rect x={-78} y={-22} width={156} height={40} rx={20} />
                  <path d="M-10 18 L0 30 L10 18 Z" />
                  <text y={0}>You are here</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {pickedStop && (
        <div className="stop-card" role="region" aria-label={pickedStop.title}>
          <h3>
            {pickedStop.title}
            <span className="muted">
              {pickedStop.done
                ? " · Colored in! ⭐"
                : ` · ${pickedStop.songs.filter((x) => x.starred).length} of ${pickedStop.songs.length} songs starred`}
            </span>
          </h3>
          <ul>
            {pickedStop.songs.map((song) => (
              <li key={song.id}>
                <button className="item-open" onClick={() => go("item", song.id)}>
                  <StatusIcon status={statusOf(progress[song.id])} />
                  <span className="item-title">{song.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
