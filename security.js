/* =====================================================================
   Z-Rights 360° — security core (Node.js built-in `crypto` only)
   - AES-256-GCM encryption at rest for every data file and evidence file
   - HMAC-signed session tokens + server-side revocation
   - One-time passwords (OTP) hashed, short-lived, rate-limited
   - Hash-chained, append-only audit log (tamper-evident)
   - Pseudonymisation helpers (PDPA 2026 s.17 lists encryption &
     pseudonymisation as security measures)
   ===================================================================== */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA = path.join(__dirname, '..', 'data');
const DB_DIR = path.join(DATA, 'db');
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(DB_DIR, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

/* ---------- keys ---------- */
function loadKey(envName, file) {
  if (process.env[envName]) return Buffer.from(process.env[envName], 'hex');
  const p = path.join(DATA, file);
  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
    console.warn(`  ⚠️  Generated ${file}. For production, move it into the ${envName} environment variable / a key vault and delete the file.`);
  }
  return Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
}
const DATA_KEY = loadKey('ZR_DATA_KEY', '.data.key');
const SESSION_KEY = loadKey('ZR_SESSION_SECRET', '.session.key');
const PEPPER = loadKey('ZR_PEPPER', '.pepper.key');

/* ---------- AES-256-GCM ---------- */
function encrypt(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', DATA_KEY, iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([Buffer.from('ZR1'), iv, c.getAuthTag(), enc]);
}
function decrypt(buf) {
  if (buf.subarray(0, 3).toString() !== 'ZR1') throw new Error('Unknown encrypted format');
  const iv = buf.subarray(3, 15), tag = buf.subarray(15, 31), data = buf.subarray(31);
  const d = crypto.createDecipheriv('aes-256-gcm', DATA_KEY, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

/* ---------- encrypted JSON collections ---------- */
const cache = {};
function load(name, fallback) {
  if (cache[name]) return cache[name];
  const p = path.join(DB_DIR, name + '.enc');
  cache[name] = fs.existsSync(p) ? JSON.parse(decrypt(fs.readFileSync(p)).toString('utf8')) : fallback;
  return cache[name];
}
function save(name) {
  const p = path.join(DB_DIR, name + '.enc');
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, encrypt(Buffer.from(JSON.stringify(cache[name]))), { mode: 0o600 });
  fs.renameSync(tmp, p); // atomic replace
}
function saveFile(dir, name, buf) {
  const d = path.join(UPLOADS, dir.replace(/[^\w-]/g, ''));
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, name.replace(/[^\w.-]/g, '_') + '.enc'), encrypt(buf), { mode: 0o600 });
}
function readFile(dir, name) { return decrypt(fs.readFileSync(path.join(UPLOADS, dir.replace(/[^\w-]/g, ''), name.replace(/[^\w.-]/g, '_') + '.enc'))); }
function removeDir(dir) { fs.rmSync(path.join(UPLOADS, dir.replace(/[^\w-]/g, '')), { recursive: true, force: true }); }

/* ---------- hashing / pseudonymisation ---------- */
const sha256 = (x) => crypto.createHash('sha256').update(x).digest('hex');
const pseudo = (x) => crypto.createHmac('sha256', PEPPER).update(String(x)).digest('hex'); // e.g. NID, phone lookup key
const randomId = (n = 16) => crypto.randomBytes(n).toString('hex');
const safeEqual = (a, b) => { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); };
const maskPhone = (p) => String(p || '').replace(/^(\+?\d{3,5})\d+(\d{2})$/, '$1•••••$2');

