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

## Done: CP1 connection (12 Dec)

The Wokwi ESP32 connects to the private broker **EMQX Cloud Serverless** over TLS on port 8883, with certificate checking on (`CA_BUNDLE` in `ca_cert.h`: ISRG Root X1, Amazon Root CA 1, DigiCert Global Root G2; EMQX uses DigiCert). It publishes retained `online` with a last-will `offline`, subscribes to `command` and `config` (QoS 1), and sends telemetry every 1 s. Payload checked against §7. PR #2, branch `feat/fw-mqtt-connect`.

- `secrets.h` (git-ignored) holds the Wokwi-GUEST Wi-Fi, the EMQX **host only** in `MQTT_URL`, `MQTT_PORT 8883`, and the **device** login `pehredaar-stove01`. Never the backend login: the Wokwi project is public.
- `TLS_SKIP_CERT_CHECK` stays `0` in the repo.
- Wokwi pauses when its tab is hidden; keep it on screen while testing. The sim also runs slower than real time (telemetry arrives about every 5 s by the wall clock).

## Current task: firmware part 2 (servo, ack, failsafe, watchdog)

1. On `command`: parse `{commandId, action, angle?, reason}` (ArduinoJson), apply the knob rule below, move the servo on GPIO 18 in small steps without blocking, then publish the ack to `pehredaar/stove-01/ack`.
2. On `config` (retained): override the defaults.
3. Local failsafe, watchdog and back-off as in the spec below.
4. NTP: use three servers and re-request if not synced in 10 s, without blocking.
5. Send `knobAngle` from the real servo position in telemetry, and only while a session runs if the contract says so.

## Firmware spec (from API_CONTRACT.md §7)

- Non-blocking `loop()` with `millis()` timers, never `delay()`.
- Sensors every 100 ms (short moving average). Telemetry every 1 s while a session runs.
- On `command` `{commandId, action: "OFF"|"LOW"|"SET", angle?, reason}`: reject anything that moves the knob **away from `offAngle`** (ack `ok:false`), except a calibration nudge when `config.calibration == true`. Move the servo in small steps. Publish ack `{commandId, ok, knobAngle, error?}` to `pehredaar/stove-01/ack`.
- `config` (retained) `{offAngle, lowAngle, rimMm, maxTempC, failsafe, calibration}` overrides defaults.
- Defaults (`config.h`): `OFF_ANGLE 0`, `LOW_ANGLE 45`, `START_ANGLE 90`. Pins: servo 18, buzzer 25, LED 26, distance pot 34, temp pot 35.
- **Local failsafe, always on, even offline:** if `distanceMm < rimMm` or `tempC > maxTempC` → knob to `offAngle`, buzzer on, then publish an ack with `reason: "LOCAL_FAILSAFE"` once back online.
- On disconnect: retry with back-off; failsafe keeps running. Watchdog restarts the board if the loop hangs.
- Arduino can't include files outside the sketch folder, so `firmware/esp32/pehredaar_constants.h` is a copy of `shared/constants/constants.h`; keep them in sync.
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
