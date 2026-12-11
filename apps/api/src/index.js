// TODO (Mubashshira): connect Mongo, mount routes, start MQTT client
import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use(errorHandler);

const server = http.createServer(app);
export const io = new Server(server, { cors: { origin: env.CORS_ORIGIN } });

server.listen(env.PORT, () => console.log(JSON.stringify({ msg: "api listening", port: env.PORT })));
