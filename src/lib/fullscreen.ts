import { useEffect, useRef } from "react";

/**
 * Full screen hides Chrome's address bar and Android's status and navigation bars, so the
 * music gets the whole tablet. Browsers only allow it in response to a tap, so this enters
 * it on the first tap after the app opens (and again after Back or switching apps exits it).
 */
export function useFullscreenOnTap(enabled: boolean) {
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(() => {
    if (!document.fullscreenEnabled) return;
    const onClick = () => {
      if (!on.current || document.fullscreenElement) return;
      document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {
        /* refused (e.g. not a user gesture): try again on the next tap */
      });
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);
}
