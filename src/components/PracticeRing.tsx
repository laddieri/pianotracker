import { UNLOCK_SHARE, usePractice } from "../lib/practiceTimer";

const R = 26;
const C = 2 * Math.PI * R;

/** Today's practice time against Dad's goal, as a ring that fills up. Hidden when there's no goal. */
export function PracticeRing({ where }: { where: "item" | "home" }) {
  const p = usePractice();
  if (!p.goalMinutes) return null;
  const mins = Math.floor(p.todaySeconds / 60);
  const frac = p.todayMet ? 1 : Math.min(1, p.todaySeconds / (p.goalMinutes * 60));
  const label = p.todayMet ? `Goal met! ${mins} minutes today` : `${mins} of ${p.goalMinutes} minutes today`;
  const extra = p.streak > 1 ? `🔥 ${p.streak} days in a row` : p.metDays > 0 ? `⭐ Goal met on ${p.metDays} ${p.metDays === 1 ? "day" : "days"}` : null;
  return (
    <div className={`practice-ring on-${where}${p.todayMet ? " met" : ""}`} role="status" aria-label={label}>
      <div className="pr-dial">
        <svg viewBox="0 0 64 64" aria-hidden>
          <circle className="pr-bg" cx="32" cy="32" r={R} />
          <circle className="pr-fg" cx="32" cy="32" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
          {p.lockedForSeconds > 0 && (
            // Where the recordings unlock (the svg is turned so 0% is at the top).
            <line
              className="pr-unlock"
              x1={32 + Math.cos(2 * Math.PI * UNLOCK_SHARE) * (R - 6)}
              y1={32 + Math.sin(2 * Math.PI * UNLOCK_SHARE) * (R - 6)}
              x2={32 + Math.cos(2 * Math.PI * UNLOCK_SHARE) * (R + 6)}
              y2={32 + Math.sin(2 * Math.PI * UNLOCK_SHARE) * (R + 6)}
            />
          )}
        </svg>
        <span className="pr-num">{p.todayMet ? "✓" : mins}</span>
      </div>
      <div className="pr-text">
        {p.todayMet ? <b>Goal met!</b> : <span><b>{mins}</b> of {p.goalMinutes} min</span>}
        {extra && <span className="pr-extra">{extra}</span>}
      </div>
    </div>
  );
}

/** A banner for the moment today's goal is reached. */
export function GoalMetBanner() {
  const p = usePractice();
  if (!p.justMet) return null;
  return (
    <div className="goal-banner" role="status">
      🎉 <b>Goal met!</b> {p.goalMinutes} minutes of practice today
      {p.streak > 1 && <> · 🔥 {p.streak} days in a row</>}
    </div>
  );
}
