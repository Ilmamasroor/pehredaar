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

/** True when this browser can receive Web Push at all. */
function pushSupported() {
  return (
    Boolean(VAPID_PUBLIC_KEY) &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    typeof Notification !== "undefined"
  );
}

/** Create or reuse the subscription and hand it to the Core API. */
async function registerSubscription() {
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }));

  await subscribePush(subscription.toJSON());
}

/**
 * Ask for notification permission and register the push subscription.
 * Called when the cook taps Start cooking. A refusal is not an error: push is
 * a bonus, so this never throws and never blocks cooking.
 */
export async function enablePush() {
  try {
    if (!pushSupported()) return false;

    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }
    if (permission !== "granted") return false;

    await registerSubscription();
    return true;
  } catch {
    return false;
  }
}

/**
 * Registers the Web Push subscription with the Core API when the cook has
 * already allowed notifications. Never asks for permission on its own.
 */
export function usePush() {
  useEffect(() => {
    if (!pushSupported() || Notification.permission !== "granted")
      return undefined;

    registerSubscription().catch(() => {
      // Push is a bonus: a failure must never break the cook's session.
    });
    return undefined;
  }, []);
}
