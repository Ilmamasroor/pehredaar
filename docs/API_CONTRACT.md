# Pehredaar — API Contract

Team Neural Knights · Rack It Up 2026 · v1.0 (11 Dec 2026)

This file is the single contract between the PWA, Core API, Vision service and ESP32.
It mirrors the team spec in Notion (Glossary + Architecture pages). **Change the spec first, then this file, then code.** Ilma approves any change to an enum, endpoint, topic or payload.

---

## 1. Services and ports

| Service | Owner | Tech | Local | Deployed |
|---|---|---|---|---|
| Cook app (PWA) | Muneeba | React + Vite | `http://localhost:5173` | Vercel (URL at CP1) |
| Core API | Mubashshira (API, DB, push) · Ilma (rules engine, MQTT) | Node.js + Express, Socket.IO, mqtt.js, Mongoose | `http://localhost:4000` | Render (URL at CP1) |
| Vision service | Fatima | Python FastAPI | `http://localhost:8000` | Render (URL at CP1) |
| Stove device | Ilma | ESP32, Arduino C++ (Wokwi in Round 1) | — | Wokwi project link |
| MQTT broker | Ilma (setup) | EMQX Cloud Serverless (free quota, spend limit 0), TLS port 8883 only | — | EMQX Cloud, Asia-Pacific |
| Database | Mubashshira | MongoDB Atlas M0 | — | Atlas |

Rules: the PWA talks **only** to the Core API. The device talks **only** to the MQTT broker. The Vision service is called **only** by the Core API.

---

## 2. Enums (copy word for word)

| Enum | Values |
|---|---|
| `Mode` | `MILK`, `PRESSURE_COOKER`, `ONION`, `MASALA`, `SIMMER` |
| `SessionState` | `WATCHING`, `ALERTED`, `ACTING`, `FAILED`, `DONE`, `STOPPED` |
| `Stage` (MILK) | `CALM`, `STEAMING`, `RISING`, `NEAR_RIM` |
| `Stage` (ONION) | `RAW`, `TRANSLUCENT`, `GOLDEN`, `BROWN`, `BURNT` |
| `Stage` (MASALA) | `RAW`, `COOKING`, `OIL_SEPARATING` |
| `Stage` (any mode) | `SMOKE`, `NO_PAN`, `UNKNOWN` |
| `CommandAction` | `OFF`, `LOW`, `SET` |
| `CommandReason` | `MILK_NEAR_RIM`, `MILK_RIM_DISTANCE`, `WHISTLE_TARGET`, `SIMMER_TIMER`, `SMOKE`, `MAX_TEMP`, `ACK_TIMEOUT` (retry), `CALIBRATION` (nudge) |
| `EventType` | `STAGE`, `ALERT`, `COMMAND`, `ACK`, `WHISTLE`, `TELEMETRY_SPIKE`, `FEEDBACK`, `STATE` |
| `Verdict` | `CONFIRM`, `NOT_YET`, `WRONG` |
| `EndReason` | `AUTO_OFF`, `COOK_CONFIRMED`, `COOK_STOPPED`, `DEVICE_FAILED` |
| `ErrorCode` | `VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, `VISION_TIMEOUT`, `DEVICE_OFFLINE`, `INTERNAL` |
| `DeviceStatus` | `online`, `offline` (lowercase) |

## 3. IDs, units, naming

| Item | Rule |
|---|---|
| `stoveId` | Lowercase slug, e.g. `stove-01`. Same value is the Mongo `_id` and the MQTT topic segment |
| `sessionId`, `alertId`, `eventId` | MongoDB ObjectId as string. `alertId` = `_id` of that ALERT event |
| `commandId` | UUID v4, created by the Core API |
| Distance | millimetres, integer (`distanceMm`, `rimMm`) |
| Temperature | °C, one decimal (`tempC`, `maxTempC`) |
| Knob | degrees 0–180, integer (`knobAngle`, `offAngle`, `lowAngle`) |
| Confidence | 0.00–1.00 |
| Time | Device: Unix epoch ms (`ts`). API/DB: ISO 8601 UTC. Screen: IST, 12-hour |
| JSON fields | camelCase · enum values UPPER_SNAKE · env vars UPPER_SNAKE |

---

## 4. REST — PWA → Core API

Base path `/api`. All bodies JSON unless stated.

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/sessions` | `{stoveId, mode, targetWhistles?, timerMin?}` | `{sessionId, state}` |
| POST | `/api/sessions/:id/frames` | `multipart/form-data`, field `frame` = JPEG, ≤ 640 px wide, quality 0.7 | `{stage, confidence, state}` |
| POST | `/api/sessions/:id/events` | `{type: "WHISTLE", count}` | `{state}` |
| POST | `/api/sessions/:id/feedback` | `{alertId, verdict}` | `{state}` |
| POST | `/api/sessions/:id/stop` | — | `{state: "STOPPED"}` |
| GET | `/api/sessions/:id` | — | session + recent events |
| GET | `/api/sessions/:id/corrections` | — | the session's corrections ("not yet" / "wrong" taps), newest first |
| GET | `/api/sessions?stoveId=stove-01` | — | sessions, newest first |
| GET | `/api/stoves` | — | all stoves |
| GET | `/api/stoves/:id` | — | stove incl. calibration values |
| GET | `/health` | — | `{ok: true}`, no auth; used to wake the free Render service |
| GET | `/api/stoves/:id/status` | — | `{online, knobAngle, lastTelemetry}` |
| POST | `/api/stoves/:id/nudge` | `{deltaDeg}` (−10 to 10), only when no session runs | `{knobAngle}` |
| POST | `/api/stoves/:id/config` | `{offAngle?, lowAngle?, rimMm?, maxTempC?}` | saved stove (republished on MQTT `config`) |
| POST | `/api/push/subscribe` | Web Push subscription object | `{ok: true}` |

