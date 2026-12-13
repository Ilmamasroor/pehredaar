import { Server } from "socket.io";
import { env } from "../config/env.js";

let io;
export function initSocket(server) {
  io = new Server(server, { cors: { origin: env.CORS_ORIGIN } });
  io.on("connection", (sock) => {
    sock.on("join", (msg) => {
      const id = typeof msg === "string" ? msg : msg?.sessionId;
      if (id) sock.join(String(id));
    });
  });
  return io;
}
export const emit = (room, event, data) => io?.to(String(room)).emit(event, data);