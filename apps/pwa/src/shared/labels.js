/** Human labels for the enums. Enum values themselves never change. */

import {
  MODE,
  SESSION_STATE,
  STAGE,
  END_REASON,
  VERDICT,
} from "./constants.js";

export const MODE_LABEL = {
  [MODE.MILK]: "Milk",
  [MODE.PRESSURE_COOKER]: "Pressure cooker",
  [MODE.ONION]: "Onion",
  [MODE.MASALA]: "Masala",
  [MODE.SIMMER]: "Simmer",
};

export const MODE_HINT = {
  [MODE.MILK]: "Boil-over guard",
  [MODE.ONION]: "Golden colour",
  [MODE.MASALA]: "Oil separation",
  [MODE.PRESSURE_COOKER]: "Whistle count",
  [MODE.SIMMER]: "Timer",
};

export const STAGE_LABEL = {
  [STAGE.MILK.CALM]: "Calm",
  [STAGE.MILK.STEAMING]: "Steaming",
  [STAGE.MILK.RISING]: "Rising",
  [STAGE.MILK.NEAR_RIM]: "Near rim",
  [STAGE.ONION.RAW]: "Raw",
  [STAGE.ONION.TRANSLUCENT]: "Translucent",
  [STAGE.ONION.GOLDEN]: "Golden",
  [STAGE.ONION.BROWN]: "Brown",
  [STAGE.ONION.BURNT]: "Burnt",
  [STAGE.MASALA.RAW]: "Raw",
  [STAGE.MASALA.COOKING]: "Cooking",
  [STAGE.MASALA.OIL_SEPARATING]: "Oil separating",
  [STAGE.ANY.SMOKE]: "Smoke",
  [STAGE.ANY.NO_PAN]: "No pan",
  [STAGE.ANY.UNKNOWN]: "Unknown",
};

export const STATE_LABEL = {
  [SESSION_STATE.WATCHING]: "Watching",
  [SESSION_STATE.ALERTED]: "Alerted",
  [SESSION_STATE.ACTING]: "Acting",
  [SESSION_STATE.FAILED]: "Failed",
  [SESSION_STATE.DONE]: "Done",
  [SESSION_STATE.STOPPED]: "Stopped",
};

export const END_REASON_LABEL = {
  [END_REASON.AUTO_OFF]: "Gas turned off automatically",
  [END_REASON.COOK_CONFIRMED]: "Cook confirmed",
  [END_REASON.COOK_STOPPED]: "Stopped by cook",
  [END_REASON.DEVICE_FAILED]: "Device failed",
};

export const VERDICT_LABEL = {
  [VERDICT.CONFIRM]: "Confirmed",
  [VERDICT.NOT_YET]: "Not yet",
  [VERDICT.WRONG]: "Wrong",
};

export function stageLabel(stage) {
  return STAGE_LABEL[stage] ?? "Unknown";
}
