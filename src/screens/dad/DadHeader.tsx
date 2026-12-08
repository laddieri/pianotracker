import { go } from "../../lib/router";

export function DadHeader({ title }: { title: string }) {
  return (
    <header className="topbar">
      <button className="back" onClick={() => go("dad")} aria-label="Back to Dad tools">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M15 5l-7 7 7 7" fill="none" />
        </svg>
      </button>
      <div className="tb-title">
        <h1>{title}</h1>
      </div>
    </header>
  );
}
