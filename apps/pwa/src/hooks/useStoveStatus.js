import { createContext, useContext } from "react";

export const StoveStatusContext = createContext(null);

/** Online state, knob angle and last telemetry for the one seeded stove. */
export function useStoveStatus() {
  const value = useContext(StoveStatusContext);
  if (!value)
    throw new Error("useStoveStatus must be used inside StoveStatusProvider");
  return value;
}
