const crypto = require('crypto');
const { config } = require('../config/env');
const { createApiError } = require('./aiClient');

const COOKIE_NAME = 'cpns_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function sha256(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest();
}

function safeEqualText(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function verifyAdminCredentials(username, password) {
  const userOk = safeEqualText(String(username || '').trim(), config.adminUsername);
  const passOk = safeEqualText(String(password || ''), config.adminPassword);
  return userOk && passOk;
}

function signPayload(payloadB64) {
  return crypto.createHmac('sha256', config.adminSecret).update(payloadB64).digest('base64url');
}

function createAdminToken(username) {
  const payload = {
    u: String(username),
    role: 'admin',
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (parsed?.role !== 'admin' || !parsed?.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function getAdminSession(req) {
  const cookies = parseCookies(req.headers?.cookie);
  const cookieToken = cookies[COOKIE_NAME];
  if (cookieToken) {
    const valid = verifyAdminToken(cookieToken);
    if (valid) return valid;
  }
  const auth = req.headers?.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    const valid = verifyAdminToken(bearer);
    if (valid) return valid;
  }
  return null;
}

function isAdminRequest(req) {
  return Boolean(getAdminSession(req));
}

function requireAdmin(req) {
  const session = getAdminSession(req);
  if (!session) {
    throw createApiError(401, 'Akses ditolak: hanya Admin yang dapat menambah atau mengimpor soal. Silakan login terlebih dahulu.');
  }
  return session;
}

function buildSessionCookie(token, maxAgeSec = Math.floor(SESSION_TTL_MS / 1000)) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function buildClearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

module.exports = {
  verifyAdminCredentials,
  createAdminToken,
  getAdminSession,
  isAdminRequest,
  requireAdmin,
  buildSessionCookie,
  buildClearSessionCookie,
};