### Samples

Start a milk session:

```json
POST /api/sessions
{ "stoveId": "stove-01", "mode": "MILK" }

201
{ "sessionId": "6759a1c2f1e2a3b4c5d6e7f8", "state": "WATCHING" }
```

Start a pressure-cooker session:

```json
{ "stoveId": "stove-01", "mode": "PRESSURE_COOKER", "targetWhistles": 3 }
```

Frame result:

```json
200
{ "stage": "RISING", "confidence": 0.78, "state": "WATCHING" }
```

Feedback:

```json
POST /api/sessions/6759a1c2f1e2a3b4c5d6e7f8/feedback
{ "alertId": "6759a1d9f1e2a3b4c5d6e801", "verdict": "NOT_YET" }
```

### Frame schedule (PWA)

| Mode | Send a frame every |
|---|---|
| MILK | 10 s; 2 s once stage is `RISING` |
| ONION, MASALA | 10 s |
| PRESSURE_COOKER, SIMMER | no frames (whistles are counted in the browser) |

### Error format (every service)

```json
{ "error": { "code": "DEVICE_OFFLINE", "message": "Stove device is offline" } }
```

| Code | HTTP |
|---|---|
| `VALIDATION_ERROR` | 400 |
| `UNAUTHORIZED` | 401 |
| `NOT_FOUND` | 404 |
| `DEVICE_OFFLINE` | 409 |
| `VISION_TIMEOUT` | 504 |
| `INTERNAL` | 500 |

Success responses return the object directly, no wrapper.

---

## 5. Socket.IO — Core API → PWA

After starting a session the PWA sends `socket.emit("join", {sessionId})`, and the Core API puts that socket in room `sessionId`.

| Event | Payload |
|---|---|
| `state` | `{state, reason}` |
| `alert` | `{alertId, level, stage, confidence, message, frameUrl}` — `level` = `RED` (gas turned off) or `AMBER` (call-back) |
| `knob` | `{angle, ok}` |
| `telemetry` | `{distanceMm, tempC}` |

```json
// event: alert
{ "alertId": "6759a1d9f1e2a3b4c5d6e801", "level": "RED", "stage": "NEAR_RIM",
  "confidence": 0.84, "message": "Milk was about to boil over. Gas turned off.",
  "frameUrl": "https://.../alert-frame.jpg" }
```

---

