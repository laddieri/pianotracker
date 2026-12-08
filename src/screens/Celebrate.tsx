import { useApp } from "../lib/store";
import { defaultMainBook, getBook } from "../lib/books";
import { isBookComplete } from "../lib/progress";
import { go } from "../lib/router";
import { PageViewer } from "../components/PageViewer";

export function Celebrate() {
  const { settings, progress, bookStates } = useApp();
  const book = getBook(settings.mainBookId) ?? defaultMainBook();
  if (!book) return null;
  const done = isBookComplete(book, progress);
  return (
    <div className="celebrate-screen">
      <div className="confetti" aria-hidden>
        🎉 🎹 ⭐ 🎶 🎉
      </div>
      <h1>{done ? "You finished the whole book!" : "Almost there!"}</h1>
      <p className="lead">{book.title}</p>
      {book.certificatePage && (
        <p className="lead">
          Turn to <b>page {book.certificatePage}</b> for your certificate.
        </p>
      )}
      {book.next && (
        <p>
          Next book: <b>{book.next}</b>
        </p>
      )}
      {book.certificatePage && bookStates[book.id]?.pdfName && (
        <div className="cert">
          <PageViewer
            bookId={book.id}
            offset={bookStates[book.id]?.pdfPageOffset}
            pageStart={book.certificatePage}
            pageEnd={book.certificatePage}
          />
        </div>
      )}
      <button className="btn big" onClick={() => go()}>
        Back to my book
      </button>
    </div>
  );
}
