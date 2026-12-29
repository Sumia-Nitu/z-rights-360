/* =====================================================================
   Z-Rights 360° — server (Node.js 18+, NO npm packages needed)
   Run:  node server.js     then open  http://localhost:3000
   See README.md, SECURITY.md and PRIVACY.md.
   ===================================================================== */
const http = require('http');
const fs = require('fs');
const path = require('path');

/* ---------- tiny .env loader ---------- */
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const S = require('./lib/security');
const INT = require('./lib/integrations');
const REVIEW = require('./lib/review');
const SMS = require('./lib/sms');
const KB = require('./public/kb.js');
globalThis.ZKB = KB;
const ENGINE = require('./public/engine.js');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const RETENTION_DAYS = Number(process.env.RETENTION_DAYS) || 365;
const ADMIN_PHONES = String(process.env.ADMIN_PHONES || '').split(',').map((x) => normPhone(x)).filter(Boolean);
const K_ANON = 5; // never show a district/category bucket with fewer than 5 complaints

/* ---------- AI provider ---------- */
const PROVIDER = process.env.GEMINI_API_KEY ? 'gemini' : process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.OPENAI_API_KEY ? 'openai' : null;
const MODEL = process.env.AI_MODEL || { gemini: 'gemini-2.5-flash', anthropic: 'claude-haiku-5-5', openai: 'gpt-4o-mini' }[PROVIDER];

function systemPrompt(lang, context) {
  return `You are the "Z-Rights 360° Legal Intelligence System", a legal INFORMATION assistant for citizens of Bangladesh.
LANGUAGE: Reply ONLY in ${lang === 'bn' ? 'Bangla (বাংলা), simple everyday words' : 'simple English'}.
RULES:
1. Use ONLY the VERIFIED KNOWLEDGE BASE EXCERPTS below. Cite Act + section exactly as written there, with its official bdlaws URL.
2. NEVER cite any section, article, case, gazette number or phone number that is not in the excerpts. If the excerpts do not cover the question, say so and recommend free legal aid (16699). Do not guess.
3. Never state that someone legally owns land, is guilty, or will win. Clearly separate general legal information from matters that need a lawyer.
4. If anyone may be in danger, start with: call 999 (women/children: 109).
5. If facts are missing, ask up to 3 short clarifying questions at the end.
FORMAT (markdown, short headings):
### ${lang === 'bn' ? 'সারসংক্ষেপ' : 'Summary'}
### ${lang === 'bn' ? 'প্রাসঙ্গিক আইন' : 'Relevant law'} (bullets: Act — section — what it says — URL)
### ${lang === 'bn' ? 'শর্ত ও ব্যতিক্রম' : 'Conditions & exceptions'}
### ${lang === 'bn' ? 'আপনার কর্মপরিকল্পনা' : 'Your action plan'} (numbered)
### ${lang === 'bn' ? 'প্রয়োজনীয় কাগজপত্র' : 'Documents checklist'}
### ${lang === 'bn' ? 'কখন আইনজীবী লাগবে' : 'When to consult a lawyer'}
Last line exactly: CONFIDENCE: strong | partial | uncertain

VERIFIED KNOWLEDGE BASE EXCERPTS (checked on bdlaws.minlaw.gov.bd on ${KB.LAST_VERIFIED}):
${JSON.stringify(context).slice(0, 16000)}`;
}
function buildContext(message) {
  const r = ENGINE.retrieve(message);
  const laws = new Map();
  r.cats.forEach((c) => c.laws.forEach((l) => laws.set(l.id, l)));
  r.rights.forEach((x) => x.laws.forEach((l) => laws.set(l.id, l)));
  if (/land|জমি|ভূমি|khatian|খতিয়ান|deed|দলিল|inherit|ওয়ারিশ|mutation|নামজারি/i.test(message)) ['lc4', 'lc5', 'lc7', 'lc8', 'sra8', 'sra9', 'lim3', 'sra42', 'sat143', 'mflo4', 'reg2026', 'lu7', 'la2026', 'ldt8'].forEach((k) => laws.set(k, KB.LAW[k]));
  return {
    laws: [...laws.values()].map((l) => ({ act: l.act, section: l.sec, summary: l.en, summaryBn: l.bn, url: l.url, status: l.status, amended: l.amended })),
    authorities: r.cats.map((c) => ({ category: c.name.en, contact: c.authority.en })),
    rights: r.rights.map((x) => ({ title: x.title.en, todo: x.todo.en })),
    landTerms: r.terms.map((t) => t.en),
    contacts: KB.CONTACTS.map((c) => `${c.num}: ${c.en}`)
  };
}
async function callAI(system, history, message) {
  const msgs = (history || []).slice(-8).filter((m) => m && m.content).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: S.redact(String(m.content).slice(0, 4000)) }));
  msgs.push({ role: 'user', content: S.redact(message) }); // personal identifiers never leave the server
  if (PROVIDER === 'gemini') {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: msgs.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })), generationConfig: { temperature: 0.1, maxOutputTokens: 2048 } }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'Gemini error');
    return j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  }
  if (PROVIDER === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: MODEL, max_tokens: 2048, temperature: 0.1, system, messages: msgs }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'Anthropic error');
    return (j.content || []).map((c) => c.text || '').join('');
  }
  if (PROVIDER === 'openai') {
    const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: JSON.stringify({ model: MODEL, temperature: 0.1, messages: [{ role: 'system', content: system }, ...msgs] }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'OpenAI error');
    return j.choices?.[0]?.message?.content || '';
  }
  throw new Error('No AI provider');
}

