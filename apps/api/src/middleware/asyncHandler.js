
// Express 4 does not catch errors from async route handlers.
// wrap() sends any rejected promise to errorHandler instead of leaving the request hanging.

export const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
