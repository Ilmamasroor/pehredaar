export function notFound(req, res) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
}

export function errorHandler(err, req, res, next) {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "BAD_JSON", message: "Invalid JSON body" } });
  }
  const status = err.status || 500;
  res.status(status).json({ error: { code: err.code || "INTERNAL", message: err.message } });
}