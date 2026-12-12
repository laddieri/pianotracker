import { useState } from "react";
import { useApp } from "../../lib/store";
import { otherBooks } from "../../lib/books";
import { go } from "../../lib/router";
import { DadHeader } from "./DadHeader";
import { StatusIcon } from "../../components/Icons";
import { statusOf } from "../../lib/progress";

export function Warmup() {
  const app = useApp();
  const [sel, setSel] = useState<string[]>(app.settings.warmupItemIds);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="dad-screen">
      <DadHeader title="Warm-up songs" />
      <div className="dad-body">
        <p>
          Pick about 4 review songs from the other books. They show above Unit 1 of the current book until all are
          starred. Chosen: <b>{sel.length}</b>
        </p>
        {otherBooks(app.settings.currentBookId).map((b) => (
          <section className="card" key={b.id}>
            <h2>{b.title}</h2>
            {b.units.map((u) => (
              <div key={u.id} className="warm-unit">
                <h3>{u.title}</h3>
                {u.items
                  .filter((i) => i.type === "piece")
                  .map((i) => (
                    <label key={i.id} className={sel.includes(i.id) ? "check on" : "check"}>
                      <input type="checkbox" checked={sel.includes(i.id)} onChange={() => toggle(i.id)} />
                      <span>{i.title}</span>
                      <StatusIcon status={statusOf(app.progress[i.id])} size={22} />
                    </label>
                  ))}
              </div>
            ))}
          </section>
        ))}
        <div className="row sticky-actions">
          <button className="btn ghost" onClick={() => setSel([])}>
            Clear
          </button>
          <button
            className="btn big"
            onClick={async () => {
              await app.setWarmup(sel);
              go("dad");
            }}
          >
            Save warm-up
          </button>
        </div>
      </div>
    </div>
  );
}
