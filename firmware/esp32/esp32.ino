// Pehredaar ESP32 firmware. Owner: Ilma.
// Contract: docs/API_CONTRACT.md section 7. Non-blocking loop with millis(), no delay().
#include "config.h"
#include "secrets.h"

void setup() {
  Serial.begin(115200);
  // TODO (Ilma): servo to START_ANGLE, Wi-Fi, MQTT (status last will), subscribe command + config
}

void loop() {
  // TODO (Ilma): read sensors every 100 ms, telemetry every 1 s, handle commands, local failsafe
}
