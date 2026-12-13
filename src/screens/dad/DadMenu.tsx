import { useEffect, useRef, useState } from "react";
import { useApp } from "../../lib/store";
import { useDad } from "../../lib/dad";
import { BOOKS, currentBook, findItem, shortTitle, trackItems } from "../../lib/books";
import { go } from "../../lib/router";
import { removeBookFiles } from "../../lib/db";
import { forgetBookPdf } from "../../lib/pdf";
import { mb, storageInfo, type StorageInfo } from "../../lib/storage";
import { buildExport, downloadExport, parseExport } from "../../lib/backup";
import { mergeProgress } from "../../lib/progress";
import { usePractice } from "../../lib/practiceTimer";
import { addDays } from "../../lib/practice";
import { MAX_WAITING, TIP_INTERVALS } from "../../lib/tips";
import type { ParsedExport } from "../../lib/backup";
import { SyncCard } from "../../components/SyncCard";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function DadMenu() {
  const app = useApp();
  const dad = useDad();
  const practice = usePractice();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: "reset" } | { kind: "remove"; bookId: string }>(null);
  const [pending, setPending] = useState<ParsedExport | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    storageInfo().then(setInfo);
  }, [app.bookStates]);

  const current = currentBook(app.settings.currentBookId);
  const warmupHidden =
    app.settings.warmupItemIds.length > 0 && app.settings.warmupItemIds.every((id) => findItem(id)?.book.id === current?.id);
  const warmTitles = app.settings.warmupItemIds.map((id) => findItem(id)?.item.title ?? id);

  const doExport = () =>
    downloadExport(
      buildExport(app.progress, app.settings.warmupItemIds, practice.days, practice.goalMinutes, app.settings.pageTurns, app.settings.handPositions),
    );

  const onImportFile = async (f: File | undefined) => {
    dad.holdOpen(false);
    if (!f) return;
    try {
      setPending(parseExport(await f.text()));
      setMsg(null);
    } catch (e) {
      setMsg(`Couldn't read that file: ${(e as Error).message}`);
    }
  };

  const applyImport = async (mode: "merge" | "replace") => {
    if (!pending) return;
    const records = mode === "replace" ? pending.records : Object.values(mergeProgress(app.progress, pending.records));
    await app.replaceProgress(records, { asNewChange: mode === "replace" });
    if (pending.warmupItemIds && (mode === "replace" || app.settings.warmupItemIds.length === 0)) {
      await app.setWarmup(pending.warmupItemIds);
    }
    // Practice history is only ever added to: a day keeps its longest time and stays met.
    await practice.importDays(pending.practiceDays);
    if (pending.practiceGoalMinutes !== undefined && (mode === "replace" || practice.goalMinutes === 0)) {
      await practice.setGoal(pending.practiceGoalMinutes);
    }
    // Page turns: replace takes the backup's; merge only adds songs this tablet hasn't marked.
    if (pending.pageTurns) await app.importPageTurns(pending.pageTurns, mode === "replace");
    if (pending.handPositions) await app.importHandPositions(pending.handPositions, mode === "replace");
    setMsg(`Imported ${pending.records.length} records (${mode}).`);
    setPending(null);
  };

  const doConfirm = async () => {
    if (!confirm) return;
    if (confirm.kind === "reset") {
      doExport();
      await app.replaceProgress([], { asNewChange: true });
      setMsg("Progress reset. A backup file was downloaded first.");
    } else {
      await removeBookFiles(confirm.bookId);
      forgetBookPdf(confirm.bookId);
      await app.reloadBooks();
      setMsg("Book files removed. Progress and calibration kept.");
    }
    setConfirm(null);
  };

  return (
    <div className="dad-screen">
      <header className="topbar">
        <button className="back" onClick={() => go()} aria-label="Home">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 5l-7 7 7 7" fill="none" />
          </svg>
        </button>
        <div className="tb-title">
          <h1>Dad tools</h1>
        </div>
        <button className="btn small ghost" onClick={() => { dad.exit(); go(); }}>
          Exit Dad mode
        </button>
      </header>

      <div className="dad-body">
        {msg && <div className="notice">{msg}</div>}

        <SyncCard />

        <section className="card">
          <h2>Books</h2>
          {BOOKS.map((b) => {
            const s = app.bookStates[b.id];
            const nTracks = Object.keys(s?.tracks ?? {}).length;
            const total = trackItems(b).length;
            return (
              <div className="book-row" key={b.id}>
                <div className="book-info">
                  <b>{b.title}</b> {b.id === current?.id && <span className="tag">Current book</span>}
                  <div className="muted">
                    {s?.pdfName ? `PDF ✓ (${mb(s.pdfSize)}) · ${nTracks} of ${total} tracks` : "Not loaded"}
                    {" · "}
                    {s?.pdfPageOffset == null ? "Pages not calibrated" : `Page offset ${s.pdfPageOffset >= 0 ? "+" : ""}${s.pdfPageOffset}`}
                  </div>
                </div>
                <div className="book-actions">
                  <button className="btn" onClick={() => go("dad", "load", b.id)}>
                    Load a book
                  </button>
                  <button className="btn" disabled={!s?.pdfName} onClick={() => go("dad", "calibrate", b.id)}>
                    Calibrate pages
                  </button>
                  <button className="btn ghost" disabled={!s?.pdfName} onClick={() => setConfirm({ kind: "remove", bookId: b.id })}>
                    Remove files
                  </button>
                </div>
              </div>
            );
          })}
          <label className="field current-book">
            <b>Current book:</b>{" "}
            <select value={current?.id} onChange={(e) => app.setCurrentBook(e.target.value)} aria-label="Current book">
              {BOOKS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
            <span className="muted">
              {" "}
              Keep going, the units' Done badges and the celebration follow it. The other books stay browsable.
            </span>
          </label>
          {info && (
            <p className="muted">
              Storage: {mb(info.usage)} used.{" "}
              {info.persisted === true
                ? "Protected from automatic clearing ✓"
                : info.persisted === false
                  ? "⚠️ Not protected: Android may clear the book files when space is low (progress can be restored from a backup)."
                  : ""}
            </p>
          )}
        </section>

        <section className="card">
          <h2>Warm-up songs</h2>
          <p className="muted">{warmTitles.length ? warmTitles.join(" · ") : "None chosen."}</p>
          {warmupHidden && (
            <p className="muted">
              Hidden on Home while {current && shortTitle(current)} is the current book (these songs are in its units).
            </p>
          )}
          <button className="btn" onClick={() => go("dad", "warmup")}>
            Set warm-up songs
          </button>
        </section>

        <section className="card">
          <h2>Daily practice goal</h2>
          <div className="goal-row">
            <button
              className="btn goal-step"
              aria-label="Shorter goal"
              disabled={practice.goalMinutes <= 0}
              onClick={() => practice.setGoal(practice.goalMinutes <= 5 ? 0 : practice.goalMinutes - 5)}
            >
              −
            </button>
            <span className="goal-value" aria-live="polite">
              {practice.goalMinutes ? `${practice.goalMinutes} minutes a day` : "Off"}
            </span>
            <button
              className="btn goal-step"
              aria-label="Longer goal"
              disabled={practice.goalMinutes >= 120}
              onClick={() => practice.setGoal(practice.goalMinutes + 5)}
            >
              +
            </button>
          </div>
          <p className="muted">
            Counts the time she has a song's page open (not in Dad mode). It pauses after 5 minutes with no tap and
            no backing track playing. Off hides the ring.
          </p>
          <label className="check">
            <input type="checkbox" checked={practice.lockTracks} onChange={(e) => practice.setLockTracks(e.target.checked)} />
            <span>
              Lock the backing tracks until she has practiced half of the goal
              {practice.goalMinutes > 0 && ` (${practice.goalMinutes / 2} min)`} each day. Until then she gets one
              listen a day of each song in the unit she's working on.
            </span>
          </label>
          <p>
            Today: <b>{Math.floor(practice.todaySeconds / 60)} min</b>
            {practice.todayMet && " · goal met ✓"}
            {" · "}Goal met on <b>{practice.metDays}</b> {practice.metDays === 1 ? "day" : "days"}
            {practice.streak > 0 && <> · 🔥 {practice.streak} in a row</>}
          </p>
          <div className="tips-row">
            <span className="ps-label">🔔 Technique tips</span>
            <div className="seg" role="group" aria-label="Technique tips">
              {TIP_INTERVALS.map((m) => (
                <button
                  key={m}
                  className={app.settings.tipsEveryMinutes === m ? "on" : ""}
                  aria-pressed={app.settings.tipsEveryMinutes === m}
                  onClick={() => app.setTipsEvery(m)}
                >
                  {m ? `${m} min` : "Off"}
                </button>
              ))}
            </div>
          </div>
          <p className="muted">
            A tip about technique (sitting up, curved fingers…) waits behind the bell on song pages after every few
            minutes of practice. She opens them when she likes; at most {MAX_WAITING} wait at once.
          </p>
          <ol className="practice-history" aria-label="Last 14 days">
            {Array.from({ length: 14 }, (_, i) => addDays(practice.today, i - 13)).map((key) => {
              const d = practice.days[key];
              const [y, m, dd] = key.split("-").map(Number);
              const wd = WEEKDAY[new Date(y, m - 1, dd).getDay()];
              const mins = Math.floor((d?.seconds ?? 0) / 60);
              return (
                <li key={key} className={d?.met ? "met" : mins > 0 ? "some" : ""} title={key}>
                  <span className="ph-day">{key === practice.today ? "Today" : wd}</span>
                  <span className="ph-min">{mins}′</span>
                  <span className="ph-mark">{d?.met ? "✓" : ""}</span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="card">
          <h2>Backup</h2>
          <div className="row">
            <button className="btn" onClick={doExport}>
              Export progress
            </button>
            <button
              className="btn"
              onClick={() => {
                dad.holdOpen(true);
                importInput.current?.click();
              }}
            >
              Import progress
            </button>
            <input
              ref={importInput}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                onImportFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {pending && (
            <div className="sub-card">
              <p>
                Backup has <b>{pending.records.length}</b> records.
              </p>
              <div className="row">
                <button className="btn" onClick={() => applyImport("merge")}>
                  Merge with this tablet
                </button>
                <button className="btn ghost" onClick={() => applyImport("replace")}>
                  Replace everything
                </button>
                <button className="btn ghost" onClick={() => setPending(null)}>
                  Cancel
                </button>
              </div>
              <p className="muted">Merge keeps the newest change for each item, and never drops a star you gave.</p>
            </div>
          )}
        </section>

        <section className="card">
          <h2>Other</h2>
          {document.fullscreenEnabled && (
            <label className="check fs-toggle">
              <input
                type="checkbox"
                checked={app.settings.autoFullscreen}
                onChange={(e) => app.setAutoFullscreen(e.target.checked)}
              />
              <span>Full screen on first tap (hides Chrome's toolbar and Android's bars)</span>
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={app.settings.trimMargins} onChange={(e) => app.setTrimMargins(e.target.checked)} />
            <span>Trim the white margins around the music (bigger notes)</span>
          </label>
          <div className="row">
            <button className="btn ghost" onClick={dad.changePin}>
              Change PIN
            </button>
            <button className="btn danger" onClick={() => setConfirm({ kind: "reset" })}>
              Reset progress…
            </button>
          </div>
        </section>
      </div>

      {confirm && (
        <div className="modal-back" onClick={() => setConfirm(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog">
            {confirm.kind === "reset" ? (
              <>
                <h2>Reset all progress?</h2>
                <p>
                  This clears every “learning” tick and every star (practice time is kept). A backup file will be
                  downloaded first.
                </p>
              </>
            ) : (
              <>
                <h2>Remove this book's files?</h2>
                <p>The PDF and tracks are deleted from this tablet. Stars, ticks and calibration are kept.</p>
              </>
            )}
            <div className="row end">
              <button className="btn ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button className="btn danger" onClick={doConfirm}>
                {confirm.kind === "reset" ? "Back up & reset" : "Remove files"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
