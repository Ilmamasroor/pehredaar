import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../api/rest-client.js";
import { connectSession } from "../api/socket-client.js";
import { SESSION_STATE, TERMINAL_STATES } from "../shared/constants.js";

/**
 * Everything one session needs: the session object, the socket state, the knob
 * and telemetry pushed by the server, and the actions the cook can take.
 * The PWA never decides to turn the gas off - it only reports what it sees.
 */
export function useSession(sessionId) {
  const [session, setSession] = useState(null);
  const [state, setState] = useState(null);
  const [endReason, setEndReason] = useState(null);
  const [knobAngle, setKnobAngle] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [alert, setAlert] = useState(null);
  const [connected, setConnected] = useState(false);
  const [whistleCount, setWhistleCount] = useState(0);
  const [loading, setLoading] = useState(Boolean(sessionId));
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const countRef = useRef(0);

  const applyState = useCallback((nextState, reason) => {
    if (!nextState) return;
    setState(nextState);
    if (reason !== undefined) setEndReason(reason ?? null);
  }, []);

  const load = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const data = await api.getSession(sessionId);
      setSession(data);
      setState(data?.state ?? null);
      setEndReason(data?.endReason ?? null);

      // The count lives on the session itself; the event list only carries the
      // most recent events, so it is not a reliable counter.
      if (typeof data?.whistleCount === "number") {
        countRef.current = data.whistleCount;
        setWhistleCount(data.whistleCount);
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!sessionId) return undefined;

    const connection = connectSession(sessionId, {
      onConnect: () => setConnected(true),
      // The socket was down for a while: refetch so a missed RED alert or a
      // state change is picked up.
      onReconnect: () => load(),
      onDisconnect: () => setConnected(false),
      onState: (payload) => {
        if (payload?.state) applyState(payload.state, payload.reason ?? null);
      },
      onAlert: (payload) => setAlert(payload),
      onKnob: (payload) => {
        if (typeof payload?.angle === "number") setKnobAngle(payload.angle);
      },
      onTelemetry: (payload) => setTelemetry(payload ?? null),
    });

    return () => {
      connection.close();
      setConnected(false);
    };
  }, [sessionId, applyState, load]);

  /** Count the whistle on screen and tell the Core API about it. */
  const registerWhistle = useCallback(async () => {
    countRef.current += 1;
    const count = countRef.current;
    setWhistleCount(count);
    try {
      const result = await api.postWhistleEvent(sessionId, count);
      if (result?.state) applyState(result.state);
    } catch (err) {
      setActionError(err.message);
    }
  }, [sessionId, applyState]);

  const sendFeedback = useCallback(
    async (alertId, verdict) => {
      try {
        const result = await api.postFeedback(sessionId, alertId, verdict);
        if (result?.state) applyState(result.state);
        return result;
      } catch (err) {
        setActionError(err.message);
        return null;
      }
    },
    [sessionId, applyState],
  );

  const stop = useCallback(async () => {
    try {
      const result = await api.stopSession(sessionId);
      applyState(result?.state ?? SESSION_STATE.STOPPED);
      return result;
    } catch (err) {
      setActionError(err.message);
      return null;
    }
  }, [sessionId, applyState]);

  return {
    session,
    state,
    endReason,
    knobAngle,
    telemetry,
    alert,
    connected,
    whistleCount,
    loading,
    error,
    actionError,
    clearActionError: () => setActionError(null),
    applyState,
    registerWhistle,
    sendFeedback,
    stop,
    reload: load,
    isTerminal: TERMINAL_STATES.includes(state),
  };
}
