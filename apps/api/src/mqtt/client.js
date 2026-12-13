import mqtt from "mqtt";
import { env } from "../config/env.js";

let client;

export function startMqtt(onMessage) {
  client = mqtt.connect(env.MQTT_URL, {
    username: env.MQTT_USER,
    password: env.MQTT_PASS,
    reconnectPeriod: 2000,
  });
  client.on("connect", () => {
    console.log(JSON.stringify({ msg: "mqtt connected" }));
    client.subscribe(["pehredaar/+/telemetry", "pehredaar/+/ack", "pehredaar/+/status"], { qos: 1 });
  });
  client.on("error", (e) => console.error(JSON.stringify({ level: "error", msg: "mqtt error", err: e.message })));
  client.on("message", (topic, buf) => {
    const [, stoveId, kind] = topic.split("/");
    const raw = buf.toString();
    let payload;
    try {
      payload = kind === "status" ? raw.replace(/"/g, "").trim() : JSON.parse(raw);
    } catch {
      console.warn(JSON.stringify({ level: "warn", msg: "bad mqtt payload", topic }));
      return;
    }
    Promise.resolve(onMessage(stoveId, kind, payload)).catch((e) =>
      console.error(JSON.stringify({ level: "error", msg: "mqtt handler failed", err: e.message }))
    );
  });
}

export function publish(topic, obj, opts = { qos: 1 }) {
  if (!client) return;
  client.publish(topic, JSON.stringify(obj), opts);
}