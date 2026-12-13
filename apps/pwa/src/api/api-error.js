/** Error shape the Core API always returns: { "error": { "code", "message" } }. */
export class ApiError extends Error {
  constructor(code, message, { network = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    /** True only when the request never reached the server. */
    this.network = network;
  }
}
