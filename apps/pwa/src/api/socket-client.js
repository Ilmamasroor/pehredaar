/**
 * Socket.IO client for one session room. The room is the sessionId; the server
 * pushes state, alert, knob and telemetry events, the PWA never pushes commands.
 */

import { io } from "socket.io-client";
import { API_URL, USE_MOCK } from "./rest-client.js";
import { openMockSession } from "./mock-api.js";

/**
 * @param {string} sessionId room to join
 * @param {object} handlers onConnect, onReconnect, onDisconnect, onError, onState, onAlert, onKnob, onTelemetry
 * @returns {{ close: () => void }}
 */
export function connectSession(sessionId, handlers = {}) {
  if (USE_MOCK) return openMockSession(sessionId, handlers);

  const socket = io(API_URL, { transports: ["websocket", "polling"] });
  let connectedOnce = false;

  socket.on("connect", () => {
    socket.emit("join", { sessionId });
    // A reconnect may have missed a RED alert or a state change, so let the
    // caller refetch instead of trusting what is on screen.
    if (connectedOnce) handlers.onReconnect?.();
    connectedOnce = true;
    handlers.onConnect?.();
  });
  socket.on("disconnect", () => handlers.onDisconnect?.());
  socket.on("connect_error", (error) => handlers.onError?.(error));
  socket.on("state", (payload) => handlers.onState?.(payload));
  socket.on("alert", (payload) => handlers.onAlert?.(payload));
  socket.on("knob", (payload) => handlers.onKnob?.(payload));
  socket.on("telemetry", (payload) => handlers.onTelemetry?.(payload));

  return {
    close() {
      socket.disconnect();
    },
  };
}
