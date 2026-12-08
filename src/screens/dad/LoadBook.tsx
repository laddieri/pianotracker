import { useRef, useState } from "react";
import { useApp } from "../../lib/store";
import { useDad } from "../../lib/dad";
import { BOOKS, getBook, trackItems } from "../../lib/books";
import { matchFiles, type MatchResult } from "../../lib/match";
import { getBookState, pdfKey, putBookState, saveBookFiles, trackKey } from "../../lib/db";
import { forgetBookPdf } from "../../lib/pdf";
import { requestPersist } from "../../lib/storage";
import { go } from "../../lib/router";
import { DadHeader } from "./DadHeader";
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
  const [result, setResult] = useState<MatchResult | null>(null);
  const [manual, setManual] = useState<Record<string, number>>({}); // itemId -> index into unmatchedFiles
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ persisted: boolean | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const items = trackItems(book);
  const title = (id: string) => items.find((i) => i.id === id)?.title ?? id;

  const pick = () => {
    dad.holdOpen(true);
    input.current?.click();
  };

  const onFiles = (list: FileList | null) => {
    dad.holdOpen(false);
    if (!list?.length) return;
    setResult(matchFiles(book, Array.from(list)));
    setManual({});
    setSaved(null);
    setError(null);
  };

  const final = (): Record<string, File> => {
    if (!result) return {};
    const out = { ...result.matched };
    for (const [itemId, idx] of Object.entries(manual)) {
      if (idx >= 0) out[itemId] = result.unmatchedFiles[idx];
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
  const usedManual = new Set(Object.values(manual).filter((i) => i >= 0));
  const stillUnmatchedItems = result?.unmatchedItems.filter((id) => !(manual[id] >= 0)) ?? [];
  const stillUnmatchedFiles = result?.unmatchedFiles.filter((_, i) => !usedManual.has(i)) ?? [];

  return (
    <div className="dad-screen">
      <DadHeader title={`Load ${book.title}`} />
      <div className="dad-body">
        <section className="card">
          <h2>1. Pick the files</h2>
          <p>
            Select the PDF <b>{book.pdfFile}</b> and all {items.length} MP3 tracks together.
          </p>
          <button className="btn big" onClick={pick}>
            Choose files…
          </button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept=".pdf,.mp3,audio/*,application/pdf"
            onChange={(e) => {
              onFiles(e.target.files);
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
                <h3>Songs without a track</h3>
                <ul className="assign">
                  {result.unmatchedItems.map((id) => (
                    <li key={id}>
                      <span>{title(id)}</span>
                      <select
                        value={manual[id] ?? -1}
                        onChange={(e) => setManual((m) => ({ ...m, [id]: Number(e.target.value) }))}
                        disabled={result.unmatchedFiles.length === 0}
                      >
                        <option value={-1}>— choose a file —</option>
                        {result.unmatchedFiles.map((f, i) => (
                          <option key={i} value={i} disabled={usedManual.has(i) && manual[id] !== i}>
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
