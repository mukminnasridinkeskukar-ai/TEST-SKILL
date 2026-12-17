/**
 * Keamanan: sesi cookie HttpOnly bertanda tangan HMAC, hashing password
 * (bcrypt), kebijakan kata sandi, dan generator kata sandi sementara.
 */
'use strict';
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const SECRET = (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16)
  ? process.env.SESSION_SECRET
  : crypto.createHash('sha256').update('test-skill-fallback:' + (process.env.DATABASE_URL || 'local')).digest('hex');

const SESSION_HOURS = Math.max(1, parseInt(process.env.SESSION_HOURS || '8', 10) || 8);
const COOKIE_NAME = 'ts_session';

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64');
}

function hmac(data) {
  return b64url(crypto.createHmac('sha256', SECRET).update(data).digest());
}

/** Token sesi: base64url(payloadJson).base64url(hmac) */
function createToken(user) {
  const payload = {
    uid: user.id,
    role: user.role,
    tv: user.token_version,
    iat: Date.now(),
    exp: Date.now() + SESSION_HOURS * 3600 * 1000
  };
  const body = b64url(JSON.stringify(payload));
  return body + '.' + hmac(body);
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = hmac(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body).toString('utf8'));
    if (!payload.uid || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

function isSecure(req) {
  const proto = req.headers['x-forwarded-proto'];
  return proto ? String(proto).split(',')[0].trim() === 'https' : false;
}

function setSessionCookie(res, token, secure) {
  // Cross-site (GitHub Pages -> API) memerlukan SameSite=None; Secure.
  const sameSite = secure ? 'None' : 'Lax';
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${SESSION_HOURS * 3600}`
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, secure) {
  const sameSite = secure ? 'None' : 'Lax';
  const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', `SameSite=${sameSite}`, 'Max-Age=0'];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

async function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
}

async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/** Kebijakan kata sandi: min 8 karakter, huruf besar, huruf kecil, angka, simbol */
function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Kata sandi minimal 8 karakter.';
  if (!/[A-Z]/.test(pw)) return 'Kata sandi harus memuat minimal satu huruf besar.';
  if (!/[a-z]/.test(pw)) return 'Kata sandi harus memuat minimal satu huruf kecil.';
  if (!/\d/.test(pw)) return 'Kata sandi harus memuat minimal satu angka.';
  if (!/[^A-Za-z0-9]/.test(pw)) return 'Kata sandi harus memuat minimal satu simbol.';
  return null;
}

/** Kata sandi sementara acak (memenuhi kebijakan), ditampilkan sekali saat pembuatan akun */
function genTempPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digit = '23456789';
  const symbol = '!@#$%&*?';
  const all = upper + lower + digit + symbol;
  const pick = set => set[crypto.randomInt(set.length)];
  const chars = [pick(upper), pick(lower), pick(digit), pick(symbol)];
  for (let i = 0; i < 6; i++) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

module.exports = {
  COOKIE_NAME,
  SESSION_HOURS,
  createToken,
  verifyToken,
  parseCookies,
  isSecure,
  setSessionCookie,
  clearSessionCookie,
  hashPassword,
  verifyPassword,
  validatePassword,
  genTempPassword
};
