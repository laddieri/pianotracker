import type { ItemStatus } from "../lib/progress";

export function StatusIcon({ status, size = 28 }: { status: ItemStatus; size?: number }) {
  if (status === "starred")
    return (
      <svg className="ic star" width={size} height={size} viewBox="0 0 24 24" aria-label="Starred">
        <path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5L2.5 9.3l6.6-.8z" />
      </svg>
    );
  if (status === "learning")
    return (
      <svg className="ic learning" width={size} height={size} viewBox="0 0 24 24" aria-label="Learning">
        <rect x="3" y="3" width="18" height="18" rx="4" />
        <path d="M7.5 12.5l3 3 6-7" fill="none" />
      </svg>
    );
  return (
    <svg className="ic empty" width={size} height={size} viewBox="0 0 24 24" aria-label="Not started">
      <rect x="3" y="3" width="18" height="18" rx="4" />
    </svg>
  );
}

export const TYPE_LABEL: Record<string, string> = {
  piece: "Song",
  scale: "Scale",
  finger: "Fingers",
  rote: "Bonus",
  compose: "Bonus",
};
