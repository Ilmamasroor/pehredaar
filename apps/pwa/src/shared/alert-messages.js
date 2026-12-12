/**
 * Alert copy. The server decides every alert and sends the message in the
 * "alert" event, so this map is only a fallback for a missing message.
 * The Hindi strings are ready but disabled: flip HINDI_ENABLED when the app
 * should speak Hindi.
 */

import { STAGE } from "./constants.js";

export const HINDI_ENABLED = false;

export const ALERT_TEXT = {
  MILK_NEAR_RIM: {
    level: "RED",
    english: "Milk was about to boil over. Gas turned off.",
    hindi: "दूध उबलने वाला था। गैस बंद कर दी।",
  },
  WHISTLE_TARGET: {
    level: "RED",
    english: "{targetWhistles} whistles done. Gas turned off.",
    hindi: "{targetWhistles} सीटियाँ हो गईं। गैस बंद कर दी।",
  },
  ONION_GOLDEN: {
    level: "AMBER",
    english: "Onions are golden. Time to add the next ingredient.",
    hindi: "प्याज़ सुनहरे हो गए। अगली चीज़ डालें।",
  },
  MASALA_OIL_SEPARATING: {
    level: "AMBER",
    english: "Masala is ready - oil is separating.",
    hindi: "मसाला तैयार है — तेल छूट रहा है।",
  },
  SMOKE: {
    level: "RED",
    english: "Smoke detected. Gas turned off. Check the stove.",
    hindi: "धुआँ दिखा। गैस बंद कर दी। चूल्हा देखें।",
  },
  FAILED: {
    level: "RED",
    english: "Couldn't reach the stove. Turn the gas off now.",
    hindi: "चूल्हे से संपर्क नहीं। अभी गैस बंद करें।",
  },
};

/** Fill {placeholders} and pick the active language. */
export function alertText(key, params = {}) {
  const entry = ALERT_TEXT[key];
  if (!entry) return "";
  const template = HINDI_ENABLED ? entry.hindi : entry.english;
  return template.replace(/\{(\w+)\}/g, (_, name) =>
    String(params[name] ?? ""),
  );
}

/** Stage -> fallback copy, used only when an alert arrives without a message. */
const STAGE_TEXT_KEY = {
  [STAGE.MILK.NEAR_RIM]: "MILK_NEAR_RIM",
  [STAGE.ONION.GOLDEN]: "ONION_GOLDEN",
  [STAGE.MASALA.OIL_SEPARATING]: "MASALA_OIL_SEPARATING",
  [STAGE.ANY.SMOKE]: "SMOKE",
};

export function alertMessageForStage(stage) {
  const key = STAGE_TEXT_KEY[stage];
  return key ? alertText(key) : "";
}

/** The one message that must be readable even with no socket at all. */
export const FAILED_MESSAGE = alertText("FAILED");