## 6. Vision service — Core API → FastAPI

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/v1/classify` | `{mode, imageBase64, history}` | `{stage, confidence, notes}` |
| GET | `/v1/health` | — | `{ok, model}` |

- `/v1/classify` needs header `Authorization: Bearer <SERVICE_TOKEN>`; missing or wrong → 401 `UNAUTHORIZED`. `/v1/health` is public and returns `{ok, model}` with the model name.
- The provider is set explicitly by env `MODEL_PROVIDER` (`gemini` or `groq`), never guessed from `MODEL_NAME`. To switch to the backup, change the env vars on Render; there is no automatic fallback.
- `imageBase64`: JPEG bytes, base64, no `data:` prefix.
- `history`: the last 3 stages, oldest first.
- Timeout: **8 s**. On timeout the Core API skips the frame and logs `VISION_TIMEOUT`.
- If the model returns anything not in the mode's stage list, or invalid JSON, the service returns `UNKNOWN` with confidence `0`.
- No audio endpoint: whistles are detected in the browser.

```json
POST /v1/classify
{ "mode": "MILK", "imageBase64": "/9j/4AAQSkZJRg...", "history": ["CALM", "STEAMING", "RISING"] }

200
{ "stage": "NEAR_RIM", "confidence": 0.82, "notes": "foam 1 cm below rim" }
```

---

## 7. MQTT — Core API ↔ ESP32

Topic tree per stove: `pehredaar/{stoveId}/...`. The cloud publishes `command` and `config` at QoS 1 and the device subscribes at QoS 1. The device publishes `ack`, `telemetry` and `status` at **QoS 0** (PubSubClient cannot publish QoS 1); a lost ack is covered by the cloud's retries and the device's idempotent `commandId` handling.

| Topic | Direction | Payload | When |
|---|---|---|---|
| `pehredaar/{stoveId}/telemetry` | device → cloud | `{distanceMm, tempC, knobAngle, rssi, ts}` | every 1 s while a session runs |
| `pehredaar/{stoveId}/command` | cloud → device | `{commandId, action, angle?, reason}` | on trigger |
| `pehredaar/{stoveId}/ack` | device → cloud | `{commandId?, ok, knobAngle, error?, reason?}` | after each command, and once after a local failsafe |
| `pehredaar/{stoveId}/config` | cloud → device, retained | `{offAngle, lowAngle, rimMm, maxTempC, failsafe, calibration}` | on session start |
| `pehredaar/{stoveId}/status` | device → cloud, retained + last will | `"online"` / `"offline"` | on connect; broker sends `offline` if the device drops |

```json
// telemetry
{ "distanceMm": 42, "tempC": 96.5, "knobAngle": 90, "rssi": -61, "ts": 1765459200000 }

// command
{ "commandId": "0b7e6c2a-5d3f-4c1e-9a7b-2f8d1e4c6a90", "action": "OFF", "reason": "MILK_NEAR_RIM" }

// ack
{ "commandId": "0b7e6c2a-5d3f-4c1e-9a7b-2f8d1e4c6a90", "ok": true, "knobAngle": 0 }

// ack for a rejected command
{ "commandId": "5c1d…", "ok": false, "knobAngle": 45, "error": "would turn the knob away from off" }

// ack after a local failsafe: no command caused it, so no commandId
{ "ok": true, "knobAngle": 0, "reason": "LOCAL_FAILSAFE" }

