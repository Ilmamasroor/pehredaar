# Pehredaar architecture

Four pieces of software and two small devices, joined by two contracts: **REST + Socket.IO** between the apps, **MQTT** between the cloud and the stove. Exact names and payloads: [API_CONTRACT.md](API_CONTRACT.md).

![System architecture](architecture.png)

## Components

| Component | Owns | Tech | Owner |
|---|---|---|---|
| Cook app (PWA) | Mode picker, camera loop (Round 1), whistle detection, alerts, feedback, knob status | React + Vite, getUserMedia, Web Audio, Socket.IO client, Web Push | Muneeba |
| Core API | Sessions, rules engine, alert log, push, device commands | Node.js + Express, Socket.IO, mqtt.js, Mongoose | Mubashshira · rules engine and MQTT: Ilma |
| Vision service | Reads the cooking stage from a frame | Python FastAPI + Gemini (Groq backup) | Fatima |
| Hand unit | Turns the knob, local failsafe | ESP32, Arduino C++, PubSubClient, ESP32Servo (Wokwi in Round 1) | Ilma |
| Eye unit (Round 2) | Camera, microphone, heat sensor under the chimney | ESP32-CAM, INMP441, MLX90614 | Ilma |
| MQTT broker | Delivers telemetry, commands, acks | EMQX Cloud Serverless (TLS) | Ilma |
| Database | Users, stoves, sessions, events, corrections | MongoDB Atlas | Mubashshira |

Rules: the PWA talks only to the Core API. Devices talk only to the MQTT broker. The Vision service is called only by the Core API.

## Where it goes in the kitchen

![Hardware layout](hardware-layout.png)

| Unit | Where | Job |
|---|---|---|
| **Eye** | Under the kitchen chimney or on a wall bracket, angled at the burner | Watches the pan, hears whistles, senses heat |
| **Hand** | Clamped beside the gas knob | Turns the gas down or off — never on |
| **Phone** | In the cook's pocket | Picks the mode, gets alerts, sends feedback |

**Round 1 prototype:** a phone on a stand at chimney height plays the Eye; Wokwi plays the Hand. Lighting the stove stays manual.

## Milk mode, end to end

![Milk flow](milk-flow.png)

1. The Eye (phone in Round 1) sends a JPEG every 10 s, every 2 s once milk is `RISING`.
2. The Core API asks the Vision service for the stage.
3. `NEAR_RIM` twice in a row → the rules engine moves the session to `ACTING` and returns an `OFF` command.
4. The Core API publishes the command over MQTT; the Hand turns the knob and acks.
5. The cook gets a red alert on the phone.

Whistle, simmer and burn triggers follow the same path from step 3. Onion and masala modes only alert, because they need stirring.

## Session states

| State | Entered when | Next |
|---|---|---|
| `WATCHING` | Cook starts a session | `ALERTED`, `ACTING`, `STOPPED` |
| `ALERTED` | A call-back stage is detected | `WATCHING` on snooze, `DONE` on confirm |
| `ACTING` | An auto-off trigger fires and a command is sent | `DONE` on ack, `FAILED` if no ack |
| `FAILED` | No ack within 5 s after 2 retries | Urgent alert: turn the gas off now |
| `DONE` | Knob confirmed off, or cook ends | — |
| `STOPPED` | Cook cancels | — |

## Safety

- The Hand only turns the gas **down or off**, never on or up. Lighting stays manual.
- No changes to the LPG line: the Hand turns the existing knob.
- The stove's own flame-failure device stays as the backup.
- **Local failsafe:** if milk nears the rim or temperature passes the limit, the Hand turns the knob off even with no Wi-Fi.

## Deployment

| Piece | Host (free tier) | Local port |
|---|---|---|
| PWA | Vercel | 5173 |
| Core API | Render | 4000 |
| Vision service | Render | 8000 |
| Database | MongoDB Atlas M0 | — |
| Broker | EMQX Cloud Serverless (spend limit 0) | 8883 (TLS) |
| Hand | Wokwi (Round 1), ESP32 (Round 2) | — |

The Wokwi project is public on the free plan, so the device uses its own EMQX login limited to `pehredaar/stove-01/#`.
