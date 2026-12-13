# Changelog

All notable changes to Pehredaar. Newest first. Times in IST.
Keep this updated in every PR — the Rack It Up semi-final asks for a note on what changed.

## Round 1 — Rack It Up 2026 (11–13 Dec)

### 12 Dec 2026

- **chore(infra):** MQTT broker moved to **EMQX Cloud Serverless** (free quota, spend limit 0, Asia-Pacific). HiveMQ Cloud Serverless is closed to new clusters and its replacement trial needs a card. Topics and payloads unchanged.
- **feat(fw):** Wokwi ESP32 connects to the broker over TLS with certificate checking, publishes `online`/`offline` status and telemetry every second, and subscribes to `command` and `config` (PR #2). `ca_cert.h` trusts ISRG Root X1, Amazon Root CA 1 and DigiCert Global Root G2.
- **docs:** API contract §1 and §10 updated for the new broker, including the `MQTT_URL` format for backend and device.
- **docs:** API contract §7 and §8: device publishes acks at QoS 0; local-failsafe ack is `{ok, knobAngle, reason: "LOCAL_FAILSAFE"}` with no `commandId`; repeated `commandId` re-sends the ack without moving; `config.failsafe` is ignored (failsafe always on). Rules engine sends a RED alert and ends the session on a failsafe ack.
- **docs:** API contract §5 and §8: Socket.IO `join` event; engine input gets `ackTimeoutMs` (env `ACK_TIMEOUT_MS`) and FEEDBACK `stage`; COMMAND retry carries the old `commandId`; order of work in Express; `endReason` `AUTO_OFF` for a local failsafe.
- **docs:** API contract §2 and §8: `CommandReason` enum; engine session gets `now`, `maxTempC`, `rimMm` (Round 2 only); rejected command (`ok: false`, matching `commandId`) → RED alert, `FAILED`; `ALERTED` → `ACTING` allowed for auto-off rules.
- **feat(api):** rules engine `evaluate()` with 36 unit tests (`npm test`).
- **docs:** API contract: rim rule `distanceMm < rimMm` (same as the device); routes `GET /api/sessions/:id/corrections`, `GET /api/stoves`, `GET /health`; vision `UNAUTHORIZED` 401, public `/v1/health`, `MODEL_PROVIDER`, `VISION_TIMEOUT_SECONDS`.
- **fix(fw):** `constants.h` renamed to `pehredaar_constants.h` (a Wokwi library ships its own `constants.h`).

### 11 Dec 2026

- **docs:** architecture, AI spec and changelog added, with diagrams for the system, the milk flow and the kitchen layout.
- **docs:** product hardware set as two units — an **Eye** (ESP32-CAM, mic, IR temperature) under the chimney and a **Hand** (ESP32 + servo) beside the knob. The phone is the cook's remote; in the Round 1 prototype a phone on a stand plays the Eye.
- **docs:** API contract v1.0 — REST, Socket.IO, MQTT, rules engine `evaluate(session, event)`, data model, env vars. Defaults: knob OFF 0°, LOW 45°, start 90°; ports 5173 / 4000 / 8000.
- **chore:** monorepo scaffold — `apps/pwa`, `apps/api`, `services/vision`, `firmware/esp32`, `shared/constants` (commit `03eb8fe`, via OxCode).
- **project:** renamed from ChulhaSense to **Pehredaar**; MQTT prefix `pehredaar/`.
- **project:** all services on free tiers (Vercel, Render, MongoDB Atlas, HiveMQ Serverless (replaced on 12 Dec), Gemini, Wokwi).

<!-- Add entries above this line, e.g.
### 12 Dec 2026
- **feat(api):** sessions and frames endpoints
- **feat(fw):** ...
-->
