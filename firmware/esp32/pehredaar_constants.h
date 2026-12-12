// COPY of shared/constants/constants.h (Arduino cannot include files outside the sketch folder). Keep both in sync.
// Not named constants.h: a Wokwi library ships its own constants.h, which would shadow this one.
#pragma once

#define MQTT_PREFIX "pehredaar"
#define TOPIC_TELEMETRY "telemetry"
#define TOPIC_COMMAND "command"
#define TOPIC_ACK "ack"
#define TOPIC_CONFIG "config"
#define TOPIC_STATUS "status"

#define STATUS_ONLINE "online"
#define STATUS_OFFLINE "offline"

// CommandAction values (strings in JSON payloads)
#define ACTION_OFF "OFF"
#define ACTION_LOW "LOW"
#define ACTION_SET "SET"

#define REASON_LOCAL_FAILSAFE "LOCAL_FAILSAFE"