// config
{ "offAngle": 0, "lowAngle": 45, "rimMm": 15, "maxTempC": 250, "failsafe": true, "calibration": false }
```

`rimMm` and `maxTempC` above are example values; tune them in testing.

**Ack rules.** `commandId` is present in every ack except the local-failsafe ack. A repeated `commandId` does not move the knob again; the device re-sends the earlier ack. `config.failsafe` is ignored by the device: the local failsafe is always on (the field is kept for compatibility).

### Knob rules

- **Default angles (Wokwi and first boot):** `offAngle` 0, `lowAngle` 45, start position 90 (flame on). Calibration on the real stove replaces them.
- "Towards off" = the new angle is closer to `offAngle` than the current one.
- The device **rejects** any command that turns the knob up or on (`ok: false`). Only exception: a calibration nudge while `calibration: true` and no session is running.

### Device failsafe (works without Wi-Fi)

If `distanceMm < rimMm` or `tempC > maxTempC`, the ESP32 turns the knob to `offAngle`, sounds the buzzer, and publishes `{ok: true, knobAngle, reason: "LOCAL_FAILSAFE"}` (no `commandId`) once back online. It cannot be switched off by `config`. After a restart the knob returns to its last target, never back up. On disconnect it retries with back-off; the failsafe keeps running.

---

## 8. Rules engine — inside the Core API

One pure function in `apps/api/src/rules/engine.js`. No MQTT, database or Socket.IO inside it.

```js
evaluate(session, event) -> { newState, actions, reason }
```

**Inputs**

| Input | Shape |
|---|---|
| `session` | `{sessionId, stoveId, mode, state, targetWhistles, whistleCount, timerMin, startedAt, recentStages: [{stage, confidence}], snoozedUntil: {STAGE: ms}, pendingCommand: {commandId, sentAt, retries} or null, ackTimeoutMs, now, maxTempC, rimMm?}` — Express sets these before every call: `now` = `Date.now()` (the engine uses `event.now` first, then `session.now`); `ackTimeoutMs` from env `ACK_TIMEOUT_MS` (default 5000); `maxTempC` from the stove (default 250); `rimMm` from the stove in Round 2 only, left unset in Round 1 because the device handles the rim locally |
| STAGE | `{type: "STAGE", stage, confidence}` |
| WHISTLE | `{type: "WHISTLE", count}` |
| TELEMETRY | `{type: "TELEMETRY", distanceMm, tempC, knobAngle}` |
| ACK | `{type: "ACK", commandId?, ok, knobAngle, reason?}` — no `commandId` when `reason` is `LOCAL_FAILSAFE` |
| FEEDBACK | `{type: "FEEDBACK", alertId, verdict, stage}` — Express looks up `stage` from the alert; the REST body stays `{alertId, verdict}` |
| TICK | `{type: "TICK", now}` — Express sends one per active session every 1 s |
| STOP | `{type: "STOP"}` |

**Outputs (Express carries these out)**

| Action | Shape | Express does |
|---|---|---|
| COMMAND | `{type: "COMMAND", action, angle?, reason, commandId?}` | no `commandId`: new command, Express generates a UUID, sets `pendingCommand = {commandId, sentAt: now, retries: 0}`. With `commandId`: a retry, Express re-sends with the **same** id and increments `retries`, `sentAt = now`. Publishes to `command`, saves a COMMAND event |
| ALERT | `{type: "ALERT", level, stage, message}` | saves an ALERT event, emits `alert`, sends web push |
| SNOOZE | `{type: "SNOOZE", stage, untilMs}` | stores it on the session |

Express saves `newState` and emits `state` whenever it changes.

**Order of work in Express (the engine is pure and updates nothing itself):**
1. Before calling `evaluate`: on STAGE, append `{stage, confidence}` to `recentStages` (keep the last 3; "2 frames in a row" = the last two entries); on WHISTLE, set `whistleCount = count`.
2. Call `evaluate(session, event)`.
3. Carry out the actions, save `newState`; on an ACK whose `commandId` matches `pendingCommand`, set `pendingCommand = null`.
4. When a session ends: `endReason` `AUTO_OFF` for any automatic turn-off, including an ACK with `reason` `LOCAL_FAILSAFE` (the ACK event records why); `DEVICE_FAILED` for state `FAILED`.

**Decision rules** (starting values, tune on clips)

| Mode | Condition | Action | New state |
|---|---|---|---|
| MILK | `NEAR_RIM` ≥ 0.70, 2 frames in a row | OFF + RED alert | `ACTING` |
| MILK (Round 2) | `distanceMm` < `rimMm` (same as the device failsafe) | OFF | `ACTING` |
| PRESSURE_COOKER | `whistleCount` = `targetWhistles` | OFF + RED alert | `ACTING` |
| ONION | `GOLDEN` ≥ 0.65, 2 in a row | AMBER alert | `ALERTED` |
| ONION | `BROWN` ≥ 0.65, 1 frame | AMBER alert | `ALERTED` |
| MASALA | `OIL_SEPARATING` ≥ 0.65, 2 in a row | AMBER alert | `ALERTED` |
| SIMMER | timer reaches `timerMin` | OFF | `ACTING` |
| Any | `SMOKE` ≥ 0.60, 2 in a row, or `tempC` > `maxTempC` | OFF + RED alert | `ACTING` |
| Any | `NO_PAN` 3 frames in a row | AMBER "Is the pot on the stove?" | `ALERTED` |
| Any | on TICK, `now - pendingCommand.sentAt > ackTimeoutMs` and `retries < 2` | COMMAND retry with the same `commandId` | unchanged |
| Any | same, with `retries` = 2 | RED "Turn the gas off now" | `FAILED` |
| Any | ACK with `reason` `LOCAL_FAILSAFE` | RED "Pehredaar turned your gas off" | `DONE` |
| Any | ACK with matching `commandId` and `ok: false` | RED "Turn the gas off now" | `FAILED` |

After `NOT_YET`: no repeat of that stage for 60 s. After `WRONG`: 120 s, and the frame is saved to `corrections`.

### Session states

| State | Entered when | Next |
|---|---|---|
| `WATCHING` | session starts | `ALERTED`, `ACTING`, `STOPPED` |
| `ALERTED` | a call-back stage is detected | `WATCHING` on snooze; `DONE` on confirm; `ACTING` if an auto-off rule fires (burn guard still works while an alert waits); further AMBER alerts are held back |
| `ACTING` | an auto-off trigger fires and a command is sent | `DONE` on ack; `FAILED` if no ack, or the device rejects it; `STOPPED` if the cook stops |
| `FAILED` | no ack after retries, or `ok: false` for the pending command | — (urgent alert; `endReason` `DEVICE_FAILED`) |
| `DONE` | knob confirmed off, or cook ends | — |
| `STOPPED` | cook cancels | — |

---

## 9. Database (MongoDB)

| Collection | Fields |
|---|---|
| `users` | `_id, name, phone, pushSubscriptions[]` |
| `stoves` | `_id (= stoveId), ownerId, name, offAngle, lowAngle, rimMm, maxTempC, online, lastSeenAt` |
| `sessions` | `_id, stoveId, mode, state, targetWhistles, whistleCount, timerMin, startedAt, endedAt, endReason` — index `{stoveId, startedAt}` |
| `events` | `_id, sessionId, ts, type (EventType), payload, frameUrl?` |
| `corrections` | `_id, sessionId, alertId, predictedStage, verdict, frameUrl, ts` |

Only frames that triggered an alert are stored (Cloudinary or GridFS).

---

## 10. Environment variables

| Service | Variables |
|---|---|
| PWA | `VITE_API_URL`, `VITE_VAPID_PUBLIC_KEY` |
| Core API | `MONGO_URI`, `MQTT_URL`, `MQTT_USER`, `MQTT_PASS`, `VISION_URL`, `VISION_TOKEN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CORS_ORIGIN`, `ACK_TIMEOUT_MS` (default 5000; 15000 for the Wokwi demo, whose messages arrive about every 5 s) |
| Vision service | `MODEL_PROVIDER` (`gemini` or `groq`), `MODEL_API_KEY`, `MODEL_NAME`, `SERVICE_TOKEN`, `VISION_TIMEOUT_SECONDS` (default 6.5, under the Core API's 8 s) |
| Device (`secrets.h`, never committed) | `WIFI_SSID`, `WIFI_PASS`, `MQTT_URL`, `MQTT_USER`, `MQTT_PASS`, `STOVE_ID` |

**Broker values.** Backend `MQTT_URL` is a full URL: `mqtts://<cluster host>:8883`. Device `MQTT_URL` in `secrets.h` is the **host only** (no scheme, no port); `MQTT_PORT` is `8883`. The host and passwords are shared privately and never committed.