/* ---------- helpers ---------- */
function normPhone(p) { const d = String(p || '').replace(/[০-৯]/g, (x) => '০১২৩৪৫৬৭৮৯'.indexOf(x)).replace(/[^\d]/g, ''); const m = d.match(/^(?:88)?(01[3-9]\d{8})$/); return m ? '88' + m[1] : null; }
const users = () => S.load('users', {});
const complaints = () => S.load('complaints', []);
const newRef = () => `ZR-${new Date().getFullYear()}-${S.randomId(3).toUpperCase()}`;
const ip = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https' || process.env.ZR_COOKIE_SECURE === '1';
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; worker-src 'self' blob: https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://cdn.jsdelivr.net https://tessdata.projectnaptha.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
function send(res, code, obj, headers = {}) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC_HEADERS, ...headers }); res.end(JSON.stringify(obj)); }
function body(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Payload too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { const raw = Buffer.concat(chunks).toString('utf8'); try { const j = raw ? JSON.parse(raw) : {}; Object.defineProperty(j, '__raw', { value: raw }); resolve(j); } catch (e) { reject(Object.assign(new Error('Invalid JSON'), { code: 400 })); } });
  });
}
function cookies(req) { return Object.fromEntries(String(req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])); }
function currentUser(req) { const s = S.verifySession(cookies(req).zr_session); if (!s) return null; const u = users()[s.userId]; return u ? { ...u, sid: s.sid } : null; }
const publicUser = (u) => u && ({ id: u.id, phone: S.maskPhone(u.phone), role: u.role, name: u.name || '', nidStatus: u.nidStatus || 'not_verified', agency: u.agency || null, lawyer: u.lawyer ? { ...u.lawyer } : null, createdAt: u.createdAt });
const str = (v, n = 500) => String(v ?? '').slice(0, n);
function canRead(u, c, code) {
  if (code && c.accessCodeHash && S.safeEqual(S.sha256(code), c.accessCodeHash)) return 'code';
  if (!u) return null;
  if (c.ownerId === u.id) return 'owner';
  if (u.role === 'admin') return 'admin';
  if (u.role === 'officer' && (c.sharedWith || []).some((s) => s.connector === u.agency)) return 'officer';
  return null;
}
function viewComplaint(c, as) {
  const v = { ...c }; delete v.accessCodeHash; delete v.ownerId;
  if (as === 'officer' && c.anonymous) { delete v.name; delete v.phone; delete v.address; }
  return v;
}
function logAccess(c, u, role, action) { c.access = c.access || []; c.access.push({ who: u ? (u.role === 'officer' ? `officer (${u.agency})` : u.role) : role, userId: u ? u.id : null, at: new Date().toISOString(), action }); }

/* ---------- retention (PDPA 2026 s.18) ---------- */
function runRetention(actor = 'system') {
  const cutoff = Date.now() - RETENTION_DAYS * 864e5; const list = complaints(); let removed = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i]; const last = new Date(c.updatedAt || c.submittedAt).getTime();
    if (last < cutoff && !c.legalHold) { S.removeDir(c.ref); list.splice(i, 1); removed++; }
  }
  if (removed) { S.save('complaints'); S.audit(actor, 'retention.purge', null, { removed, days: RETENTION_DAYS }); }
  const otps = S.load('otps', {}); for (const k of Object.keys(otps)) if (otps[k].exp < Date.now()) delete otps[k]; S.save('otps');
  const ses = S.load('sessions', {}); for (const k of Object.keys(ses)) if (ses[k].exp < Date.now()) delete ses[k]; S.save('sessions');
  return removed;
}
setInterval(() => runRetention(), 24 * 3600 * 1000).unref();

