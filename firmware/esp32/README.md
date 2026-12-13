# Pehredaar Hand (ESP32 firmware)

## 1. What the Hand does

The Hand is an ESP32 with a servo that sits beside the gas knob. It turns the gas down or off, never up (the one exception is [calibration](#5-safety-design)). In Round 1 it runs in Wokwi; in Round 2 it is planned for a real ESP32 with an MG996R servo.

## 2. Live simulation

<https://wokwi.com/projects/483183152453984257>

**One person at a time, please.** Every copy uses the same stove ID, so all running copies would answer the same commands.

- Press play and keep the tab on screen. Wokwi pauses when the tab is hidden.
- The knob starts at 90° (flame on) on first boot.
- The two potentiometers stand in for real sensors. One is the distance from the milk to the rim (0 to 200 mm). The other is the pan temperature (25 to 300 °C).

## 3. Wiring

From [diagram.json](diagram.json).

| Part | Part pin | ESP32 pin | Power and ground |
|---|---|---|---|
| Servo (knob) | PWM | GPIO 18 | 5V, GND |
| Distance potentiometer | SIG | GPIO 34 | 3V3, GND |
| Temperature potentiometer | SIG | GPIO 35 | 3V3, GND |
| Buzzer | 1 | GPIO 25 | GND |
| Alarm LED (green) | Anode | GPIO 26 | GND |

The simulation has no resistor on the LED. Add one on real hardware.

## 4. MQTT

All topics start with `pehredaar/stove-01/`. The full rules are in [the API contract, section 7](../../docs/API_CONTRACT.md).

| Topic | Direction | QoS | Retained |
|---|---|---|---|
| `telemetry` | device → cloud | 0 | No |
| `command` | cloud → device | Device subscribes at 1 | No |
| `ack` | device → cloud | 0 | No |
| `config` | cloud → device | Device subscribes at 1 | Yes |
| `status` | device → cloud | 0 for `online`, 1 for the last will `offline` | Yes |

**telemetry** (every 1 s while connected)

```json
{ "distanceMm": 42, "tempC": 96.5, "knobAngle": 90, "rssi": -61, "ts": 1765459200000 }
```

**command** (`action` is `OFF`, `LOW` or `SET`; `SET` also needs `angle`)

```json
{ "commandId": "0b7e6c2a-5d3f-4c1e-9a7b-2f8d1e4c6a90", "action": "OFF", "reason": "MILK_NEAR_RIM" }
```

**ack** (sent when the move finishes, or at once if refused)

```json
{ "commandId": "0b7e6c2a-5d3f-4c1e-9a7b-2f8d1e4c6a90", "ok": true, "knobAngle": 0 }
```

A refused command gets `"ok": false` and an `error` text. A message with bad JSON or no `commandId` is ignored, with no ack.

**ack after a local failsafe** (no command caused it, so there is no `commandId`)

```json
{ "ok": true, "knobAngle": 0, "reason": "LOCAL_FAILSAFE" }
```

**config** (a missing or out-of-range value keeps the current one)

```json
{ "offAngle": 0, "lowAngle": 45, "rimMm": 15, "maxTempC": 250, "failsafe": true, "calibration": false }
```

**status** (plain text)

```
online
```

## 5. Safety design

| Protection | What the code does |
|---|---|
| No turning up | Refuses any command that would move the knob away from `offAngle`. |
| Calibration exception | If `config` has `calibration: true`, a `SET` command may move up to 10° away from off per command. Repeated commands add up, as far as 180°, with no time limit. It is refused while the failsafe is active. The device cannot tell whether a cooking session is running, so calibration must be switched off after use. |
| Repeated commands | A `commandId` it has already seen does not move the knob again. The ack is sent again. It remembers the last 16, until it restarts. |
| Local failsafe | If `distanceMm < rimMm` or `tempC > maxTempC`, it turns the knob to `offAngle` and starts the buzzer and LED. This works without Wi-Fi. |
| Failsafe stays on | `failsafe: false` in `config` is ignored. The two thresholds do come from `config`, so they must be sensible values. |
| After the danger passes | The alarm stops after 2 s of safe readings. The knob stays where it is. |
| Restarts | The knob target is saved on the board. After a restart the knob returns to it. |
| Separate control task | Sensors, failsafe and servo run in their own task. A slow network connection does not stop them. |
| Watchdog | Restarts the board if either task hangs for 60 s. |
| Secure connection | MQTT over TLS, with the broker's certificate checked. |
| Reconnecting | Retries with a growing delay, up to 30 s. After 5 failed MQTT attempts it restarts Wi-Fi. After 10 it restarts the board. |

## 6. Run it yourself

1. Copy [secrets.h.example](secrets.h.example) to `secrets.h`.
2. Fill in `secrets.h`:
   - `MQTT_URL` is the broker **host only**: no `mqtts://` and no port.
   - `MQTT_USER` and `MQTT_PASS` are the **device-only** login. Ask a teammate for them privately.
   - **Never use the backend login.** Wokwi projects on the free plan are public.
   - **Never commit `secrets.h`.** Git already ignores it.
3. In a Wokwi ESP32 project, add these files:
   - `esp32.ino` (paste it into the main sketch file)
   - `config.h`, `pehredaar_constants.h`, `ca_cert.h`, `secrets.h`
   - `diagram.json`
4. Add the libraries from [libraries.txt](libraries.txt): `PubSubClient`, `ESP32Servo`, `ArduinoJson`.
5. Press play. The serial monitor should show `[MQTT] Connected over TLS`.

The code needs the arduino-esp32 core 3.x.

## 7. Tests we ran

Run in Wokwi, with MQTTX connected to the EMQX broker.

| Test | Result |
|---|---|
| Send `LOW` | Knob moved to 45° and the ack was `ok: true` |
| Send `SET` with angle 70 | Refused: `ok: false` |
| Send `OFF` | Knob moved to 0° |
| Send the same `commandId` (`t1`) again | No movement |
| Local failsafe, with `maxTempC` set to 100 | Knob moved to 0°, buzzer sounded, `LOCAL_FAILSAFE` ack sent |
| Broker drop (`state -4`) | Reconnected on the first try; free heap stayed about 213 KB |

## 8. Known limitations

- **Wokwi is slower than real time.** Telemetry arrives about every 5 s by the wall clock. The backend uses `ACK_TIMEOUT_MS=15000` for this.
- **Telemetry is always on.** The device cannot tell whether a session is running.
- **A failsafe report can be lost.** If the board restarts after 10 failed reconnects, a waiting `LOCAL_FAILSAFE` ack is gone. The knob stays where the failsafe left it. Until the retained `config` arrives, the default thresholds apply (rim 15 mm, 250 °C), so readings that tripped a stricter custom threshold will not trip the failsafe again.
- **Settings are not saved.** After a restart, `offAngle` and the thresholds are the defaults until the retained `config` arrives. With a calibrated `offAngle` other than 0, a failsafe in that gap would move the knob to the wrong place. This must be fixed before use on a real stove. Round 2 fix: save the config to flash (Preferences), like the knob target.
- **Odd file name.** The constants file is `pehredaar_constants.h` because a Wokwi library ships its own `constants.h`.
- **Calibration has no device-side limit.** Repeated nudges can turn the knob well past the start position. The API always sends `calibration: false` and the nudge route is disabled, so this needs a hand-published message. Round 2 fix: a 90° cap from `offAngle` and a 120 s window.
- **`offAngle` from `config` is trusted.** A wrong value would make the failsafe turn the knob the wrong way.
