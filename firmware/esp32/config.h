#pragma once
#include "pehredaar_constants.h"

// Default knob angles (Wokwi and first boot); calibration via MQTT config replaces them
#define OFF_ANGLE 0
#define LOW_ANGLE 45
#define START_ANGLE 90

// Failsafe thresholds until MQTT config arrives (the contract's example values; tune in testing)
#define RIM_MM 15
#define MAX_TEMP_C 250.0f
#define FAILSAFE_CLEAR_MS 2000  // readings must stay safe this long before the alarm stops

#define SERVO_STEP_DEG 2
#define SERVO_STEP_MS 20
#define WDT_TIMEOUT_S 60        // longer than the slowest blocking MQTT/TLS connect

// Pins (check against the exact board in Round 2)
#define SERVO_PIN 18
#define BUZZER_PIN 25
#define LED_PIN 26
#define DIST_POT_PIN 34   // Round 1: potentiometer standing in for milk height
#define TEMP_POT_PIN 35   // Round 1: potentiometer standing in for pan temperature

#define TELEMETRY_INTERVAL_MS 1000
#define SENSOR_INTERVAL_MS 100
