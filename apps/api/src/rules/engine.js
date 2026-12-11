// Owner: Ilma. Pure function — no MQTT, database or Socket.IO in here.
// Contract: docs/API_CONTRACT.md section 8.
// evaluate(session, event) -> { newState, actions, reason }

export function evaluate(session, event) {
  // TODO (Ilma): decision rules
  return { newState: session.state, actions: [], reason: "not implemented" };
}
