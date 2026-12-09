import { useEffect, useState } from "react";

// Hash routing: works offline and on any static host (e.g. GitHub Pages sub-path).
export function useRoute(): string[] {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
}

export function go(...parts: string[]) {
  location.hash = "#/" + parts.map(encodeURIComponent).join("/");
}

export function back() {
  if (history.length > 1) history.back();
  else go();
}

/**
 * Move to another route without adding a history entry, so stepping
 * Next → Next → Next still leaves Back going straight Home.
 */
export function replace(...parts: string[]) {
  const url = new URL(location.href);
  url.hash = "#/" + parts.map(encodeURIComponent).join("/");
  location.replace(url);
}
