'use strict';
const ApiError = require('./ApiError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(value, field, { min = 1, max = 255, required = true, trim = true } = {}) {
  let v = value;
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw ApiError.badRequest(`${field} must be text.`, 'VALIDATION');
  if (trim) v = v.trim();
  if (!v) {
    if (required) throw ApiError.badRequest(`${field} is required.`, 'VALIDATION');
    return '';
  }
  if (v.length < min) throw ApiError.badRequest(`${field} must be at least ${min} characters.`, 'VALIDATION');
  if (v.length > max) throw ApiError.badRequest(`${field} must be at most ${max} characters.`, 'VALIDATION');
  return v;
}

function email(value) {
  const v = str(value, 'Email', { max: 255 }).toLowerCase();
  if (!EMAIL_RE.test(v)) throw ApiError.badRequest('Please enter a valid email address.', 'VALIDATION');
  return v;
}

function password(value) {
  if (typeof value !== 'string' || value.length < 6) {
    throw ApiError.badRequest('Password must be at least 6 characters.', 'VALIDATION');
  }
  if (value.length > 200) throw ApiError.badRequest('Password is too long.', 'VALIDATION');
  return value;
}

function intId(value, field = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw ApiError.badRequest(`${field} must be a positive integer.`, 'VALIDATION');
  return n;
}

function positiveNumber(value, field, { max = 1e12 } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw ApiError.badRequest(`${field} must be a number.`, 'VALIDATION');
  if (n <= 0) throw ApiError.badRequest(`${field} must be greater than zero.`, 'VALIDATION');
  if (n > max) throw ApiError.badRequest(`${field} is too large.`, 'VALIDATION');
  return n;
}

function lang(value, fallback = 'en') {
  const v = String(value || '').toLowerCase();
  return v === 'ar' ? 'ar' : (v === 'en' ? 'en' : fallback);
}

function oneOf(value, allowed, field) {
  const v = String(value || '');
  if (!allowed.includes(v)) {
    throw ApiError.badRequest(`${field} must be one of: ${allowed.join(', ')}.`, 'VALIDATION');
  }
  return v;
}

module.exports = { str, email, password, intId, positiveNumber, lang, oneOf, EMAIL_RE };
