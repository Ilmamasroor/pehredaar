import { useCallback, useEffect, useState } from "react";
import * as api from "../api/rest-client.js";
import { STOVE_ID } from "../shared/constants.js";
import { StoveStatusContext } from "../hooks/useStoveStatus.js";

const POLL_MS = 10_000;

/** Polls GET /api/stoves/:id/status so every screen knows if the device is online. */
export default function StoveStatusProvider({ children }) {
  const [status, setStatus] = useState(null);
  const [stove, setStove] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    try {
      const [nextStatus, nextStove] = await Promise.all([
        api.getStoveStatus(STOVE_ID),
        api.getStove(STOVE_ID),
      ]);
      setStatus(nextStatus);
      setStove(nextStove);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    const timer = setInterval(reload, POLL_MS);
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [reload]);

  const value = {
    stoveId: STOVE_ID,
    stove,
    status,
    loading,
    error,
    online: status ? Boolean(status.online) : null,
    knobAngle: status?.knobAngle ?? null,
    lastTelemetry: status?.lastTelemetry ?? null,
    reload,
    setStove,
  };

  return (
    <StoveStatusContext.Provider value={value}>
      {children}
    </StoveStatusContext.Provider>
  );
}
