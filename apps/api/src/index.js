// TODO (Mubashshira): mount routes (CP2), start MQTT client (CP3)
import http from "node:http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { seed } from "./services/seed.js";

const app = express();
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

// routes get mounted here from CP2

app.use(notFound);
app.use(errorHandler);

const server = http.createServer(app);
export const io = new Server(server, { cors: { origin: env.CORS_ORIGIN } });

// The PWA sends socket.emit("join", { sessionId }) to join a room per session,
// so events reach only that session's viewers. A bare string is accepted too.
io.on("connection", (socket) => {
  socket.on("join", (payload) => {
    const sessionId = typeof payload === "string" ? payload : payload?.sessionId;
    if (typeof sessionId === "string" && sessionId) socket.join(sessionId);
  });
});

async function start() {
  try {
    await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log(JSON.stringify({ msg: "mongo connected" }));
    await seed();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "startup failed", err: e.message }));
    process.exit(1);
  }
  server.listen(env.PORT, () =>
    console.log(JSON.stringify({ msg: "api listening", port: env.PORT }))
  );
}

process.on("unhandledRejection", (err) => {
  console.error(JSON.stringify({ level: "error", msg: "unhandledRejection", err: String(err) }));
});

start();