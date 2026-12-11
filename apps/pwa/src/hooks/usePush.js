import { useEffect } from "react";
import { subscribePush } from "../api/rest-client.js";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1)
    output[index] = raw.charCodeAt(index);
  return output;
}

/**
 * Registers the Web Push subscription with the Core API once the cook has
 * allowed notifications. Never asks for permission on its own.
 */
export function usePush() {
  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return undefined;
    if (!("serviceWorker" in navigator) || !("PushManager" in window))
      return undefined;
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    )
      return undefined;

    let cancelled = false;

    const register = async () => {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        }));

      if (cancelled) return;
      await subscribePush(subscription.toJSON());
    };

    register().catch(() => {
      // Push is a bonus: a failure must never break the cook's session.
    });

    return () => {
      cancelled = true;
    };
  }, []);
}
