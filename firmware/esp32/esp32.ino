// Pehredaar ESP32 firmware. Owner: Ilma.
// Contract: docs/API_CONTRACT.md section 7. Non-blocking loop with millis(), no delay().
//
// Two tasks: controlTask (sensors, local failsafe, servo) never touches the network, so it keeps
// running while loop() (Wi-Fi, MQTT, telemetry, acks) is blocked in a TLS connect.
// The knob only ever moves towards offAngle, except a calibration nudge.
// Needs arduino-esp32 core 3.x.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <sys/time.h>
#include <ArduinoJson.h>
#include <ESP32Servo.h>
#include <Preferences.h>
#include <esp_task_wdt.h>
#include "config.h"
#include "secrets.h"
#include "ca_cert.h"

// Set to 1 ONLY to debug a certificate error: still encrypted, but the broker is not verified.
#define TLS_SKIP_CERT_CHECK 0

// Round 1 potentiometer ranges
#define DIST_MAX_MM 200
#define TEMP_MIN_C 25.0f
#define TEMP_MAX_C 300.0f

#define SENSOR_SAMPLES 5
#define MQTT_BUFFER_BYTES 512
#define WIFI_RETRY_MS 15000
#define BACKOFF_MIN_MS 1000
#define BACKOFF_MAX_MS 30000
#define WIFI_RETRY_MAX_MS 60000
#define NTP_RETRY_MS 10000
#define MQTT_FAILS_WIFI_RESTART 5    // failed connects in a row before Wi-Fi is restarted
#define MQTT_FAILS_REBOOT 10         // failed connects in a row before the board restarts
#define TLS_HANDSHAKE_TIMEOUT_S 15
#define BUZZER_HZ 2000
#define BUZZER_CHANNEL 4         // kept away from the servo's LEDC timer
#define NUDGE_MAX_DEG 10         // contract section 4: deltaDeg -10..10
#define COMMAND_ID_SIZE 40       // UUID v4 is 36 characters
#define COMMAND_HISTORY 16
#define EPOCH_VALID_AFTER 1700000000L  // any earlier time means NTP has not answered yet

WiFiClientSecure net;
PubSubClient mqtt(net);

char brokerHost[128];
char topicTelemetry[64];
char topicCommand[64];
char topicConfig[64];
char topicStatus[64];
char topicAck[64];

int distSamples[SENSOR_SAMPLES];
int tempSamples[SENSOR_SAMPLES];
int sampleIndex = 0;

// ---- State shared by both tasks: take stateLock before reading or writing ----
struct Config {
  int offAngle = OFF_ANGLE;
  int lowAngle = LOW_ANGLE;
  int rimMm = RIM_MM;
  float maxTempC = MAX_TEMP_C;
  bool calibration = false;
};

struct Command {
  char id[COMMAND_ID_SIZE];
  int target;
  bool moving;      // ack is due when the move finishes
  bool needsSend;   // ack is waiting to be published
  bool ok;
  int knobAngle;
  const char *error;  // string literal, or nullptr
};

SemaphoreHandle_t stateLock;
Config config;
Command commands[COMMAND_HISTORY];  // ring buffer, also remembers processed commandIds
int nextCommand = 0;
int knobAngle = START_ANGLE;   // where the servo is now
int targetAngle = START_ANGLE; // where it is going
int distanceMm = 0;
float tempC = 0;
bool failsafeActive = false;
bool failsafeAckPending = false;

// ---- Used by controlTask only (after setup) ----
Servo knob;
Preferences prefs;
int savedAngle = -1;
unsigned long failsafeClearSince = 0;
unsigned long lastSensorRead = 0;
unsigned long lastServoStep = 0;

bool wifiWasUp = false;
bool timeWasSynced = false;
bool mqttWasUp = false;
unsigned long lastWifiAttempt = 0;
unsigned long lastMqttAttempt = 0;
unsigned long mqttBackoff = 0;  // 0 = try immediately
int mqttFailures = 0;           // failed connects in a row
unsigned long lastTelemetry = 0;
unsigned long lastWaitLog = 0;
unsigned long lastNtpRequest = 0;
unsigned long wifiRetryMs = WIFI_RETRY_MS;

