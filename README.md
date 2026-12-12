# Pehredaar

**Your gas stove already works. Pehredaar watches the pan.**

An AI gas-stove watcher for Indian kitchens. A phone camera watches the pan and an ESP32 turns the knob off before milk boils over, counts pressure-cooker whistles, and calls you back when onions turn golden.

Rack It Up 2026 · Theme: AI for Everyday India · Track: Best Build with OxCode
Team **Neural Knights**: Ilma Masroor (lead, firmware, rules engine) · Muneeba (PWA) · Mubashshira (Core API) · Fatima (vision service)

> The single source of truth for every name, payload and topic is [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md).

| | |
|---|---|
| Live app | _added at submission_ |
| Wokwi simulation | _added at submission_ |
| Demo video | _added at submission_ |

## How it works

![Where Pehredaar goes in the kitchen](docs/hardware-layout.png)

- **Eye** (under the chimney): camera, microphone and heat sensor watch the pan.
- **Hand** (beside the knob): an ESP32 and a servo turn the gas down or off, never on.
- **Phone** (in your pocket): pick a mode, get alerts, tap "Got it".

In the Round 1 prototype a phone on a stand plays the Eye, and the Hand runs in the Wokwi ESP32 simulator.

| Mode | What Pehredaar does |
|---|---|
| Milk / chai | Turns the gas off before it boils over |
| Pressure cooker | Counts whistles, turns the gas off at your target |
| Onions | Alerts you when they turn golden |
| Masala | Alerts you when the oil separates |
| Simmer | Turns the gas off when your timer ends |
| Any mode | Turns the gas off on smoke or overheating; works even if Wi-Fi drops |

## Architecture

![System architecture](docs/architecture.png)

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/AI_SPEC.md](docs/AI_SPEC.md) · [CHANGELOG.md](CHANGELOG.md)

## Repository layout

```
apps/pwa/          React + Vite PWA — camera, mic, alerts        (Muneeba)      :5173
apps/api/          Node.js + Express core API, Socket.IO, MQTT   (Mubashshira)  :4000
apps/api/src/rules Rules engine: evaluate(session, event)        (Ilma)
services/vision/   Python FastAPI vision service                 (Fatima)       :8000
firmware/esp32/    ESP32 sketch + Wokwi simulation               (Ilma)
shared/constants/  Enums shared by every service (JS, Python, C)
docs/              API contract
```

## Run locally

Copy `.env.example` to `.env` in each service you run and fill in the values.

```bash
# PWA
cd apps/pwa && npm install && npm run dev          # http://localhost:5173

# Core API
cd apps/api && npm install && npm run dev          # http://localhost:4000/health

# Vision service
cd services/vision && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000          # http://localhost:8000/v1/health

# Firmware
# Open firmware/esp32 (sketch: esp32.ino) in Wokwi (VS Code extension or wokwi.com).
# Copy secrets.h.example to secrets.h and fill it in. Never commit secrets.h.
```

## Workflow

- `main` is protected: every change goes through a pull request with one approval.
- Branches: `feat/<area>-<thing>` or `fix/<area>-<thing>`; areas are `pwa`, `api`, `vision`, `fw`, `docs`.
- Commits: Conventional Commits (`feat(api): add sessions route`), made through the OxCode agent.
- Changing anything in `shared/constants`, `docs/` or `apps/api/src/rules`? Ask Ilma first.

## Safety

The device only ever turns the gas **down or off**, never on or up. No changes to the LPG line. The stove's own flame-failure device stays as the backup.

## License

MIT
