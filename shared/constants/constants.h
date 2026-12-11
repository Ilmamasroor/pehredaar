// Pehredaar shared constants. Source of truth: docs/API_CONTRACT.md. Do not edit without Ilma's approval.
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
