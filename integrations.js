/* =====================================================================
   Z-Rights 360° — Government integration layer
   ---------------------------------------------------------------------
   IMPORTANT: Government agencies in Bangladesh do not offer an open API
   that a private app can post complaints into. A live connection needs a
   formal agreement (data-sharing MoU) with each agency. Until then each
   connector runs in "manual" mode: Z-Rights prepares a signed submission
   package that the citizen (or a partner officer) submits through the
   agency's official channel, then records the official reference number.

   When an agreement exists, set the connector's env vars and it switches
   to "api" mode automatically: payloads are POSTed as JSON with an
   HMAC-SHA256 signature, and the agency can push status updates back to
   /api/integrations/<id>/callback (signature verified).
   ===================================================================== */
const crypto = require('crypto');

const CONNECTORS = {
  grs: { name: { en: 'Grievance Redress System (GRS)', bn: 'অভিযোগ প্রতিকার ব্যবস্থা (জিআরএস)' }, official: 'https://www.grs.gov.bd/', categories: ['govt'] },
  police: { name: { en: 'Bangladesh Police (station / SP office)', bn: 'বাংলাদেশ পুলিশ (থানা / এসপি অফিস)' }, official: 'https://www.police.gov.bd/', categories: ['police', 'theft', 'sexual', 'dv', 'cyber'] },
  dncrp: { name: { en: 'Directorate of National Consumer Rights Protection', bn: 'জাতীয় ভোক্তা-অধিকার সংরক্ষণ অধিদপ্তর' }, official: 'https://dncrp.gov.bd/', categories: ['consumer'] },
  land: { name: { en: 'Ministry of Land — complaint management / 16122', bn: 'ভূমি মন্ত্রণালয় — অভিযোগ ব্যবস্থাপনা / ১৬১২২' }, official: 'https://land.gov.bd/', categories: ['land', 'env'] },
  legalaid: { name: { en: 'Bangladesh Legal Aid (District Legal Aid Office)', bn: 'বাংলাদেশ আইনগত সহায়তা (জেলা লিগ্যাল এইড অফিস)' }, official: 'https://nlaso.gov.bd/', categories: ['labour', 'dv', 'land', 'police', 'theft', 'sexual', 'cyber', 'consumer', 'govt', 'env'] }
};

function config(id) {
  const P = `ZR_INT_${id.toUpperCase()}_`;
  return { url: process.env[P + 'URL'] || '', key: process.env[P + 'KEY'] || '', secret: process.env[P + 'SECRET'] || '' };
}
function status() {
  return Object.entries(CONNECTORS).map(([id, c]) => ({ id, name: c.name, official: c.official, categories: c.categories, mode: config(id).url ? 'api' : 'manual' }));
}
function forCategory(cat) { return status().filter((c) => c.categories.includes(cat)); }

/** Build the submission package (what is sent / printed). Only data the citizen consented to share. */
function buildPackage(complaint, connectorId) {
  const pkg = {
    format: 'zrights.complaint.v1',
    connector: connectorId,
    zrightsRef: complaint.ref,
    note: 'Z-Rights reference is not an official GD/FIR number.',
    category: complaint.category,
    incident: { date: complaint.date, district: complaint.district, location: complaint.location, description: complaint.description, witness: complaint.witness || null, danger: complaint.danger },
    complainant: complaint.anonymous ? { anonymous: true } : { name: complaint.name || null, phone: complaint.phone || null, address: complaint.address || null },
    evidence: (complaint.evidence || []).map((e) => ({ name: e.name, type: e.type, size: e.size, sha256: e.sha256 })),
    preferredLanguage: complaint.lang,
    consentAt: complaint.consentAt,
    generatedAt: new Date().toISOString()
  };
  const body = JSON.stringify(pkg);
  return { pkg, body, sha256: crypto.createHash('sha256').update(body).digest('hex') };
}

async function submit(complaint, connectorId) {
  if (!CONNECTORS[connectorId]) throw new Error('Unknown connector');
  const { pkg, body, sha256 } = buildPackage(complaint, connectorId);
  const cfg = config(connectorId);
  if (!cfg.url) return { mode: 'manual', status: 'package_ready', packageSha256: sha256, pkg, instructions: { en: `Submit this package through the official channel: ${CONNECTORS[connectorId].official}. Then enter the official reference number you receive.`, bn: `সরকারি মাধ্যমে এই প্যাকেজ জমা দিন: ${CONNECTORS[connectorId].official}। এরপর প্রাপ্ত সরকারি রেফারেন্স নম্বর যোগ করুন।` } };
  const sig = crypto.createHmac('sha256', cfg.secret || cfg.key).update(body).digest('hex');
  const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}`, 'X-ZR-Signature': sig }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Agency API error ${r.status}`);
  return { mode: 'api', status: 'sent', packageSha256: sha256, officialRef: j.reference || null, agencyResponse: j };
}

function verifyCallback(connectorId, rawBody, signature) {
  const cfg = config(connectorId); if (!cfg.secret) return false;
  const good = crypto.createHmac('sha256', cfg.secret).update(rawBody).digest('hex');
  return signature && good.length === signature.length && crypto.timingSafeEqual(Buffer.from(good), Buffer.from(signature));
}

module.exports = { CONNECTORS, status, forCategory, buildPackage, submit, verifyCallback };