/* ---------- aggregated statistics with k-anonymity ---------- */
function stats() {
  const list = complaints(); const by = (f) => list.reduce((a, c) => { const k = f(c); if (k) a[k] = (a[k] || 0) + 1; return a; }, {});
  const kfilter = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v >= K_ANON));
  const official = list.filter((c) => c.official && c.official.verified);
  const resolvedDays = official.filter((c) => c.official.status === 'resolved' && c.official.at).map((c) => (new Date(c.official.at) - new Date(c.submittedAt)) / 864e5);
  return {
    total: list.length, byCategory: kfilter(by((c) => c.category)), byDistrict: kfilter(by((c) => c.district)), byStatus: by((c) => c.status),
    byMonth: by((c) => String(c.submittedAt).slice(0, 7)), verifiedOfficial: official.length,
    avgResolutionDays: resolvedDays.length >= K_ANON ? +(resolvedDays.reduce((a, b) => a + b, 0) / resolvedDays.length).toFixed(1) : null,
    kAnonymity: K_ANON, officialStats: S.load('officialStats', []), reviews: REVIEW.stats()
  };
}

/* ---------- router ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.md': 'text/markdown; charset=utf-8' };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname; const M = req.method;
  try {
    if (p.startsWith('/api/')) {
      if (!S.rateLimit('ip:' + ip(req), 300, 60000)) return send(res, 429, { error: 'Too many requests' });
      const external = /^\/api\/(sms|ussd|integrations)\//.test(p) || p === '/api/ussd';
      if (M !== 'GET' && !external && req.headers['x-zr'] !== '1') return send(res, 403, { error: 'CSRF check failed' });
    }
    const u = p.startsWith('/api/') ? currentUser(req) : null;
    const need = (roles) => { if (!u) { send(res, 401, { error: 'Login required' }); return false; } if (roles && !roles.includes(u.role)) { send(res, 403, { error: 'Not allowed' }); return false; } return true; };

    /* ---- status ---- */
    if (p === '/api/status') return send(res, 200, { ai: PROVIDER ? `${PROVIDER} (${MODEL})` : 'offline', lastVerified: KB.LAST_VERIFIED, laws: Object.keys(KB.LAW).length, smsDev: (process.env.SMS_PROVIDER || 'console') === 'console', nidVerification: !!process.env.NID_API_URL, integrations: INT.status(), retentionDays: RETENTION_DAYS, user: publicUser(u) });

    /* ---- auth: phone + OTP ---- */
    if (p === '/api/auth/request-otp' && M === 'POST') {
      const b = await body(req); const phone = normPhone(b.phone);
      if (!phone) return send(res, 400, { error: 'Enter a valid Bangladeshi mobile number (01XXXXXXXXX)' });
      if (!S.rateLimit('otp:' + phone, 3, 15 * 60000) || !S.rateLimit('otpip:' + ip(req), 10, 15 * 60000)) return send(res, 429, { error: 'Too many OTP requests. Try again in 15 minutes.' });
      const code = S.createOtp(phone);
      await SMS.sendSms(phone, `Z-Rights code: ${code}. Valid 5 minutes. Do not share it with anyone.`);
      S.audit(null, 'auth.otp_requested', S.pseudo(phone).slice(0, 12));
      return send(res, 200, { ok: true, dev: (process.env.SMS_PROVIDER || 'console') === 'console' });
    }
    if (p === '/api/auth/verify' && M === 'POST') {
      const b = await body(req); const phone = normPhone(b.phone);
      if (!phone) return send(res, 400, { error: 'Invalid phone' });
      const r = S.checkOtp(phone, str(b.otp, 6));
      if (!r.ok) { S.audit(null, 'auth.otp_failed', S.pseudo(phone).slice(0, 12), { reason: r.reason }); return send(res, 401, { error: r.reason }); }
      const all = users(); let user = Object.values(all).find((x) => x.phoneKey === S.pseudo(phone));
      if (!user) { user = { id: S.randomId(8), phone, phoneKey: S.pseudo(phone), role: 'citizen', createdAt: new Date().toISOString() }; all[user.id] = user; }
      if (ADMIN_PHONES.includes(phone)) user.role = 'admin';
      user.lastLogin = new Date().toISOString(); S.save('users');
      const token = S.signSession(user.id);
      S.audit(user.id, 'auth.login', user.id);
      return send(res, 200, { user: publicUser(user) }, { 'Set-Cookie': `zr_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 86400}${isHttps(req) ? '; Secure' : ''}` });
    }
    if (p === '/api/auth/logout' && M === 'POST') { if (u) { S.revokeSession(u.sid); S.audit(u.id, 'auth.logout', u.id); } return send(res, 200, { ok: true }, { 'Set-Cookie': 'zr_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }

    /* ---- my account (PDPA 2026 s.11 access, s.12 correction, s.13 erasure) ---- */
    if (p === '/api/me' && M === 'GET') return send(res, 200, { user: publicUser(u) });
    if (p === '/api/me' && M === 'PATCH') { if (!need()) return; const b = await body(req); const all = users(); if (b.name !== undefined) all[u.id].name = str(b.name, 80); S.save('users'); S.audit(u.id, 'me.update', u.id); return send(res, 200, { user: publicUser(all[u.id]) }); }
    if (p === '/api/me/export' && M === 'GET') {
      if (!need()) return;
      const mine = complaints().filter((c) => c.ownerId === u.id).map((c) => viewComplaint(c, 'owner'));
      S.audit(u.id, 'me.export', u.id);
      return send(res, 200, { exportedAt: new Date().toISOString(), law: 'Personal Data Protection Act 2026 s.11', user: { ...publicUser(u), phone: u.phone }, complaints: mine }, { 'Content-Disposition': 'attachment; filename="z-rights-my-data.json"' });
    }
    if (p === '/api/me' && M === 'DELETE') {
      if (!need()) return;
      const list = complaints(); let n = 0;
      for (let i = list.length - 1; i >= 0; i--) if (list[i].ownerId === u.id && !list[i].legalHold) { S.removeDir(list[i].ref); list.splice(i, 1); n++; }
      S.save('complaints'); const all = users(); delete all[u.id]; S.save('users'); S.revokeAllForUser(u.id);
      S.audit(u.id, 'me.erase', u.id, { complaintsDeleted: n });
      return send(res, 200, { ok: true, complaintsDeleted: n }, { 'Set-Cookie': 'zr_session=; Path=/; Max-Age=0' });
    }
    if (p === '/api/me/nid' && M === 'POST') {
      if (!need()) return; const b = await body(req); const nid = str(b.nid, 17).replace(/\D/g, '');
      if (![10, 13, 17].includes(nid.length)) return send(res, 400, { error: 'NID must be 10, 13 or 17 digits' });
      if (!process.env.NID_API_URL) return send(res, 200, { status: 'not_configured', message: 'NID verification needs an agreement with the Election Commission (NID Wing / Porichoy). Configure NID_API_URL when available.' });
      const r = await fetch(process.env.NID_API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.NID_API_KEY || ''}` }, body: JSON.stringify({ nid, dob: str(b.dob, 10) }) });
      const j = await r.json().catch(() => ({})); const all = users();
      all[u.id].nidHash = S.pseudo(nid); all[u.id].nidStatus = r.ok && j.verified ? 'verified' : 'failed'; S.save('users'); // raw NID never stored
      S.audit(u.id, 'me.nid_check', u.id, { result: all[u.id].nidStatus });
      return send(res, 200, { status: all[u.id].nidStatus });
    }
    if (p === '/api/me/lawyer' && M === 'POST') {
      if (!need()) return; const b = await body(req); const all = users();
      all[u.id].lawyer = { name: str(b.name, 80), enrolNo: str(b.enrolNo, 30), area: str(b.area, 40), spec: str(b.spec, 60), verified: false, appliedAt: new Date().toISOString() }; S.save('users');
      S.audit(u.id, 'lawyer.apply', u.id); return send(res, 200, { ok: true, message: 'Application received. An administrator must verify your Bar Council enrolment before you are listed.' });
    }

    /* ---- AI assistant with citation validation + lawyer review ---- */
    if (p === '/api/chat' && M === 'POST') {
      if (!S.rateLimit('chat:' + ip(req), 30, 60000)) return send(res, 429, { error: 'Too many questions, wait a minute' });
      const { message, lang = 'en', history = [] } = await body(req);
      if (!message) return send(res, 400, { error: 'message required' });
      const reviewed = REVIEW.approvedFor(message, lang);
      if (reviewed) return send(res, 200, { text: reviewed.answer, confidence: 'strong', reviewed: { status: reviewed.status, at: reviewed.reviewedAt }, emergency: ENGINE.isEmergency(message) });
      if (!PROVIDER) return send(res, 200, { offline: true });
      try {
        const raw = await callAI(systemPrompt(lang, buildContext(message)), history, message);
        const m = raw.match(/CONFIDENCE:\s*(strong|partial|uncertain)/i);
        const text = raw.replace(/CONFIDENCE:.*$/im, '').trim();
        const v = REVIEW.validate(text, KB);
        let confidence = m ? m[1].toLowerCase() : 'uncertain';
        if (v.unknown.length) confidence = 'uncertain';
        const rec = REVIEW.enqueue({ question: message, lang, answer: text, provider: PROVIDER, confidence, unknown: v.unknown });
        return send(res, 200, { text, confidence, emergency: ENGINE.isEmergency(message), provider: PROVIDER, reviewId: rec.id, unverifiedCitations: v.unknown.map((x) => x.snippet), lawyerReview: 'pending' });
      } catch (e) { console.error('AI error:', e.message); return send(res, 200, { offline: true, error: 'AI unavailable' }); }
    }
    if (p === '/api/analyze-doc' && M === 'POST') {
      const { text, lang = 'en' } = await body(req, 300000);
      if (!PROVIDER || !text) return send(res, 200, { offline: true });
      const sys = systemPrompt(lang, buildContext(text)) + '\nTASK: The user uploaded a document (OCR text may contain errors). Identify the document type, extract names, dates and plot/khatian numbers, explain it plainly, list relevant provisions ONLY from the excerpts, flag inconsistencies, and list questions for a lawyer. State that this does NOT verify authenticity or establish ownership.';
      try { const out = await callAI(sys, [], 'DOCUMENT TEXT:\n' + String(text).slice(0, 12000)); return send(res, 200, { text: out.replace(/CONFIDENCE:.*$/im, '').trim() }); } catch { return send(res, 200, { offline: true }); }
    }

    /* ---- lawyer review queue ---- */
    if (p === '/api/reviews' && M === 'GET') { if (!need(['lawyer', 'admin'])) return; if (u.role === 'lawyer' && !(u.lawyer && u.lawyer.verified)) return send(res, 403, { error: 'Lawyer not verified yet' }); return send(res, 200, { items: REVIEW.list(url.searchParams.get('status') || 'pending'), stats: REVIEW.stats() }); }
    const rv = p.match(/^\/api\/reviews\/(\w+)$/);
    if (rv && M === 'POST') { if (!need(['lawyer', 'admin'])) return; if (u.role === 'lawyer' && !(u.lawyer && u.lawyer.verified)) return send(res, 403, { error: 'Lawyer not verified yet' }); const r = REVIEW.decide(rv[1], u.id, await body(req, 100000)); if (!r) return send(res, 404, { error: 'not found' }); S.audit(u.id, 'review.' + r.status, r.id); return send(res, 200, r); }

    /* ---- complaints ---- */
    if (p === '/api/complaints' && M === 'POST') {
      const b = await body(req, 40 * 1024 * 1024);
      if (!b.consent) return send(res, 400, { error: 'Consent is required to store a complaint on the server (Personal Data Protection Act 2026 s.5).' });
      if (!KB.CATEGORIES.find((c) => c.id === b.category)) return send(res, 400, { error: 'Unknown category' });
      if (!S.rateLimit('complaint:' + ip(req), 10, 3600000)) return send(res, 429, { error: 'Too many complaints from this network' });
      const ref = newRef(); const accessCode = u ? null : S.randomId(10);
      const evidence = [];
      for (const f of (Array.isArray(b.evidence) ? b.evidence : []).slice(0, 10)) {
        if (!f || !f.data) continue;
        const buf = Buffer.from(String(f.data).split(',').pop(), 'base64'); if (buf.length > 8e6) continue;
        const id = S.randomId(6); S.saveFile(ref, id, buf);
        evidence.push({ id, name: str(f.name, 100), type: str(f.type, 60), size: buf.length, sha256: S.sha256(buf) });
      }
      const now = new Date().toISOString();
      const rec = {
        ref, ownerId: u ? u.id : null, accessCodeHash: accessCode ? S.sha256(accessCode) : null,
        category: b.category, date: str(b.date, 10), district: str(b.district, 40), location: str(b.location, 200), description: str(b.description, 8000), witness: str(b.witness, 500),
        danger: b.danger === 'yes' ? 'yes' : 'no', lang: b.lang === 'bn' ? 'bn' : 'en', anonymous: !!b.anonymous,
        name: b.anonymous ? '' : str(b.name, 80), phone: b.anonymous ? '' : str(b.phone, 20), address: b.anonymous ? '' : str(b.address, 200),
        evidence, status: 'submitted', official: null, sharedWith: [], submissions: [], consentAt: now, submittedAt: now, updatedAt: now, reminder: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), access: []
      };
      logAccess(rec, u, 'anonymous', 'created');
      complaints().push(rec); S.save('complaints'); S.audit(u ? u.id : null, 'complaint.create', ref, { category: rec.category });
      return send(res, 201, { ...viewComplaint(rec, 'owner'), accessCode, integrations: INT.forCategory(rec.category) });
    }
    if (p === '/api/complaints/mine' && M === 'GET') { if (!need()) return; return send(res, 200, complaints().filter((c) => c.ownerId === u.id).map((c) => viewComplaint(c, 'owner'))); }
    if (p === '/api/officer/complaints' && M === 'GET') { if (!need(['officer', 'admin'])) return; const list = complaints().filter((c) => u.role === 'admin' || (c.sharedWith || []).some((s) => s.connector === u.agency)); S.audit(u.id, 'officer.list', u.agency); return send(res, 200, list.map((c) => ({ ref: c.ref, category: c.category, district: c.district, status: c.status, submittedAt: c.submittedAt, official: c.official }))); }

    const cm = p.match(/^\/api\/complaints\/(ZR-\d{4}-[A-F0-9]{6})(?:\/(share|package|evidence)(?:\/([\w-]+))?)?$/);
    if (cm) {
      const c = complaints().find((x) => x.ref === cm[1]);
      if (!c) return send(res, 404, { error: 'not found' });
      const as = canRead(u, c, url.searchParams.get('code') || req.headers['x-zr-code']);
      if (!as) { S.audit(u ? u.id : null, 'complaint.denied', c.ref); return send(res, 403, { error: 'Not allowed' }); }
      const sub = cm[2];
      if (!sub && M === 'GET') { logAccess(c, u, as, 'viewed'); S.save('complaints'); S.audit(u ? u.id : null, 'complaint.view', c.ref, { as }); return send(res, 200, viewComplaint(c, as)); }
      if (!sub && M === 'PATCH') {
        const b = await body(req);
        if (b.status && ['owner', 'code', 'admin'].includes(as) && ['submitted', 'sent', 'progress', 'resolved', 'withdrawn'].includes(b.status)) c.status = b.status;
        if (b.officialRef !== undefined) {
          const verified = as === 'officer' || as === 'admin'; // only an agency officer/admin can mark an official number as verified
          c.official = { ref: str(b.officialRef, 60), status: str(b.officialStatus || c.status, 30), verified, by: verified ? u.id : 'complainant (self-reported)', at: new Date().toISOString() };
        }
        c.updatedAt = new Date().toISOString(); logAccess(c, u, as, 'updated'); S.save('complaints'); S.audit(u ? u.id : null, 'complaint.update', c.ref, { as });
        return send(res, 200, viewComplaint(c, as));
      }
      if (!sub && M === 'DELETE') { if (!['owner', 'code', 'admin'].includes(as)) return send(res, 403, { error: 'Not allowed' }); if (c.legalHold) return send(res, 409, { error: 'Under legal hold' }); const list = complaints(); list.splice(list.indexOf(c), 1); S.removeDir(c.ref); S.save('complaints'); S.audit(u ? u.id : null, 'complaint.delete', c.ref); return send(res, 200, { ok: true }); }
      if (sub === 'share' && M === 'POST') {
        if (!['owner', 'code'].includes(as)) return send(res, 403, { error: 'Only the complainant can share' });
        const { connector, confirm } = await body(req);
        if (!confirm) return send(res, 400, { error: 'Explicit confirmation required before sharing sensitive information' });
        const result = await INT.submit(c, connector);
        c.sharedWith.push({ connector, at: new Date().toISOString(), mode: result.mode });
        c.submissions.push({ connector, mode: result.mode, status: result.status, packageSha256: result.packageSha256, at: new Date().toISOString() });
        if (result.officialRef) c.official = { ref: result.officialRef, status: 'received', verified: true, by: connector + ' API', at: new Date().toISOString() };
        if (c.status === 'submitted') c.status = result.mode === 'api' ? 'sent' : 'submitted';
        c.updatedAt = new Date().toISOString(); logAccess(c, u, as, `shared with ${connector} (${result.mode})`); S.save('complaints'); S.audit(u ? u.id : null, 'complaint.share', c.ref, { connector, mode: result.mode });
        return send(res, 200, result);
      }
      if (sub === 'package' && M === 'GET') { if (!['owner', 'code', 'admin'].includes(as)) return send(res, 403, { error: 'Not allowed' }); const { pkg, sha256 } = INT.buildPackage(c, cm[3] || 'legalaid'); S.audit(u ? u.id : null, 'complaint.package', c.ref); return send(res, 200, { ...pkg, packageSha256: sha256 }); }
      if (sub === 'evidence' && M === 'GET') {
        const e = (c.evidence || []).find((x) => x.id === cm[3]); if (!e) return send(res, 404, { error: 'not found' });
        logAccess(c, u, as, `downloaded evidence ${e.name}`); S.save('complaints'); S.audit(u ? u.id : null, 'evidence.download', c.ref, { id: e.id, as });
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${e.name.replace(/[^\w.-]/g, '_')}"`, ...SEC_HEADERS }); return res.end(S.readFile(c.ref, e.id));
      }
    }
    const cb = p.match(/^\/api\/integrations\/(\w+)\/callback$/);
    if (cb && M === 'POST') {
      const b = await body(req);
      if (!INT.verifyCallback(cb[1], b.__raw, req.headers['x-zr-signature'])) return send(res, 401, { error: 'bad signature' });
      const c = complaints().find((x) => x.ref === b.zrightsRef); if (!c) return send(res, 404, { error: 'not found' });
      c.official = { ref: str(b.reference, 60), status: str(b.status, 30), verified: true, by: cb[1] + ' API', at: new Date().toISOString() };
      if (b.status === 'resolved') c.status = 'resolved'; else if (c.status === 'submitted') c.status = 'progress';
      c.updatedAt = new Date().toISOString(); logAccess(c, null, cb[1] + ' API', 'official status update'); S.save('complaints'); S.audit(cb[1] + '-api', 'complaint.official_update', c.ref);
      return send(res, 200, { ok: true });
    }

    /* ---- lawyer approval of knowledge-base content (laws, rights pages, categories) ---- */
    if (p === '/api/kb-reviews' && M === 'GET') return send(res, 200, S.load('kbReviews', {}));
    if (p === '/api/kb-reviews' && M === 'POST') {
      if (!need(['lawyer', 'admin'])) return;
      if (u.role === 'lawyer' && !(u.lawyer && u.lawyer.verified)) return send(res, 403, { error: 'Lawyer not verified yet' });
      const b = await body(req); const id = str(b.id, 60);
      const [kind, key] = id.split(':');
      const exists = (kind === 'law' && KB.LAW[key]) || (kind === 'right' && KB.RIGHTS.find((r) => r.id === key)) || (kind === 'cat' && KB.CATEGORIES.find((c) => c.id === key)) || (kind === 'land' && ['mutation', 'ldtax', 'checklist', 'scam', 'inheritance'].includes(key));
      if (!exists) return send(res, 400, { error: 'Unknown item' });
      if (!['approved', 'needs_change'].includes(b.status)) return send(res, 400, { error: 'status must be approved or needs_change' });
      const lw = u.lawyer || {};
      const all = S.load('kbReviews', {});
      all[id] = { status: b.status, note: str(b.note, 1000), lawyerName: lw.name || (u.role === 'admin' ? 'Administrator' : ''), enrolNo: lw.enrolNo || '', reviewerId: u.id, at: new Date().toISOString(), kbVersion: KB.LAST_VERIFIED };
      S.save('kbReviews'); S.audit(u.id, 'kb.review.' + b.status, id);
      return send(res, 200, all[id]);
    }
    if (p === '/api/kb-reviews/export.js' && M === 'GET') { if (!need(['admin'])) return; res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Disposition': 'attachment; filename="kb-approvals.js"', ...SEC_HEADERS }); return res.end('/* Lawyer approvals exported ' + new Date().toISOString() + ' — used by the phone (single-file) version */\nwindow.ZKB_APPROVALS = ' + JSON.stringify(Object.fromEntries(Object.entries(S.load('kbReviews', {})).map(([k, v]) => [k, { status: v.status, note: v.note, lawyerName: v.lawyerName, enrolNo: v.enrolNo, at: v.at, kbVersion: v.kbVersion }])), null, 1) + ';\n'); }

    /* ---- public data ---- */
    if (p === '/api/stats') return send(res, 200, stats());
    if (p === '/api/gazettes' && M === 'GET') return send(res, 200, S.load('gazettes', []));
    if (p === '/api/lawyers' && M === 'GET') return send(res, 200, Object.values(users()).filter((x) => x.lawyer && x.lawyer.verified).map((x) => ({ name: x.lawyer.name, area: x.lawyer.area, spec: x.lawyer.spec, enrolNo: x.lawyer.enrolNo })));

    /* ---- admin ---- */
    if (p.startsWith('/api/admin/')) {
      if (!need(['admin'])) return;
      if (p === '/api/admin/users' && M === 'GET') return send(res, 200, Object.values(users()).map(publicUser));
      const au = p.match(/^\/api\/admin\/users\/(\w+)$/);
      if (au && M === 'PATCH') { const b = await body(req); const all = users(); const t = all[au[1]]; if (!t) return send(res, 404, { error: 'not found' }); if (b.role && ['citizen', 'lawyer', 'officer', 'admin'].includes(b.role)) t.role = b.role; if (b.agency !== undefined) t.agency = INT.CONNECTORS[b.agency] ? b.agency : null; if (b.lawyerVerified !== undefined && t.lawyer) { t.lawyer.verified = !!b.lawyerVerified; if (t.lawyer.verified) t.role = 'lawyer'; } S.save('users'); S.audit(u.id, 'admin.user_update', t.id, { role: t.role, agency: t.agency, lawyerVerified: t.lawyer && t.lawyer.verified }); return send(res, 200, publicUser(t)); }
      if (p === '/api/admin/audit' && M === 'GET') return send(res, 200, { chain: S.verifyAudit(), entries: S.readAudit(300) });
      if (p === '/api/admin/gazettes' && M === 'POST') { const b = await body(req); const g = { id: S.randomId(4), date: str(b.date, 10), no: str(b.no, 60), ministry: str(b.ministry, 200), subject: str(b.subject, 400), subjectBn: str(b.subjectBn, 400), pdf: /^https:\/\/([\w-]+\.)*gov\.bd\//.test(b.pdf) ? str(b.pdf, 400) : '', addedBy: u.id, addedAt: new Date().toISOString() }; if (!g.pdf) return send(res, 400, { error: 'PDF link must be an official *.gov.bd URL' }); S.load('gazettes', []).unshift(g); S.save('gazettes'); S.audit(u.id, 'admin.gazette_add', g.id); return send(res, 201, g); }
      if (p === '/api/admin/stats' && M === 'POST') { const b = await body(req); if (!/^https:\/\//.test(b.source || '')) return send(res, 400, { error: 'source URL required' }); const s = { id: S.randomId(4), title: str(b.title, 200), source: str(b.source, 400), date: str(b.date, 10), rows: (b.rows || []).slice(0, 100).map((r) => ({ label: str(r.label, 80), value: Number(r.value) || 0 })), addedBy: u.id, addedAt: new Date().toISOString() }; S.load('officialStats', []).unshift(s); S.save('officialStats'); S.audit(u.id, 'admin.stats_import', s.id); return send(res, 201, s); }
      if (p === '/api/admin/retention/run' && M === 'POST') return send(res, 200, { removed: runRetention(u.id) });
    }

    /* ---- SMS / USSD (for feature phones) ---- */
    if (p === '/api/sms/inbound' && M === 'POST') {
      if (process.env.SMS_WEBHOOK_TOKEN && req.headers['x-sms-token'] !== process.env.SMS_WEBHOOK_TOKEN) return send(res, 401, { error: 'bad token' });
      const b = await body(req); const from = normPhone(b.from);
      const reply = SMS.handleSms(from, str(b.text, 500), ENGINE, (ref, phone) => { const c = complaints().find((x) => x.ref === ref); if (!c) return null; const owner = c.ownerId && users()[c.ownerId]; return owner && owner.phone === phone ? c : null; });
      S.audit('sms', 'sms.inbound', null); return send(res, 200, { reply });
    }
    if (p === '/api/sms/simulate' && M === 'POST') { const b = await body(req); return send(res, 200, { reply: SMS.handleSms(null, str(b.text, 500), ENGINE, () => null) }); }
    if (p === '/api/ussd' && M === 'POST') { const b = await body(req); res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(SMS.handleUssd(str(b.text, 50))); }

    if (p.startsWith('/api/')) return send(res, 404, { error: 'Unknown endpoint' });

    /* ---- static files ---- */
    let file = path.normalize(path.join(PUBLIC, p === '/' ? 'index.html' : decodeURIComponent(p)));
    if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'forbidden' });
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': /\.(js|css)$/.test(file) ? 'no-cache' : 'no-store', ...SEC_HEADERS, ...(isHttps(req) ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e); send(res, e.code === 413 ? 413 : e.code === 400 ? 400 : 500, { error: e.code ? e.message : 'Server error' });
  }
});

server.listen(PORT, () => {
  console.log(`\n  ⚖️  Z-Rights 360° running at  http://localhost:${PORT}`);
  console.log(`  🤖 AI: ${PROVIDER ? PROVIDER + ' (' + MODEL + ')' : 'OFFLINE engine (add an API key in .env for full AI)'}`);
  console.log(`  📚 ${Object.keys(KB.LAW).length} provisions verified on bdlaws on ${KB.LAST_VERIFIED}`);
  console.log(`  🔐 Data encrypted at rest (AES-256-GCM). OTP SMS: ${(process.env.SMS_PROVIDER || 'console') === 'console' ? 'DEV mode — codes print here' : process.env.SMS_PROVIDER}`);
  if (!ADMIN_PHONES.length) console.log('  👤 Tip: set ADMIN_PHONES=01XXXXXXXXX in .env to make yourself admin.\n');
});
