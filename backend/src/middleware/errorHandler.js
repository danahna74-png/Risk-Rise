'use strict';
const ApiError = require('../utils/ApiError');
const env = require('../config/env');

function notFound(req, res, next) {
  next(ApiError.notFound(`No API route matches ${req.method} ${req.originalUrl}`, 'ROUTE_NOT_FOUND'));
}

/**
 * Central error handler. Only ApiError messages are shown to the user;
 * everything else (including PostgreSQL errors) is logged server-side and
 * replaced with a generic message so no stack trace, SQL text or internal
 * detail can leak.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let out = err;

  if (!(err instanceof ApiError)) {
    // Body-parser failures (malformed JSON, body too large) are client errors.
    if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
      out = ApiError.badRequest('The request body is not valid JSON.', 'INVALID_JSON');
    } else if (err && err.type === 'entity.too.large') {
      out = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'That request is too large.');
    } else if (err && /CORS/i.test(err.message || '')) {
      out = ApiError.forbidden('This origin is not allowed to call the API.', 'CORS_BLOCKED');
    }
  }

  if (!(out instanceof ApiError)) {
    // Map a few well-known PostgreSQL error codes to friendly messages.
    switch (err && err.code) {
      case '23505': out = ApiError.conflict('That record already exists.', 'DUPLICATE'); break;
      case '23503': out = ApiError.badRequest('A referenced record does not exist.', 'FK_VIOLATION'); break;
      case '23514': out = ApiError.badRequest('That value is not allowed.', 'CHECK_VIOLATION'); break;
      case '22P02': out = ApiError.badRequest('One of the values sent was the wrong type.', 'INVALID_INPUT'); break;
      case 'ECONNREFUSED':
      case '57P01':
      case '08006': out = ApiError.unavailable('The database is unavailable. Please try again shortly.', 'DB_UNAVAILABLE'); break;
      default:
        out = ApiError.internal();
    }
    // eslint-disable-next-line no-console
    console.error(`[error] ${req.method} ${req.originalUrl} →`, err && err.stack ? err.stack : err);
  } else if (out.status >= 500) {
    // eslint-disable-next-line no-console
    console.error(`[error] ${req.method} ${req.originalUrl} →`, out.message);
  }

  const body = { error: { code: out.code || 'ERROR', message: out.message } };
  if (out.details) body.error.details = out.details;
  if (env.NODE_ENV !== 'production' && !(err instanceof ApiError) && err && err.message) {
    body.error.debug = err.message;   // development only, never in production
  }
  res.status(out.status || 500).json(body);
}

module.exports = { notFound, errorHandler };
