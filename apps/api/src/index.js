
import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";

import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { seed } from "./services/seed.js";

import { initSocket } from "./socket/index.js";
import { startMqtt } from "./mqtt/client.js";

import { onMqtt, startTicker } from "./services/runner.js";

import sessionsRouter from "./routes/sessions.js";
import stovesRouter from "./routes/stoves.js";

const app = express();

// Middleware
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json({ limit: "2mb" }));

// Health check
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// API routes
app.use("/api/sessions", sessionsRouter);
app.use("/api/stoves", stovesRouter);

// Error handling
app.use(notFound);
app.use(errorHandler);

// HTTP server
const server = http.createServer(app);

// Initialize Socket.IO
initSocket(server);

// Start backend services
async function start() {
  try {
    // Connect MongoDB
    await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
    });

    console.log(JSON.stringify({ msg: "mongo connected" }));

    // Seed database
    await seed();

    console.log(JSON.stringify({ msg: "seed ok" }));

    // Start MQTT client
    startMqtt(onMqtt);

    // Start background ticker
    startTicker();

    // Start HTTP server
    server.listen(env.PORT, () => {
      console.log(
        JSON.stringify({
          msg: "api listening",
          port: env.PORT,
        })
      );
    });

  } catch (e) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "startup failed",
        err: e.message,
      })
    );

    process.exit(1);
  }
}

// Handle unhandled promise rejections
process.on("unhandledRejection", (err) => {
  console.error(
    JSON.stringify({
      level: "error",
      msg: "unhandledRejection",
      err: String(err),
    })
  );
});

// Start application
start();
