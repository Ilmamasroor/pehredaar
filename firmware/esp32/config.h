#pragma once
#include "constants.h"

// Default knob angles (Wokwi and first boot); calibration via MQTT config replaces them
#define OFF_ANGLE 0
#define LOW_ANGLE 45
#define START_ANGLE 90

// Pins (check against the exact board in Round 2)
#define SERVO_PIN 18
#define BUZZER_PIN 25
#define LED_PIN 26
#define DIST_POT_PIN 34   // Round 1: potentiometer standing in for milk height
#define TEMP_POT_PIN 35   // Round 1: potentiometer standing in for pan temperature

#define TELEMETRY_INTERVAL_MS 1000
#define SENSOR_INTERVAL_MS 100