void buildTopic(char *out, size_t size, const char *leaf) {
  snprintf(out, size, "%s/%s/%s", MQTT_PREFIX, STOVE_ID, leaf);
}

// PubSubClient needs a bare hostname, so accept "mqtts://host:8883" too.
void parseBrokerHost() {
  const char *start = strstr(MQTT_URL, "://");
  start = start ? start + 3 : MQTT_URL;
  size_t len = strcspn(start, ":/");
  if (len >= sizeof(brokerHost)) len = sizeof(brokerHost) - 1;
  memcpy(brokerHost, start, len);
  brokerHost[len] = '\0';
}

bool timeSynced() {
  return time(nullptr) > EPOCH_VALID_AFTER;
}

uint64_t epochMs() {
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  return (uint64_t)tv.tv_sec * 1000ULL + tv.tv_usec / 1000;
}

const char *mqttStateText(int state) {
  switch (state) {
    case -4: return "timeout waiting for the broker";
    case -3: return "connection lost";
    case -2: return "network/TLS connection failed (check host, port, certificate)";
    case -1: return "disconnected";
    case 0:  return "connected";
    case 1:  return "bad protocol version";
    case 2:  return "client ID rejected";
    case 3:  return "broker unavailable";
    case 4:  return "bad username or password";
    case 5:  return "not authorised";
    default: return "unknown";
  }
}

void lockState() { xSemaphoreTake(stateLock, portMAX_DELAY); }
void unlockState() { xSemaphoreGive(stateLock); }

int offDistance(int angle) { return abs(angle - config.offAngle); }

// ---------------- Control task: sensors, failsafe, servo ----------------

void readSensors() {
  distSamples[sampleIndex] = analogRead(DIST_POT_PIN);
  tempSamples[sampleIndex] = analogRead(TEMP_POT_PIN);
  sampleIndex = (sampleIndex + 1) % SENSOR_SAMPLES;
}

float average(const int *samples) {
  long sum = 0;
  for (int i = 0; i < SENSOR_SAMPLES; i++) sum += samples[i];
  return (float)sum / SENSOR_SAMPLES;
}

void updateReadings() {
  distanceMm = (int)(average(distSamples) * DIST_MAX_MM / 4095.0f + 0.5f);
  tempC = TEMP_MIN_C + average(tempSamples) * (TEMP_MAX_C - TEMP_MIN_C) / 4095.0f;
}

void setAlarm(bool on) {
  ledcWrite(BUZZER_PIN, on ? 128 : 0);
  digitalWrite(LED_PIN, on ? HIGH : LOW);
}

// Caller holds stateLock. Always on: config.failsafe cannot switch it off.
void updateFailsafe() {
  bool danger = distanceMm < config.rimMm || tempC > config.maxTempC;
  if (danger) {
    failsafeClearSince = 0;
    targetAngle = config.offAngle;
    if (!failsafeActive) {
      failsafeActive = true;
      failsafeAckPending = true;
      setAlarm(true);
      Serial.printf("[SAFE] LOCAL FAILSAFE: distanceMm %d (rim %d), tempC %.1f (max %.1f). Knob -> %d\n",
                    distanceMm, config.rimMm, tempC, config.maxTempC, config.offAngle);
    }
  } else if (failsafeActive) {
    if (failsafeClearSince == 0) {
      failsafeClearSince = millis();
    } else if (millis() - failsafeClearSince >= FAILSAFE_CLEAR_MS) {
      failsafeActive = false;
      setAlarm(false);
      Serial.println("[SAFE] Readings are safe again, alarm off. Knob stays where it is.");
    }
  }
}

// Caller holds stateLock.
void stepServo() {
  if (knobAngle != targetAngle) {
    int step = constrain(targetAngle - knobAngle, -SERVO_STEP_DEG, SERVO_STEP_DEG);
    knobAngle += step;
    knob.write(knobAngle);
    if (knobAngle != targetAngle) return;
    Serial.printf("[Knob] At %d deg\n", knobAngle);
  }
  for (Command &c : commands) {
    if (!c.moving) continue;
    c.moving = false;
    c.needsSend = true;
    c.knobAngle = knobAngle;
    c.ok = knobAngle == c.target || offDistance(knobAngle) < offDistance(c.target);
    c.error = c.ok ? nullptr : "overridden by another move";
  }
}

