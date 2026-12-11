// Standard error body for every service: { error: { code, message } }
const STATUS = { VALIDATION_ERROR: 400, NOT_FOUND: 404, DEVICE_OFFLINE: 409, VISION_TIMEOUT: 504, INTERNAL: 500 };

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  const code = STATUS[err.code] ? err.code : "INTERNAL";
  if (code === "INTERNAL") console.error(JSON.stringify({ msg: "internal error", error: err.message }));
  res.status(STATUS[code]).json({ error: { code, message: code === "INTERNAL" ? "Something went wrong" : err.message } });
}