**TLS.** The broker's certificate chains to DigiCert Global Root G2, which is in the standard CA stores, so Node needs no extra file. The device trusts it through `CA_BUNDLE` in `firmware/esp32/ca_cert.h`.

**Logins.** The device uses its **own** EMQX login (`pehredaar-stove01`), limited by an EMQX authorization rule to `pehredaar/stove-01/#`, because the Wokwi project is public. The backend uses a separate login (`pehredaar-backend`).

---

## 11. Product hardware: Eye + Hand (Round 2, planned)

| Unit | Where | Inside | Job |
|---|---|---|---|
| **Eye** | Under the kitchen chimney or on a wall bracket, angled at the burner | ESP32-CAM, INMP441 mic, MLX90614 IR temperature | Watches the pan, hears whistles, senses heat |
| **Hand** | Clamped beside the gas knob | ESP32 + servo | Turns the gas down or off, never on |
| **Phone** | Cook's pocket | Pehredaar app | Mode, alerts, feedback |

In Round 1 a phone on a stand at the chimney position plays the Eye, and Wokwi plays the Hand. Nothing below is built in Round 1:

| Addition | Contract |
|---|---|
| Eye frames | `POST /api/stoves/:id/frames`, `multipart/form-data` field `frame` (JPEG). The Core API routes it to the stove's active session, same as PWA frames. Response `{stage, confidence, state}` |
| Eye whistles | MQTT `pehredaar/{stoveId}/event`, device → cloud, payload `{type: "WHISTLE", count}` |
| Eye temperature | Existing `telemetry` field `tempC` |
