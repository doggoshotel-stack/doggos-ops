// Validation + error mapping shared by the PMS routes.
import { sendJson } from './http.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const isUuid = (v) => typeof v === 'string' && UUID.test(v);
export const isIsoDate = (v) => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export function uuidList(v) {
  if (!Array.isArray(v)) return null;
  return v.every(isUuid) ? v : null;
}

export function text(v, max = 2000) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

export class BadRequest extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// Exceptions raised by our SQL functions arrive as `message`. Anything we
// don't recognise is reported as a generic db_error (details only in logs).
const SQL_ERRORS = {
  invalid_range: 400,
  no_dogs: 400,
  invalid_rate_plan: 400,
  invalid_kennel: 400,
  discount_too_large: 400,
  not_found: 404,
  no_availability: 409,
  kennel_taken: 409,
  not_editable: 409,
};

export function sendDbError(res, where, error) {
  const code = Object.keys(SQL_ERRORS).find((k) => error?.message?.includes(k));
  if (code) return sendJson(res, SQL_ERRORS[code], { error: code });
  if (error?.code === '23505') return sendJson(res, 409, { error: 'duplicate' });
  console.error(`[pms/${where}]`, error);
  return sendJson(res, 502, { error: 'db_error' });
}

export function sendFailure(res, where, err) {
  if (err instanceof BadRequest) return sendJson(res, err.status, { error: err.code });
  console.error(`[pms/${where}]`, err);
  return sendJson(res, 500, { error: 'server_error' });
}
