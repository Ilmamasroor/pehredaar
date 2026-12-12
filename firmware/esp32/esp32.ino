// Pehredaar ESP32 firmware. Owner: Ilma.
// Contract: docs/API_CONTRACT.md section 7. Non-blocking loop with millis(), no delay().
//
// CP1 scope: Wi-Fi, MQTT over TLS, status + last will, subscribe command + config, telemetry.
// Incoming messages are only printed: the knob does not move yet.

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <sys/time.h>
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
#define EPOCH_VALID_AFTER 1700000000L  // any earlier time means NTP has not answered yet

WiFiClientSecure net;
PubSubClient mqtt(net);

char brokerHost[128];
char topicTelemetry[64];
char topicCommand[64];
char topicConfig[64];
char topicStatus[64];

int distSamples[SENSOR_SAMPLES];
int tempSamples[SENSOR_SAMPLES];
int sampleIndex = 0;

int knobAngle = START_ANGLE;  // servo control is not wired up yet

bool wifiWasUp = false;
bool timeWasSynced = false;
bool mqttWasUp = false;
unsigned long lastWifiAttempt = 0;
unsigned long lastMqttAttempt = 0;
unsigned long mqttBackoff = 0;  // 0 = try immediately
unsigned long lastSensorRead = 0;
unsigned long lastTelemetry = 0;
unsigned long lastWaitLog = 0;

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

void onMessage(char *topic, byte *payload, unsigned int length) {
  Serial.printf("[MQTT] <- %s (%u bytes): ", topic, length);
  Serial.write(payload, length);
  Serial.println();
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
    Serial.println("[Time] Requesting time from NTP...");
    configTime(0, 0, "pool.ntp.org", "time.google.com");
  } else if (!up && wifiWasUp) {
    Serial.println("[WiFi] Connection lost");
    lastWifiAttempt = millis();
  } else if (!up && millis() - lastWifiAttempt >= WIFI_RETRY_MS) {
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

  Serial.printf("[MQTT] Connecting to %s:%d as user \"%s\" (client %s)...\n",
                brokerHost, MQTT_PORT, MQTT_USER, clientId);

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
    Serial.printf("[MQTT] Retrying in %lu s\n", mqttBackoff / 1000);
    net.stop();
    lastMqttAttempt = millis();
    return;
  }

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

void publishTelemetry() {
  int distanceMm = (int)(average(distSamples) * DIST_MAX_MM / 4095.0f + 0.5f);
  float tempC = TEMP_MIN_C + average(tempSamples) * (TEMP_MAX_C - TEMP_MIN_C) / 4095.0f;

  char payload[160];
  snprintf(payload, sizeof(payload),
           "{\"distanceMm\":%d,\"tempC\":%.1f,\"knobAngle\":%d,\"rssi\":%d,\"ts\":%llu}",
           distanceMm, tempC, knobAngle, (int)WiFi.RSSI(), (unsigned long long)epochMs());

  bool sent = mqtt.publish(topicTelemetry, payload);
  Serial.printf("[MQTT] -> %s %s%s\n", topicTelemetry, payload, sent ? "" : "  FAILED");
}

void setup() {
  Serial.begin(115200);
  Serial.println("\n[Boot] Pehredaar firmware, stove " STOVE_ID);

  parseBrokerHost();
  buildTopic(topicTelemetry, sizeof(topicTelemetry), TOPIC_TELEMETRY);
  buildTopic(topicCommand, sizeof(topicCommand), TOPIC_COMMAND);
  buildTopic(topicConfig, sizeof(topicConfig), TOPIC_CONFIG);
  buildTopic(topicStatus, sizeof(topicStatus), TOPIC_STATUS);

  // Fill the moving average so the first telemetry is not skewed by zeros
  for (int i = 0; i < SENSOR_SAMPLES; i++) readSensors();

#if TLS_SKIP_CERT_CHECK
  net.setInsecure();
  Serial.println("[TLS]  WARNING: certificate check is OFF");
#else
  net.setCACert(CA_BUNDLE);
  Serial.println("[TLS]  Verifying the broker against ISRG Root X1 + Amazon Root CA 1 + DigiCert Global Root G2");
#endif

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
  unsigned long now = millis();

  if (now - lastSensorRead >= SENSOR_INTERVAL_MS) {
    lastSensorRead = now;
    readSensors();
  }

  if (!maintainWifi()) return;

  // The clock is needed both to check the certificate dates and for telemetry "ts"
  if (!timeSynced()) {
    if (millis() - lastWaitLog >= 2000) {
      lastWaitLog = millis();
      Serial.println("[Time] Waiting for NTP...");
    }
    return;
  }
  if (!timeWasSynced) {
    timeWasSynced = true;
    Serial.printf("[Time] Synced, epoch %ld\n", (long)time(nullptr));
  }

  maintainMqtt();

  if (mqtt.connected() && millis() - lastTelemetry >= TELEMETRY_INTERVAL_MS) {
    lastTelemetry = millis();
    publishTelemetry();
  }
}
