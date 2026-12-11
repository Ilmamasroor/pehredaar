import { topic } from "../../../../shared/constants/constants.js";

export const telemetryTopic = (stoveId) => topic(stoveId, "telemetry");
export const commandTopic = (stoveId) => topic(stoveId, "command");
export const ackTopic = (stoveId) => topic(stoveId, "ack");
export const configTopic = (stoveId) => topic(stoveId, "config");
export const statusTopic = (stoveId) => topic(stoveId, "status");