// Remember the target so that a restart never turns the knob back up.
void saveTarget() {
  lockState();
  int target = targetAngle;
  unlockState();
  if (target == savedAngle) return;
  prefs.putInt("knob", target);
  savedAngle = target;
}

void controlTask(void *) {
  esp_task_wdt_add(NULL);
  for (;;) {
    esp_task_wdt_reset();
    unsigned long now = millis();

    if (now - lastSensorRead >= SENSOR_INTERVAL_MS) {
      lastSensorRead = now;
      readSensors();
      lockState();
      updateReadings();
      updateFailsafe();
      unlockState();
    }
    if (now - lastServoStep >= SERVO_STEP_MS) {
      lastServoStep = now;
      lockState();
      stepServo();
      unlockState();
    }
    saveTarget();
    vTaskDelay(pdMS_TO_TICKS(5));  // yields the CPU; timing comes from millis()
  }
}

// ---------------- Commands and config ----------------

// Caller holds stateLock. Returns nullptr if accepted, otherwise why not.
const char *applyCommand(const char *action, JsonVariantConst angle, int &target) {
  bool isSet = strcmp(action, ACTION_SET) == 0;
  if (strcmp(action, ACTION_OFF) == 0) {
    target = config.offAngle;
  } else if (strcmp(action, ACTION_LOW) == 0) {
    target = config.lowAngle;
  } else if (isSet) {
    if (!angle.is<int>()) return "SET needs an integer angle";
    target = angle.as<int>();
    if (target < 0 || target > 180) return "angle out of range 0-180";
  } else {
    return "unknown action";
  }

  // Compared with targetAngle, so a command can never cancel a move towards off.
  bool towardsOff = target == targetAngle || offDistance(target) < offDistance(targetAngle);
  if (!towardsOff) {
    if (!(isSet && config.calibration)) return "would turn the knob away from off";
    if (failsafeActive) return "local failsafe active";
    if (abs(target - targetAngle) > NUDGE_MAX_DEG) return "calibration nudge over 10 deg";
  }
  targetAngle = target;
  return nullptr;
}

void handleCommand(const byte *payload, unsigned int length) {
  JsonDocument doc;
  DeserializationError parseError = deserializeJson(doc, payload, length);
  const char *id = doc["commandId"] | "";
  if (parseError || id[0] == '\0' || strlen(id) >= COMMAND_ID_SIZE) {
    // Without a usable commandId there is nothing to put in an ack
    Serial.println("[Cmd]  Ignored: bad JSON or missing commandId");
    return;
  }
  const char *action = doc["action"] | "";

  lockState();
  for (Command &c : commands) {
    if (strcmp(c.id, id) != 0) continue;
    // Already processed: do not move again, but repeat the ack in case it was lost
    if (!c.moving) c.needsSend = true;
    unlockState();
    Serial.printf("[Cmd]  Repeated commandId %s: not executed again\n", id);
    return;
  }

  Command &c = commands[nextCommand];
  nextCommand = (nextCommand + 1) % COMMAND_HISTORY;
  strlcpy(c.id, id, sizeof(c.id));
  c.target = targetAngle;
  c.error = applyCommand(action, doc["angle"], c.target);
  c.moving = c.error == nullptr;
  c.needsSend = !c.moving;
  c.ok = false;
  c.knobAngle = knobAngle;
  const char *error = c.error;
  int target = c.target;
  unlockState();

  if (error) Serial.printf("[Cmd]  %s REJECTED: %s\n", action, error);
  else Serial.printf("[Cmd]  %s accepted, moving to %d deg\n", action, target);
}

void readAngle(JsonVariantConst value, int &out) {
  if (value.is<int>() && value.as<int>() >= 0 && value.as<int>() <= 180) out = value.as<int>();
}

