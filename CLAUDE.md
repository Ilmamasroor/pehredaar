# CLAUDE.md — Pehredaar (context for Claude Code)

## Ground rules (read first)

- **Never run `git commit`, `git push`, `git merge` or create branches.** The team is on the Rack It Up "Best Build with OxCode" track: every commit must be made by the OxCode agent. Write and edit files only; Ilma commits through OxCode.
- **`docs/API_CONTRACT.md` is the source of truth** for every enum, endpoint, Socket.IO event, MQTT topic, payload and port. Read it before writing code. Never invent a name, field or value that isn't in it. If something seems missing, stop and ask.
- Don't modify `shared/constants/*`, `docs/*` or anything outside Ilma's areas (below) unless asked.
- Never put real credentials in any tracked file. Secrets live only in `.env` and `firmware/esp32/secrets.h` (both git-ignored).
- All code must be written during the hackathon (11 Dec 6 PM – 13 Dec 6 PM IST). Free tiers only; never suggest a paid service.

## Project

**Pehredaar** — AI gas-stove watcher for Indian kitchens. A phone camera watches the pan; an ESP32 turns the gas knob off before milk boils over, counts pressure-cooker whistles, and calls the cook back when onions turn golden. The device only ever turns the gas **down or off, never on or up**.

Hackathon: Rack It Up 2026 (theme: AI for Everyday India). Team Neural Knights.
Round 1 (now): working simulation — ESP32 simulated in **Wokwi**. Round 2 (if shortlisted): same firmware on a real ESP32 + MG996R servo.

| Area | Owner | Path | Port |
|---|---|---|---|
| PWA (React + Vite) | Muneeba | `apps/pwa` | 5173 |
| Core API (Node + Express, Socket.IO, Mongoose) | Mubashshira | `apps/api` | 4000 |
| Rules engine (pure function) | **Ilma** | `apps/api/src/rules/engine.js` | — |
| MQTT client in the API | **Ilma** + Mubashshira | `apps/api/src/mqtt/` | — |
| Vision service (FastAPI) | Fatima | `services/vision` | 8000 |
| ESP32 firmware + Wokwi | **Ilma** | `firmware/esp32` | — |

You are helping **Ilma**: firmware, MQTT and the rules engine.

## Current task: Wokwi ESP32 ↔ HiveMQ Cloud over TLS (checkpoint CP1, 10 PM)

Goal: prove the simulated ESP32 can connect to HiveMQ Cloud and exchange messages. This is the riskiest unknown in the project.

Steps:
1. In `firmware/esp32/esp32.ino`, connect to Wi-Fi `Wokwi-GUEST` (no password).
2. Connect to HiveMQ Cloud with `WiFiClientSecure` + `PubSubClient` on port **8883**, using the device login from `secrets.h`. For the hackathon, `setInsecure()` is acceptable; better is the ISRG Root X1 CA certificate (HiveMQ Cloud uses Let's Encrypt).
3. On connect: publish retained `"online"` to `pehredaar/stove-01/status`, with a last-will of retained `"offline"` on the same topic.
4. Subscribe to `pehredaar/stove-01/command` and `pehredaar/stove-01/config`.
5. Every 1 s publish telemetry to `pehredaar/stove-01/telemetry`: `{distanceMm, tempC, knobAngle, rssi, ts}` (Round 1: distance and temperature come from the two potentiometers on GPIO 34 and 35; map them to plausible ranges).
6. Print every connection step and incoming message to Serial so failures are easy to diagnose.
7. **If TLS on 8883 fails in Wokwi**, try in this order and report what worked: HiveMQ WebSocket over TLS (port 8884) → a public test broker without TLS (e.g. `broker.hivemq.com:1883`) for the demo only, with a clearly marked comment that production uses TLS.

Increase the PubSubClient buffer (`client.setBufferSize(512)`) — the default 256 bytes is too small for some payloads.

## Firmware spec (from API_CONTRACT.md §7)

- Non-blocking `loop()` with `millis()` timers, never `delay()`.
- Sensors every 100 ms (short moving average). Telemetry every 1 s while a session runs.
- On `command` `{commandId, action: "OFF"|"LOW"|"SET", angle?, reason}`: reject anything that moves the knob **away from `offAngle`** (ack `ok:false`), except a calibration nudge when `config.calibration == true`. Move the servo in small steps. Publish ack `{commandId, ok, knobAngle, error?}` to `pehredaar/stove-01/ack`.
- `config` (retained) `{offAngle, lowAngle, rimMm, maxTempC, failsafe, calibration}` overrides defaults.
- Defaults (`config.h`): `OFF_ANGLE 0`, `LOW_ANGLE 45`, `START_ANGLE 90`. Pins: servo 18, buzzer 25, LED 26, distance pot 34, temp pot 35.
- **Local failsafe, always on, even offline:** if `distanceMm < rimMm` or `tempC > maxTempC` → knob to `offAngle`, buzzer on, then publish an ack with `reason: "LOCAL_FAILSAFE"` once back online.
- On disconnect: retry with back-off; failsafe keeps running. Watchdog restarts the board if the loop hangs.
- Arduino can't include files outside the sketch folder, so `firmware/esp32/constants.h` is a copy of `shared/constants/constants.h`; keep them in sync.
- QoS: PubSubClient publishes at QoS 0; subscribe to `command` with QoS 1.

## Rules engine spec (from API_CONTRACT.md §8)

`apps/api/src/rules/engine.js` exports `evaluate(session, event) -> { newState, actions, reason }`.
Pure function: no MQTT, database, Socket.IO, timers or `Date.now()` inside (time comes in via `TICK` events). Express carries out the returned actions.

Inputs: `session` and one event of type `STAGE`, `WHISTLE`, `TELEMETRY`, `ACK`, `FEEDBACK`, `TICK`, `STOP`.
Outputs: actions `COMMAND {action, angle?, reason}`, `ALERT {level: RED|AMBER, stage, message}`, `SNOOZE {stage, untilMs}`.
Decision thresholds are in the contract's table (§8). Write unit tests for every row of that table (Node's built-in `node:test` is enough — no extra dependencies).

## Useful references

- Full contract: `docs/API_CONTRACT.md`
- Team spec (Notion): Plan, Scope, Glossary, Architecture, Screens, AI spec, Team workflow, Schedule, Test/demo/submit
- Wokwi Wi-Fi: SSID `Wokwi-GUEST`, no password; the free plan's projects are public, so only the limited device login may appear in the sketch.
