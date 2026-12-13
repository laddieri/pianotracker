import { useState } from "react";
import { usePractice } from "../lib/practiceTimer";
import { useSync } from "../lib/syncProvider";
import { findItem, shortTitle } from "../lib/books";
import { addDays, songTotals, streak, type PracticeDay } from "../lib/practice";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKS = 4;

function parse(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
/** "12 min", "under 1 min", "0 min". */
export function fmtMin(seconds: number): string {
  if (seconds > 0 && seconds < 60) return "under 1 min";
  return `${Math.round(seconds / 60)} min`;
}
/** Shade step for a day's minutes: one hue, lighter to darker (0 = nothing). */
export function level(seconds: number): number {
  const m = seconds / 60;
  return m < 1 ? 0 : m < 10 ? 1 : m < 20 ? 2 : m < 30 ? 3 : 4;
}
const LEVELS = ["None", "1–9", "10–19", "20–29", "30+"];

function SongBars({ rows }: { rows: { itemId: string; seconds: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.seconds));
  return (
    <ul className="song-bars">
      {rows.map((r) => {
        const ref = findItem(r.itemId);
        return (
          <li key={r.itemId}>
            <div className="sb-head">
              <span className="sb-title">{ref?.item.title ?? r.itemId}</span>
              <span className="sb-value">{fmtMin(r.seconds)}</span>
            </div>
            {ref && (
              <div className="sb-where">
                {shortTitle(ref.book)} · {ref.unit.title}
              </div>
            )}
            <div className="sb-track" aria-hidden>
              <div className="sb-bar" style={{ width: `${Math.max(2, (r.seconds / max) * 100)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function DayDetail({ day, date, firstWithSongs }: { day: PracticeDay | undefined; date: string; firstWithSongs: string | null }) {
  const d = parse(date);
  const title = d.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
  const songs = songTotals(day ? { [date]: day } : {}, date, date);
  return (
    <section className="card day-detail" aria-live="polite">
      <h2>{title}</h2>
      {!day || day.seconds < 1 ? (
        <p className="muted">No practice recorded.</p>
      ) : (
        <>
          <p className="dd-total">
            <b>{fmtMin(day.seconds)}</b>
            {day.goalMinutes > 0 && (
              <span className="muted">
                {" "}
                · goal {day.goalMinutes} min{day.met && <span className="met-tag"> ✓ met</span>}
              </span>
            )}
          </p>
          {songs.length ? (
            <SongBars rows={songs} />
          ) : (
            <p className="muted">
              Time per song wasn't recorded this day
              {firstWithSongs ? ` (it starts on ${parse(firstWithSongs).toLocaleDateString([], { month: "short", day: "numeric" })})` : ""}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Dad's phone: her practice habits from the tablet's practice time (synced). Read-only. */
export function PhonePractice() {
  const { days, today } = usePractice();
  const sync = useSync();
  const [selected, setSelected] = useState(today);
  const [period, setPeriod] = useState<7 | 28>(7);

  const last = (n: number) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
  const week = last(7);
  const weekSeconds = week.reduce((s, k) => s + (days[k]?.seconds ?? 0), 0);
  const weekDays = week.filter((k) => (days[k]?.seconds ?? 0) >= 60).length;
  const usesGoal = Object.values(days).some((d) => d.goalMinutes > 0);
  const goalStreak = streak(days, today);
  const todayDay = days[today];

  // The calendar: whole weeks, Monday first, ending with this week.
  const mondayOffset = (parse(today).getDay() + 6) % 7;
  const start = addDays(today, -mondayOffset - 7 * (WEEKS - 1));
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
  const firstWithSongs = Object.values(days)
    .filter((d) => d.items && Object.keys(d.items).length)
    .map((d) => d.date)
    .sort()[0] ?? null;
  const songs = songTotals(days, addDays(today, -(period - 1)), today);

  return (
    <div className="phone-practice">
      {!sync.device && <div className="notice">Link this phone on the Stars tab to see her practice.</div>}

      <div className="stat-row">
        <div className="stat">
          <span className="stat-label">Today</span>
          <span className="stat-value">{Math.round((todayDay?.seconds ?? 0) / 60)}</span>
          <span className="stat-unit">
            min{todayDay?.goalMinutes ? ` of ${todayDay.goalMinutes}` : ""}
            {todayDay?.met && <span className="met-tag"> ✓</span>}
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Last 7 days</span>
          <span className="stat-value">{Math.round(weekSeconds / 60)}</span>
          <span className="stat-unit">
            min · {weekDays} {weekDays === 1 ? "day" : "days"}
          </span>
        </div>
        <div className="stat">
          {usesGoal ? (
            <>
              <span className="stat-label">Goal streak</span>
              <span className="stat-value">{goalStreak}</span>
              <span className="stat-unit">{goalStreak === 1 ? "day" : "days"} in a row</span>
            </>
          ) : (
            <>
              <span className="stat-label">Average</span>
              <span className="stat-value">{Math.round(weekSeconds / 60 / 7)}</span>
              <span className="stat-unit">min a day</span>
            </>
          )}
        </div>
      </div>

      <section className="card">
        <h2>Last {WEEKS} weeks</h2>
        <div className="cal" role="group" aria-label={`Practice, last ${WEEKS} weeks`}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
            <span key={w} className="cal-wd" aria-hidden>
              {w[0]}
            </span>
          ))}
          {cells.map((k) => {
            const d = days[k];
            const future = k > today;
            const secs = d?.seconds ?? 0;
            const label = `${WEEKDAY[parse(k).getDay()]} ${parse(k).toLocaleDateString([], { month: "short", day: "numeric" })}: ${fmtMin(secs)}${d?.met ? ", goal met" : ""}`;
            return future ? (
              <span key={k} className="cal-cell future" aria-hidden />
            ) : (
              <button
                key={k}
                className={`cal-cell l${level(secs)}${k === selected ? " sel" : ""}${k === today ? " today" : ""}`}
                onClick={() => setSelected(k)}
                aria-label={label}
                aria-pressed={k === selected}
                title={label}
              >
                <span className="cal-date">{parse(k).getDate()}</span>
                <span className="cal-min">{secs >= 60 ? Math.round(secs / 60) : ""}</span>
                {d?.met && (
                  <span className="cal-met" aria-hidden>
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="cal-legend" aria-hidden>
          <span>Minutes:</span>
          {LEVELS.map((l, i) => (
            <span key={l} className="cl-item">
              <span className={`cl-swatch l${i}`} />
              {l}
            </span>
          ))}
          {usesGoal && (
            <span className="cl-item">
              <span className="cal-met static">✓</span> goal met
            </span>
          )}
        </div>
      </section>

      <DayDetail day={days[selected]} date={selected} firstWithSongs={firstWithSongs} />

      <section className="card">
        <div className="songs-head">
          <h2>By song</h2>
          <div className="seg" role="group" aria-label="Period">
            {([7, 28] as const).map((n) => (
              <button key={n} className={period === n ? "on" : ""} aria-pressed={period === n} onClick={() => setPeriod(n)}>
                {n === 7 ? "7 days" : "4 weeks"}
              </button>
            ))}
          </div>
        </div>
        {songs.length ? <SongBars rows={songs} /> : <p className="muted">No time per song recorded in this period yet.</p>}
      </section>

      <p className="muted small-note">
        Time counts while a song's page is open on the tablet (not in Dad mode), and pauses after 5 minutes with no
        tap and no backing track. The tablet sends it every minute while it's open.
      </p>
    </div>
  );
}
