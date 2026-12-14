// Staff session for the PMS: an HMAC-signed, httpOnly cookie.
// The password is checked on the server (PMS_PASSWORD), never shipped to the
// browser, unlike the legacy client-side PasswordGate.
import crypto from 'node:crypto';
import { parseCookies, sendJson } from './http.js';

const COOKIE = 'pms_session';
const TTL_SECONDS = 12 * 60 * 60; // one shift

function secret() {
  const s = process.env.PMS_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('PMS_SESSION_SECRET missing or too short');
  return s;
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function checkPassword(input) {
  const expected = process.env.PMS_PASSWORD;
  if (!expected) throw new Error('PMS_PASSWORD not configured');
  // Hash both sides so the comparison is constant-time regardless of length.
  const h = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
  return safeEqual(h(input || ''), h(expected));
}

function cookieAttrs(req, maxAge) {
  const host = req.headers?.host || '';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${local ? '' : '; Secure'}`;
}

export function issueSessionCookie(req) {
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const payload = `staff.${exp}`;
  return `${COOKIE}=${payload}.${sign(payload)}; ${cookieAttrs(req, TTL_SECONDS)}`;
}

export function clearSessionCookie(req) {
  return `${COOKIE}=; ${cookieAttrs(req, 0)}`;
}

export function hasSession(req) {
  const raw = parseCookies(req)[COOKIE];
  if (!raw) return false;
  const i = raw.lastIndexOf('.');
  if (i < 0) return false;
  const payload = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  if (!safeEqual(sig, sign(payload))) return false;
  const exp = Number(payload.split('.')[1]);
  return Number.isFinite(exp) && exp > Date.now() / 1000;
}

// Returns true if the request is authorized; otherwise writes a 401 and returns false.
export function requireSession(req, res) {
  if (hasSession(req)) return true;
  sendJson(res, 401, { error: 'unauthorized' });
  return false;
}
