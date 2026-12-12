import { useEffect, useRef, useState } from "react";
import { useApp } from "../../lib/store";
import { useDad } from "../../lib/dad";
import { BOOKS, getBook, trackItems } from "../../lib/books";
import { matchFiles, type MatchResult } from "../../lib/match";
import { getBookState, pdfKey, putBookState, saveBookFiles, trackKey } from "../../lib/db";
import { forgetBookPdf } from "../../lib/pdf";
import { requestPersist } from "../../lib/storage";
import { go } from "../../lib/router";
import { DadHeader } from "./DadHeader";
import { extractZip, isZip } from "../../lib/zip";
import type { BookMap, StoredFile } from "../../types";

export function LoadBook({ bookId }: { bookId?: string }) {
  const book = bookId ? getBook(bookId) : undefined;
  if (!book) {
    return (
      <div className="dad-screen">
        <DadHeader title="Load a book" />
        <div className="dad-body">
          <section className="card">
            <h2>Which book?</h2>
            {BOOKS.map((b) => (
              <button key={b.id} className="btn wide" onClick={() => go("dad", "load", b.id)}>
                {b.title}
              </button>
            ))}
          </section>
        </div>
      </div>
    );
  }
  return <LoadFiles book={book} />;
}

function LoadFiles({ book }: { book: BookMap }) {
  const app = useApp();
  const dad = useDad();
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File[]>([]);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [manual, setManual] = useState<Record<string, string>>({}); // itemId -> file name
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ persisted: boolean | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const items = trackItems(book);
  const title = (id: string) => items.find((i) => i.id === id)?.title ?? id;

  const pick = () => {
    dad.holdOpen(true);
    input.current?.click();
  };

  // If Dad backs out of the picker, no change event fires: release the hold here.
  useEffect(() => {
    const el = input.current;
    const onCancel = () => dad.holdOpen(false);
    el?.addEventListener("cancel", onCancel);
    return () => el?.removeEventListener("cancel", onCancel);
  }, [dad]);

  // Each pick ADDS to the selection, so a picker that allows only one file at a
  // time still works. A .zip is unpacked into its PDF and tracks.
  const onFiles = async (list: File[]) => {
    dad.holdOpen(false);
    if (!list.length) return;
    setError(null);
    setSaved(null);
    setReading(true);
    try {
      const added: File[] = [];
      for (const f of list) {
        if (isZip(f)) {
          const inner = await extractZip(f);
          if (!inner.length) setError(`${f.name} has no PDF or MP3 files in it.`);
          added.push(...inner);
        } else added.push(f);
      }
      const byName = new Map(picked.map((f) => [f.name, f]));
      for (const f of added) byName.set(f.name, f); // re-picking a file replaces it
      const next = [...byName.values()];
      setPicked(next);
      setResult(matchFiles(book, next));
    } catch (e) {
      setError(`Couldn't read that file: ${(e as Error).message}`);
    } finally {
      setReading(false);
    }
  };

  const startOver = () => {
    setPicked([]);
    setResult(null);
    setManual({});
    setSaved(null);
    setError(null);
  };

  const final = (): Record<string, File> => {
    if (!result) return {};
    const out = { ...result.matched };
    for (const [itemId, name] of Object.entries(manual)) {
      const f = result.unmatchedItems.includes(itemId) ? result.unmatchedFiles.find((x) => x.name === name) : undefined;
      if (f) out[itemId] = f;
    }
    return out;
  };

  const save = async () => {
    if (!result) return;
    setSaving(true);
    setError(null);
    try {
      const tracks = final();
      const files: StoredFile[] = [];
      if (result.pdf) {
        files.push({ key: pdfKey(book.id), bookId: book.id, name: result.pdf.name, type: "application/pdf", size: result.pdf.size, blob: result.pdf });
      }
      for (const [itemId, f] of Object.entries(tracks)) {
        files.push({ key: trackKey(book.id, itemId), bookId: book.id, name: f.name, type: f.type || "audio/mpeg", size: f.size, blob: f });
      }
      await saveBookFiles(files);
      const prev = await getBookState(book.id);
      await putBookState({
        bookId: book.id,
        pdfPageOffset: prev?.pdfPageOffset ?? book.pdfPageOffset ?? null,
        importedAt: new Date().toISOString(),
        pdfName: result.pdf?.name ?? prev?.pdfName,
        pdfSize: result.pdf?.size ?? prev?.pdfSize,
        tracks: {
          ...(prev?.tracks ?? {}),
          ...Object.fromEntries(Object.entries(tracks).map(([id, f]) => [id, { name: f.name, size: f.size }])),
        },
      });
      if (result.pdf) forgetBookPdf(book.id);
      await app.reloadBooks();
      setSaved({ persisted: await requestPersist() });
    } catch (e) {
      setError(`Saving failed: ${(e as Error).message}. The tablet may be out of space.`);
    } finally {
      setSaving(false);
    }
  };

  const tracks = result ? final() : {};
  const nMatched = Object.keys(tracks).length;
  const usedManual = new Set(Object.values(manual).filter(Boolean));
  const stillUnmatchedItems = result?.unmatchedItems.filter((id) => !manual[id]) ?? [];
  const stillUnmatchedFiles = result?.unmatchedFiles.filter((f) => !usedManual.has(f.name)) ?? [];

  return (
    <div className="dad-screen">
      <DadHeader title={`Load ${book.title}`} />
      <div className="dad-body">
        <section className="card">
          <h2>1. Pick the files</h2>
          <p>
            Select the PDF <b>{book.pdfFile}</b> and the {items.length} MP3 tracks. You can pick them all at once, a few
            at a time, or one by one — each pick adds to the list. Or pick a single <b>.zip</b> that holds them all.
          </p>
          <div className="row">
            <button className="btn big" onClick={pick} disabled={reading}>
              {reading ? "Reading…" : picked.length ? "Add more files…" : "Choose files…"}
            </button>
            {picked.length > 0 && (
              <button className="btn ghost" onClick={startOver} disabled={reading}>
                Start over
              </button>
            )}
          </div>
          {picked.length > 0 && (
            <p className="muted">
              {picked.length} file{picked.length === 1 ? "" : "s"} picked so far.
            </p>
          )}
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept=".pdf,.mp3,.zip,audio/*,application/pdf,application/zip"
            onChange={(e) => {
              onFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </section>

        {result && (
          <section className="card">
            <h2>2. Check the matches</h2>
            <p className={nMatched === items.length ? "ok big-line" : "warn big-line"}>
              {nMatched} of {items.length} tracks matched.
            </p>
            <p className={result.pdf ? "ok" : "warn"}>{result.pdf ? `PDF: ${result.pdf.name}` : "No PDF selected."}</p>

            {result.unmatchedItems.length > 0 && (
              <>
                <h3>Still missing ({stillUnmatchedItems.length})</h3>
                {result.unmatchedFiles.length === 0 && <p className="muted">Tap “Add more files…” to pick them.</p>}
                <ul className="assign">
                  {result.unmatchedItems.map((id) => (
                    <li key={id}>
                      <span>{title(id)}</span>
                      <select
                        value={manual[id] ?? ""}
                        onChange={(e) => setManual((m) => ({ ...m, [id]: e.target.value }))}
                        disabled={result.unmatchedFiles.length === 0}
                      >
                        <option value="">— choose a file —</option>
                        {result.unmatchedFiles.map((f) => (
                          <option key={f.name} value={f.name} disabled={usedManual.has(f.name) && manual[id] !== f.name}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {stillUnmatchedFiles.length > 0 && (
              <>
                <h3>Files that matched no song</h3>
                <ul className="plain">
                  {stillUnmatchedFiles.map((f) => (
                    <li key={f.name}>{f.name}</li>
                  ))}
                </ul>
              </>
            )}
            {result.extraFiles.length > 0 && (
              <p className="muted">Ignored (not songs): {result.extraFiles.map((f) => f.name).join(", ")}</p>
            )}
            {result.otherPdfs.length > 0 && (
              <p className="muted">Other PDFs ignored: {result.otherPdfs.map((f) => f.name).join(", ")}</p>
            )}
            {stillUnmatchedItems.length > 0 && !saved && (
              <p className="muted">You can save now and add the missing tracks later.</p>
            )}

            {!saved && (
              <button className="btn big" onClick={save} disabled={saving || (!result.pdf && nMatched === 0)}>
                {saving ? "Saving…" : "Save to this tablet"}
              </button>
            )}
            {error && <p className="warn">{error}</p>}
          </section>
        )}

        {saved && (
          <section className="card">
            <h2>3. Saved ✓</h2>
            {saved.persisted === true ? (
              <p className="ok">Storage is protected: Android won't clear these files on its own.</p>
            ) : (
              <p className="warn">
                ⚠️ Storage protection wasn't granted. Android could clear the book files when space is low. Progress is
                separate, but keep a backup. (Installing the app to the home screen usually helps.)
              </p>
            )}
            <button className="btn big" onClick={() => go("dad", "calibrate", book.id)}>
              Next: calibrate pages
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