/* ---------- sessions ---------- */
const SESSION_DAYS = Number(process.env.SESSION_DAYS) || 7;
function signSession(userId) {
  const sid = randomId(12);
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const payload = `${userId}.${sid}.${exp}`;
  const mac = crypto.createHmac('sha256', SESSION_KEY).update(payload).digest('base64url');
  const sessions = load('sessions', {}); sessions[sid] = { userId, exp }; save('sessions');
  return `${payload}.${mac}`;
}
function verifySession(token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 4) return null;
  const [userId, sid, exp, mac] = parts;
  const good = crypto.createHmac('sha256', SESSION_KEY).update(`${userId}.${sid}.${exp}`).digest('base64url');
  if (!safeEqual(mac, good) || Date.now() > Number(exp)) return null;
  const s = load('sessions', {})[sid];
  if (!s || s.userId !== userId) return null; // revoked
  return { userId, sid };
}
function revokeSession(sid) { const s = load('sessions', {}); delete s[sid]; save('sessions'); }
function revokeAllForUser(userId) { const s = load('sessions', {}); for (const k of Object.keys(s)) if (s[k].userId === userId) delete s[k]; save('sessions'); }

/* ---------- OTP ---------- */
const OTP_TTL = 5 * 60 * 1000;
function createOtp(phone) {
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const otps = load('otps', {});
  otps[pseudo(phone)] = { hash: sha256(code + phone), exp: Date.now() + OTP_TTL, tries: 0 };
  save('otps');
  return code;
}
function checkOtp(phone, code) {
  const otps = load('otps', {}); const k = pseudo(phone); const o = otps[k];
  if (!o || Date.now() > o.exp) return { ok: false, reason: 'expired' };
  o.tries++;
  if (o.tries > 5) { delete otps[k]; save('otps'); return { ok: false, reason: 'too_many_attempts' }; }
  const ok = safeEqual(o.hash, sha256(String(code) + phone));
  if (ok) delete otps[k];
  save('otps');
  return { ok, reason: ok ? null : 'wrong_code' };
}

/* ---------- rate limiting (in memory, per key) ---------- */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now(); const b = buckets.get(key) || { n: 0, reset: now + windowMs };
  if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
  b.n++; buckets.set(key, b);
  return b.n <= max;
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k); }, 60000).unref();

/* ---------- tamper-evident audit log ---------- */
const AUDIT = path.join(DATA, 'audit.log');
let lastHash = '0'.repeat(64);
if (fs.existsSync(AUDIT)) { const lines = fs.readFileSync(AUDIT, 'utf8').trim().split('\n').filter(Boolean); if (lines.length) lastHash = JSON.parse(lines[lines.length - 1]).hash; }
function audit(actor, action, target, meta = {}) {
  const entry = { at: new Date().toISOString(), actor: actor || 'anonymous', action, target: target || null, meta, prev: lastHash };
  entry.hash = sha256(lastHash + JSON.stringify({ ...entry, hash: undefined }));
  fs.appendFileSync(AUDIT, JSON.stringify(entry) + '\n', { mode: 0o600 });
  lastHash = entry.hash;
}
function verifyAudit() {
  if (!fs.existsSync(AUDIT)) return { ok: true, entries: 0 };
  let prev = '0'.repeat(64); let n = 0;
  for (const line of fs.readFileSync(AUDIT, 'utf8').trim().split('\n').filter(Boolean)) {
    const e = JSON.parse(line); n++;
    const expect = sha256(prev + JSON.stringify({ ...e, hash: undefined }));
    if (e.prev !== prev || e.hash !== expect) return { ok: false, brokenAt: n };
    prev = e.hash;
  }
  return { ok: true, entries: n };
}
function readAudit(limit = 200) {
  if (!fs.existsSync(AUDIT)) return [];
  return fs.readFileSync(AUDIT, 'utf8').trim().split('\n').filter(Boolean).slice(-limit).map((l) => JSON.parse(l)).reverse();
}

/* ---------- redaction (before anything goes to an AI provider or review queue) ---------- */
function redact(text) {
  return String(text || '')
    .replace(/(\+?88)?01[3-9]\d{8}/g, '[phone]')
    .replace(/[০-৯]{11}/g, '[phone]')
    .replace(/\b\d{10}\b|\b\d{13}\b|\b\d{17}\b/g, '[id-number]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]');
}

module.exports = { encrypt, decrypt, load, save, saveFile, readFile, removeDir, sha256, pseudo, randomId, safeEqual, maskPhone, signSession, verifySession, revokeSession, revokeAllForUser, createOtp, checkOtp, rateLimit, audit, verifyAudit, readAudit, redact, DATA, UPLOADS };
