import { useEffect } from "react";

/**
 * Keeps the screen on while a session is live, so the cook can see the alert
 * without touching the phone. Browsers without the Screen Wake Lock API are
 * ignored: the screen may dim, the alarm still sounds.
 */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    if (typeof navigator === "undefined" || !navigator.wakeLock) {
      return undefined;
    }

    let sentinel = null;
    let left = false;

    const acquire = async () => {
      if (left || sentinel) return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
        // The browser drops the lock on its own when the tab is hidden.
        sentinel.addEventListener?.("release", () => {
          sentinel = null;
        });
      } catch {
        // Denied or unavailable: nothing to hold, nothing to report.
        sentinel = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") acquire();
    };

    acquire();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      left = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      const held = sentinel;
      sentinel = null;
      held?.release?.().catch(() => {});
    };
  }, [active]);
}
