# Changelog

All notable changes to Pehredaar. Newest first. Times in IST.
Keep this updated in every PR — the Rack It Up semi-final asks for a note on what changed.

## Round 1 — Rack It Up 2026 (11–13 Dec)

### 11 Dec 2026

- **docs:** architecture, AI spec and changelog added, with diagrams for the system, the milk flow and the kitchen layout.
- **docs:** product hardware set as two units — an **Eye** (ESP32-CAM, mic, IR temperature) under the chimney and a **Hand** (ESP32 + servo) beside the knob. The phone is the cook's remote; in the Round 1 prototype a phone on a stand plays the Eye.
- **docs:** API contract v1.0 — REST, Socket.IO, MQTT, rules engine `evaluate(session, event)`, data model, env vars. Defaults: knob OFF 0°, LOW 45°, start 90°; ports 5173 / 4000 / 8000.
- **chore:** monorepo scaffold — `apps/pwa`, `apps/api`, `services/vision`, `firmware/esp32`, `shared/constants` (commit `03eb8fe`, via OxCode).
- **project:** renamed from ChulhaSense to **Pehredaar**; MQTT prefix `pehredaar/`.
- **project:** all services on free tiers (Vercel, Render, MongoDB Atlas, HiveMQ Serverless, Gemini, Wokwi).

<!-- Add entries above this line, e.g.
### 12 Dec 2026
- **feat(api):** sessions and frames endpoints
- **feat(fw):** Wokwi ESP32 connects to HiveMQ over TLS
-->
