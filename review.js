/* =====================================================================
   Z-Rights 360° — AI safety: citation validator + lawyer review queue
   - Every AI answer is checked: each "Act + section" it cites must exist
     in the verified knowledge base. Unknown citations are flagged, the
     confidence is downgraded and the answer goes to the review queue.
   - Lawyers (role "lawyer") approve, correct or reject answers. Approved
     answers are reused for the same question with a "Lawyer reviewed" badge.
   ===================================================================== */
const S = require('./security');

function normQ(q) { return String(q || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim(); }
const bnToEn = (s) => String(s).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));

/** Build an index of allowed (act keyword, section number) pairs from the KB. */
function buildIndex(KB) {
  const idx = [];
  for (const l of Object.values(KB.LAW)) {
    const nums = (bnToEn(l.sec).match(/\d+[A-Za-z]?/g) || []).map((x) => x.toUpperCase());
    idx.push({ act: l.act.toLowerCase(), key: l.act.toLowerCase().split(/[ ,(]/)[0], nums });
  }
  return idx;
}
const ACT_ALIASES = [
  [/penal code|দণ্ডবিধি/i, 'penal'], [/criminal procedure|crpc|ফৌজদারি কার্যবিধি/i, 'code of criminal procedure'], [/constitution|সংবিধান/i, 'constitution'],
  [/specific relief|সুনির্দিষ্ট প্রতিকার/i, 'specific'], [/limitation|তামাদি/i, 'limitation'], [/land crime|ভূমি অপরাধ/i, 'land crime'], [/land development tax|ভূমি উন্নয়ন কর/i, 'land development'],
  [/labour|শ্রম আইন/i, 'bangladesh labour'], [/consumer|ভোক্তা/i, 'consumer'], [/right to information|তথ্য অধিকার/i, 'right to information'], [/rent control|বাড়ী ভাড়া|বাড়ি ভাড়া/i, 'premises'],
  [/domestic violence|পারিবারিক সহিংসতা/i, 'domestic'], [/nari|নারী ও শিশু/i, 'nari'], [/children act|শিশু আইন/i, 'children'], [/torture|নির্যাতন এবং হেফাজতে/i, 'torture'],
  [/cyber|সাইবার/i, 'cyber'], [/personal data|উপাত্ত সুরক্ষা/i, 'personal data'], [/state acquisition|sat act|প্রজাস্বত্ব/i, 'state acquisition'], [/muslim family|মুসলিম পারিবারিক/i, 'muslim family'],
  [/land use|ভূমি ব্যবহার/i, 'land use'], [/registration|রেজিস্ট্রেশন/i, 'registration'], [/legal aid|আইনগত সহায়তা/i, 'legal aid']
];

/** Extract citations like "Penal Code s.420", "section 54 of the CrPC", "Art. 33", "৯ ধারা". */
function extractCitations(text) {
  const t = bnToEn(text);
  const out = [];
  const re = /(?:\b(?:s\.|sec\.?|section|ss\.|art\.?|article)\s*(\d+[A-Za-z]?)|(\d+[A-Za-z]?)\s*(?:ধারা|অনুচ্ছেদ))/gi;
  let m;
  while ((m = re.exec(t))) {
    const num = (m[1] || m[2]).toUpperCase();
    const before = t.slice(Math.max(0, m.index - 90), m.index); const after = t.slice(m.index, m.index + 60);
    let best = null; let bestPos = -1;
    const near = t.slice(m.index + m[0].length, m.index + m[0].length + 45); const na = /^\s*(\(\w+\)\s*)?of\b/i.test(near) && ACT_ALIASES.find(([rx]) => rx.test(near));
    if (na) best = na[1], bestPos = 1e9; // "section 8 of the X Act" / "X আইনের ৮ ধারা" pattern
    for (const [rx, name] of ACT_ALIASES) { // nearest act name BEFORE the number wins
      const g = new RegExp(rx.source, 'gi'); let x; while ((x = g.exec(before))) if (x.index > bestPos) { bestPos = x.index; best = name; }
    }
    if (!best) { const a = ACT_ALIASES.find(([rx]) => rx.test(after)); best = a ? a[1] : null; }
    out.push({ num, act: best, snippet: (before.slice(-50) + after.slice(0, 40)).replace(/\s+/g, ' ').trim() });
  }
  return out;
}

function validate(text, KB) {
  const idx = buildIndex(KB);
  const cites = extractCitations(text);
  const unknown = [];
  for (const c of cites) {
    const ok = idx.some((e) => e.nums.includes(c.num) && (!c.act || e.act.includes(c.act)));
    if (!ok) unknown.push(c);
  }
  return { citations: cites.length, unknown };
}

/* ---------- review queue ---------- */
function enqueue(item) {
  const q = S.load('reviews', []);
  const rec = { id: S.randomId(8), at: new Date().toISOString(), status: 'pending', question: S.redact(item.question), questionKey: normQ(S.redact(item.question)), lang: item.lang, answer: item.answer, provider: item.provider, confidence: item.confidence, unknownCitations: item.unknown || [], flagged: !!(item.unknown && item.unknown.length) };
  q.push(rec); if (q.length > 5000) q.splice(0, q.length - 5000);
  S.save('reviews');
  return rec;
}
function approvedFor(question, lang) {
  const key = normQ(S.redact(question));
  return S.load('reviews', []).filter((r) => r.questionKey === key && r.lang === lang && (r.status === 'approved' || r.status === 'corrected')).pop() || null;
}
function decide(id, reviewerId, { decision, note, correctedText }) {
  const q = S.load('reviews', []); const r = q.find((x) => x.id === id);
  if (!r) return null;
  if (!['approved', 'corrected', 'rejected'].includes(decision)) throw new Error('bad decision');
  r.status = decision; r.reviewer = reviewerId; r.reviewedAt = new Date().toISOString(); r.note = String(note || '').slice(0, 2000);
  if (decision === 'corrected') r.answer = String(correctedText || r.answer).slice(0, 20000);
  S.save('reviews');
  return r;
}
function list(status = 'pending', limit = 100) { return S.load('reviews', []).filter((r) => !status || r.status === status).slice(-limit).reverse(); }
function stats() { const q = S.load('reviews', []); const c = { pending: 0, approved: 0, corrected: 0, rejected: 0, flagged: 0 }; q.forEach((r) => { c[r.status]++; if (r.flagged) c.flagged++; }); return c; }

module.exports = { validate, extractCitations, enqueue, approvedFor, decide, list, stats };
