'use strict';

/**
 * An error that is safe to show to an end user.
 * Anything thrown that is NOT an ApiError becomes a generic 500 so that
 * stack traces, SQL text and internals never reach the client.
 */
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details) this.details = details;
  }

  static badRequest(msg, code = 'BAD_REQUEST', details) { return new ApiError(400, code, msg, details); }
  static unauthorized(msg = 'Authentication required.', code = 'UNAUTHORIZED') { return new ApiError(401, code, msg); }
  static forbidden(msg = 'You are not allowed to do that.', code = 'FORBIDDEN') { return new ApiError(403, code, msg); }
  static notFound(msg = 'Not found.', code = 'NOT_FOUND') { return new ApiError(404, code, msg); }
  static conflict(msg, code = 'CONFLICT') { return new ApiError(409, code, msg); }
  static unprocessable(msg, code = 'UNPROCESSABLE', details) { return new ApiError(422, code, msg, details); }
  static tooMany(msg = 'Too many requests. Please slow down.', code = 'RATE_LIMITED') { return new ApiError(429, code, msg); }
  static internal(msg = 'Something went wrong on our side.', code = 'INTERNAL') { return new ApiError(500, code, msg); }
  static unavailable(msg = 'Service temporarily unavailable.', code = 'UNAVAILABLE') { return new ApiError(503, code, msg); }
}

module.exports = ApiError;
