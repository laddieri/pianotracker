import { useEffect, useRef, useState } from "react";
import { useApp } from "../../lib/store";
import { useDad } from "../../lib/dad";
import { BOOKS, findItem, trackItems } from "../../lib/books";
import { go } from "../../lib/router";
import { removeBookFiles } from "../../lib/db";
import { forgetBookPdf } from "../../lib/pdf";
import { mb, storageInfo, type StorageInfo } from "../../lib/storage";
import { buildExport, downloadExport, parseExport } from "../../lib/backup";
import { mergeProgress } from "../../lib/progress";
import type { ProgressRecord } from "../../types";

export function DadMenu() {
  const app = useApp();
  const dad = useDad();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: "reset" } | { kind: "remove"; bookId: string }>(null);
  const [pending, setPending] = useState<{ records: ProgressRecord[]; warmupItemIds?: string[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    storageInfo().then(setInfo);
  }, [app.bookStates]);

  const mainBooks = BOOKS.filter((b) => b.role === "main");
  const warmTitles = app.settings.warmupItemIds.map((id) => findItem(id)?.item.title ?? id);

  const doExport = () => downloadExport(buildExport(app.progress, app.settings.warmupItemIds));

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
    await app.replaceProgress(records);
    if (pending.warmupItemIds && (mode === "replace" || app.settings.warmupItemIds.length === 0)) {
      await app.setWarmup(pending.warmupItemIds);
    }
    setMsg(`Imported ${pending.records.length} records (${mode}).`);
    setPending(null);
  };

  const doConfirm = async () => {
    if (!confirm) return;
    if (confirm.kind === "reset") {
      doExport();
      await app.replaceProgress([]);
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

        <section className="card">
          <h2>Books</h2>
          {BOOKS.map((b) => {
            const s = app.bookStates[b.id];
            const nTracks = Object.keys(s?.tracks ?? {}).length;
            const total = trackItems(b).length;
            return (
              <div className="book-row" key={b.id}>
                <div className="book-info">
                  <b>{b.title}</b> <span className="tag">{b.role === "main" ? "Main book" : "Warm-up book"}</span>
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
          {mainBooks.length > 1 && (
            <label className="field">
              Main book on Home:{" "}
              <select value={app.settings.mainBookId} onChange={(e) => app.setMainBook(e.target.value)}>
                {mainBooks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </label>
          )}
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
          <button className="btn" onClick={() => go("dad", "warmup")}>
            Set warm-up songs
          </button>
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
                <p>This clears every “learning” tick and every star. A backup file will be downloaded first.</p>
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
