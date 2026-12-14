import { useApp } from "../lib/store";
import { MAX_WAITING, TIPS, TIP_INTERVALS } from "../lib/tips";

/**
 * Dad's tip settings, in Dad tools and on his phone ("Her tablet"): how often a tip comes, and
 * which tips are on. Start with a few and turn more on as she's ready. They sync like her book
 * and goal.
 */
export function TipChooser() {
  const { settings, setTipsEvery, setTipsOn } = useApp();
  const on = new Set(settings.tipsOn);
  const off = !settings.tipsEveryMinutes;
  const toggle = (id: string, yes: boolean) =>
    setTipsOn(TIPS.map((t) => t.id).filter((x) => (x === id ? yes : on.has(x))));

  return (
    <div className="tip-chooser">
      <div className="tips-row">
        <span className="ps-label">🔔 Technique tips</span>
        <div className="seg" role="group" aria-label="Technique tips">
          {TIP_INTERVALS.map((m) => (
            <button
              key={m}
              className={settings.tipsEveryMinutes === m ? "on" : ""}
              aria-pressed={settings.tipsEveryMinutes === m}
              onClick={() => setTipsEvery(m)}
            >
              {m ? `${m} min` : "Off"}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">
        A tip waits behind the bell on song pages after every few minutes of practice. She opens them when she likes;
        at most {MAX_WAITING} wait at once. Only the tips ticked below come up, in turn, so start with a few and add
        more as she's ready.
      </p>
      <details className="tip-list" open={!off}>
        <summary>
          Tips on: <b>{on.size}</b> of {TIPS.length}
        </summary>
        <ul>
          {TIPS.map((t) => (
            <li key={t.id}>
              <label className="check">
                <input type="checkbox" checked={on.has(t.id)} onChange={(e) => toggle(t.id, e.target.checked)} />
                <span>
                  <span aria-hidden>{t.emoji} </span>
                  {t.text}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