// Keys that are missing or out of range keep their current value.
void handleConfig(const byte *payload, unsigned int length) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, length) || !doc.is<JsonObject>()) {
    Serial.println("[Cfg]  Ignored: bad JSON");
    return;
  }

  lockState();
  readAngle(doc["offAngle"], config.offAngle);
  readAngle(doc["lowAngle"], config.lowAngle);
  if (doc["rimMm"].is<int>() && doc["rimMm"].as<int>() >= 0) config.rimMm = doc["rimMm"];
  if (doc["maxTempC"].is<float>() && doc["maxTempC"].as<float>() > 0) config.maxTempC = doc["maxTempC"];
  if (doc["calibration"].is<bool>()) config.calibration = doc["calibration"];
  Config now = config;
  unlockState();

  Serial.printf("[Cfg]  offAngle %d, lowAngle %d, rimMm %d, maxTempC %.1f, calibration %s\n",
                now.offAngle, now.lowAngle, now.rimMm, now.maxTempC, now.calibration ? "true" : "false");
  if (doc["failsafe"].is<bool>() && !doc["failsafe"].as<bool>()) {
    Serial.println("[Cfg]  failsafe:false ignored, the local failsafe is always on");
  }
}

void onMessage(char *topic, byte *payload, unsigned int length) {
  Serial.printf("[MQTT] <- %s (%u bytes): ", topic, length);
  Serial.write(payload, length);
  Serial.println();
  if (strcmp(topic, topicCommand) == 0) handleCommand(payload, length);
  else if (strcmp(topic, topicConfig) == 0) handleConfig(payload, length);
}

// ---------------- Network (loop task) ----------------

void yieldTick() { vTaskDelay(pdMS_TO_TICKS(5)); }  // lets the idle task run; not a timer

