
import "dotenv/config";

export const env = {
  PORT: Number(process.env.PORT || 4000),
  MONGO_URI: process.env.MONGO_URI,
  MQTT_URL: process.env.MQTT_URL,
  MQTT_USER: process.env.MQTT_USER,
  MQTT_PASS: process.env.MQTT_PASS,
  VISION_URL: process.env.VISION_URL,
  VISION_TOKEN: process.env.VISION_TOKEN,
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  CORS_ORIGIN: process.env.CORS_ORIGIN || "*",
  ACK_TIMEOUT_MS: Number(process.env.ACK_TIMEOUT_MS || 5000),
};
