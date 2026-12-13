// Standard error body for every service: { error: { code, message } }
const STATUS = { VALIDATION_ERROR: 400, NOT_FOUND: 404, DEVICE_OFFLINE: 409, VISION_TIMEOUT: 504, INTERNAL: 500 };

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function notFound(_req, _res, next) {
  next(new ApiError("NOT_FOUND", "Route not found"));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err.type === "entity.parse.failed") err = new ApiError("VALIDATION_ERROR", "Invalid JSON body");
  if (err.type === "entity.too.large") err = new ApiError("VALIDATION_ERROR", "Request body too large");
  if (err.name === "MulterError") err = new ApiError("VALIDATION_ERROR", err.message);
  const code = STATUS[err.code] ? err.code : "INTERNAL";
  if (code === "INTERNAL") console.error(JSON.stringify({ msg: "internal error", error: err.message }));
  res.status(STATUS[code]).json({ error: { code, message: code === "INTERNAL" ? "Something went wrong" : err.message } });
}