void requestTime() {
  Serial.println("[Time] Requesting time from NTP...");
  configTime(0, 0, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
  lastNtpRequest = millis();
}

void startWifi() {
  Serial.printf("[WiFi] Connecting to \"%s\"...\n", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  lastWifiAttempt = millis();
}

// Returns true while Wi-Fi is up.
bool maintainWifi() {
  bool up = WiFi.status() == WL_CONNECTED;
  if (up && !wifiWasUp) {
    Serial.printf("[WiFi] Connected. IP %s, RSSI %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
    wifiRetryMs = WIFI_RETRY_MS;
    requestTime();
  } else if (!up && wifiWasUp) {
    Serial.println("[WiFi] Connection lost");
    lastWifiAttempt = millis();
  } else if (!up && millis() - lastWifiAttempt >= wifiRetryMs) {
    wifiRetryMs = min(wifiRetryMs * 2, (unsigned long)WIFI_RETRY_MAX_MS);
    Serial.println("[WiFi] Still not connected, retrying");
    WiFi.disconnect();
    startWifi();
  }
  wifiWasUp = up;
  return up;
}

void connectMqtt() {
  char clientId[48];
  snprintf(clientId, sizeof(clientId), "pehredaar-%s-%04x", STOVE_ID,
           (unsigned)(esp_random() & 0xFFFF));

  net.stop();  // never reuse the socket or TLS state of an earlier attempt
  Serial.printf("[MQTT] Connecting to %s:%d as user \"%s\" (client %s), free heap %u, max alloc %u...\n",
                brokerHost, MQTT_PORT, MQTT_USER, clientId,
                (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap());

  // Last will: the broker publishes retained "offline" if we drop. (will QoS 1, retained)
  // This call blocks for a few seconds during the TLS handshake.
  bool ok = mqtt.connect(clientId, MQTT_USER, MQTT_PASS,
                         topicStatus, 1, true, STATUS_OFFLINE);

  if (!ok) {
    mqttBackoff = mqttBackoff == 0 ? BACKOFF_MIN_MS
                                   : min(mqttBackoff * 2, (unsigned long)BACKOFF_MAX_MS);
    Serial.printf("[MQTT] FAILED, state %d: %s\n", mqtt.state(), mqttStateText(mqtt.state()));
    char tlsError[128];
    if (net.lastError(tlsError, sizeof(tlsError)) != 0) {
      Serial.printf("[TLS]  Last error: %s\n", tlsError);
    }
    mqttFailures++;
    if (mqttFailures >= MQTT_FAILS_REBOOT) {
      Serial.printf("[MQTT] %d failed attempts in a row, restarting the board\n", mqttFailures);
      Serial.flush();
      ESP.restart();  // controlTask has saved the knob target
    }
    Serial.printf("[MQTT] Retrying in %lu s\n", mqttBackoff / 1000);
    net.stop();
    if (mqttFailures == MQTT_FAILS_WIFI_RESTART) {
      Serial.printf("[WiFi] %d failed MQTT attempts in a row, restarting Wi-Fi\n", mqttFailures);
      WiFi.disconnect();
      startWifi();
    }
    lastMqttAttempt = millis();
    return;
  }

  mqttFailures = 0;
  mqttBackoff = 0;
  mqttWasUp = true;
  Serial.println("[MQTT] Connected over TLS");

  bool sent = mqtt.publish(topicStatus, STATUS_ONLINE, true);
  Serial.printf("[MQTT] -> %s \"%s\" (retained): %s\n", topicStatus, STATUS_ONLINE,
                sent ? "sent" : "FAILED");

  sent = mqtt.subscribe(topicCommand, 1);
  Serial.printf("[MQTT] Subscribe %s (QoS 1): %s\n", topicCommand, sent ? "requested" : "FAILED");

  sent = mqtt.subscribe(topicConfig, 1);
  Serial.printf("[MQTT] Subscribe %s (QoS 1): %s\n", topicConfig, sent ? "requested" : "FAILED");
}

void maintainMqtt() {
  if (mqtt.connected()) {
    mqtt.loop();
    return;
  }
  if (mqttWasUp) {
    Serial.printf("[MQTT] Disconnected, state %d: %s\n", mqtt.state(), mqttStateText(mqtt.state()));
    mqttWasUp = false;
    mqttBackoff = BACKOFF_MIN_MS;
    lastMqttAttempt = millis();
  }
  if (millis() - lastMqttAttempt >= mqttBackoff) connectMqtt();
}

bool publishAck(const char *commandId, bool ok, int angle, const char *error, const char *reason) {
  JsonDocument doc;
  if (commandId) doc["commandId"] = commandId;
  doc["ok"] = ok;
  doc["knobAngle"] = angle;
  if (error) doc["error"] = error;
  if (reason) doc["reason"] = reason;
  char payload[192];
  serializeJson(doc, payload, sizeof(payload));
  bool sent = mqtt.publish(topicAck, payload);  // PubSubClient can only publish QoS 0
  Serial.printf("[MQTT] -> %s %s%s\n", topicAck, payload, sent ? "" : "  FAILED, will retry");
  return sent;
}

// Acks stay queued while offline and go out after reconnecting.
void publishPendingAcks() {
  for (int i = 0; i < COMMAND_HISTORY; i++) {
    lockState();
    Command c = commands[i];
    unlockState();
    if (!c.needsSend) continue;
    if (!publishAck(c.id, c.ok, c.knobAngle, c.error, nullptr)) return;
    lockState();
    if (strcmp(commands[i].id, c.id) == 0) commands[i].needsSend = false;
    unlockState();
  }

  lockState();
  bool due = failsafeAckPending && knobAngle == targetAngle;
  int angle = knobAngle;
  unlockState();
  // No command caused this, so there is no commandId
  if (due && publishAck(nullptr, true, angle, nullptr, REASON_LOCAL_FAILSAFE)) {
    lockState();
    failsafeAckPending = false;
    unlockState();
  }
}

void publishTelemetry() {
  lockState();
  int distance = distanceMm;
  float temp = tempC;
  int angle = knobAngle;
  unlockState();

  char payload[160];
  snprintf(payload, sizeof(payload),
           "{\"distanceMm\":%d,\"tempC\":%.1f,\"knobAngle\":%d,\"rssi\":%d,\"ts\":%llu}",
           distance, temp, angle, (int)WiFi.RSSI(), (unsigned long long)epochMs());

  bool sent = mqtt.publish(topicTelemetry, payload);
  Serial.printf("[MQTT] -> %s %s%s\n", topicTelemetry, payload, sent ? "" : "  FAILED");
}

void setup() {
  Serial.begin(115200);
  Serial.println("\n[Boot] Pehredaar firmware, stove " STOVE_ID);

  // First boot: START_ANGLE. After a restart: the last target, so the knob never goes back up.
  prefs.begin("pehredaar", false);
  knobAngle = targetAngle = savedAngle = constrain(prefs.getInt("knob", START_ANGLE), 0, 180);
  Serial.printf("[Boot] Knob at %d deg\n", knobAngle);

  ESP32PWM::allocateTimer(0);
  knob.setPeriodHertz(50);
  knob.attach(SERVO_PIN, 544, 2400);
  knob.write(knobAngle);

  pinMode(LED_PIN, OUTPUT);
  ledcAttachChannel(BUZZER_PIN, BUZZER_HZ, 8, BUZZER_CHANNEL);
  setAlarm(false);

  // Fill the moving average so the first readings are not skewed by zeros
  for (int i = 0; i < SENSOR_SAMPLES; i++) readSensors();
  updateReadings();

  esp_task_wdt_config_t wdt = {};
  wdt.timeout_ms = WDT_TIMEOUT_S * 1000;
  wdt.idle_core_mask = 1 << 0;
  wdt.trigger_panic = true;  // panic = restart
  if (esp_task_wdt_reconfigure(&wdt) == ESP_ERR_INVALID_STATE) esp_task_wdt_init(&wdt);
  esp_task_wdt_add(NULL);  // this task (loop)

  // Failsafe starts here, before Wi-Fi, NTP or MQTT
  stateLock = xSemaphoreCreateMutex();
  xTaskCreatePinnedToCore(controlTask, "control", 6144, NULL, 2, NULL, ARDUINO_RUNNING_CORE);

  parseBrokerHost();
  buildTopic(topicTelemetry, sizeof(topicTelemetry), TOPIC_TELEMETRY);
  buildTopic(topicCommand, sizeof(topicCommand), TOPIC_COMMAND);
  buildTopic(topicConfig, sizeof(topicConfig), TOPIC_CONFIG);
  buildTopic(topicStatus, sizeof(topicStatus), TOPIC_STATUS);
  buildTopic(topicAck, sizeof(topicAck), TOPIC_ACK);

#if TLS_SKIP_CERT_CHECK
  net.setInsecure();
  Serial.println("[TLS]  WARNING: certificate check is OFF");
#else
  net.setCACert(CA_BUNDLE);
  Serial.println("[TLS]  Verifying the broker against ISRG Root X1 + Amazon Root CA 1 + DigiCert Global Root G2");
#endif

  net.setHandshakeTimeout(TLS_HANDSHAKE_TIMEOUT_S);
  mqtt.setServer(brokerHost, MQTT_PORT);
  mqtt.setCallback(onMessage);
  if (!mqtt.setBufferSize(MQTT_BUFFER_BYTES)) {
    Serial.println("[MQTT] WARNING: could not enlarge the buffer");
  }

  if (brokerHost[0] == '\0') {
    Serial.println("[Boot] ERROR: MQTT_URL is empty in secrets.h");
  }

  WiFi.mode(WIFI_STA);
  startWifi();
}

void loop() {
  esp_task_wdt_reset();

  if (!maintainWifi()) {
    yieldTick();
    return;
  }

  // The clock is needed both to check the certificate dates and for telemetry "ts"
  if (!timeSynced()) {
    if (millis() - lastNtpRequest >= NTP_RETRY_MS) requestTime();
    if (millis() - lastWaitLog >= 2000) {
      lastWaitLog = millis();
      Serial.println("[Time] Waiting for NTP...");
    }
    yieldTick();
    return;
  }
  if (!timeWasSynced) {
    timeWasSynced = true;
    Serial.printf("[Time] Synced, epoch %ld\n", (long)time(nullptr));
  }

  maintainMqtt();

  if (mqtt.connected()) {
    publishPendingAcks();
    // The contract gives the device no way to know whether a session runs, so always send
    if (millis() - lastTelemetry >= TELEMETRY_INTERVAL_MS) {
      lastTelemetry = millis();
      publishTelemetry();
    }
  }
  yieldTick();
}
